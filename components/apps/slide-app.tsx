"use client"

import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Presentation,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react"
import { useSuite, type Slide } from "@/components/suite-context"
import { buildSlidesPptx, downloadBlob } from "@/lib/export-formats"
import {
  isLegacyPptFile,
  isPptxFile,
  parsePptxFile,
  resolveSlideContentArea,
  type SlidePicture,
} from "@/lib/pptx-import"
import { MultiRoomView } from "@/components/apps/multi-room-view"
import { serializeSlideRoom } from "@/lib/room-documents"
import { cn } from "@/lib/utils"

const SLIDE_ROOM_STARTER = serializeSlideRoom([
  { id: "room-s1", title: "Shared deck", bullets: ["Anyone with the room code can edit these slides"] },
])

const SLIDE_FILE_ACCEPT =
  ".pptx,.ppt,.txt,.md,.markdown,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint,text/plain,text/markdown"

type ImportStatus = { tone: "error" | "info"; text: string }

const DEFAULT_SLIDE_ASPECT = 16 / 9

function pictureShapeStyle(picture: SlidePicture, aspectRatio: number): CSSProperties {
  if (picture.shape === "ellipse") return { borderRadius: "50%" }
  if (picture.shape === "roundRect") return { borderRadius: "10%" }
  if (picture.shape === "arch") {
    const vertical = Math.min(50, (picture.w * aspectRatio * 100) / (2 * Math.max(0.01, picture.h)))
    return { borderRadius: `50% 50% 0 0 / ${vertical}% ${vertical}% 0 0` }
  }
  return { borderRadius: "2%" }
}

function SlidePictures({ background }: { background?: Slide["background"] }) {
  if (!background?.pictures?.length) return null
  const aspectRatio = background.aspectRatio ?? DEFAULT_SLIDE_ASPECT
  return (
    <>
      {background.pictures.map((picture, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="pointer-events-none absolute overflow-hidden bg-cover bg-center"
          style={{
            left: `${picture.x * 100}%`,
            top: `${picture.y * 100}%`,
            width: `${picture.w * 100}%`,
            height: `${picture.h * 100}%`,
            backgroundImage: `url("${picture.image}")`,
            ...pictureShapeStyle(picture, aspectRatio),
          }}
        />
      ))}
    </>
  )
}

function AutoTextarea({
  value,
  onChange,
  ariaLabel,
  placeholder,
  className,
}: {
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  placeholder?: string
  className?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn("resize-none overflow-hidden bg-transparent outline-none", className)}
    />
  )
}

function slideSurfaceStyle(background?: Slide["background"]): CSSProperties | undefined {
  if (!background) return undefined
  return {
    backgroundColor: background.color ? `#${background.color}` : undefined,
    backgroundImage: background.image ? `url("${background.image}")` : undefined,
    backgroundSize: "cover",
    backgroundPosition: "center",
  }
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
  const aspectRatio = currentBackground?.aspectRatio ?? DEFAULT_SLIDE_ASPECT
  const contentArea = resolveSlideContentArea(currentBackground, current?.layout)

  const inkClass = lightBackground ? "text-slate-900" : "text-foreground"
  const subtleInkClass = lightBackground ? "text-slate-600" : "text-muted-foreground"
  const placeholderClass = lightBackground ? "placeholder:text-slate-400" : "placeholder:text-muted-foreground/60"
  const dotClass = lightBackground ? "bg-sky-600" : "bg-primary"
  const alignClass =
    contentArea.align === "center" ? "text-center" : contentArea.align === "right" ? "text-right" : "text-left"
  const bulletRowJustify =
    contentArea.align === "center" ? "justify-center" : contentArea.align === "right" ? "justify-end" : "justify-start"

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (roomOpen) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return
      if (event.key === "ArrowDown" || event.key === "ArrowRight" || event.key === "PageDown") {
        if (activeSlide < slides.length - 1) setActiveSlide(activeSlide + 1)
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft" || event.key === "PageUp") {
        if (activeSlide > 0) setActiveSlide(activeSlide - 1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [activeSlide, roomOpen, setActiveSlide, slides.length])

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

      // Opening a file replaces the deck so its slides show up cleanly.
      setSlides(imported)
      setActiveSlide(0)
      setImportStatus({
        tone: "info",
        text: `Opened ${imported.length} slide${imported.length === 1 ? "" : "s"} from ${file.name}.`,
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
    const nextActive = activeSlide === i ? Math.max(0, i - 1) : activeSlide > i ? activeSlide - 1 : activeSlide
    setActiveSlide(Math.min(nextActive, next.length - 1))
  }

  if (roomOpen) return <MultiRoomView label="Slide" variant="slide" starter={SLIDE_ROOM_STARTER} onClose={() => setRoomOpen(false)} />

  return (
    <div
      className="relative flex h-full min-w-0 bg-background"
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
        <div className="pointer-events-none absolute inset-4 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary backdrop-blur-sm">
          <Upload className="size-6" />
          <span>Drop a .pptx or text outline to open it</span>
        </div>
      )}

      {/* Thumbnail rail */}
      <aside className="hidden w-52 shrink-0 flex-col border-r border-border bg-sidebar lg:flex">
        <div className="flex items-center justify-between border-b border-border/60 px-3.5 py-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Slides</span>
          <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
            {slides.length}
          </span>
        </div>
        <div className="scroll-thin flex flex-1 flex-col gap-2.5 overflow-y-auto p-3">
          {slides.map((s, i) => {
            const thumbArea = resolveSlideContentArea(s.background, s.layout)
            const thumbLight = Boolean(s.background && (s.background.image || s.background.color || s.background.pictures?.length) && s.background.tone === "light")
            const thumbActive = i === activeSlide
            return (
              <div key={s.id} className="group relative flex items-start gap-2">
                <span
                  className={cn(
                    "mt-1 w-4 shrink-0 text-right text-[10px] tabular-nums transition-colors",
                    thumbActive ? "font-semibold text-primary" : "text-muted-foreground/70",
                  )}
                >
                  {i + 1}
                </span>
                <div className="relative min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setActiveSlide(i)}
                    style={{
                      ...slideSurfaceStyle(s.background),
                      aspectRatio: s.background?.aspectRatio ?? DEFAULT_SLIDE_ASPECT,
                    }}
                    className={cn(
                      "relative block w-full overflow-hidden rounded-md border bg-card text-left transition-all",
                      thumbLight ? "text-slate-900" : "text-foreground",
                      thumbActive
                        ? "border-primary ring-2 ring-primary/30 shadow-md"
                        : "border-border hover:border-foreground/30",
                    )}
                  >
                    <SlidePictures background={s.background} />
                    <div
                      className={cn(
                        "absolute z-10 flex flex-col justify-start overflow-hidden",
                        thumbArea.needsScrim && (thumbLight ? "rounded bg-white/70 p-1 backdrop-blur-[2px]" : "rounded bg-black/45 p-1 backdrop-blur-[2px]"),
                      )}
                      style={{
                        left: `${thumbArea.x * 100}%`,
                        top: `${thumbArea.y * 100}%`,
                        width: `${thumbArea.w * 100}%`,
                        height: `${thumbArea.h * 100}%`,
                      }}
                    >
                      <div className="line-clamp-2 text-[7px] font-semibold leading-tight">{s.title || "Untitled"}</div>
                      {s.bullets.slice(0, 3).map((line, li) => (
                        <div key={li} className={cn("mt-0.5 truncate text-[5px] leading-tight opacity-75", thumbLight ? "text-slate-700" : "text-muted-foreground")}>
                          • {line}
                        </div>
                      ))}
                    </div>
                  </button>
                  {slides.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSlide(i)}
                      className="absolute -right-1.5 -top-1.5 z-20 hidden size-5 items-center justify-center rounded-full border border-border bg-background/95 text-muted-foreground shadow-sm transition-colors hover:border-destructive/50 hover:text-destructive group-hover:flex"
                      aria-label={`Delete slide ${i + 1}`}
                    >
                      <X className="size-2.5" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        <div className="flex flex-col gap-1.5 border-t border-border/60 p-3">
          <button
            type="button"
            onClick={addSlide}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border py-2 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-accent hover:text-foreground"
          >
            <Plus className="size-3.5" /> New slide
          </button>
          <button
            type="button"
            onClick={openPresentation}
            disabled={importing}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
          >
            <Upload className="size-3.5" /> {importing ? "Opening…" : "Import deck"}
          </button>
        </div>
      </aside>

      {/* Main editor */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Presentation className="size-4 shrink-0 text-amber-300" />
            <span className="truncate text-xs font-medium text-foreground">notjustaslide</span>
            <span className="h-3.5 w-px bg-border" />
            <div className="flex items-center gap-0.5 text-xs text-muted-foreground">
              <button
                type="button"
                disabled={activeSlide === 0}
                onClick={() => setActiveSlide(Math.max(0, activeSlide - 1))}
                aria-label="Previous slide"
                className="flex size-6 items-center justify-center rounded transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <span className="px-1.5 text-[11px] tabular-nums">
                {activeSlide + 1} / {slides.length}
              </span>
              <button
                type="button"
                disabled={activeSlide >= slides.length - 1}
                onClick={() => setActiveSlide(Math.min(slides.length - 1, activeSlide + 1))}
                aria-label="Next slide"
                className="flex size-6 items-center justify-center rounded transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={addSlide}
              className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden"
            >
              <Plus className="size-3.5" /> Slide
            </button>
            <button
              type="button"
              onClick={openPresentation}
              disabled={importing}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
            >
              <Upload className="size-3.5" /> {importing ? "Opening…" : "Upload"}
            </button>
            <button
              type="button"
              onClick={() => setRoomOpen(true)}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Users className="size-3.5" /> <span className="hidden sm:inline">Multi editor</span>
            </button>
            <button
              type="button"
              onClick={() => void downloadPptx()}
              disabled={exporting}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <Download className="size-3.5" /> {exporting ? "Preparing…" : "Download PPTX"}
            </button>
          </div>
        </header>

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

        {/* Stage */}
        <div
          className="scroll-thin flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center overflow-auto p-6 lg:p-10"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% 45%, rgba(255,255,255,0.035), transparent 70%), #0e1013",
          }}
        >
          {current && (
            <div
              style={{
                ...slideSurfaceStyle(currentBackground),
                aspectRatio,
              }}
              className={cn(
                "group/slide relative w-full max-w-4xl overflow-hidden rounded-xl border shadow-[0_30px_80px_-20px_rgba(0,0,0,0.75)] transition-shadow",
                lightBackground ? "border-black/10" : "border-white/10",
                !hasBackground && "bg-gradient-to-br from-[#121c22] to-[#0a1217]",
              )}
            >
              <SlidePictures background={currentBackground} />

              <div
                className={cn(
                  "absolute z-10 flex flex-col overflow-y-auto scroll-thin",
                  contentArea.needsScrim &&
                    (lightBackground
                      ? "rounded-xl bg-white/75 px-6 py-5 shadow-sm backdrop-blur-sm"
                      : "rounded-xl bg-[#090d14]/70 px-6 py-5 backdrop-blur-sm"),
                )}
                style={{
                  left: `${contentArea.x * 100}%`,
                  top: `${contentArea.y * 100}%`,
                  width: `${contentArea.w * 100}%`,
                  height: `${contentArea.h * 100}%`,
                }}
              >
                <div className="my-auto w-full">
                  <AutoTextarea
                    value={current.title}
                    ariaLabel="Slide title"
                    placeholder="Slide title"
                    onChange={(value) => updateSlide(activeSlide, { title: value })}
                    className={cn(
                      "w-full rounded-md border border-transparent px-1 py-0.5 text-2xl font-semibold leading-tight tracking-tight transition-colors focus:border-current/20 lg:text-[2.1rem]",
                      inkClass,
                      placeholderClass,
                      alignClass,
                    )}
                  />

                  {current.bullets.length > 0 && (
                    <ul
                      className={cn(
                        "mt-5 space-y-2.5",
                        contentArea.align === "center" && "mx-auto max-w-2xl",
                      )}
                    >
                      {current.bullets.map((b, bi) => (
                        <li key={bi} className={cn("group/bullet flex items-start gap-3", bulletRowJustify)}>
                          {contentArea.align === "left" && (
                            <span className={cn("mt-[0.58rem] size-1.5 shrink-0 rounded-full", dotClass)} />
                          )}
                          <AutoTextarea
                            value={b}
                            ariaLabel={`Bullet ${bi + 1}`}
                            placeholder="Add point…"
                            onChange={(value) => {
                              const bullets = [...current.bullets]
                              bullets[bi] = value
                              updateSlide(activeSlide, { bullets })
                            }}
                            className={cn(
                              "flex-1 rounded px-0.5 text-[15px] leading-relaxed transition-colors focus:bg-current/[0.04] lg:text-[16px]",
                              contentArea.align !== "left" && "opacity-85",
                              inkClass,
                              placeholderClass,
                              alignClass,
                            )}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSlide(activeSlide, { bullets: current.bullets.filter((_, idx) => idx !== bi) })
                            }
                            className={cn(
                              "mt-1 shrink-0 rounded p-1 opacity-0 transition-all hover:text-destructive focus:opacity-100 group-hover/bullet:opacity-100",
                              subtleInkClass,
                            )}
                            aria-label={`Remove bullet ${bi + 1}`}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className={cn("mt-4 flex", contentArea.align === "center" ? "justify-center" : contentArea.align === "right" ? "justify-end" : "justify-start")}>
                    <button
                      type="button"
                      onClick={() => updateSlide(activeSlide, { bullets: [...current.bullets, "New point"] })}
                      className={cn(
                        "flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium opacity-45 transition-all hover:bg-current/[0.06] hover:opacity-100 focus:opacity-100 group-hover/slide:opacity-75",
                        subtleInkClass,
                      )}
                    >
                      <Plus className="size-3.5" /> Add bullet
                    </button>
                  </div>
                </div>
              </div>

              {current.layout?.footer && (
                <div
                  className={cn(
                    "pointer-events-none absolute bottom-3 left-6 right-12 z-10 truncate text-[10px] tracking-wide opacity-65",
                    subtleInkClass,
                  )}
                >
                  {current.layout.footer}
                </div>
              )}
              <div
                className={cn(
                  "pointer-events-none absolute bottom-3 right-5 z-10 text-[10px] tabular-nums opacity-50",
                  subtleInkClass,
                )}
              >
                {activeSlide + 1}
              </div>
            </div>
          )}
        </div>

        {/* Quiet status footer */}
        <footer className="flex h-9 shrink-0 items-center justify-between border-t border-border/70 bg-background px-4 text-[11px] text-muted-foreground">
          <span className="truncate">Drop a .pptx, .txt, or .md anywhere to open its slides</span>
          <span className="hidden shrink-0 tabular-nums sm:inline">
            Arrow keys navigate slides
          </span>
        </footer>
      </div>
    </div>
  )
}
