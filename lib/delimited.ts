export function parseDelimited(text: string, delimiter?: string): string[][] {
  const source = text.replace(/^\uFEFF/, "")
  const firstLine = source.split(/\r?\n/, 1)[0] ?? ""
  const separator = delimiter ?? (firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",")

  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let inQuotes = false

  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index++
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') {
      inQuotes = true
      continue
    }
    if (char === separator) {
      row.push(field)
      field = ""
      continue
    }
    if (char === "\n") {
      row.push(field)
      rows.push(row)
      row = []
      field = ""
      continue
    }
    if (char === "\r") continue
    field += char
  }

  if (field.length || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""))
}

export function columnName(index: number) {
  let name = ""
  let value = index
  while (value > 0) {
    const remainder = (value - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    value = Math.floor((value - 1) / 26)
  }
  return name
}

export function rowsToCells(rows: string[][], maxRows = 500, maxCols = 52): Record<string, string> {
  const cells: Record<string, string> = {}
  rows.slice(0, maxRows).forEach((row, rowIndex) => {
    row.slice(0, maxCols).forEach((value, colIndex) => {
      if (value !== "") cells[`${columnName(colIndex + 1)}${rowIndex + 1}`] = value
    })
  })
  return cells
}
