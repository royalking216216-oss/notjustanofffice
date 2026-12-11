"use client"

import { useMemo } from "react"
import { Plus, X } from "lucide-react"
import { createPdfBlockId, parsePdfRoom, parseSheetRoom, serializePdfRoom, serializeSheetRoom } from "@/lib/room-documents"

const SHEET_COLUMNS = Array.from({ length: 8 }, (_, i) => String.fromCharCode(65 + i))
const SHEET_ROWS = Array.from({ length: 50 }, (_, i) => i + 1)

type RoomBodyProps = { content: string; onChange: (content: string) => void }

export function SheetRoomBody({ content, onChange }: RoomBodyProps) {
  const cells = useMemo(() => parseSheetRoom(content), [content])

  const setCell = (ref: string, value: string) => onChange(serializeSheetRoom({ ...cells, [ref]: value }))

  return (
    <div className="h-full min-h-0 overflow-auto">
      <table className="border-collapse">
        <thead className="sticky top-0 z-10">
          <tr>
            <th className="sticky left-0 z-20 h-8 w-12 border border-border bg-secondary" />
            {SHEET_COLUMNS.map((column) => (
              <th key={column} scope="col" className="h-8 min-w-28 border border-border bg-secondary text-xs font-medium text-muted-foreground">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SHEET_ROWS.map((row) => (
            <tr key={row}>
              <th scope="row" className="sticky left-0 z-10 h-8 w-12 border border-border bg-secondary text-center text-xs font-medium text-muted-foreground">
                {row}
              </th>
              {SHEET_COLUMNS.map((column) => {
                const ref = `${column}${row}`
                return (
                  <td key={ref} className="h-8 min-w-28 border border-border p-0">
                    <input
                      aria-label={`Cell ${ref}`}
                      value={cells[ref] ?? ""}
                      onChange={(event) => setCell(ref, event.target.value)}
                      spellCheck={false}
                      className="h-full w-full bg-background px-1.5 font-mono text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PdfRoomBody({ content, onChange }: RoomBodyProps) {
  const blocks = useMemo(() => parsePdfRoom(content), [content])

  const updateBlock = (id: string, text: string) =>
    onChange(serializePdfRoom(blocks.map((block) => (block.id === id ? { ...block, text } : block))))

  const removeBlock = (id: string) => onChange(serializePdfRoom(blocks.filter((block) => block.id !== id)))

  const addBlock = () => onChange(serializePdfRoom([...blocks, { id: createPdfBlockId(), text: "" }]))

  return (
    <div className="h-full min-h-0 overflow-auto bg-[#1b1b1d] p-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 rounded-sm bg-[#fcfcfa] p-10 text-[#242424] shadow-2xl">
        {blocks.map((block) => (
          <div key={block.id} className="flex items-start gap-2">
            <textarea
              aria-label="PDF text block"
              value={block.text}
              rows={2}
              onChange={(event) => updateBlock(block.id, event.target.value)}
              className="min-w-0 flex-1 resize-y rounded px-2 py-1 text-sm leading-7 text-[#474741] outline-none ring-1 ring-transparent focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => removeBlock(block.id)}
              aria-label="Remove text block"
              className="mt-1 flex size-7 shrink-0 items-center justify-center rounded text-[#8c8c86] hover:bg-[#f0f0ec] hover:text-[#242424]"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={addBlock}
          className="flex items-center gap-2 self-start rounded-lg border border-[#deded9] px-3 py-2 text-xs text-[#474741] hover:bg-[#f0f0ec]"
        >
          <Plus className="size-3.5" />
          Add text block
        </button>
      </div>
    </div>
  )
}
