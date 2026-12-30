import JSZip from "jszip"

export type NormalizedBox = { x: number; y: number; w: number; h: number }
export type SlideLayout = {
  titleAlign?: "left" | "center" | "right"
  textBox?: NormalizedBox
  footer?: string
}
export type SlidePictureShape = "rect" | "ellipse" | "arch" | "roundRect"
export type SlidePicture = {
  image: string
  x: number
  y: number
  w: number
  h: number
  shape: SlidePictureShape
}
export type SlideBackground = {
  color?: string
  image?: string
  tone?: "light" | "dark"
  pictures?: SlidePicture[]
  aspectRatio?: number
}
export type ImportedSlide = {
  title: string
  bullets: string[]
  background?: SlideBackground
  layout?: SlideLayout
}

const SLIDE_PATH_PATTERN = /^ppt\/slides\/slide(\d+)\.xml$/
const MAX_SLIDES = 200
const MAX_TITLE_LENGTH = 240
const MAX_BULLET_LENGTH = 400
const MAX_BULLETS = 12
const MAX_BACKGROUND_BYTES = 5 * 1024 * 1024
const MAX_PICTURE_LAYERS = 6
const DEFAULT_SLIDE_SIZE = { cx: 12192000, cy: 6858000 }

const PICTURE_SHAPES: Record<string, SlidePictureShape> = {
  arch: "arch",
  ellipse: "ellipse",
  roundRect: "roundRect",
  round1Rect: "roundRect",
  round2SameRect: "roundRect",
  round2DiagRect: "roundRect",
  snipRoundRect: "roundRect",
}

const IGNORED_PLACEHOLDER_TYPES = new Set(["ftr", "dt", "sldNum", "hdr"])

function boxOverlapArea(a: NormalizedBox, b: NormalizedBox) {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w)
  const y2 = Math.min(a.y + a.h, b.y + b.h)
  if (x2 <= x1 || y2 <= y1) return 0
  return (x2 - x1) * (y2 - y1)
}

function clampBox(box: NormalizedBox): NormalizedBox {
  const x = Math.max(0.05, Math.min(0.82, box.x))
  const y = Math.max(0.06, Math.min(0.75, box.y))
  const w = Math.max(0.24, Math.min(0.95 - x, box.w))
  const h = Math.max(0.22, Math.min(0.92 - y, box.h))
  return { x, y, w, h }
}

export type ResolvedContentArea = NormalizedBox & {
  needsScrim: boolean
  align: "left" | "center" | "right"
}

/**
 * Computes a clean, legible content region for slide title & bullets so imported text
 * never collides unreadably with foreground side artwork (while keeping full-bleed
 * backgrounds spacious and centered).
 */
export function resolveSlideContentArea(
  background?: SlideBackground,
  layout?: SlideLayout,
): ResolvedContentArea {
  const defaultBox: NormalizedBox = { x: 0.08, y: 0.12, w: 0.84, h: 0.76 }
  const align = layout?.titleAlign ?? "left"
  const pictures = background?.pictures ?? []
  const foregroundPics = pictures.filter((pic) => pic.w * pic.h < 0.72 && pic.w < 0.86 && pic.h < 0.92)

  // If the PPTX gave us an explicit text bounding box, use it when it isn't colliding heavily with artwork.
  const baseBox = layout?.textBox ? clampBox(layout.textBox) : defaultBox
  const hasSignificantOverlap = (box: NormalizedBox) => {
    const boxArea = Math.max(0.01, box.w * box.h)
    return foregroundPics.some((pic) => boxOverlapArea(box, pic) / boxArea > 0.18)
  }

  if (layout?.textBox && !hasSignificantOverlap(baseBox)) {
    const overFullBleed = Boolean(background?.image) || pictures.some((pic) => pic.w * pic.h >= 0.72)
    return { ...baseBox, align, needsScrim: overFullBleed }
  }

  // Fallback when there are foreground side pictures that overlap default text placement.
  if (foregroundPics.length > 0 && hasSignificantOverlap(defaultBox)) {
    const primary = foregroundPics.reduce((largest, pic) => (pic.w * pic.h > largest.w * largest.h ? pic : largest))
    const picCenterX = primary.x + primary.w / 2
    const picRight = primary.x + primary.w
    const picLeft = primary.x

    if (picCenterX <= 0.5 && 0.94 - (picRight + 0.05) >= 0.34) {
      const x = Math.min(0.62, picRight + 0.05)
      return { x, y: 0.13, w: 0.94 - x, h: 0.74, align: "left", needsScrim: false }
    }
    if (picCenterX > 0.5 && picLeft - 0.11 >= 0.34) {
      return { x: 0.07, y: 0.13, w: Math.min(0.58, picLeft - 0.11), h: 0.74, align: "left", needsScrim: false }
    }
    return { ...defaultBox, align, needsScrim: true }
  }

  const overFullBleed = Boolean(background?.image) || pictures.some((pic) => pic.w * pic.h >= 0.72)
  return { ...defaultBox, align, needsScrim: overFullBleed }
}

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

type ParagraphRole = "title" | "body" | "footer" | "ignore"

function enclosingShape(paragraph: Element): Element | null {
  let node: Element | null = paragraph.parentElement
  while (node) {
    if (node.localName === "sp") return node
    node = node.parentElement
  }
  return null
}

function paragraphRole(paragraph: Element): ParagraphRole {
  const shape = enclosingShape(paragraph)
  if (!shape) return "body"
  const placeholder = shape.getElementsByTagNameNS(PRESENTATION_NS, "ph")[0]
  const type = placeholder?.getAttribute("type") ?? ""
  if (type === "title" || type === "ctrTitle") return "title"
  if (type === "ftr") return "footer"
  if (IGNORED_PLACEHOLDER_TYPES.has(type)) return "ignore"
  return "body"
}

function paragraphAlign(paragraph: Element): "left" | "center" | "right" | undefined {
  const pPr = paragraph.getElementsByTagNameNS(DRAWING_NS, "pPr")[0]
  const algn = pPr?.getAttribute("algn")
  if (algn === "ctr") return "center"
  if (algn === "r") return "right"
  if (algn === "l") return "left"
  return undefined
}

function parseSlideXml(xml: string, slideSize: SlideSize): ImportedSlide | null {
  const doc = new DOMParser().parseFromString(xml, "application/xml")
  if (doc.getElementsByTagName("parsererror").length) return null

  const tree = doc.getElementsByTagNameNS(PRESENTATION_NS, "spTree")[0]
  const paragraphs = Array.from(doc.getElementsByTagNameNS(DRAWING_NS, "p"))
    .map((paragraph) => {
      const shape = enclosingShape(paragraph)
      const box = shape && tree ? absoluteBox(shape, tree) : null
      return {
        text: cleanText(
          Array.from(paragraph.getElementsByTagNameNS(DRAWING_NS, "t"))
            .map((run) => run.textContent ?? "")
            .join(""),
        ),
        role: paragraphRole(paragraph),
        align: paragraphAlign(paragraph),
        box,
      }
    })
    .filter((entry) => entry.text.length > 0 && entry.role !== "ignore")

  if (!paragraphs.length) return null

  const footerEntry = paragraphs.find((entry) => entry.role === "footer")
  const contentParagraphs = paragraphs.filter((entry) => entry.role !== "footer")
  if (!contentParagraphs.length) {
    return footerEntry ? { title: "Slide", bullets: [], layout: { footer: footerEntry.text.slice(0, MAX_TITLE_LENGTH) } } : null
  }

  const titleEntry = contentParagraphs.find((entry) => entry.role === "title") ?? contentParagraphs[0]
  const title = titleEntry.text.slice(0, MAX_TITLE_LENGTH)
  const bulletEntries = contentParagraphs.filter((entry) => entry !== titleEntry)
  const bullets = bulletEntries
    .map((entry) => entry.text.replace(/^[•▪◦●\-–*]\s*/, ""))
    .filter(Boolean)
    .slice(0, MAX_BULLETS)
    .map((text) => text.slice(0, MAX_BULLET_LENGTH))

  const boxes = [titleEntry, ...bulletEntries]
    .map((entry) => entry.box)
    .filter((box): box is Box => Boolean(box && box.cx > 0 && box.cy > 0))
  let textBox: NormalizedBox | undefined
  if (boxes.length) {
    const minX = Math.min(...boxes.map((b) => b.x))
    const minY = Math.min(...boxes.map((b) => b.y))
    const maxX = Math.max(...boxes.map((b) => b.x + b.cx))
    const maxY = Math.max(...boxes.map((b) => b.y + b.cy))
    const x = minX / slideSize.cx
    const y = minY / slideSize.cy
    const w = (maxX - minX) / slideSize.cx
    const h = (maxY - minY) / slideSize.cy
    if (Number.isFinite(x) && Number.isFinite(y) && w > 0.12 && h > 0.08 && x < 0.92 && y < 0.9) {
      textBox = {
        x: Math.max(0.04, x),
        y: Math.max(0.05, y),
        w: Math.min(0.92, w),
        h: Math.min(0.88, h),
      }
    }
  }

  const layout: SlideLayout = {}
  if (titleEntry.align) layout.titleAlign = titleEntry.align
  if (textBox) layout.textBox = textBox
  if (footerEntry) layout.footer = footerEntry.text.slice(0, MAX_TITLE_LENGTH)

  return Object.keys(layout).length ? { title, bullets, layout } : { title, bullets }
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
        const size = 16
        const canvas = document.createElement("canvas")
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          resolve(undefined)
          return
        }
        ctx.drawImage(img, 0, 0, size, size)
        const { data } = ctx.getImageData(0, 0, size, size)
        let luminanceSum = 0
        let count = 0
        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3] / 255
          if (alpha < 0.2) continue
          luminanceSum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
          count += 1
        }
        if (!count) {
          resolve(undefined)
          return
        }
        resolve(luminanceSum / count > 0.55 ? "light" : "dark")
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

type SlideSize = { cx: number; cy: number }
type Box = { x: number; y: number; cx: number; cy: number }

type PictureCandidate = {
  mediaPath: string
  box?: Box
  shape: SlidePictureShape
  placeholder?: string
}

async function readSlideSize(zip: JSZip): Promise<SlideSize> {
  try {
    const xml = await zip.file("ppt/presentation.xml")?.async("string")
    if (!xml) return DEFAULT_SLIDE_SIZE
    const doc = new DOMParser().parseFromString(xml, "application/xml")
    const size = doc.getElementsByTagNameNS(PRESENTATION_NS, "sldSz")[0]
    const cx = Number(size?.getAttribute("cx"))
    const cy = Number(size?.getAttribute("cy"))
    if (Number.isFinite(cx) && Number.isFinite(cy) && cx > 0 && cy > 0) return { cx, cy }
  } catch {
    // Fall back to the standard 16:9 size when presentation.xml can't be read.
  }
  return DEFAULT_SLIDE_SIZE
}

function boxOf(element: Element): Box | null {
  // Groups keep their transform in grpSpPr; prefer it so a nested picture's spPr isn't picked up.
  const props =
    element.getElementsByTagNameNS(PRESENTATION_NS, "grpSpPr")[0] ??
    element.getElementsByTagNameNS(PRESENTATION_NS, "spPr")[0]
  const xfrm = props?.getElementsByTagNameNS(DRAWING_NS, "xfrm")[0]
  if (!xfrm) return null
  const off = xfrm.getElementsByTagNameNS(DRAWING_NS, "off")[0]
  const ext = xfrm.getElementsByTagNameNS(DRAWING_NS, "ext")[0]
  const box = {
    x: Number(off?.getAttribute("x")),
    y: Number(off?.getAttribute("y")),
    cx: Number(ext?.getAttribute("cx")),
    cy: Number(ext?.getAttribute("cy")),
  }
  return Object.values(box).every((value) => Number.isFinite(value)) ? box : null
}

function absoluteBox(element: Element, tree: Element): Box | null {
  let box = boxOf(element)
  if (!box) return null
  let parent = element.parentElement
  while (parent && parent !== tree) {
    if (parent.localName === "grpSp") {
      const group = boxOf(parent)
      const xfrm = parent
        .getElementsByTagNameNS(PRESENTATION_NS, "grpSpPr")[0]
        ?.getElementsByTagNameNS(DRAWING_NS, "xfrm")[0]
      const chOff = xfrm?.getElementsByTagNameNS(DRAWING_NS, "chOff")[0]
      const chExt = xfrm?.getElementsByTagNameNS(DRAWING_NS, "chExt")[0]
      const chX = Number(chOff?.getAttribute("x"))
      const chY = Number(chOff?.getAttribute("y"))
      const chCx = Number(chExt?.getAttribute("cx"))
      const chCy = Number(chExt?.getAttribute("cy"))
      if (!group || ![chX, chY, chCx, chCy].every(Number.isFinite) || chCx <= 0 || chCy <= 0) return null
      const scaleX = group.cx / chCx
      const scaleY = group.cy / chCy
      box = {
        x: group.x + (box.x - chX) * scaleX,
        y: group.y + (box.y - chY) * scaleY,
        cx: box.cx * scaleX,
        cy: box.cy * scaleY,
      }
    }
    parent = parent.parentElement
  }
  return box
}

function placeholderKey(element: Element) {
  const ph = element.getElementsByTagNameNS(PRESENTATION_NS, "ph")[0]
  if (!ph) return undefined
  const idx = ph.getAttribute("idx")
  return idx ? `idx:${idx}` : `type:${ph.getAttribute("type") ?? "obj"}`
}

async function pictureCandidates(zip: JSZip, partPath: string, relsCache: RelsCache): Promise<PictureCandidate[]> {
  try {
    const xml = await zip.file(partPath)?.async("string")
    if (!xml) return []
    const doc = new DOMParser().parseFromString(xml, "application/xml")
    if (doc.getElementsByTagName("parsererror").length) return []
    const tree = doc.getElementsByTagNameNS(PRESENTATION_NS, "spTree")[0]
    if (!tree) return []
    const rels = await readRels(zip, partPath, relsCache)
    const candidates: PictureCandidate[] = []
    for (const element of Array.from(tree.getElementsByTagName("*"))) {
      if (element.localName !== "pic" && element.localName !== "sp") continue
      const props = element.getElementsByTagNameNS(PRESENTATION_NS, "spPr")[0]
      const blipFill =
        element.localName === "pic"
          ? element.getElementsByTagNameNS(PRESENTATION_NS, "blipFill")[0]
          : props?.getElementsByTagNameNS(DRAWING_NS, "blipFill")[0]
      const blip = blipFill?.getElementsByTagNameNS(DRAWING_NS, "blip")[0]
      const embed = blip?.getAttributeNS(RELATIONSHIP_NS, "embed") ?? blip?.getAttribute("r:embed")
      const rel = embed ? rels.get(embed) : undefined
      if (!rel) continue
      const preset = props?.getElementsByTagNameNS(DRAWING_NS, "prstGeom")[0]?.getAttribute("prst") ?? ""
      candidates.push({
        mediaPath: resolvePart(partPath, rel.target),
        box: absoluteBox(element, tree) ?? undefined,
        shape: PICTURE_SHAPES[preset] ?? "rect",
        placeholder: placeholderKey(element),
      })
    }
    return candidates
  } catch {
    // Pictures are decoration; a malformed part shouldn't stop the import.
    return []
  }
}

async function partPathByRelType(zip: JSZip, partPath: string, typeSuffix: string, relsCache: RelsCache) {
  const rels = await readRels(zip, partPath, relsCache)
  for (const rel of rels.values()) {
    if (!rel.type.endsWith(typeSuffix)) continue
    const path = resolvePart(partPath, rel.target)
    if (zip.file(path)) return path
  }
  return undefined
}

async function pictureLayersOf(
  zip: JSZip,
  slidePath: string,
  slideSize: SlideSize,
  relsCache: RelsCache,
): Promise<SlidePicture[] | undefined> {
  const [slideCandidates, layoutPath] = await Promise.all([
    pictureCandidates(zip, slidePath, relsCache),
    partPathByRelType(zip, slidePath, "/slideLayout", relsCache),
  ])
  const layoutCandidates = layoutPath ? await pictureCandidates(zip, layoutPath, relsCache) : []
  const masterPath = layoutPath
    ? await partPathByRelType(zip, layoutPath, "/slideMaster", relsCache)
    : undefined
  // Master placeholders are prompts, so only real artwork (logos, branding) carries over.
  const masterPictures = masterPath
    ? (await pictureCandidates(zip, masterPath, relsCache)).filter((candidate) => !candidate.placeholder)
    : []

  const layoutByPlaceholder = new Map<string, PictureCandidate>()
  for (const candidate of layoutCandidates) {
    if (candidate.box && candidate.placeholder && !layoutByPlaceholder.has(candidate.placeholder)) {
      layoutByPlaceholder.set(candidate.placeholder, candidate)
    }
  }

  // Layout artwork sits underneath the slide, and a slide placeholder replaces the matching layout one.
  const slidePlaceholders = new Set<string>()
  const resolvedSlide: PictureCandidate[] = []
  for (const candidate of slideCandidates) {
    if (candidate.placeholder) slidePlaceholders.add(candidate.placeholder)
    if (candidate.box) {
      resolvedSlide.push(candidate)
      continue
    }
    const inherited = candidate.placeholder ? layoutByPlaceholder.get(candidate.placeholder) : undefined
    if (inherited?.box) {
      resolvedSlide.push({
        ...candidate,
        box: inherited.box,
        shape: candidate.shape === "rect" ? inherited.shape : candidate.shape,
      })
    }
  }
  const underlay = layoutCandidates.filter(
    (candidate) => candidate.box && !(candidate.placeholder && slidePlaceholders.has(candidate.placeholder)),
  )

  const layers: SlidePicture[] = []
  const seen = new Set<string>()
  for (const candidate of [...masterPictures, ...underlay, ...resolvedSlide]) {
    if (layers.length >= MAX_PICTURE_LAYERS) break
    const box = candidate.box
    if (!box || seen.has(candidate.mediaPath)) continue
    const x = box.x / slideSize.cx
    const y = box.y / slideSize.cy
    const w = box.cx / slideSize.cx
    const h = box.cy / slideSize.cy
    if (w < 0.02 || h < 0.02) continue
    if (x > 0.98 || y > 0.98 || x + w < 0.02 || y + h < 0.02) continue
    const image = await mediaDataUrl(zip, candidate.mediaPath)
    if (!image) continue
    seen.add(candidate.mediaPath)
    layers.push({ image, x, y, w, h, shape: candidate.shape })
  }
  return layers.length ? layers : undefined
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
  const slideSize = await readSlideSize(zip)
  const relsCache: RelsCache = new Map()
  const slides: ImportedSlide[] = []
  for (const path of paths.slice(0, MAX_SLIDES)) {
    const xml = await zip.file(path)?.async("string")
    if (!xml) continue
    const parsed = parseSlideXml(xml, slideSize) ?? { title: `Slide ${slides.length + 1}`, bullets: [] }
    const [base, pictures] = await Promise.all([
      backgroundOf(zip, path, theme, relsCache),
      pictureLayersOf(zip, path, slideSize, relsCache),
    ])
    const aspectRatio = slideSize.cx / slideSize.cy
    if (!base && !pictures) {
      slides.push(parsed)
      continue
    }
    const background: SlideBackground = { ...base, aspectRatio }
    if (pictures) background.pictures = pictures
    if (!background.tone && pictures) {
      const fullBleed = pictures.find((pic) => pic.w * pic.h >= 0.65)
      if (fullBleed) background.tone = await imageTone(fullBleed.image)
      else background.tone = "light"
    }
    slides.push({ ...parsed, background })
  }

  if (!slides.length) throw new Error("No slides were found in that presentation.")
  return slides
}
