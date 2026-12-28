import JSZip from "jszip"

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

const MAX_ROWS = 500
const MAX_COLS = 52
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

export function isXlsxFile(file: File) {
  return /\.xlsx$/i.test(file.name) || file.type === XLSX_MIME
}

function escapeXml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function columnIndex(letters: string) {
  let index = 0
  for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64)
  return index
}

function columnLetters(index: number) {
  let name = ""
  let n = index
  while (n > 0) {
    const remainder = (n - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    n = Math.floor((n - 1) / 26)
  }
  return name
}

const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/

/** Builds a real Excel workbook (.xlsx) with live formulas and cached results. */
export async function buildXlsxBlob(
  cells: Record<string, string>,
  resolve: (ref: string) => string = () => "",
): Promise<Blob> {
  const sharedStrings: string[] = []
  const sharedIndex = new Map<string, number>()
  const intern = (text: string) => {
    const existing = sharedIndex.get(text)
    if (existing !== undefined) return existing
    const index = sharedStrings.length
    sharedStrings.push(text)
    sharedIndex.set(text, index)
    return index
  }

  const rows = new Map<number, Array<{ col: number; xml: string }>>()
  let maxRow = 0
  let maxCol = 0

  for (const [ref, raw] of Object.entries(cells)) {
    const match = /^([A-Z]+)(\d+)$/.exec(ref)
    if (!match) continue
    const row = Number(match[2])
    const col = columnIndex(match[1])
    if (row < 1 || row > MAX_ROWS || col < 1) continue
    const value = raw ?? ""
    if (value === "") continue

    let cellXml: string
    if (value.startsWith("=")) {
      const formula = value.slice(1).trim()
      const computed = resolve(ref)
      const numeric = computed !== "" && Number.isFinite(Number(computed))
      cellXml = numeric
        ? `<c r="${ref}"><f>${escapeXml(formula)}</f><v>${computed}</v></c>`
        : `<c r="${ref}" t="str"><f>${escapeXml(formula)}</f><v>${escapeXml(computed)}</v></c>`
    } else if (NUMBER_PATTERN.test(value)) {
      cellXml = `<c r="${ref}"><v>${value}</v></c>`
    } else {
      cellXml = `<c r="${ref}" t="s"><v>${intern(value)}</v></c>`
    }

    maxRow = Math.max(maxRow, row)
    maxCol = Math.max(maxCol, col)
    const rowCells = rows.get(row) ?? []
    rowCells.push({ col, xml: cellXml })
    rows.set(row, rowCells)
  }

  const sheetRows = Array.from(rows.keys())
    .sort((a, b) => a - b)
    .map((row) => {
      const content = (rows.get(row) ?? [])
        .sort((a, b) => a.col - b.col)
        .map((cell) => cell.xml)
        .join("")
      return `<row r="${row}">${content}</row>`
    })
    .join("")

  const dimension = maxRow && maxCol ? `<dimension ref="A1:${columnLetters(maxCol)}${maxRow}"/>` : ""

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${dimension}<sheetData>${sheetRows}</sheetData></worksheet>`

  const sharedXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">${sharedStrings
    .map((text) => `<si><t xml:space="preserve">${escapeXml(text)}</t></si>`)
    .join("")}</sst>`

  const zip = new JSZip()
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
  )
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  )
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL_NS}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  )
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  )
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  )
  zip.file("xl/sharedStrings.xml", sharedXml)
  zip.file("xl/worksheets/sheet1.xml", sheetXml)

  return zip.generateAsync({ type: "blob", mimeType: XLSX_MIME })
}

function sheetTargetPath(workbookDoc: Document, relsDoc: Document | null) {
  const sheetEl = Array.from(workbookDoc.getElementsByTagNameNS("*", "sheet"))[0]
  const relId = sheetEl?.getAttributeNS(REL_NS, "id") ?? sheetEl?.getAttribute("r:id")
  if (!relId || !relsDoc) return null
  const rel = Array.from(relsDoc.getElementsByTagNameNS("*", "Relationship")).find(
    (node) => node.getAttribute("Id") === relId,
  )
  const target = rel?.getAttribute("Target")
  if (!target) return null
  const cleaned = target.replace(/^\/+/, "")
  return cleaned.startsWith("xl/") ? cleaned : `xl/${cleaned.replace(/^\.\//, "")}`
}

/** Reads the first worksheet of an .xlsx workbook into the grid's cell map. */
export async function parseXlsxFile(file: File): Promise<Record<string, string>> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error("That file isn't a valid .xlsx workbook. It may be damaged or renamed.")
  }

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(bytes)
  } catch {
    throw new Error("That .xlsx file could not be opened. It may be damaged.")
  }

  if (!zip.file("xl/workbook.xml")) {
    throw new Error("That file isn't an Excel .xlsx workbook, so there are no cells to import.")
  }

  const parser = new DOMParser()
  let sheetPath = "xl/worksheets/sheet1.xml"
  try {
    const workbookXml = await zip.file("xl/workbook.xml")?.async("string")
    const relsXml = await zip.file("xl/_rels/workbook.xml.rels")?.async("string")
    if (workbookXml) {
      const workbookDoc = parser.parseFromString(workbookXml, "application/xml")
      const relsDoc = relsXml ? parser.parseFromString(relsXml, "application/xml") : null
      const target = sheetTargetPath(workbookDoc, relsDoc)
      if (target && zip.file(target)) sheetPath = target
    }
  } catch {
    // Fall back to the standard first-sheet path.
  }

  const sheetFile = zip.file(sheetPath) ?? zip.file("xl/worksheets/sheet1.xml")
  if (!sheetFile) throw new Error("That workbook has no worksheets to import.")

  const sharedStrings: string[] = []
  const sstFile = zip.file("xl/sharedStrings.xml")
  if (sstFile) {
    const sstDoc = parser.parseFromString(await sstFile.async("string"), "application/xml")
    for (const item of Array.from(sstDoc.getElementsByTagNameNS("*", "si"))) {
      const text = Array.from(item.getElementsByTagNameNS("*", "t"))
        .filter((node) => {
          let parent: Element | null = node.parentElement
          while (parent && parent !== item) {
            if (parent.localName === "rPh") return false
            parent = parent.parentElement
          }
          return true
        })
        .map((node) => node.textContent ?? "")
        .join("")
      sharedStrings.push(text)
    }
  }

  const sheetDoc = parser.parseFromString(await sheetFile.async("string"), "application/xml")
  if (sheetDoc.getElementsByTagName("parsererror").length) {
    throw new Error("That .xlsx sheet could not be read.")
  }

  const cells: Record<string, string> = {}
  for (const row of Array.from(sheetDoc.getElementsByTagNameNS("*", "row"))) {
    const rowNumber = Number(row.getAttribute("r") ?? 0)
    let nextCol = 0
    for (const cell of Array.from(row.getElementsByTagNameNS("*", "c"))) {
      nextCol += 1
      const refAttr = cell.getAttribute("r") ?? ""
      const match = /^([A-Z]+)(\d+)$/.exec(refAttr)
      const col = match ? columnIndex(match[1]) : nextCol
      const rowIndex = match ? Number(match[2]) : rowNumber
      if (!rowIndex || rowIndex > MAX_ROWS || col > MAX_COLS) continue
      const ref = match ? refAttr : `${columnLetters(col)}${rowIndex}`

      const type = cell.getAttribute("t") ?? ""
      const formulaEl = Array.from(cell.children).find((child) => child.localName === "f")
      const valueEl = Array.from(cell.children).find((child) => child.localName === "v")
      const formula = formulaEl?.textContent ?? ""

      let value = ""
      if (formula.trim()) {
        value = `=${formula.trim().replace(/^=/, "")}`
      } else if (type === "s") {
        value = sharedStrings[Number(valueEl?.textContent ?? "")] ?? ""
      } else if (type === "inlineStr") {
        const inlineEl = Array.from(cell.children).find((child) => child.localName === "is")
        value = inlineEl
          ? Array.from(inlineEl.getElementsByTagNameNS("*", "t"))
              .map((node) => node.textContent ?? "")
              .join("")
          : ""
      } else if (type === "b") {
        value = valueEl?.textContent === "1" ? "TRUE" : "FALSE"
      } else {
        value = valueEl?.textContent ?? ""
      }

      if (value !== "") cells[ref] = value
    }
  }

  return cells
}
