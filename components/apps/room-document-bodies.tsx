"use client"

import { useMemo } from "react"
import { Plus, X } from "lucide-react"
import {
  createPdfBlockId,
  createRoomId,
  parsePdfRoom,
  parseSheetRoom,
  parseSlideRoom,
  serializePdfRoom,
  serializeSheetRoom,
  serializeSlideRoom,
  type SlideRecord,
} from "@/lib/room-documents"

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
    <div className="h-full min-h-0 w-full overflow-auto bg-[#1b1b1d] px-6 pb-6 pt-0 md:px-8 md:pb-8">
      <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-8 rounded-sm bg-[#fcfcfa] px-10 py-10 text-[#242424] shadow-2xl md:px-14 md:py-14">
        <div className="flex items-center justify-between border-b border-[#deded9] pb-5 text-[10px] uppercase tracking-[0.2em] text-[#8c8c86]">
          <span>notjustanoffice</span>
          <span>1 / 3</span>
        </div>
        {blocks.map((block, index) => (
          <div key={block.id} className="flex items-start gap-2">
            <textarea
              aria-label="PDF text block"
              value={block.text}
              rows={1}
              onChange={(event) => updateBlock(block.id, event.target.value)}
              className={`min-w-0 flex-1 resize-y rounded px-2 py-2 outline-none ring-1 ring-transparent focus:ring-primary ${index === 0 ? "text-4xl font-semibold tracking-tight md:text-5xl" : index === 1 ? "text-lg leading-8 text-[#666660] md:text-xl" : "text-lg leading-8 text-[#474741] md:text-xl"}`}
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

export function SlideRoomBody({ content, onChange }: RoomBodyProps) {
  const slides = useMemo(() => parseSlideRoom(content), [content])

  const updateSlides = (next: SlideRecord[]) => onChange(serializeSlideRoom(next))

  const updateSlide = (id: string, patch: Partial<SlideRecord>) =>
    updateSlides(slides.map((slide) => (slide.id === id ? { ...slide, ...patch } : slide)))

  const removeSlide = (id: string) => updateSlides(slides.filter((slide) => slide.id !== id))

  const addSlide = () =>
    updateSlides([...slides, { id: createRoomId(), title: "New slide", bullets: ["Add your point here"] }])

  return (
    <div className="h-full min-h-0 overflow-auto bg-background p-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {slides.map((slide, index) => (
          <section
            key={slide.id}
            aria-label={`Slide ${index + 1}`}
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6"
          >
            <div className="flex items-start gap-3">
              <span className="pt-1.5 font-mono text-xs text-muted-foreground">{index + 1}</span>
              <input
                aria-label={`Slide ${index + 1} title`}
                value={slide.title}
                onChange={(event) => updateSlide(slide.id, { title: event.target.value })}
                className="min-w-0 flex-1 rounded bg-transparent text-xl font-semibold tracking-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="button"
                onClick={() => removeSlide(slide.id)}
                aria-label={`Remove slide ${index + 1}`}
                className="flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <ul className="flex flex-col gap-2 pl-7">
              {slide.bullets.map((bullet, bulletIndex) => (
                <li key={bulletIndex} className="flex items-center gap-2">
                  <span className="size-1.5 shrink-0 rounded-full bg-primary" />
                  <input
                    aria-label={`Slide ${index + 1} bullet ${bulletIndex + 1}`}
                    value={bullet}
                    onChange={(event) => {
                      const bullets = [...slide.bullets]
                      bullets[bulletIndex] = event.target.value
                      updateSlide(slide.id, { bullets })
                    }}
                    className="min-w-0 flex-1 rounded bg-transparent text-sm leading-6 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="button"
                    onClick={() => updateSlide(slide.id, { bullets: slide.bullets.filter((_, i) => i !== bulletIndex) })}
                    aria-label={`Remove bullet ${bulletIndex + 1} from slide ${index + 1}`}
                    className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => updateSlide(slide.id, { bullets: [...slide.bullets, "New point"] })}
              className="flex items-center gap-2 self-start pl-7 text-xs text-muted-foreground hover:text-foreground"
            >
              <Plus className="size-3.5" />
              Add bullet
            </button>
          </section>
        ))}
        <button
          type="button"
          onClick={addSlide}
          className="flex items-center gap-2 self-start rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Plus className="size-3.5" />
          Add slide
        </button>
      </div>
    </div>
  )
}
