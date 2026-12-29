"use client"

import { useRef, useState, type CSSProperties, type DragEvent } from "react"
import { Download, Plus, Trash2, Presentation, Upload, FilePlus2, Users, X } from "lucide-react"
import { useSuite, type Slide } from "@/components/suite-context"
import { buildSlidesPptx, downloadBlob } from "@/lib/export-formats"
import { isLegacyPptFile, isPptxFile, parsePptxFile, type SlidePicture } from "@/lib/pptx-import"
import { MultiRoomView } from "@/components/apps/multi-room-view"
import { serializeSlideRoom } from "@/lib/room-documents"
import { cn } from "@/lib/utils"

const SLIDE_ROOM_STARTER = serializeSlideRoom([
  { id: "room-s1", title: "Shared deck", bullets: ["Anyone with the room code can edit these slides"] },
])

const SLIDE_FILE_ACCEPT =
  ".pptx,.ppt,.txt,.md,.markdown,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint,text/plain,text/markdown"

type ImportStatus = { tone: "error" | "info"; text: string }

const SLIDE_ASPECT = 16 / 9

function pictureShapeStyle(picture: SlidePicture): CSSProperties {
  if (picture.shape === "ellipse") return { borderRadius: "50%" }
  if (picture.shape === "roundRect") return { borderRadius: "10%" }
  if (picture.shape === "arch") {
    // The arch preset is a half-circle top on straight sides, sized against the 16:9 slide.
    const vertical = Math.min(50, (picture.w * SLIDE_ASPECT * 100) / (2 * picture.h))
    return { borderRadius: `50% 50% 0 0 / ${vertical}% ${vertical}% 0 0` }
  }
  return {}
}

function SlidePictures({ background }: { background?: Slide["background"] }) {
  if (!background?.pictures?.length) return null
  return (
    <>
      {background.pictures.map((picture, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="pointer-events-none absolute bg-cover bg-center"
          style={{
            left: `${picture.x * 100}%`,
            top: `${picture.y * 100}%`,
            width: `${picture.w * 100}%`,
            height: `${picture.h * 100}%`,
            backgroundImage: `url("${picture.image}")`,
            ...pictureShapeStyle(picture),
          }}
        />
      ))}
    </>
  )
}

export function SlideApp() {
  const { slides, setSlides, activeSlide, setActiveSlide, updateSlide } = useSuite()
  const [roomOpen, setRoomOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [importStatus, setImportStatus] = useState<ImportStatus | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const current = slides[activeSlide]
  const currentBackground = current?.background
  const hasBackground = Boolean(
    currentBackground?.image || currentBackground?.color || currentBackground?.pictures?.length,
  )
  const lightBackground = hasBackground && currentBackground?.tone === "light"
  const inkClass = lightBackground ? "text-slate-900" : "text-foreground"
  const dotClass = lightBackground ? "bg-sky-600" : "bg-primary"
  const surfaceStyle = currentBackground
    ? {
        backgroundColor: currentBackground.color ? `#${currentBackground.color}` : undefined,
        backgroundImage: currentBackground.image ? `url("${currentBackground.image}")` : undefined,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }
    : undefined
  const thumbnailStyle = (background?: Slide["background"]) =>
    background
      ? {
          backgroundColor: background.color ? `#${background.color}` : undefined,
          backgroundImage: background.image ? `url("${background.image}")` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : undefined

  const downloadPptx = async () => {
    if (exporting) return
    setExporting(true)
    try {
      downloadBlob(await buildSlidesPptx(slides), "notjustaslide.pptx")
    } finally {
      setExporting(false)
    }
  }

  const parseTextOutline = (text: string): Slide[] => {
    const blocks = text
      .split(/\n\s*---+\s*\n|\n\s*SLIDE\s+\d+\s*\n/i)
      .map((block) => block.trim())
      .filter(Boolean)
    return blocks
      .map((block, index) => {
        const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
        return {
          id: `import-${Date.now()}-${index}`,
          title: lines[0]?.replace(/^#+\s*/, "") || `Imported slide ${index + 1}`,
          bullets: lines
            .slice(1)
            .map((line) => line.replace(/^[-*•]\s*/, ""))
            .filter(Boolean)
            .slice(0, 12),
        }
      })
      .filter((slide) => slide.title || slide.bullets.length > 0)
  }

  const importSlides = async (file: File) => {
    if (importing) return
    setImporting(true)
    setImportStatus(null)
    try {
      let imported: Slide[]
      if (isPptxFile(file)) {
        const parsed = await parsePptxFile(file)
        const stamp = Date.now()
        imported = parsed.map((slide, index) => ({ id: `import-${stamp}-${index}`, ...slide }))
      } else if (isLegacyPptFile(file)) {
        throw new Error("Legacy .ppt files can't be read. Save the deck as .pptx and upload it again.")
      } else if (/\.(txt|md|markdown)$/i.test(file.name) || file.type.startsWith("text/")) {
        imported = parseTextOutline(await file.text())
      } else {
        throw new Error("Upload a PowerPoint .pptx file or a .txt / .md outline.")
      }

      if (!imported.length) throw new Error("No slides were found in that file.")

      // Opening a file replaces the deck so its slides show up exactly as written.
      setSlides(imported)
      setActiveSlide(0)
      setImportStatus({
        tone: "info",
        text: `Opened ${imported.length} slide${imported.length === 1 ? "" : "s"} from ${file.name}. It replaced the previous deck.`,
      })
    } catch (error) {
      setImportStatus({
        tone: "error",
        text: error instanceof Error ? error.message : "That file couldn't be opened. Check that it's a valid .pptx or text outline.",
      })
    } finally {
      setImporting(false)
    }
  }

  const openPresentation = () => inputRef.current?.click()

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
    // Stay on the slide the user was viewing; only step back if that slide itself was deleted.
    const nextActive = activeSlide === i ? Math.max(0, i - 1) : activeSlide > i ? activeSlide - 1 : activeSlide
    setActiveSlide(Math.min(nextActive, next.length - 1))
  }

  if (roomOpen) return <MultiRoomView label="Slide" variant="slide" starter={SLIDE_ROOM_STARTER} onClose={() => setRoomOpen(false)} />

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
        accept={SLIDE_FILE_ACCEPT}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void importSlides(file)
        }}
      />
      {dragActive && (
        <div className="pointer-events-none absolute inset-4 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary">
          Drop a .pptx or text outline to open it
        </div>
      )}

      {/* Thumbnail deck */}
      <div className="hidden w-44 shrink-0 flex-col gap-2 overflow-auto scroll-thin border-r border-border bg-sidebar p-3 lg:flex">
        {slides.map((s, i) => (
          <div key={s.id} className="group relative">
            <button
              onClick={() => setActiveSlide(i)}
              style={thumbnailStyle(s.background)}
              className={cn(
                "relative aspect-video w-full overflow-hidden rounded-lg border bg-card p-2 text-left transition-colors",
                s.background?.tone === "light" && "text-slate-900",
                i === activeSlide ? "border-primary ring-1 ring-primary" : "border-border hover:border-foreground/30",
              )}
            >
              <SlidePictures background={s.background} />
              <span
                className={cn(
                  "absolute left-1.5 top-1.5 z-10 text-[10px]",
                  s.background?.tone === "light" ? "text-slate-700" : "text-muted-foreground",
                )}
              >
                {i + 1}
              </span>
              <div className="relative z-10 mt-3 line-clamp-2 text-[11px] font-medium leading-tight">{s.title}</div>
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
        <button
          onClick={openPresentation}
          disabled={importing}
          className="flex items-center justify-center gap-1 rounded-lg border border-border px-2 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
        >
          <Upload className="size-3.5" /> {importing ? "Opening…" : "Upload deck"}
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Presentation className="size-3.5" />
            Slide {activeSlide + 1} of {slides.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openPresentation}
              disabled={importing}
              className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
            >
              <Upload className="size-3.5" /> {importing ? "Opening…" : "Upload"}
            </button>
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

        {/* Canvas */}
        <div className="flex min-w-0 flex-1 items-center justify-center overflow-auto scroll-thin bg-background/50 p-6">
          {current && (
            <div
              style={surfaceStyle}
              className={cn(
                "relative aspect-video w-full max-w-3xl overflow-hidden rounded-2xl border border-border p-10 shadow-2xl shadow-black/30 lg:p-14",
                hasBackground ? "bg-cover bg-center" : "bg-card",
              )}
            >
              <SlidePictures background={currentBackground} />
              <div className="relative z-10">
                <div
                  className={cn(
                    "mb-3 flex items-center gap-1 text-[11px]",
                    lightBackground ? "text-slate-700" : "text-muted-foreground",
                  )}
                >
                  <FilePlus2 className="size-3.5" /> Upload a .pptx, or drop it anywhere to open its slides
                </div>
                <input
                  value={current.title}
                  onChange={(e) => updateSlide(activeSlide, { title: e.target.value })}
                  aria-label="Slide title"
                  className={cn(
                    "w-full border-b border-transparent bg-transparent pb-2 text-2xl font-semibold tracking-tight outline-none focus:border-border lg:text-3xl",
                    inkClass,
                  )}
                />
                <ul className="mt-6 space-y-3">
                  {current.bullets.map((b, bi) => (
                    <li key={bi} className="flex items-start gap-3">
                      <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", dotClass)} />
                      <input
                        value={b}
                        aria-label={`Bullet ${bi + 1}`}
                        onChange={(e) => {
                          const bullets = [...current.bullets]
                          bullets[bi] = e.target.value
                          updateSlide(activeSlide, { bullets })
                        }}
                        className={cn("flex-1 bg-transparent text-[15px] leading-relaxed outline-none", inkClass)}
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
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
