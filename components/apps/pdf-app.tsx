"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Highlighter,
  Loader2,
  Minus,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  StickyNote,
  Upload,
  Users,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { MultiEditor } from "@/components/apps/code-multi-editor"
import {
  NativePdfPageCanvas,
  NativePdfThumbnail,
  loadPdfFromBlob,
  printPdfDocument,
  type LoadedPdf,
} from "@/components/apps/native-pdf-viewer"
import { useSuite } from "@/components/suite-context"
import { serializePdfRoom } from "@/lib/room-documents"
import { SAMPLE_PDF_PAGES as SAMPLE_PAGES, type PdfPage } from "@/lib/pdf-sample"
import { buildPdfBlob, downloadBlob } from "@/lib/export-formats"

const PDF_ROOM_STARTER = serializePdfRoom(
  SAMPLE_PAGES.flatMap((page) => page.lines).map((text, index) => ({ id: `b${index}`, text })),
)

const SAMPLE_PDF_NAME = "notjustanoffice-product-brief.pdf"

export function PdfApp() {
  const { pdfPages, setPdfPages, pdfSource, setPdfSource } = useSuite()
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({})
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdf | null>(null)
  const [loadingPdf, setLoadingPdf] = useState(false)
  const [pdfLoadError, setPdfLoadError] = useState<string | null>(null)
  const [fitWidth, setFitWidth] = useState(720)
  const [page, setPage] = useState(0)
  const [zoom, setZoom] = useState(100)
  const [search, setSearch] = useState("")
  const [notes, setNotes] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [isDropActive, setIsDropActive] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [editText, setEditText] = useState("")
  const [highlightMode, setHighlightMode] = useState(false)
  const [highlights, setHighlights] = useState<Record<string, boolean>>({})
  const [saved, setSaved] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [importNotice, setImportNotice] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [roomOpen, setRoomOpen] = useState(false)
  const [roomActive, setRoomActive] = useState(false)

  const totalPages = pdfSource ? (loadedPdf?.numPages ?? 0) : pdfPages.length
  const safePage = Math.min(page, Math.max(totalPages - 1, 0))
  const currentPage = pdfPages[safePage]
  const editablePage = !pdfSource
  const activeName = pdfSource ? pdfSource.name : SAMPLE_PDF_NAME

  const query = search.trim().toLowerCase()
  const pageMatches = (item: PdfPage) =>
    item.title.toLowerCase().includes(query) || item.lines.some((line) => line.toLowerCase().includes(query))

  const matchingPages = useMemo(() => {
    if (!query) return []
    if (pdfSource && loadedPdf) {
      return loadedPdf.pageTexts.reduce<number[]>(
        (pages, text, index) => (text.toLowerCase().includes(query) ? [...pages, index] : pages),
        [],
      )
    }
    return pdfPages.reduce<number[]>((pages, item, index) => (pageMatches(item) ? [...pages, index] : pages), [])
  }, [query, pdfSource, loadedPdf, pdfPages])

  const matchCount = useMemo(() => {
    if (!query) return 0
    if (pdfSource && loadedPdf) {
      return loadedPdf.pageTexts.reduce((total, text) => {
        const lower = text.toLowerCase()
        let count = 0
        let idx = lower.indexOf(query)
        while (idx !== -1) {
          count += 1
          idx = lower.indexOf(query, idx + query.length)
        }
        return total + count
      }, 0)
    }
    return pdfPages.reduce(
      (total, item) =>
        total + (item.title.toLowerCase().includes(query) ? 1 : 0) + item.lines.filter((line) => line.toLowerCase().includes(query)).length,
      0,
    )
  }, [query, pdfSource, loadedPdf, pdfPages])

  const lineMatches = (line: string) => Boolean(query) && !pdfSource && line.toLowerCase().includes(query)
  const searchClass = (line: string) => (lineMatches(line) ? "rounded bg-[#fff2a8] px-0.5" : "")

  const jumpToPage = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, Math.max(totalPages - 1, 0)))
      setPage(clamped)
      if (pdfSource) {
        const target = pageRefs.current[clamped + 1]
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      }
    },
    [pdfSource, totalPages],
  )

  const goToNextMatch = () => {
    if (!matchingPages.length) return
    jumpToPage(matchingPages.find((pageIndex) => pageIndex > safePage) ?? matchingPages[0])
  }

  const highlightKey = (lineIndex: number) => `${safePage}:${lineIndex}`
  const toggleHighlight = (lineIndex: number) => {
    if (!(isEditing && highlightMode && editablePage)) return
    setHighlights((items) => {
      const key = highlightKey(lineIndex)
      const next = { ...items }
      if (next[key]) delete next[key]
      else next[key] = true
      return next
    })
  }
  const highlightClass = (lineIndex: number) =>
    isEditing && highlights[highlightKey(lineIndex)] ? "rounded bg-amber-200/70 px-0.5 text-[#242424]" : ""

  useEffect(() => {
    let active = true
    let activeDestroy: (() => Promise<void>) | null = null

    if (!pdfSource) {
      setLoadedPdf(null)
      setLoadingPdf(false)
      setPdfLoadError(null)
      pageRefs.current = {}
      return
    }

    setLoadingPdf(true)
    setPdfLoadError(null)
    setLoadedPdf(null)
    pageRefs.current = {}

    loadPdfFromBlob(pdfSource.blob)
      .then((loaded) => {
        if (!active) {
          void loaded.destroy()
          return
        }
        activeDestroy = loaded.destroy
        setLoadedPdf(loaded)
        setLoadingPdf(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoadingPdf(false)
        setPdfLoadError(
          error instanceof Error && error.message
            ? `Couldn't render this PDF natively (${error.message}). Try another .pdf file.`
            : "Couldn't render this PDF. It may be corrupted or password-protected.",
        )
      })

    return () => {
      active = false
      if (activeDestroy) void activeDestroy()
    }
  }, [pdfSource])

  // Track container width so PDF pages fit cleanly without horizontal clipping.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const updateWidth = () => {
      const inner = el.clientWidth - 64
      setFitWidth(Math.max(360, Math.min(760, inner)))
    }
    updateWidth()
    const ro = new ResizeObserver(updateWidth)
    ro.observe(el)
    return () => ro.disconnect()
  }, [roomOpen])

  // Keep the active page indicator & thumbnail synced while scrolling through an uploaded PDF.
  useEffect(() => {
    if (!pdfSource || !loadedPdf || roomOpen) return
    const root = scrollRef.current
    if (!root) return

    const ratios = new Map<number, number>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const num = Number((entry.target as HTMLElement).dataset.pageNumber)
          if (!Number.isFinite(num)) continue
          ratios.set(num, entry.isIntersecting ? entry.intersectionRatio : 0)
        }
        let bestPage = -1
        let bestRatio = 0
        for (const [num, ratio] of ratios.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio
            bestPage = num
          }
        }
        if (bestPage > 0) setPage(bestPage - 1)
      },
      { root, threshold: [0, 0.15, 0.35, 0.6, 0.85] },
    )

    for (let i = 1; i <= loadedPdf.numPages; i++) {
      const node = pageRefs.current[i]
      if (node) observer.observe(node)
    }

    return () => observer.disconnect()
  }, [pdfSource, loadedPdf, roomOpen])

  const openFile = (file?: File) => {
    if (!file) return
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
    if (!isPdf) {
      setImportError("That file isn't a PDF. Choose a .pdf file to upload.")
      setImportNotice(null)
      return
    }
    if (file.size === 0) {
      setImportError("That PDF is empty, so there is nothing to show.")
      setImportNotice(null)
      return
    }
    // Uploading replaces the open document and clears everything that belonged to the previous one.
    setImportError(null)
    setPdfSource({ name: file.name, blob: file })
    setPage(0)
    setZoom(100)
    setSearch("")
    setNotes([])
    setNote("")
    setIsEditing(false)
    setEditText("")
    setHighlightMode(false)
    setHighlights({})
    setSaved(false)
    setRoomOpen(false)
    setImportNotice(`Opened ${file.name}. Rendered natively in the workspace.`)
    window.setTimeout(() => setImportNotice(null), 5000)
  }

  const addNote = () => {
    if (!note.trim()) return
    setNotes((items) => [...items, note.trim()])
    setNote("")
  }

  const downloadCopy = async () => {
    if (downloading) return
    setDownloading(true)
    try {
      if (pdfSource) {
        downloadBlob(pdfSource.blob, pdfSource.name)
      } else {
        downloadBlob(await buildPdfBlob(pdfPages), SAMPLE_PDF_NAME)
      }
    } finally {
      setDownloading(false)
    }
  }

  const printCurrentPdf = async () => {
    if (printing) return
    if (!loadedPdf) {
      window.print()
      return
    }
    setPrinting(true)
    try {
      await printPdfDocument(loadedPdf.doc)
    } finally {
      setPrinting(false)
    }
  }

  const updateLine = (lineIndex: number, value: string) => {
    setPdfPages((items) =>
      items.map((item, index) =>
        index === safePage ? { ...item, lines: item.lines.map((line, idx) => (idx === lineIndex ? value : line)) } : item,
      ),
    )
  }

  const addTextBox = () => {
    const text = editText.trim()
    if (!text || pdfSource) return
    setPdfPages((items) =>
      items.map((item, index) => (index === safePage ? { ...item, lines: [...item.lines, text] } : item)),
    )
    setEditText("")
  }

  const saveEdits = () => {
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1800)
  }

  const editableClass = "rounded px-1 ring-1 ring-primary/30 outline-none focus:ring-primary"

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#151516]">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          openFile(event.target.files?.[0])
          event.target.value = ""
        }}
      />
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300">
            <FileText className="size-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">notjustanpdf</h1>
            <p className="hidden text-[11px] text-muted-foreground sm:block">Secure PDF workspace</p>
          </div>
          <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[10px] text-emerald-300 2xl:flex">
            <ShieldCheck className="size-3" /> Protected workspace
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={() => inputRef.current?.click()}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Upload className="size-3.5" /> Upload PDF
          </button>
          <button
            onClick={() => setIsEditing((value) => !value)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
              isEditing ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <FileText className="size-3.5" /> {isEditing ? "Exit editor" : "Edit PDF"}
          </button>
          <button
            onClick={() => setRoomOpen((open) => !open)}
            disabled={roomActive}
            aria-pressed={roomOpen}
            title={roomActive ? "Leave the room before closing the multi editor" : undefined}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Users className="size-3.5" /> <span className="hidden md:inline">Multi editor</span>
          </button>
          <button
            onClick={() => void downloadCopy()}
            disabled={downloading}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <Download className="size-3.5" /> {downloading ? "Preparing…" : "Download"}
          </button>
        </div>
      </header>

      {importError && (
        <div role="alert" className="flex shrink-0 items-center justify-between gap-3 border-b border-rose-400/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          <span>{importError}</span>
          <button onClick={() => setImportError(null)} aria-label="Dismiss upload error" className="text-rose-200/70 hover:text-rose-100">
            <X className="size-3.5" />
          </button>
        </div>
      )}
      {importNotice && (
        <div role="status" className="shrink-0 border-b border-emerald-400/20 bg-emerald-400/10 px-4 py-2 text-xs text-emerald-200">
          {importNotice}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-48 shrink-0 flex-col border-r border-border bg-sidebar p-3 lg:flex">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Pages</span>
            <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {loadingPdf ? "…" : totalPages}
            </span>
          </div>
          <div className="scroll-thin flex flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
            {pdfSource ? (
              loadingPdf ? (
                <div className="flex flex-col gap-2.5">
                  {[0, 1, 2].map((skeleton) => (
                    <div key={skeleton} className="rounded-lg border border-border bg-card/40 p-2">
                      <div className="aspect-[1/1.3] w-full animate-pulse rounded-[3px] bg-white/10" />
                      <div className="mt-2 h-2.5 w-12 animate-pulse rounded bg-white/10" />
                    </div>
                  ))}
                </div>
              ) : loadedPdf ? (
                Array.from({ length: loadedPdf.numPages }, (_, index) => (
                  <NativePdfThumbnail
                    key={`${pdfSource.name}-${index}`}
                    doc={loadedPdf.doc}
                    pageNumber={index + 1}
                    pageSize={loadedPdf.pageSizes[index] ?? { width: 612, height: 792 }}
                    active={safePage === index}
                    hasMatch={Boolean(query) && matchingPages.includes(index)}
                    onClick={() => jumpToPage(index)}
                  />
                ))
              ) : (
                <div className="rounded-lg border border-border bg-card/40 p-3 text-[11px] text-muted-foreground">
                  No pages could be previewed.
                </div>
              )
            ) : (
              pdfPages.map((item, index) => (
                <button
                  key={`${item.title}-${index}`}
                  onClick={() => jumpToPage(index)}
                  className={cn(
                    "group rounded-lg border p-2 text-left transition-all",
                    safePage === index ? "border-primary/60 bg-primary/10" : "border-border bg-card/50 hover:border-muted-foreground/40",
                  )}
                >
                  <div className="mb-2 flex aspect-[1/1.38] flex-col gap-1 overflow-hidden rounded border border-border bg-[#f7f7f5] p-2 text-[6px] leading-tight text-[#252525] shadow-sm">
                    <div className="mb-1 h-1 w-1/2 rounded bg-[#252525]" />
                    {item.lines.map((line, lineIndex) => (
                      <span key={`${line}-${lineIndex}`} className="truncate">{line}</span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between px-1">
                    <span className="truncate text-[11px] text-muted-foreground">{index + 1}. {item.title}</span>
                    {safePage === index && <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
                  </div>
                </button>
              ))
            )}
          </div>
          <div className="mt-3 rounded-lg border border-border bg-card/60 p-3 text-[11px] leading-relaxed text-muted-foreground">
            <p className="mb-1 font-medium text-foreground">Native rendering</p>
            Uploaded PDFs render directly on the canvas with no embedded browser viewer.
          </div>
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col bg-[#1b1b1d]">
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-border/70 px-4">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-xs text-muted-foreground" title={activeName}>{activeName}</span>
              {pdfSource && (
                <span className="shrink-0 rounded bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  Imported
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                className="flex size-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                aria-label="Print PDF"
                disabled={printing}
                onClick={() => void printCurrentPdf()}
              >
                {printing ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
              </button>
              <span className="mx-1 h-4 w-px bg-border" />
              <button
                className="flex size-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(50, z - 10))}
              >
                <Minus className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(100)}
                title="Reset zoom to 100%"
                className="w-11 rounded py-0.5 text-center text-[11px] tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {zoom}%
              </button>
              <button
                className="flex size-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(200, z + 10))}
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>

          {roomOpen ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <MultiEditor variant="pdf" starter={PDF_ROOM_STARTER} onRoomActiveChange={setRoomActive} />
            </div>
          ) : (
            <>
              {isEditing && (
                <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-primary/20 bg-primary/5 px-4 py-2">
                  <span className="text-[11px] font-medium text-primary">Edit mode</span>
                  {editablePage ? (
                    <>
                      <span className="hidden text-[11px] text-muted-foreground sm:inline">
                        {highlightMode ? "Click a text block to toggle its highlight." : "Click text to edit, or add a new line."}
                      </span>
                      <input
                        aria-label="Text to add to the page"
                        value={editText}
                        onChange={(event) => setEditText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.nativeEvent.isComposing) addTextBox()
                        }}
                        placeholder="Text to add…"
                        className="ml-auto w-36 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                      />
                      <button onClick={addTextBox} className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground">
                        Add text
                      </button>
                      <button
                        onClick={() => setHighlightMode((value) => !value)}
                        aria-pressed={highlightMode}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 text-xs",
                          highlightMode ? "border-amber-300/50 bg-amber-300/10 text-amber-200" : "border-border text-muted-foreground hover:bg-accent",
                        )}
                      >
                        Highlight
                      </button>
                      <button onClick={saveEdits} className="rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent">
                        {saved ? "Saved" : "Save edits"}
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">
                      Imported PDFs preserve their original typography and layout, so text is read-only. Use the notes panel to annotate.
                    </span>
                  )}
                </div>
              )}

              <div
                ref={scrollRef}
                className="scroll-thin relative flex min-h-0 flex-1 overflow-auto p-6 md:p-8"
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDropActive(true)
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDropActive(false)
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  setIsDropActive(false)
                  openFile(event.dataTransfer.files[0])
                }}
              >
                {isDropActive && (
                  <div className="absolute inset-5 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-background/85 text-sm font-medium text-primary backdrop-blur-sm">
                    Drop a PDF to open it natively
                  </div>
                )}

                {pdfSource ? (
                  <div className="mx-auto flex min-h-full w-max min-w-full flex-col items-center gap-6 pb-8">
                    {loadingPdf && (
                      <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm text-muted-foreground">
                        <Loader2 className="size-6 animate-spin text-primary" />
                        <span>Rendering {pdfSource.name}…</span>
                      </div>
                    )}
                    {pdfLoadError && (
                      <div className="my-16 max-w-md rounded-xl border border-rose-400/30 bg-rose-500/10 p-6 text-center">
                        <p className="text-sm font-medium text-rose-200">Unable to display PDF</p>
                        <p className="mt-2 text-xs leading-relaxed text-rose-200/80">{pdfLoadError}</p>
                        <button
                          type="button"
                          onClick={() => inputRef.current?.click()}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                        >
                          <Upload className="size-3.5" /> Upload another PDF
                        </button>
                      </div>
                    )}
                    {loadedPdf &&
                      Array.from({ length: loadedPdf.numPages }, (_, index) => (
                        <NativePdfPageCanvas
                          key={`${pdfSource.name}-page-${index + 1}`}
                          doc={loadedPdf.doc}
                          pageNumber={index + 1}
                          pageSize={loadedPdf.pageSizes[index] ?? { width: 612, height: 792 }}
                          baseWidth={fitWidth}
                          zoom={zoom}
                          searchQuery={query}
                          registerRef={(el) => {
                            pageRefs.current[index + 1] = el
                          }}
                        />
                      ))}
                  </div>
                ) : currentPage ? (
                  <div className="mx-auto flex w-full justify-center">
                    <div
                      className="w-full max-w-[680px] rounded-sm bg-[#fcfcfa] px-12 py-16 text-[#242424] shadow-2xl"
                      style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top center" }}
                    >
                      <div className="mb-10 flex items-center justify-between border-b border-[#deded9] pb-5 text-[10px] uppercase tracking-[0.2em] text-[#8c8c86]">
                        <span>notjustanoffice</span>
                        <span>{safePage + 1} / {pdfPages.length}</span>
                      </div>
                      <h2
                        contentEditable={isEditing && editablePage}
                        suppressContentEditableWarning
                        onClick={() => toggleHighlight(0)}
                        onBlur={(event) => updateLine(0, event.currentTarget.textContent ?? "")}
                        className={cn("mb-3 text-4xl font-semibold tracking-tight outline-none", isEditing && editablePage && editableClass, searchClass(currentPage.lines[0] ?? ""), highlightClass(0))}
                      >
                        {currentPage.lines[0]}
                      </h2>
                      <p
                        contentEditable={isEditing && editablePage}
                        suppressContentEditableWarning
                        onClick={() => toggleHighlight(1)}
                        onBlur={(event) => updateLine(1, event.currentTarget.textContent ?? "")}
                        className={cn("mb-10 text-lg text-[#666660] outline-none", isEditing && editablePage && editableClass, searchClass(currentPage.lines[1] ?? ""), highlightClass(1))}
                      >
                        {currentPage.lines[1] ?? ""}
                      </p>
                      <div className="flex flex-col gap-4 text-sm leading-7 text-[#474741]">
                        {currentPage.lines.slice(2).map((line, index) => (
                          <p
                            key={`line-${safePage}-${index + 2}`}
                            contentEditable={isEditing && editablePage}
                            suppressContentEditableWarning
                            onClick={() => toggleHighlight(index + 2)}
                            onBlur={(event) => updateLine(index + 2, event.currentTarget.textContent ?? "")}
                            className={cn("outline-none", isEditing && editablePage && editableClass, searchClass(line), highlightClass(index + 2))}
                          >
                            {line}
                          </p>
                        ))}
                        <div className="mt-12 h-28 rounded bg-[#f0f0ec]" />
                        <div className="h-2 w-4/5 rounded bg-[#e4e4df]" />
                        <div className="h-2 w-3/5 rounded bg-[#e4e4df]" />
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex h-11 shrink-0 items-center justify-center gap-3 border-t border-border/70 px-4">
                <button
                  disabled={totalPages <= 1 || safePage === 0}
                  onClick={() => jumpToPage(safePage - 1)}
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30"
                >
                  <ChevronLeft className="size-3.5" /> Previous
                </button>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {totalPages > 0 ? `Page ${safePage + 1} of ${totalPages}` : loadingPdf ? "Loading…" : "0 pages"}
                </span>
                <button
                  disabled={totalPages <= 1 || safePage >= totalPages - 1}
                  onClick={() => jumpToPage(safePage + 1)}
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30"
                >
                  Next <ChevronRight className="size-3.5" />
                </button>
              </div>
            </>
          )}
        </main>

        <aside className={cn("hidden w-64 shrink-0 flex-col border-l border-border bg-sidebar", !roomOpen && "xl:flex")}>
          <div className="border-b border-border px-4 py-3">
            <p className="text-xs font-semibold">PDF tools</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Review and annotate safely</p>
          </div>
          <div className="flex flex-col gap-2 p-4">
            <button
              onClick={() => {
                setIsEditing(true)
                setHighlightMode((value) => !value)
              }}
              aria-pressed={highlightMode && isEditing}
              className={cn(
                "flex items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent",
                highlightMode && isEditing ? "border-amber-300/50 bg-amber-300/10" : "border-border bg-card/50",
              )}
            >
              <Highlighter className="size-4 text-amber-300" />
              <span>
                <span className="block text-xs font-medium">Highlight</span>
                <span className="text-[10px] text-muted-foreground">
                  {highlightMode && isEditing ? "Highlight mode is on" : pdfSource ? "Available on editable docs" : "Mark important text"}
                </span>
              </span>
            </button>
            <button
              onClick={() => document.getElementById("pdf-note-input")?.focus()}
              className="flex items-center gap-3 rounded-lg border border-border bg-card/50 p-3 text-left transition-colors hover:bg-accent"
            >
              <StickyNote className="size-4 text-sky-300" />
              <span>
                <span className="block text-xs font-medium">Add annotation</span>
                <span className="text-[10px] text-muted-foreground">Keep a private note</span>
              </span>
            </button>
          </div>
          <div className="mt-2 border-t border-border px-4 py-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Notes</p>
            <div className="flex gap-2">
              <input
                id="pdf-note-input"
                aria-label="New note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) addNote()
                }}
                placeholder="Add a note..."
                className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary"
              />
              <button onClick={addNote} className="rounded-md bg-primary px-2 text-xs text-primary-foreground">
                Add
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-2">
              {notes.map((item, index) => (
                <div key={`${item}-${index}`} className="flex gap-2 rounded-md bg-card p-2 text-[11px] text-muted-foreground">
                  <StickyNote className="mt-0.5 size-3 shrink-0 text-sky-300" />
                  <span className="min-w-0 break-words">{item}</span>
                  <button
                    onClick={() => setNotes((items) => items.filter((_, i) => i !== index))}
                    className="ml-auto self-start text-muted-foreground hover:text-foreground"
                    aria-label="Remove note"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-auto border-t border-border p-4">
            <label className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5">
              <Search className="size-3.5 text-muted-foreground" />
              <input
                aria-label="Search document"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) goToNextMatch()
                }}
                placeholder="Search document"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              )}
            </label>
            {query ? (
              matchCount > 0 ? (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-[10px] text-muted-foreground">
                    {matchCount} match{matchCount === 1 ? "" : "es"} on page{matchingPages.length === 1 ? "" : "s"}{" "}
                    {matchingPages.map((pageIndex) => pageIndex + 1).join(", ")}
                  </p>
                  <button
                    type="button"
                    onClick={goToNextMatch}
                    className="shrink-0 rounded border border-border px-2 py-1 text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    Next match
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-[10px] text-muted-foreground">
                  {"No matches for “"}{search.trim()}{"”"}
                </p>
              )
            ) : (
              <p className="mt-2 text-[10px] text-muted-foreground">
                {pdfSource ? "Search across all pages in this PDF." : "Search is ready"}
              </p>
            )}
          </div>
        </aside>
      </div>
    </section>
  )
}

export default PdfApp
