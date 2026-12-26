import JSZip from "jszip"

export type ImportedSlide = { title: string; bullets: string[] }

const SLIDE_PATH_PATTERN = /^ppt\/slides\/slide(\d+)\.xml$/
const MAX_SLIDES = 200
const MAX_TITLE_LENGTH = 240
const MAX_BULLET_LENGTH = 400
const MAX_BULLETS = 12

const DRAWING_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
const PRESENTATION_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
const RELATIONSHIP_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const SLIDE_REL_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"

export function isPptxFile(file: File) {
  return (
    /\.pptx$/i.test(file.name) ||
    file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  )
}

export function isLegacyPptFile(file: File) {
  return /\.ppt$/i.test(file.name) || file.type === "application/vnd.ms-powerpoint"
}

function cleanText(value: string) {
  return value.replace(/\s+/g, " ").trim()
}

function resolveSlideTarget(target: string) {
  const cleaned = target.replace(/^\/+/, "").replace(/^\.\//, "")
  return cleaned.startsWith("ppt/") ? cleaned : `ppt/${cleaned}`
}

async function orderedSlidePaths(zip: JSZip) {
  const available = Object.keys(zip.files)
  const byNumber = available
    .filter((name) => SLIDE_PATH_PATTERN.test(name))
    .sort((a, b) => Number(a.match(SLIDE_PATH_PATTERN)?.[1]) - Number(b.match(SLIDE_PATH_PATTERN)?.[1]))

  try {
    const presentationXml = await zip.file("ppt/presentation.xml")?.async("string")
    const relsXml = await zip.file("ppt/_rels/presentation.xml.rels")?.async("string")
    if (!presentationXml || !relsXml) return byNumber

    const parser = new DOMParser()
    const relsDoc = parser.parseFromString(relsXml, "application/xml")
    const slideTargets = new Map<string, string>()
    relsDoc.querySelectorAll("Relationship").forEach((rel) => {
      const id = rel.getAttribute("Id")
      const target = rel.getAttribute("Target")
      if (id && target && rel.getAttribute("Type") === SLIDE_REL_TYPE) {
        slideTargets.set(id, resolveSlideTarget(target))
      }
    })

    const presentationDoc = parser.parseFromString(presentationXml, "application/xml")
    const ordered: string[] = []
    presentationDoc.querySelectorAll("sldId").forEach((node) => {
      const relId = node.getAttribute("r:id") ?? node.getAttributeNS(RELATIONSHIP_NS, "id")
      const target = relId ? slideTargets.get(relId) : undefined
      if (target && zip.file(target)) ordered.push(target)
    })
    return ordered.length ? ordered : byNumber
  } catch {
    return byNumber
  }
}

function isTitleParagraph(paragraph: Element) {
  let node: Element | null = paragraph.parentElement
  while (node) {
    if (node.localName === "sp") {
      const placeholder = node.getElementsByTagNameNS(PRESENTATION_NS, "ph")[0]
      const type = placeholder?.getAttribute("type") ?? ""
      return type === "title" || type === "ctrTitle"
    }
    node = node.parentElement
  }
  return false
}

function parseSlideXml(xml: string): ImportedSlide | null {
  const doc = new DOMParser().parseFromString(xml, "application/xml")
  if (doc.getElementsByTagName("parsererror").length) return null

  const paragraphs = Array.from(doc.getElementsByTagNameNS(DRAWING_NS, "p"))
    .map((paragraph) => ({
      text: cleanText(
        Array.from(paragraph.getElementsByTagNameNS(DRAWING_NS, "t"))
          .map((run) => run.textContent ?? "")
          .join(""),
      ),
      isTitle: isTitleParagraph(paragraph),
    }))
    .filter((entry) => entry.text.length > 0)

  if (!paragraphs.length) return null

  const titleEntry = paragraphs.find((entry) => entry.isTitle) ?? paragraphs[0]
  const title = titleEntry.text.slice(0, MAX_TITLE_LENGTH)
  const bullets = paragraphs
    .filter((entry) => entry !== titleEntry)
    .map((entry) => entry.text.replace(/^[•▪◦●\-–*]\s*/, ""))
    .filter(Boolean)
    .slice(0, MAX_BULLETS)
    .map((text) => text.slice(0, MAX_BULLET_LENGTH))

  return { title, bullets }
}

export async function parsePptxFile(file: File): Promise<ImportedSlide[]> {
  if (isLegacyPptFile(file)) {
    throw new Error("Legacy .ppt files can't be read. Save the deck as .pptx and upload it again.")
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error("That file isn't a valid .pptx presentation. It may be damaged or renamed.")
  }

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(bytes)
  } catch {
    throw new Error("That .pptx file could not be opened. It may be damaged.")
  }

  if (!zip.file("ppt/presentation.xml")) {
    throw new Error("That file isn't a PowerPoint presentation, so there are no slides to import.")
  }

  const paths = await orderedSlidePaths(zip)
  const slides: ImportedSlide[] = []
  for (const path of paths.slice(0, MAX_SLIDES)) {
    const xml = await zip.file(path)?.async("string")
    if (!xml) continue
    slides.push(parseSlideXml(xml) ?? { title: `Slide ${slides.length + 1}`, bullets: [] })
  }

  if (!slides.length) throw new Error("No slides were found in that presentation.")
  return slides
}
