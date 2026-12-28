import JSZip from "jszip"

export type SlideBackground = { color?: string; image?: string; tone?: "light" | "dark" }
export type ImportedSlide = { title: string; bullets: string[]; background?: SlideBackground }

const SLIDE_PATH_PATTERN = /^ppt\/slides\/slide(\d+)\.xml$/
const MAX_SLIDES = 200
const MAX_TITLE_LENGTH = 240
const MAX_BULLET_LENGTH = 400
const MAX_BULLETS = 12
const MAX_BACKGROUND_BYTES = 5 * 1024 * 1024

const DRAWING_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
const PRESENTATION_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
const RELATIONSHIP_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const SLIDE_REL_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"

const BACKGROUND_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  webp: "image/webp",
}

const PRESET_COLORS: Record<string, string> = {
  white: "FFFFFF",
  black: "000000",
  red: "FF0000",
  green: "008000",
  blue: "0000FF",
  yellow: "FFFF00",
  gray: "808080",
}

const SCHEME_ALIASES: Record<string, string> = { bg1: "lt1", bg2: "lt2", tx1: "dk1", tx2: "dk2" }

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

type Relationship = { type: string; target: string }
type RelsCache = Map<string, Promise<Map<string, Relationship>>>

function relsPathFor(partPath: string) {
  const slash = partPath.lastIndexOf("/")
  return `${partPath.slice(0, slash)}/_rels/${partPath.slice(slash + 1)}.rels`
}

function resolvePart(partPath: string, target: string) {
  if (target.startsWith("/")) return target.replace(/^\/+/, "")
  const base = partPath.split("/")
  base.pop()
  for (const segment of target.split("/")) {
    if (segment === "..") base.pop()
    else if (segment !== "." && segment !== "") base.push(segment)
  }
  return base.join("/")
}

function readRels(zip: JSZip, partPath: string, cache: RelsCache): Promise<Map<string, Relationship>> {
  const existing = cache.get(partPath)
  if (existing) return existing
  const loaded = (async () => {
    const rels = new Map<string, Relationship>()
    try {
      const xml = await zip.file(relsPathFor(partPath))?.async("string")
      if (!xml) return rels
      const doc = new DOMParser().parseFromString(xml, "application/xml")
      for (const node of Array.from(doc.getElementsByTagNameNS("*", "Relationship"))) {
        const id = node.getAttribute("Id")
        const target = node.getAttribute("Target")
        const type = node.getAttribute("Type") ?? ""
        if (id && target) rels.set(id, { type, target })
      }
    } catch {
      // A missing or malformed rels file just means this part has no links.
    }
    return rels
  })()
  cache.set(partPath, loaded)
  return loaded
}

async function readThemeColors(zip: JSZip): Promise<Record<string, string>> {
  const colors: Record<string, string> = {}
  try {
    const themePath =
      Object.keys(zip.files).find((name) => /^ppt\/theme\/theme\d+\.xml$/.test(name)) ?? "ppt/theme/theme1.xml"
    const xml = await zip.file(themePath)?.async("string")
    if (!xml) return colors
    const doc = new DOMParser().parseFromString(xml, "application/xml")
    const scheme = doc.getElementsByTagNameNS(DRAWING_NS, "clrScheme")[0]
    if (!scheme) return colors
    for (const node of Array.from(scheme.children)) {
      const name = node.localName
      if (!name) continue
      const srgb = node.getElementsByTagNameNS(DRAWING_NS, "srgbClr")[0]
      const sys = node.getElementsByTagNameNS(DRAWING_NS, "sysClr")[0]
      const hex = srgb?.getAttribute("val") ?? sys?.getAttribute("lastClr")
      if (hex && /^[0-9a-fA-F]{6}$/.test(hex)) colors[name] = hex.toUpperCase()
    }
  } catch {
    // Without a theme, only explicit srgb colors can be resolved.
  }
  return colors
}

function schemeToHex(name: string | null | undefined, theme: Record<string, string>) {
  if (!name) return undefined
  return theme[SCHEME_ALIASES[name] ?? name]
}

function colorFromFill(element: Element, theme: Record<string, string>): string | undefined {
  const srgb = element.getElementsByTagNameNS(DRAWING_NS, "srgbClr")[0]
  if (srgb) {
    const val = srgb.getAttribute("val")
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) return val.toUpperCase()
  }
  const scheme = element.getElementsByTagNameNS(DRAWING_NS, "schemeClr")[0]
  if (scheme) {
    const hex = schemeToHex(scheme.getAttribute("val"), theme)
    if (hex) return hex
  }
  const sys = element.getElementsByTagNameNS(DRAWING_NS, "sysClr")[0]
  if (sys) {
    const val = sys.getAttribute("lastClr")
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) return val.toUpperCase()
  }
  const preset = element.getElementsByTagNameNS(DRAWING_NS, "prstClr")[0]
  if (preset) {
    const mapped = PRESET_COLORS[(preset.getAttribute("val") ?? "").toLowerCase()]
    if (mapped) return mapped
  }
  return undefined
}

function colorTone(hex: string): "light" | "dark" {
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return luminance > 0.55 ? "light" : "dark"
}

function imageTone(dataUrl: string): Promise<"light" | "dark" | undefined> {
  if (typeof document === "undefined") return Promise.resolve(undefined)
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas")
        canvas.width = 1
        canvas.height = 1
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          resolve(undefined)
          return
        }
        ctx.drawImage(img, 0, 0, 1, 1)
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
        resolve((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55 ? "light" : "dark")
      } catch {
        resolve(undefined)
      }
    }
    img.onerror = () => resolve(undefined)
    img.src = dataUrl
  })
}

async function mediaDataUrl(zip: JSZip, path: string): Promise<string | undefined> {
  const file = zip.file(path)
  if (!file) return undefined
  const ext = path.split(".").pop()?.toLowerCase() ?? ""
  const mime = BACKGROUND_MIME[ext]
  if (!mime) return undefined
  const bytes = await file.async("uint8array")
  if (!bytes.length || bytes.length > MAX_BACKGROUND_BYTES) return undefined
  return `data:${mime};base64,${await file.async("base64")}`
}

async function readBackgroundElement(
  zip: JSZip,
  partPath: string,
  bg: Element,
  theme: Record<string, string>,
  relsCache: RelsCache,
): Promise<SlideBackground | undefined> {
  const bgPr = bg.getElementsByTagNameNS(PRESENTATION_NS, "bgPr")[0]
  if (bgPr) {
    const blipFill = bgPr.getElementsByTagNameNS(DRAWING_NS, "blipFill")[0]
    if (blipFill) {
      const blip = blipFill.getElementsByTagNameNS(DRAWING_NS, "blip")[0]
      const embed = blip?.getAttributeNS(RELATIONSHIP_NS, "embed") ?? blip?.getAttribute("r:embed")
      if (embed) {
        const rels = await readRels(zip, partPath, relsCache)
        const rel = rels.get(embed)
        if (rel) {
          const image = await mediaDataUrl(zip, resolvePart(partPath, rel.target))
          if (image) return { image, tone: await imageTone(image) }
        }
      }
    }
    const solidFill = bgPr.getElementsByTagNameNS(DRAWING_NS, "solidFill")[0]
    if (solidFill) {
      const color = colorFromFill(solidFill, theme)
      if (color) return { color, tone: colorTone(color) }
    }
    const gradFill = bgPr.getElementsByTagNameNS(DRAWING_NS, "gradFill")[0]
    if (gradFill) {
      const stop = gradFill.getElementsByTagNameNS(DRAWING_NS, "gs")[0]
      const color = stop ? colorFromFill(stop, theme) : undefined
      if (color) return { color, tone: colorTone(color) }
    }
  }
  const bgRef = bg.getElementsByTagNameNS(PRESENTATION_NS, "bgRef")[0]
  if (bgRef) {
    const color = colorFromFill(bgRef, theme)
    if (color) return { color, tone: colorTone(color) }
    return { color: "FFFFFF", tone: "light" }
  }
  return undefined
}

async function backgroundOf(
  zip: JSZip,
  partPath: string,
  theme: Record<string, string>,
  relsCache: RelsCache,
  seen = new Set<string>(),
): Promise<SlideBackground | undefined> {
  if (seen.has(partPath)) return undefined
  seen.add(partPath)
  try {
    const xml = await zip.file(partPath)?.async("string")
    if (!xml) return undefined
    const doc = new DOMParser().parseFromString(xml, "application/xml")
    if (doc.getElementsByTagName("parsererror").length) return undefined
    const bg = doc.getElementsByTagNameNS(PRESENTATION_NS, "bg")[0]
    if (bg) {
      const explicit = await readBackgroundElement(zip, partPath, bg, theme, relsCache)
      if (explicit) return explicit
    }
    // No background on this part: PowerPoint inherits it from the slide layout, then the master.
    const rels = await readRels(zip, partPath, relsCache)
    for (const rel of rels.values()) {
      if (rel.type.endsWith("/slideLayout") || rel.type.endsWith("/slideMaster")) {
        const inherited = await backgroundOf(zip, resolvePart(partPath, rel.target), theme, relsCache, seen)
        if (inherited) return inherited
      }
    }
  } catch {
    // A broken part should not stop the rest of the deck from importing.
  }
  return undefined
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
  const theme = await readThemeColors(zip)
  const relsCache: RelsCache = new Map()
  const slides: ImportedSlide[] = []
  for (const path of paths.slice(0, MAX_SLIDES)) {
    const xml = await zip.file(path)?.async("string")
    if (!xml) continue
    const parsed = parseSlideXml(xml) ?? { title: `Slide ${slides.length + 1}`, bullets: [] }
    const background = await backgroundOf(zip, path, theme, relsCache)
    slides.push(background ? { ...parsed, background } : parsed)
  }

  if (!slides.length) throw new Error("No slides were found in that presentation.")
  return slides
}
