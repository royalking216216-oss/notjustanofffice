"use client"

import { useState } from "react"
import { Download, Plus, Trash2, Presentation, Upload, FilePlus2, Users } from "lucide-react"
import { useSuite, type Slide } from "@/components/suite-context"
import { buildSlidesPptx, downloadBlob } from "@/lib/export-formats"
import { MultiRoomView } from "@/components/apps/multi-room-view"
import { serializeSlideRoom } from "@/lib/room-documents"
import { cn } from "@/lib/utils"

const SLIDE_ROOM_STARTER = serializeSlideRoom([
  { id: "room-s1", title: "Shared deck", bullets: ["Anyone with the room code can edit these slides"] },
])

export function SlideApp() {
  const { slides, setSlides, activeSlide, setActiveSlide, updateSlide } = useSuite()
  const [roomOpen, setRoomOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const current = slides[activeSlide]

  const downloadPptx = async () => {
    if (exporting) return
    setExporting(true)
    try {
      downloadBlob(await buildSlidesPptx(slides), "notjustaslide.pptx")
    } finally {
      setExporting(false)
    }
  }

  const importSlides = async (file: File) => {
    const text = await file.text()
    const blocks = text.split(/\n\s*---+\s*\n|\n\s*SLIDE\s+\d+\s*\n/i).map((block) => block.trim()).filter(Boolean)
    const imported: Slide[] = blocks.map((block, i) => {
      const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
      return { id: `import-${Date.now()}-${i}`, title: lines[0]?.replace(/^#+\s*/, "") || `Imported slide ${i + 1}`, bullets: (lines.slice(1).map((line) => line.replace(/^[-*•]\s*/, "")).filter(Boolean).slice(0, 6)) }
    }).filter((slide) => slide.bullets.length > 0)
    if (imported.length) { setSlides([...slides, ...imported]); setActiveSlide(slides.length) }
  }

  const openPresentation = () => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = ".txt,.md,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
    input.onchange = () => { const file = input.files?.[0]; if (file) void importSlides(file) }
    input.click()
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const file = event.dataTransfer.files?.[0]
    if (file) void importSlides(file)
  }

  const addSlide = () => {
    const s: Slide = { id: `s-${Date.now()}`, title: "New slide", bullets: ["Add your point here"] }
    setSlides([...slides, s])
    setActiveSlide(slides.length)
  }

  const removeSlide = (i: number) => {
    if (slides.length === 1) return
    const next = slides.filter((_, idx) => idx !== i)
    setSlides(next)
    setActiveSlide(Math.max(0, i - 1))
  }

  if (roomOpen) return <MultiRoomView label="Slide" variant="slide" starter={SLIDE_ROOM_STARTER} onClose={() => setRoomOpen(false)} />

  return (
    <div className="flex h-full min-w-0" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
      {/* Thumbnail deck */}
      <div className="hidden w-44 shrink-0 flex-col gap-2 overflow-auto scroll-thin border-r border-border bg-sidebar p-3 lg:flex">
        {slides.map((s, i) => (
          <div key={s.id} className="group relative">
            <button
              onClick={() => setActiveSlide(i)}
              className={cn(
                "aspect-video w-full overflow-hidden rounded-lg border bg-card p-2 text-left transition-colors",
                i === activeSlide ? "border-primary ring-1 ring-primary" : "border-border hover:border-foreground/30",
              )}
            >
              <span className="absolute left-1.5 top-1.5 text-[10px] text-muted-foreground">{i + 1}</span>
              <div className="mt-3 line-clamp-2 text-[11px] font-medium leading-tight">{s.title}</div>
            </button>
            {slides.length > 1 && (
              <button
                onClick={() => removeSlide(i)}
                className="absolute right-1 top-1 hidden rounded bg-background/80 p-1 text-muted-foreground hover:text-destructive group-hover:block"
                aria-label="Delete slide"
              >
                <Trash2 className="size-3" />
              </button>
            )}
          </div>
        ))}
        <button
          onClick={addSlide}
          className="flex aspect-video w-full items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Plus className="size-4" /> Add slide
        </button>
        <button onClick={openPresentation} className="flex items-center justify-center gap-1 rounded-lg border border-border px-2 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
          <Upload className="size-3.5" /> Import deck
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Presentation className="size-3.5" />
            Slide {activeSlide + 1} of {slides.length}
          </span>
          <button
            type="button"
            onClick={() => setRoomOpen(true)}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Users className="size-3.5" /> <span className="hidden sm:inline">Multi editor</span>
          </button>
          <button
            type="button"
            onClick={() => void downloadPptx()}
            disabled={exporting}
            className="flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <Download className="size-3.5" /> {exporting ? "Preparing…" : "Download PPTX"}
          </button>
        </div>

        {/* Canvas */}
        <div className="flex min-w-0 flex-1 items-center justify-center overflow-auto scroll-thin bg-background/50 p-6">
          {current && (
            <div className="aspect-video w-full max-w-3xl rounded-2xl border border-border bg-card p-10 shadow-2xl shadow-black/30 lg:p-14">
              <div className="mb-3 flex items-center gap-1 text-[11px] text-muted-foreground"><FilePlus2 className="size-3.5" /> Drop a PPTX or text outline anywhere to append slides</div>
              <input
                value={current.title}
                onChange={(e) => updateSlide(activeSlide, { title: e.target.value })}
                className="w-full border-b border-transparent bg-transparent pb-2 text-2xl font-semibold tracking-tight outline-none focus:border-border lg:text-3xl"
              />
              <ul className="mt-6 space-y-3">
                {current.bullets.map((b, bi) => (
                  <li key={bi} className="flex items-start gap-3">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                    <input
                      value={b}
                      onChange={(e) => {
                        const bullets = [...current.bullets]
                        bullets[bi] = e.target.value
                        updateSlide(activeSlide, { bullets })
                      }}
                      className="flex-1 bg-transparent text-[15px] leading-relaxed text-foreground outline-none"
                    />
                    <button
                      onClick={() =>
                        updateSlide(activeSlide, { bullets: current.bullets.filter((_, idx) => idx !== bi) })
                      }
                      className="mt-1 text-muted-foreground hover:text-destructive"
                      aria-label="Remove bullet"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => updateSlide(activeSlide, { bullets: [...current.bullets, "New point"] })}
                className="mt-4 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <Plus className="size-3.5" /> Add bullet
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
