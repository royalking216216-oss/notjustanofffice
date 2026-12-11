export type SheetCells = Record<string, string>
export type PdfBlock = { id: string; text: string }
export type SlideRecord = { id: string; title: string; bullets: string[] }

// Rooms store one JSON record per line, so a merge only touches the lines that changed.
function parseRecords<T>(content: string, isRecord: (value: unknown) => value is T): T[] {
  return content.split("\n").flatMap((line) => {
    if (!line.trim()) return []
    try {
      const value: unknown = JSON.parse(line)
      return isRecord(value) ? [value] : []
    } catch {
      // A conflicting merge can leave one line malformed; skip it so the rest of the room still opens.
      return []
    }
  })
}

function isSheetRecord(value: unknown): value is { cell: string; value: string } {
  const record = value as { cell?: unknown; value?: unknown } | null
  return typeof record === "object" && record !== null && typeof record.cell === "string" && typeof record.value === "string"
}

function isPdfRecord(value: unknown): value is PdfBlock {
  const record = value as { id?: unknown; text?: unknown } | null
  return typeof record === "object" && record !== null && typeof record.id === "string" && typeof record.text === "string"
}

function isSlideRecord(value: unknown): value is SlideRecord {
  const record = value as { id?: unknown; title?: unknown; bullets?: unknown } | null
  return (
    typeof record === "object" &&
    record !== null &&
    typeof record.id === "string" &&
    typeof record.title === "string" &&
    Array.isArray(record.bullets) &&
    record.bullets.every((bullet) => typeof bullet === "string")
  )
}

export function parseSheetRoom(content: string): SheetCells {
  return Object.fromEntries(parseRecords(content, isSheetRecord).map((record) => [record.cell, record.value]))
}

export function serializeSheetRoom(cells: SheetCells) {
  return Object.keys(cells)
    .sort()
    .filter((cell) => cells[cell] !== "")
    .map((cell) => JSON.stringify({ cell, value: cells[cell] }))
    .join("\n")
}

export function parsePdfRoom(content: string): PdfBlock[] {
  return parseRecords(content, isPdfRecord)
}

export function serializePdfRoom(blocks: PdfBlock[]) {
  return blocks.map((block) => JSON.stringify({ id: block.id, text: block.text })).join("\n")
}

export function parseSlideRoom(content: string): SlideRecord[] {
  return parseRecords(content, isSlideRecord)
}

export function serializeSlideRoom(slides: SlideRecord[]) {
  return slides.map((slide) => JSON.stringify({ id: slide.id, title: slide.title, bullets: slide.bullets })).join("\n")
}

export function createRoomId() {
  return Math.random().toString(36).slice(2, 10)
}

export function createPdfBlockId() {
  return createRoomId()
}
