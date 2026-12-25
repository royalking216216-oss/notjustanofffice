import { buildDocxBlob } from "@/lib/word-export"
import { SAMPLE_PDF_PAGES } from "@/lib/pdf-sample"
import { evalFormula } from "@/lib/formula"

export type DiagramShape = {
  id: number
  kind: "process" | "decision" | "note" | "circle" | "text"
  x: number
  y: number
  label: string
  color: string
}

export type ExportSlide = { id: string; title: string; bullets: string[] }

export type ExportTask = {
  id: string
  name: string
  phase: string
  owner: string
  duration: number
  start: string
  status: string
  dependency: string
  milestone: boolean
  description: string
}

export type ExportApp = "word" | "sheet" | "slide" | "pdf" | "visio" | "project" | "code"

export const DEFAULT_DIAGRAM_SHAPES: DiagramShape[] = [
  { id: 1, kind: "process", x: 120, y: 90, label: "Customer request", color: "#5eead4" },
  { id: 2, kind: "decision", x: 380, y: 90, label: "Review details", color: "#a78bfa" },
  { id: 3, kind: "process", x: 640, y: 90, label: "Approve & deliver", color: "#67e8f9" },
  { id: 4, kind: "note", x: 380, y: 290, label: "Add owner + due date", color: "#fbbf24" },
]

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function safeFileName(value: string, fallback: string) {
  return value.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").toLowerCase() || fallback
}

function csvCell(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function toCsv(rows: string[][]) {
  // Leading BOM keeps Excel from misreading UTF-8 characters.
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`
}

export function evaluateSheet(cells: Record<string, string>) {
  const cache: Record<string, string> = {}
  const resolve = (ref: string, depth = 0): string => {
    if (depth > 20) return "#REF"
    if (cache[ref] !== undefined) return cache[ref]
    const raw = cells[ref] ?? ""
    if (!raw.startsWith("=")) {
      cache[ref] = raw
      return raw
    }
    cache[ref] = "0"
    const out = evalFormula(raw, (r) => resolve(r, depth + 1))
    cache[ref] = out
    return out
  }
  return resolve
}

export function sheetToCsv(cells: Record<string, string>, resolve = evaluateSheet(cells)) {
  const refs = Object.keys(cells).filter((key) => /^[A-Z]+\d+$/.test(key))
  if (!refs.length) return "\uFEFF"
  let maxRow = 0
  let maxCol = 0
  const columnIndex = (letters: string) => letters.split("").reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0)
  for (const ref of refs) {
    const match = /^([A-Z]+)(\d+)$/.exec(ref)
    if (!match) continue
    maxCol = Math.max(maxCol, columnIndex(match[1]))
    maxRow = Math.max(maxRow, Number(match[2]))
  }
  const columnName = (index: number) => {
    let name = ""
    let n = index
    while (n > 0) {
      const rem = (n - 1) % 26
      name = String.fromCharCode(65 + rem) + name
      n = Math.floor((n - 1) / 26)
    }
    return name
  }
  const rows: string[][] = []
  for (let r = 1; r <= maxRow; r++) {
    const row: string[] = []
    for (let c = 1; c <= maxCol; c++) row.push(resolve(`${columnName(c)}${r}`))
    rows.push(row)
  }
  return toCsv(rows)
}

export async function buildSlidesPptx(slides: ExportSlide[]): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs")
  const pptx = new PptxGenJS()
  pptx.layout = "LAYOUT_16x9"
  pptx.author = "notjustanoffice"
  pptx.company = "notjustanoffice"
  pptx.title = slides[0]?.title || "Presentation"
  for (const item of slides) {
    const slide = pptx.addSlide()
    slide.background = { color: "FFFFFF" }
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.16, h: 5.625, fill: { color: "2563EB" } })
    slide.addText(item.title || "Untitled slide", {
      x: 0.6,
      y: 0.45,
      w: 8.9,
      h: 0.9,
      fontSize: 30,
      bold: true,
      color: "0F172A",
      fontFace: "Arial",
      valign: "middle",
    })
    const bullets = item.bullets.map((bullet) => bullet.trim()).filter(Boolean)
    if (bullets.length) {
      slide.addText(
        bullets.map((text) => ({ text, options: { bullet: { code: "2022" }, breakLine: true } })),
        {
          x: 0.65,
          y: 1.55,
          w: 8.8,
          h: 3.55,
          fontSize: 18,
          color: "334155",
          fontFace: "Arial",
          valign: "top",
          lineSpacingMultiple: 1.3,
        },
      )
    }
  }
  const output = await pptx.write({ outputType: "blob" })
  if (output instanceof Blob) return output
  return new Blob([output as BlobPart], { type: PPTX_MIME })
}

export function tasksToCsv(tasks: ExportTask[]) {
  const rows: string[][] = [
    ["ID", "Task", "Phase", "Owner", "Duration (days)", "Start date", "Status", "Dependency", "Milestone", "Description"],
    ...tasks.map((task) => [
      task.id,
      task.name,
      task.phase,
      task.owner,
      String(task.duration),
      task.start,
      task.status,
      task.dependency || "",
      task.milestone ? "Yes" : "No",
      task.description || "",
    ]),
  ]
  return toCsv(rows)
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function diagramToSvg(shapes: DiagramShape[]) {
  const width = 1000
  const height = 700
  const body = shapes
    .map((shape) => {
      const x = shape.x - 60
      const y = shape.y - 32
      const radius = shape.kind === "note" ? 4 : shape.kind === "circle" ? 32 : 10
      const rotate = shape.kind === "decision" ? ` transform="rotate(45 ${shape.x} ${shape.y})"` : ""
      return [
        `<g>`,
        `<rect x="${x}" y="${y}" width="120" height="64" rx="${radius}" fill="${shape.color}" fill-opacity="0.16" stroke="${shape.color}" stroke-width="1.5"${rotate}/>`,
        `<text x="${shape.x}" y="${shape.y + 4}" text-anchor="middle" fill="#e2e8f0" font-family="Arial, Helvetica, sans-serif" font-size="13">${escapeXml(shape.label)}</text>`,
        `</g>`,
      ].join("")
    })
    .join("")
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#15232e"/>${body}</svg>\n`
}

type PdfPage = { title: string; lines: string[] }

export async function buildPdfBlob(pages: PdfPage[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ unit: "pt", format: "a4" })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 64
  const contentWidth = pageWidth - margin * 2
  const bottomLimit = pageHeight - margin
  const sources = pages.length ? pages : [{ title: "Empty document", lines: [] }]

  sources.forEach((source, index) => {
    if (index > 0) doc.addPage()
    let y = margin + 10
    const heading = source.lines[0] ?? source.title
    doc.setFont("helvetica", "bold")
    doc.setFontSize(24)
    const headingLines: string[] = doc.splitTextToSize(heading, contentWidth)
    for (const line of headingLines) {
      if (y > bottomLimit - 40) {
        doc.addPage()
        y = margin + 10
      }
      doc.text(line, margin, y)
      y += 30
    }
    y += 8
    doc.setFont("helvetica", "normal")
    doc.setFontSize(12)
    const rest = source.lines.length > 1 ? source.lines.slice(1) : source.lines.slice(0, 0)
    for (const paragraph of rest) {
      const wrapped: string[] = doc.splitTextToSize(paragraph, contentWidth)
      for (const line of wrapped) {
        if (y > bottomLimit) {
          doc.addPage()
          y = margin + 10
        }
        doc.text(line, margin, y)
        y += 18
      }
      y += 8
    }
  })

  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(9)
    doc.setTextColor(140)
    doc.text(`notjustanoffice  ·  ${i} / ${pageCount}`, margin, pageHeight - 32)
  }
  return doc.output("blob")
}

export function buildSamplePdfBlob() {
  return buildPdfBlob(SAMPLE_PDF_PAGES.map((page) => ({ title: page.title, lines: page.lines })))
}

export interface WorkspaceExport {
  app: ExportApp
  codeContent: string
  docContent: string
  docTitle: string
  cells: Record<string, string>
  slides: ExportSlide[]
  projectTasks: ExportTask[]
  shapes: DiagramShape[]
}

export async function downloadWorkspaceExport(data: WorkspaceExport) {
  switch (data.app) {
    case "word":
      downloadBlob(await buildDocxBlob(data.docContent, data.docTitle || "Untitled document"), `${safeFileName(data.docTitle, "untitled-document")}.docx`)
      return
    case "sheet": {
      const resolve = evaluateSheet(data.cells)
      downloadBlob(new Blob([sheetToCsv(data.cells, resolve)], { type: "text/csv;charset=utf-8" }), "notjustaexcel.csv")
      return
    }
    case "slide":
      downloadBlob(await buildSlidesPptx(data.slides), "notjustaslide.pptx")
      return
    case "pdf":
      downloadBlob(await buildSamplePdfBlob(), "notjustanoffice-product-brief.pdf")
      return
    case "visio":
      downloadBlob(new Blob([diagramToSvg(data.shapes)], { type: "image/svg+xml;charset=utf-8" }), "notjustanvisio-diagram.svg")
      return
    case "project":
      downloadBlob(new Blob([tasksToCsv(data.projectTasks)], { type: "text/csv;charset=utf-8" }), "notjustanplan.csv")
      return
    case "code":
      downloadBlob(new Blob([data.codeContent], { type: "text/html;charset=utf-8" }), "notjustacode.html")
      return
  }
}
