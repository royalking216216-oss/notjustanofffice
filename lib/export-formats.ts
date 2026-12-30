import { buildDocxBlob } from "@/lib/word-export"
import { SAMPLE_PDF_PAGES, type PdfPage } from "@/lib/pdf-sample"
import { evalFormula } from "@/lib/formula"
import { buildXlsxBlob } from "@/lib/xlsx"
import { resolveSlideContentArea, type SlideBackground, type SlideLayout } from "@/lib/pptx-import"

export type DiagramShape = {
  id: number
  kind: "process" | "decision" | "note" | "circle" | "text"
  x: number
  y: number
  label: string
  color: string
}

export type ExportSlide = {
  id: string
  title: string
  bullets: string[]
  background?: SlideBackground
  layout?: SlideLayout
}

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

// Mirrors the dark theme tokens in globals.css so the exported deck looks like the slide canvas.
const SLIDE_THEME = {
  backdrop: "030C0F",
  card: "08161B",
  border: "EBF6F8",
  foreground: "EBF6F8",
  primary: "00D1E3",
}

const SLIDE_FONT = "Segoe UI"
const CARD = { x: 0.45, y: 0.4, w: 9.1, h: 4.82 }
const CARD_PAD = 0.7
const SLIDE_W = 10
const SLIDE_H = 5.625
const LINE_HEIGHT_RATIO = 1.2 * 1.3
const DOT_SIZE = 0.075
const BULLET_TEXT_OFFSET = 0.26
const MIN_BULLET_FONT = 11
const MAX_BULLET_FONT = 15

function estimateLineCount(text: string, widthInches: number, fontSize: number) {
  const charsPerLine = Math.max(12, Math.floor((widthInches * 72) / (fontSize * 0.52)))
  return text.split(/\r?\n/).reduce((total, part) => total + Math.max(1, Math.ceil(part.length / charsPerLine)), 0)
}

export async function buildSlidesPptx(slides: ExportSlide[]): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs")
  const pptx = new PptxGenJS()
  pptx.layout = "LAYOUT_16x9"
  pptx.author = "notjustanoffice"
  pptx.company = "notjustanoffice"
  pptx.title = slides[0]?.title || "Presentation"

  const sources = slides.length ? slides : [{ id: "empty", title: "Untitled slide", bullets: [] }]
  for (const item of sources) {
    const slide = pptx.addSlide()
    const background = item.background
    const pictures = background?.pictures ?? []
    const customBackground = Boolean(background?.image || background?.color || pictures.length)
    if (background?.image) {
      const mime = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec(background.image)?.[1] ?? "image/png"
      const ext = mime === "image/jpeg" ? "jpeg" : mime.split("/")[1]?.replace("+xml", "") || "png"
      slide.background = { data: background.image.replace(/^data:/, ""), path: `background.${ext}` }
    } else if (background?.color) {
      slide.background = { color: background.color.replace(/^#/, "") }
    } else {
      slide.background = { color: SLIDE_THEME.backdrop }
    }
    for (const picture of pictures) {
      const x = picture.x * SLIDE_W
      const y = picture.y * SLIDE_H
      const w = picture.w * SLIDE_W
      const h = picture.h * SLIDE_H
      slide.addImage({
        data: picture.image.replace(/^data:/, ""),
        x,
        y,
        w,
        h,
        sizing: { type: "cover", w, h },
        altText: "Slide background picture",
      })
    }
    const lightInk = customBackground && background?.tone === "light"
    const inkColor = lightInk ? "0F172A" : SLIDE_THEME.foreground
    const dotColor = lightInk ? "0369A1" : SLIDE_THEME.primary

    if (!customBackground) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: CARD.x,
        y: CARD.y,
        w: CARD.w,
        h: CARD.h,
        rectRadius: 0.22,
        fill: { color: SLIDE_THEME.card },
        line: { color: SLIDE_THEME.border, width: 0.75, transparency: 89 },
        shadow: { type: "outer", color: "000000", blur: 22, offset: 8, angle: 90, opacity: 0.35 },
      })
    }

    const resolved = customBackground ? resolveSlideContentArea(background, item.layout) : null
    const contentX = resolved ? resolved.x * SLIDE_W : CARD.x + CARD_PAD
    const contentY = resolved ? resolved.y * SLIDE_H : CARD.y + 0.36
    const contentW = resolved ? resolved.w * SLIDE_W : CARD.w - CARD_PAD * 2
    const contentBottom = resolved ? (resolved.y + resolved.h) * SLIDE_H : CARD.y + CARD.h - 0.44

    if (resolved?.needsScrim) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: Math.max(0.25, contentX - 0.25),
        y: Math.max(0.25, contentY - 0.2),
        w: Math.min(SLIDE_W - 0.5, contentW + 0.5),
        h: Math.min(SLIDE_H - 0.5, contentBottom - contentY + 0.4),
        rectRadius: 0.16,
        fill: { color: lightInk ? "FFFFFF" : "0B1220", transparency: 28 },
        line: { color: lightInk ? "FFFFFF" : "0B1220", width: 0, transparency: 100 },
      })
    }

    slide.addText(item.title.trim() || "Untitled slide", {
      x: contentX,
      y: contentY,
      w: contentW,
      h: 0.68,
      fontFace: SLIDE_FONT,
      fontSize: 26,
      bold: true,
      align: resolved?.align ?? "left",
      color: inkColor,
      valign: "top",
      margin: 0,
      fit: "shrink",
    })

    if (item.layout?.footer) {
      slide.addText(item.layout.footer, {
        x: 0.6,
        y: SLIDE_H - 0.4,
        w: SLIDE_W - 1.2,
        h: 0.24,
        fontFace: SLIDE_FONT,
        fontSize: 9,
        color: lightInk ? "475569" : "94A3B8",
        valign: "middle",
        margin: 0,
      })
    }

    const bullets = item.bullets.map((bullet) => bullet.trim()).filter(Boolean)
    if (!bullets.length) continue

    const bulletsTop = contentY + 0.92
    const bulletsBottom = contentBottom
    const available = Math.max(0.6, bulletsBottom - bulletsTop)
    const textW = contentW - BULLET_TEXT_OFFSET
    const measure = (fontSize: number) => {
      const lineH = (fontSize * LINE_HEIGHT_RATIO) / 72
      const gap = lineH * 0.45
      const total =
        bullets.reduce((sum, text) => sum + estimateLineCount(text, textW, fontSize) * lineH, 0) +
        (bullets.length - 1) * gap
      return { lineH, gap, total }
    }
    let fontSize = MAX_BULLET_FONT
    let metrics = measure(fontSize)
    while (fontSize > MIN_BULLET_FONT && metrics.total > available) {
      fontSize -= 1
      metrics = measure(fontSize)
    }

    let cursorY = bulletsTop
    for (const text of bullets) {
      const lines = estimateLineCount(text, textW, fontSize)
      const textH = lines * metrics.lineH
      slide.addShape(pptx.ShapeType.ellipse, {
        x: contentX + 0.02,
        y: cursorY + metrics.lineH / 2 - DOT_SIZE / 2,
        w: DOT_SIZE,
        h: DOT_SIZE,
        fill: { color: dotColor },
        line: { color: dotColor, width: 0 },
      })
      slide.addText(text, {
        x: contentX + BULLET_TEXT_OFFSET,
        y: cursorY,
        w: textW,
        h: textH + 0.06,
        fontFace: SLIDE_FONT,
        fontSize,
        color: inkColor,
        valign: "top",
        margin: 0,
        lineSpacingMultiple: 1.3,
      })
      cursorY += textH + metrics.gap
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

export type DiagramConnector = { x1: number; y1: number; x2: number; y2: number }

function connectorReach(shape: DiagramShape) {
  // A rotated decision box sticks out further than a plain process box.
  return shape.kind === "decision" ? 64 : 60
}

// Connects process/decision shapes that sit in the same row, left to right, so arrows follow the shapes.
export function diagramConnectors(shapes: DiagramShape[]): DiagramConnector[] {
  const nodes = shapes
    .filter((shape) => shape.kind === "process" || shape.kind === "decision")
    .slice()
    .sort((a, b) => a.x - b.x)
  const connectors: DiagramConnector[] = []
  for (let index = 0; index < nodes.length - 1; index++) {
    const from = nodes[index]
    const to = nodes[index + 1]
    if (Math.abs(from.y - to.y) > 80) continue
    const x1 = from.x + connectorReach(from)
    const x2 = to.x - connectorReach(to)
    if (x2 <= x1) continue
    const y = Math.round((from.y + to.y) / 2)
    connectors.push({ x1, y1: y, x2, y2: y })
  }
  return connectors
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
  const connectors = diagramConnectors(shapes)
    .map(
      (line) =>
        `<line x1="${line.x1}" y1="${line.y1}" x2="${line.x2}" y2="${line.y2}" stroke="#64748b" stroke-width="2" marker-end="url(#arrow)"/>`,
    )
    .join("")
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
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="none" stroke="#64748b"/></marker></defs><rect width="100%" height="100%" fill="#15232e"/>${connectors}${body}</svg>\n`
}

// Mirrors the notjustanpdf paper canvas in pdf-app: warm paper, tracked header, hairlines, ink hierarchy.
const PDF_PAPER = [252, 252, 250] as const
const PDF_RULE = [222, 222, 217] as const
const PDF_CAPTION = [140, 140, 134] as const
const PDF_INK = [36, 36, 36] as const
const PDF_MUTED = [102, 102, 96] as const
const PDF_BODY = [71, 71, 65] as const
const PDF_MARGIN = 64
const PDF_HEADER_BASELINE = 74
const PDF_RULE_Y = 88
const PDF_CONTENT_TOP = 122
const PDF_BOTTOM_PADDING = 64

type PdfDrawLine = {
  text: string
  style: "bold" | "normal"
  size: number
  leading: number
  color: readonly [number, number, number]
}

export async function buildPdfBlob(pages: PdfPage[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ unit: "pt", format: "a4" })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const contentWidth = pageWidth - PDF_MARGIN * 2
  const bottomLimit = pageHeight - PDF_BOTTOM_PADDING
  const sources = pages.length ? pages : [{ title: "Empty document", lines: [] }]

  const layouts: PdfDrawLine[][] = []
  let current: PdfDrawLine[] = []
  let cursor = PDF_CONTENT_TOP

  const startPage = () => {
    if (current.length) layouts.push(current)
    current = []
    cursor = PDF_CONTENT_TOP
  }

  const pushLine = (line: PdfDrawLine) => {
    if (cursor + line.leading > bottomLimit) startPage()
    current.push(line)
    cursor += line.leading
  }

  sources.forEach((source, sourceIndex) => {
    if (sourceIndex > 0) startPage()

    const heading = (source.lines[0] ?? source.title ?? "Untitled page").trim() || "Untitled page"
    doc.setFont("helvetica", "bold")
    doc.setFontSize(30)
    for (const text of doc.splitTextToSize(heading, contentWidth) as string[]) {
      pushLine({ text, style: "bold", size: 30, leading: 36, color: PDF_INK })
    }
    cursor += 6

    const subtitle = source.lines[1]?.trim()
    if (subtitle) {
      doc.setFont("helvetica", "normal")
      doc.setFontSize(16)
      for (const text of doc.splitTextToSize(subtitle, contentWidth) as string[]) {
        pushLine({ text, style: "normal", size: 16, leading: 25, color: PDF_MUTED })
      }
      cursor += 16
    }

    for (const paragraph of source.lines.slice(2)) {
      const body = paragraph.trim()
      if (!body) {
        cursor += 10
        continue
      }
      doc.setFont("helvetica", "normal")
      doc.setFontSize(12.5)
      for (const text of doc.splitTextToSize(body, contentWidth) as string[]) {
        pushLine({ text, style: "normal", size: 12.5, leading: 22, color: PDF_BODY })
      }
      cursor += 14
    }
  })
  layouts.push(current)

  const totalPages = layouts.length
  layouts.forEach((lines, pageIndex) => {
    if (pageIndex > 0) doc.addPage()

    doc.setFillColor(PDF_PAPER[0], PDF_PAPER[1], PDF_PAPER[2])
    doc.rect(0, 0, pageWidth, pageHeight, "F")

    doc.setFont("helvetica", "normal")
    doc.setFontSize(8.5)
    doc.setTextColor(PDF_CAPTION[0], PDF_CAPTION[1], PDF_CAPTION[2])
    doc.text("NOTJUSTANOFFICE", PDF_MARGIN, PDF_HEADER_BASELINE, { charSpace: 1.6 })
    doc.text(`${pageIndex + 1} / ${totalPages}`, pageWidth - PDF_MARGIN, PDF_HEADER_BASELINE, { align: "right" })
    doc.setDrawColor(PDF_RULE[0], PDF_RULE[1], PDF_RULE[2])
    doc.setLineWidth(0.6)
    doc.line(PDF_MARGIN, PDF_RULE_Y, pageWidth - PDF_MARGIN, PDF_RULE_Y)

    let y = PDF_CONTENT_TOP
    for (const line of lines) {
      doc.setFont("helvetica", line.style)
      doc.setFontSize(line.size)
      doc.setTextColor(line.color[0], line.color[1], line.color[2])
      doc.text(line.text, PDF_MARGIN, y + line.leading * 0.78)
      y += line.leading
    }
  })

  return doc.output("blob")
}

export function buildSamplePdfBlob(pages: PdfPage[] = SAMPLE_PDF_PAGES) {
  return buildPdfBlob(pages.map((page) => ({ title: page.title, lines: [...page.lines] })))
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
  pdfPages: PdfPage[]
  pdfSource: { name: string; blob: Blob } | null
}

export async function downloadWorkspaceExport(data: WorkspaceExport) {
  switch (data.app) {
    case "word":
      downloadBlob(await buildDocxBlob(data.docContent, data.docTitle || "Untitled document"), `${safeFileName(data.docTitle, "untitled-document")}.docx`)
      return
    case "sheet": {
      const resolve = evaluateSheet(data.cells)
      downloadBlob(await buildXlsxBlob(data.cells, resolve), "notjustaexcel.xlsx")
      return
    }
    case "slide":
      downloadBlob(await buildSlidesPptx(data.slides), "notjustaslide.pptx")
      return
    case "pdf":
      if (data.pdfSource) {
        downloadBlob(data.pdfSource.blob, data.pdfSource.name)
      } else {
        downloadBlob(await buildPdfBlob(data.pdfPages), "notjustanoffice-product-brief.pdf")
      }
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
