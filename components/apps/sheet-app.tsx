"use client"

import { useMemo, useRef, useState, type DragEvent } from "react"
import { Download, TableProperties, Upload, Users, X } from "lucide-react"
import { useSuite } from "@/components/suite-context"
import { evalFormula } from "@/lib/formula"
import { downloadBlob, evaluateSheet, sheetToCsv } from "@/lib/export-formats"
import { buildXlsxBlob, isXlsxFile, parseXlsxFile } from "@/lib/xlsx"
import { parseDelimited, rowsToCells } from "@/lib/delimited"
import { cn } from "@/lib/utils"
import { MultiRoomView } from "@/components/apps/multi-room-view"
import { serializeSheetRoom } from "@/lib/room-documents"

const COLS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))
const ROWS = Array.from({ length: 100 }, (_, i) => i + 1)
const SHEET_ROOM_STARTER = serializeSheetRoom({ A1: "Item", B1: "Quantity", C1: "Price" })

export function SheetApp() {
  const { cells, setCell, setCellsBulk, replaceCells } = useSuite()
  const [selected, setSelected] = useState("A1")
  const [editing, setEditing] = useState<string | null>(null)
  const [roomOpen, setRoomOpen] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [importStatus, setImportStatus] = useState<{ tone: "error" | "info"; text: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const importSheetFile = async (file: File) => {
    const xlsx = isXlsxFile(file)
    if (!xlsx && !/\.(csv|tsv|txt)$/i.test(file.name) && !file.type.startsWith("text/")) {
      setImportStatus({ tone: "error", text: "That file isn't a spreadsheet. Upload a .xlsx, .csv or .tsv file." })
      return
    }
    try {
      const imported = xlsx ? await parseXlsxFile(file) : rowsToCells(parseDelimited(await file.text()))
      if (!Object.keys(imported).length) throw new Error("That file has no values to import.")
      // Uploading a file replaces the sheet so the grid shows exactly what was uploaded.
      replaceCells(imported)
      setSelected("A1")
      setEditing(null)
      const rowCount = new Set(Object.keys(imported).map((ref) => ref.replace(/^[A-Z]+/, ""))).size
      setImportStatus({
        tone: "info",
        text: `Imported ${rowCount} row${rowCount === 1 ? "" : "s"} from ${file.name}. It replaced the sheet.`,
      })
    } catch (error) {
      setImportStatus({
        tone: "error",
        text: error instanceof Error ? error.message : "That file couldn't be read as a spreadsheet.",
      })
    }
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return
    event.preventDefault()
    setDragActive(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragActive(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void importSheetFile(file)
  }

  // Evaluate a cell reference (handles formulas, with shallow recursion guard).
  const display = useMemo(() => {
    const cache: Record<string, string> = {}
    const resolve = (ref: string, depth = 0): string => {
      if (depth > 20) return "#REF"
      if (cache[ref] !== undefined) return cache[ref]
      const raw = cells[ref] ?? ""
      if (!raw.startsWith("=")) {
        cache[ref] = raw
        return raw
      }
      cache[ref] = "0" // guard cycles
      const out = evalFormula(raw, (r) => resolve(r, depth + 1))
      cache[ref] = out
      return out
    }
    return resolve
  }, [cells])

  const downloadXlsx = async () => {
    if (exporting) return
    setExporting(true)
    try {
      downloadBlob(await buildXlsxBlob(cells, evaluateSheet(cells)), "notjustaexcel.xlsx")
    } finally {
      setExporting(false)
      setDownloadOpen(false)
    }
  }

  const downloadCsv = () => {
    const file = sheetToCsv(cells, evaluateSheet(cells))
    downloadBlob(new Blob([file], { type: "text/csv;charset=utf-8" }), "notjustaexcel.csv")
    setDownloadOpen(false)
  }

  const populateSheet = () => {
    const startRow = parseInt(selected.match(/\d+/)?.[0] ?? "1", 10)
    const sample: Record<string, string> = {
      [`A${startRow}`]: "Month",
      [`B${startRow}`]: "Revenue",
      [`C${startRow}`]: "Costs",
      [`D${startRow}`]: "Profit",
    }
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]
    months.forEach((mo, i) => {
      const r = startRow + 1 + i
      const rev = 80000 + i * 12000
      const cost = 40000 + i * 5000
      sample[`A${r}`] = mo
      sample[`B${r}`] = String(rev)
      sample[`C${r}`] = String(cost)
      sample[`D${r}`] = `=B${r}-C${r}`
    })
    const totalRow = startRow + months.length + 1
    sample[`A${totalRow}`] = "Total"
    sample[`B${totalRow}`] = `=SUM(B${startRow + 1}:B${startRow + months.length})`
    sample[`C${totalRow}`] = `=SUM(C${startRow + 1}:C${startRow + months.length})`
    sample[`D${totalRow}`] = `=SUM(D${startRow + 1}:D${startRow + months.length})`
    setCellsBulk(sample)
  }

  if (roomOpen) return <MultiRoomView label="Sheet" variant="sheet" starter={SHEET_ROOM_STARTER} onClose={() => setRoomOpen(false)} />

  return (
    <div
      className="relative flex h-full min-w-0"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/tab-separated-values,text/plain"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void importSheetFile(file)
        }}
      />
      {dragActive && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary">
          Drop a .xlsx, .csv or .tsv file to upload it
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Formula bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
          <span className="flex h-7 min-w-12 items-center justify-center rounded-md border border-border bg-card px-2 font-mono text-xs">
            {selected}
          </span>
          <span className="text-muted-foreground">=</span>
          <input
            aria-label="Formula bar"
            value={cells[selected] ?? ""}
            onChange={(e) => setCell(selected, e.target.value)}
            placeholder="Enter a value or =SUM(B2:B10)"
            className="min-w-32 flex-1 bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Upload className="size-3.5" /> <span>Upload</span>
          </button>
          <button
            type="button"
            onClick={() => setRoomOpen(true)}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Users className="size-3.5" /> <span className="hidden sm:inline">Multi editor</span>
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setDownloadOpen((open) => !open)}
              onBlur={() => setTimeout(() => setDownloadOpen(false), 150)}
              disabled={exporting}
              aria-haspopup="menu"
              aria-expanded={downloadOpen}
              className="flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <Download className="size-3.5" /> {exporting ? "Preparing…" : "Download"}
            </button>
            {downloadOpen && (
              <div
                role="menu"
                aria-label="Download sheet"
                className="absolute right-0 top-full z-20 mt-1.5 w-52 overflow-hidden rounded-lg border border-border bg-popover py-1 shadow-2xl shadow-black/40"
              >
                <button
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void downloadXlsx()}
                  className="flex w-full flex-col items-start px-3 py-1.5 text-left transition-colors hover:bg-accent"
                >
                  <span className="text-sm text-foreground">Excel workbook (.xlsx)</span>
                  <span className="text-[11px] text-muted-foreground">Keeps live formulas</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={downloadCsv}
                  className="flex w-full flex-col items-start px-3 py-1.5 text-left transition-colors hover:bg-accent"
                >
                  <span className="text-sm text-foreground">CSV (.csv)</span>
                  <span className="text-[11px] text-muted-foreground">Plain text table</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {importStatus && (
          <div
            role={importStatus.tone === "error" ? "alert" : "status"}
            className={cn(
              "flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 text-xs",
              importStatus.tone === "error"
                ? "border-rose-400/30 bg-rose-500/10 text-rose-200"
                : "border-emerald-400/20 bg-emerald-400/10 text-emerald-200",
            )}
          >
            <span>{importStatus.text}</span>
            <button onClick={() => setImportStatus(null)} aria-label="Dismiss message" className="opacity-70 hover:opacity-100">
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* Grid */}
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="border-collapse">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="sticky left-0 z-20 h-7 w-12 border border-border bg-secondary" />
                {COLS.map((c) => (
                  <th
                    key={c}
                    className="h-7 min-w-24 border border-border bg-secondary text-xs font-medium text-muted-foreground"
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r}>
                  <td className="sticky left-0 z-10 h-7 w-12 border border-border bg-secondary text-center text-xs text-muted-foreground">
                    {r}
                  </td>
                  {COLS.map((c) => {
                    const ref = `${c}${r}`
                    const isSel = selected === ref
                    const isEditing = editing === ref
                    const raw = cells[ref] ?? ""
                    return (
                      <td
                        key={ref}
                        onClick={() => setSelected(ref)}
                        onDoubleClick={() => setEditing(ref)}
                        className={cn(
                          "h-7 min-w-24 border p-0 text-sm",
                          isSel ? "border-primary" : "border-border",
                        )}
                        style={isSel ? { boxShadow: "inset 0 0 0 1px var(--primary)" } : undefined}
                      >
                        {isEditing ? (
                          <input
                            autoFocus
                            defaultValue={raw}
                            onBlur={(e) => {
                              setCell(ref, e.target.value)
                              setEditing(null)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                setCell(ref, (e.target as HTMLInputElement).value)
                                setEditing(null)
                              }
                              if (e.key === "Escape") setEditing(null)
                            }}
                            className="h-full w-full bg-card px-1.5 font-mono text-sm outline-none"
                          />
                        ) : (
                          <span
                            className={cn(
                              "flex h-full items-center px-1.5",
                              raw.startsWith("=") && "text-primary",
                            )}
                          >
                            {display(ref)}
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sheet tools */}
      <aside className="hidden w-64 shrink-0 flex-col border-l border-border bg-sidebar md:flex">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
            <TableProperties className="size-4" />
          </span>
          <div className="text-sm font-medium">Sheet tools</div>
        </div>
        <div className="p-4">
          <button
            onClick={populateSheet}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-card py-2.5 text-sm font-medium transition-colors hover:bg-accent"
          >
            <TableProperties className="size-4" />
            Populate Sheet
          </button>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            Fills a sample P&amp;L starting at {selected} with live formulas.
          </p>
        </div>
      </aside>
    </div>
  )
}
