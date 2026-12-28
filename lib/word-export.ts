import { AlignmentType, Document, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun, UnderlineType } from "docx"

type HeadingValue = (typeof HeadingLevel)[keyof typeof HeadingLevel]
type AlignmentValue = (typeof AlignmentType)[keyof typeof AlignmentType]
type ListKind = "bullet" | "numbered"
type ListState = { kind: ListKind; level: number; instance?: number }
type RunStyle = { bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean }

const NUMBERING_REFERENCE = "ordered-list"
const MAX_LIST_LEVEL = 8

const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "BLOCKQUOTE",
  "DIV",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HR",
  "LI",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TBODY",
  "TD",
  "TFOOT",
  "TH",
  "THEAD",
  "TR",
  "UL",
])

const HEADING_TAGS: Record<string, HeadingValue> = {
  H1: HeadingLevel.HEADING_1,
  H2: HeadingLevel.HEADING_2,
  H3: HeadingLevel.HEADING_3,
  H4: HeadingLevel.HEADING_4,
  H5: HeadingLevel.HEADING_5,
  H6: HeadingLevel.HEADING_6,
}

function tagOf(node: Node) {
  return node.nodeType === 1 ? (node as HTMLElement).tagName.toUpperCase() : ""
}

function isBlockNode(node: Node) {
  return BLOCK_TAGS.has(tagOf(node))
}

function hasBlockChild(element: Element) {
  return Array.from(element.childNodes).some(isBlockNode)
}

function textOf(nodes: Iterable<Node>) {
  let text = ""
  for (const node of nodes) text += node.textContent ?? ""
  return text.replace(/\u00a0/g, " ").trim()
}

function hasLineBreak(nodes: Iterable<Node>) {
  for (const node of nodes) {
    if (tagOf(node) === "BR") return true
    if (node.nodeType === 1 && (node as Element).querySelector("br")) return true
  }
  return false
}

function makeRun(text: string, style: RunStyle) {
  return new TextRun({
    text,
    bold: style.bold,
    italics: style.italics,
    strike: style.strike,
    underline: style.underline ? { type: UnderlineType.SINGLE } : undefined,
  })
}

function inlineRuns(nodes: Iterable<Node>, style: RunStyle = {}): TextRun[] {
  const runs: TextRun[] = []
  for (const node of nodes) {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? "").replace(/\u00a0/g, " ")
      if (text) runs.push(makeRun(text, style))
      continue
    }
    if (node.nodeType !== 1) continue
    const element = node as HTMLElement
    const tag = element.tagName.toUpperCase()
    if (tag === "BR") {
      runs.push(new TextRun({ break: 1 }))
      continue
    }
    if (tag === "IMG" || tag === "SCRIPT" || tag === "STYLE") continue
    const next: RunStyle = { ...style }
    if (tag === "STRONG" || tag === "B") next.bold = true
    if (tag === "EM" || tag === "I") next.italics = true
    if (tag === "U") next.underline = true
    if (tag === "S" || tag === "STRIKE" || tag === "DEL") next.strike = true
    const weight = element.style.fontWeight
    if (weight === "bold" || weight === "bolder" || /^[6-9]00$/.test(weight)) next.bold = true
    if (element.style.fontStyle === "italic" || element.style.fontStyle === "oblique") next.italics = true
    const decoration = `${element.style.textDecoration} ${element.style.textDecorationLine}`
    if (decoration.includes("underline")) next.underline = true
    if (decoration.includes("line-through")) next.strike = true
    runs.push(...inlineRuns(element.childNodes, next))
  }
  return runs
}

function alignmentOf(element: HTMLElement | null): AlignmentValue | undefined {
  if (!element) return undefined
  const align = (element.style.textAlign || element.getAttribute("align") || "").toLowerCase()
  if (align === "center") return AlignmentType.CENTER
  if (align === "right" || align === "end") return AlignmentType.RIGHT
  if (align === "justify") return AlignmentType.JUSTIFIED
  return undefined
}

function paragraphFrom(
  nodes: Node[],
  options: { heading?: HeadingValue; alignment?: AlignmentValue; list?: ListState | null } = {},
) {
  const list = options.list ?? null
  if (!textOf(nodes)) {
    if (!hasLineBreak(nodes)) return null
    return new Paragraph({ spacing: { after: list ? 80 : 160 } })
  }
  return new Paragraph({
    heading: options.heading,
    alignment: options.alignment,
    bullet: list?.kind === "bullet" ? { level: list.level } : undefined,
    numbering:
      list?.kind === "numbered"
        ? { reference: NUMBERING_REFERENCE, level: list.level, instance: list.instance }
        : undefined,
    spacing: { after: list ? 80 : 160 },
    children: inlineRuns(nodes),
  })
}

function collectParagraphs(root: Node): Paragraph[] {
  const paragraphs: Paragraph[] = []
  let orderedListCount = 0

  const push = (
    nodes: Node[],
    options?: { heading?: HeadingValue; alignment?: AlignmentValue; list?: ListState | null },
  ) => {
    const paragraph = paragraphFrom(nodes, options)
    if (paragraph) paragraphs.push(paragraph)
  }

  const renderListItem = (item: HTMLElement, list: ListState) => {
    const inline: Node[] = []
    const blocks: HTMLElement[] = []
    const nestedLists: HTMLElement[] = []
    for (const child of Array.from(item.childNodes)) {
      const tag = tagOf(child)
      if (tag === "UL" || tag === "OL") nestedLists.push(child as HTMLElement)
      else if (isBlockNode(child)) blocks.push(child as HTMLElement)
      else inline.push(child)
    }
    push(inline, { list, alignment: alignmentOf(item) })
    for (const block of blocks) {
      push(Array.from(block.childNodes), { list, heading: HEADING_TAGS[tagOf(block)], alignment: alignmentOf(block) })
    }
    if (nestedLists.length) walk(nestedLists, list)
  }

  const walk = (nodes: Node[], list: ListState | null) => {
    let inlineBatch: Node[] = []
    let batchAlignment: AlignmentValue | undefined

    const flushBatch = () => {
      if (!inlineBatch.length) return
      push(inlineBatch, { list, alignment: batchAlignment })
      inlineBatch = []
      batchAlignment = undefined
    }

    for (const node of nodes) {
      if (!isBlockNode(node)) {
        if (!batchAlignment) batchAlignment = alignmentOf((node as HTMLElement).parentElement ?? null)
        inlineBatch.push(node)
        continue
      }

      const element = node as HTMLElement
      const tag = tagOf(element)
      flushBatch()

      if (tag === "UL" || tag === "OL") {
        const instance = tag === "OL" ? ++orderedListCount : undefined
        const nested: ListState = {
          kind: tag === "UL" ? "bullet" : "numbered",
          level: Math.min((list?.level ?? -1) + 1, MAX_LIST_LEVEL),
          instance,
        }
        walk(Array.from(element.childNodes), nested)
        continue
      }

      if (tag === "LI") {
        renderListItem(element, list ?? { kind: "bullet", level: 0 })
        continue
      }

      if (HEADING_TAGS[tag]) {
        push(Array.from(element.childNodes), { heading: HEADING_TAGS[tag], alignment: alignmentOf(element), list })
        continue
      }

      if (tag === "HR") continue

      if (tag === "PRE") {
        const lines = (element.textContent ?? "").replace(/\r\n?/g, "\n").split("\n")
        for (const line of lines) {
          if (!line.trim()) continue
          paragraphs.push(
            new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: line, font: "Courier New" })] }),
          )
        }
        continue
      }

      if (hasBlockChild(element)) {
        const childInline: Node[] = []
        const childBlocks: Node[] = []
        for (const child of Array.from(element.childNodes)) {
          ;(isBlockNode(child) ? childBlocks : childInline).push(child)
        }
        if (childInline.length) push(childInline, { alignment: alignmentOf(element), list })
        walk(childBlocks, list)
        continue
      }

      push(Array.from(element.childNodes), { alignment: alignmentOf(element), list })
    }

    flushBatch()
  }

  walk(Array.from(root.childNodes), null)
  return paragraphs
}

function orderedListNumbering() {
  return {
    reference: NUMBERING_REFERENCE,
    levels: Array.from({ length: MAX_LIST_LEVEL + 1 }, (_, level) => ({
      level,
      format: LevelFormat.DECIMAL,
      text: `%${level + 1}.`,
      alignment: AlignmentType.START,
      style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
    })),
  }
}

export async function buildDocxBlob(bodyHtml: string, title: string): Promise<Blob> {
  const container = document.createElement("div")
  container.innerHTML = bodyHtml
  const children: Paragraph[] = collectParagraphs(container)
  if (!children.length) children.push(new Paragraph({ children: [] }))
  // The document name stays in the file name and metadata; it is not added to the page body.
  const file = new Document({
    creator: "notjustanoffice",
    title,
    description: "Created in notjustanoffice",
    numbering: { config: [orderedListNumbering()] },
    sections: [{ children }],
  })
  return Packer.toBlob(file)
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export function buildLegacyDocHtml(bodyHtml: string, title: string) {
  const heading = escapeHtml(title)
  return `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${heading}</title><style>@page{size:letter;margin:1in}body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;color:#1a1a1a}h1{font-size:20pt}ul,ol{padding-left:24px}</style></head><body>${bodyHtml}</body></html>`
}
