"use client"

import { useEffect, useRef, useState } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Highlighter,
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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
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
  const [importNotice, setImportNotice] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [roomOpen, setRoomOpen] = useState(false)
  const [roomActive, setRoomActive] = useState(false)

  const safePage = Math.min(page, Math.max(pdfPages.length - 1, 0))
  const currentPage = pdfPages[safePage]
  const editablePage = !pdfSource
  const activeName = pdfSource ? pdfSource.name : SAMPLE_PDF_NAME

  const query = pdfSource ? "" : search.trim().toLowerCase()
  const pageMatches = (item: PdfPage) =>
    item.title.toLowerCase().includes(query) || item.lines.some((line) => line.toLowerCase().includes(query))
  const matchingPages = query ? pdfPages.reduce<number[]>((pages, item, index) => (pageMatches(item) ? [...pages, index] : pages), []) : []
  const matchCount = query
    ? pdfPages.reduce(
        (total, item) =>
          total + (item.title.toLowerCase().includes(query) ? 1 : 0) + item.lines.filter((line) => line.toLowerCase().includes(query)).length,
        0,
      )
    : 0
  const lineMatches = (line: string) => Boolean(query) && line.toLowerCase().includes(query)
  const searchClass = (line: string) => (lineMatches(line) ? "rounded bg-[#fff2a8] px-0.5" : "")
  const goToNextMatch = () => {
    if (!matchingPages.length) return
    setPage(matchingPages.find((pageIndex) => pageIndex > safePage) ?? matchingPages[0])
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
    if (!pdfSource) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(pdfSource.blob)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [pdfSource])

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
    setImportNotice(`Opened ${file.name}. It replaced the previous document and keeps its original PDF style.`)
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
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300"><FileText className="size-4" /></div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">notjustanpdf</h1>
            <p className="text-[11px] text-muted-foreground">Secure PDF workspace</p>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[10px] text-emerald-300 sm:flex"><ShieldCheck className="size-3" /> Protected workspace</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => inputRef.current?.click()} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"><Upload className="size-3.5" /> Upload PDF</button>
          <button onClick={() => setIsEditing((value) => !value)} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors", isEditing ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-accent hover:text-foreground")}><FileText className="size-3.5" /> {isEditing ? "Exit editor" : "Edit PDF"}</button>
          <button onClick={() => setRoomOpen((open) => !open)} disabled={roomActive} aria-pressed={roomOpen} title={roomActive ? "Leave the room before closing the multi editor" : undefined} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"><Users className="size-3.5" /> Multi editor</button>
          <button onClick={() => void downloadCopy()} disabled={downloading} className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"><Download className="size-3.5" /> {downloading ? "Preparing…" : "Download"}</button>
        </div>
      </header>

      {importError && (
        <div role="alert" className="flex shrink-0 items-center justify-between gap-3 border-b border-rose-400/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          <span>{importError}</span>
          <button onClick={() => setImportError(null)} aria-label="Dismiss upload error" className="text-rose-200/70 hover:text-rose-100"><X className="size-3.5" /></button>
        </div>
      )}
      {importNotice && (
        <div role="status" className="shrink-0 border-b border-emerald-400/20 bg-emerald-400/10 px-4 py-2 text-xs text-emerald-200">{importNotice}</div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-48 shrink-0 flex-col border-r border-border bg-sidebar p-3 lg:flex">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Pages</span>
            <span className="text-[10px] text-muted-foreground">{pdfSource ? "PDF" : pdfPages.length}</span>
          </div>
          <div className="scroll-thin flex flex-col gap-3 overflow-y-auto">
            {pdfSource ? (
              <div className="rounded-lg border border-primary/50 bg-primary/10 p-3">
                <div className="flex justify-center rounded border border-border bg-[#f7f7f5] p-3 text-rose-500 shadow-sm"><FileText className="size-6" /></div>
                <p className="mt-2 truncate text-[11px] font-medium text-foreground" title={pdfSource.name}>{pdfSource.name}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">Opened PDF. The previous document was replaced and this file keeps its own styling.</p>
              </div>
            ) : (
              pdfPages.map((item, index) => (
                <button key={`${item.title}-${index}`} onClick={() => setPage(index)} className={cn("group rounded-lg border p-2 text-left transition-all", safePage === index ? "border-primary/60 bg-primary/10" : "border-border bg-card/50 hover:border-muted-foreground/40")}>
                  <div className="mb-2 flex aspect-[1/1.38] flex-col gap-1 overflow-hidden rounded border border-border bg-[#f7f7f5] p-2 text-[6px] leading-tight text-[#252525] shadow-sm"><div className="mb-1 h-1 w-1/2 rounded bg-[#252525]" />{item.lines.map((line, lineIndex) => <span key={`${line}-${lineIndex}`} className="truncate">{line}</span>)}</div>
                  <div className="flex items-center justify-between px-1"><span className="text-[11px] text-muted-foreground">{index + 1}. {item.title}</span>{safePage === index && <span className="size-1.5 rounded-full bg-primary" />}</div>
                </button>
              ))
            )}
          </div>
          <div className="mt-auto rounded-lg border border-border bg-card/60 p-3 text-[11px] leading-relaxed text-muted-foreground"><p className="mb-1 font-medium text-foreground">Safe import</p>Uploads replace the open PDF. Editing is disabled for suspicious or unsupported files.</div>
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col bg-[#1b1b1d]">
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-border/70 px-4">
            <div className="flex min-w-0 items-center gap-2"><span className="truncate text-xs text-muted-foreground">{activeName}</span>{pdfSource && <span className="rounded bg-emerald-400/10 px-1.5 py-0.5 text-[10px] text-emerald-300">Imported</span>}</div>
            <div className="flex items-center gap-1"><button className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-accent" aria-label="Print PDF" onClick={() => window.print()}><Printer className="size-3.5" /></button><span className="mx-1 h-4 w-px bg-border" /><button className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-accent" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(60, z - 10))}><Minus className="size-3.5" /></button><span className="w-10 text-center text-[11px] text-muted-foreground">{zoom}%</span><button className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-accent" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(180, z + 10))}><Plus className="size-3.5" /></button></div>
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
                      <span className="hidden text-[11px] text-muted-foreground sm:inline">{highlightMode ? "Click a text block to toggle its highlight." : "Click text to edit, or add a new line."}</span>
                      <input aria-label="Text to add to the page" value={editText} onChange={(event) => setEditText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) addTextBox() }} placeholder="Text to add…" className="ml-auto w-36 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary" />
                      <button onClick={addTextBox} className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground">Add text</button>
                      <button onClick={() => setHighlightMode((value) => !value)} aria-pressed={highlightMode} className={cn("rounded-md border px-2.5 py-1.5 text-xs", highlightMode ? "border-amber-300/50 bg-amber-300/10 text-amber-200" : "border-border text-muted-foreground hover:bg-accent")}>Highlight</button>
                      <button onClick={saveEdits} className="rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent">{saved ? "Saved" : "Save edits"}</button>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">Imported PDFs keep their original style, so text is read-only. Use the notes panel for annotations, or upload another PDF to replace this one.</span>
                  )}
                </div>
              )}
              <div className="scroll-thin relative flex min-h-0 flex-1 items-start justify-center overflow-auto p-6 md:p-10" onDragOver={(event) => { event.preventDefault(); setIsDropActive(true) }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDropActive(false) }} onDrop={(event) => { event.preventDefault(); setIsDropActive(false); openFile(event.dataTransfer.files[0]) }}>
                {isDropActive && <div className="absolute inset-5 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/10 text-sm font-medium text-primary">Drop a PDF to open it safely</div>}
                {previewUrl ? (
                  <iframe title={`Preview of ${activeName}`} src={previewUrl} className="h-full min-h-[620px] w-full max-w-4xl rounded-lg bg-white shadow-2xl" />
                ) : currentPage ? (
                  <div className="w-full max-w-[680px] rounded-sm bg-[#fcfcfa] px-12 py-16 text-[#242424] shadow-2xl" style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top center" }}>
                    <div className="mb-10 flex items-center justify-between border-b border-[#deded9] pb-5 text-[10px] uppercase tracking-[0.2em] text-[#8c8c86]"><span>notjustanoffice</span><span>{safePage + 1} / {pdfPages.length}</span></div>
                    <h2 contentEditable={isEditing && editablePage} suppressContentEditableWarning onClick={() => toggleHighlight(0)} onBlur={(event) => updateLine(0, event.currentTarget.textContent ?? "")} className={cn("mb-3 text-4xl font-semibold tracking-tight outline-none", isEditing && editablePage && editableClass, searchClass(currentPage.lines[0] ?? ""), highlightClass(0))}>{currentPage.lines[0]}</h2>
                    <p contentEditable={isEditing && editablePage} suppressContentEditableWarning onClick={() => toggleHighlight(1)} onBlur={(event) => updateLine(1, event.currentTarget.textContent ?? "")} className={cn("mb-10 text-lg text-[#666660] outline-none", isEditing && editablePage && editableClass, searchClass(currentPage.lines[1] ?? ""), highlightClass(1))}>{currentPage.lines[1] ?? ""}</p>
                    <div className="flex flex-col gap-4 text-sm leading-7 text-[#474741]">
                      {currentPage.lines.slice(2).map((line, index) => (
                        <p key={`line-${safePage}-${index + 2}`} contentEditable={isEditing && editablePage} suppressContentEditableWarning onClick={() => toggleHighlight(index + 2)} onBlur={(event) => updateLine(index + 2, event.currentTarget.textContent ?? "")} className={cn("outline-none", isEditing && editablePage && editableClass, searchClass(line), highlightClass(index + 2))}>{line}</p>
                      ))}
                      <div className="mt-12 h-28 rounded bg-[#f0f0ec]" />
                      <div className="h-2 w-4/5 rounded bg-[#e4e4df]" />
                      <div className="h-2 w-3/5 rounded bg-[#e4e4df]" />
                    </div>
                  </div>
                ) : null}
              </div>
              {pdfSource ? (
                <div className="flex h-11 shrink-0 items-center justify-center gap-2 border-t border-border/70 text-[11px] text-muted-foreground"><FileText className="size-3.5" /> {pdfSource.name} · original PDF styling preserved</div>
              ) : (
                <div className="flex h-11 shrink-0 items-center justify-center gap-3 border-t border-border/70"><button disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent disabled:opacity-30"><ChevronLeft className="size-3.5" /> Previous</button><span className="text-[11px] text-muted-foreground">Page {safePage + 1} of {pdfPages.length}</span><button disabled={safePage >= pdfPages.length - 1} onClick={() => setPage((p) => Math.min(pdfPages.length - 1, p + 1))} className="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent disabled:opacity-30">Next <ChevronRight className="size-3.5" /></button></div>
              )}
            </>
          )}
        </main>

        <aside className={cn("hidden w-64 shrink-0 flex-col border-l border-border bg-sidebar", !roomOpen && "xl:flex")}>
          <div className="border-b border-border px-4 py-3"><p className="text-xs font-semibold">PDF tools</p><p className="mt-0.5 text-[11px] text-muted-foreground">Review and annotate safely</p></div>
          <div className="flex flex-col gap-2 p-4"><button onClick={() => { setIsEditing(true); setHighlightMode((value) => !value) }} aria-pressed={highlightMode && isEditing} className={cn("flex items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent", highlightMode && isEditing ? "border-amber-300/50 bg-amber-300/10" : "border-border bg-card/50")}><Highlighter className="size-4 text-amber-300" /><span><span className="block text-xs font-medium">Highlight</span><span className="text-[10px] text-muted-foreground">{highlightMode && isEditing ? "Highlight mode is on" : "Mark important text"}</span></span></button><button onClick={() => document.getElementById("pdf-note-input")?.focus()} className="flex items-center gap-3 rounded-lg border border-border bg-card/50 p-3 text-left transition-colors hover:bg-accent"><StickyNote className="size-4 text-sky-300" /><span><span className="block text-xs font-medium">Add annotation</span><span className="text-[10px] text-muted-foreground">Keep a private note</span></span></button></div>
          <div className="mt-2 border-t border-border px-4 py-3"><p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Notes</p><div className="flex gap-2"><input id="pdf-note-input" aria-label="New note" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) addNote() }} placeholder="Add a note..." className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary" /><button onClick={addNote} className="rounded-md bg-primary px-2 text-xs text-primary-foreground">Add</button></div><div className="mt-3 flex flex-col gap-2">{notes.map((item, index) => <div key={`${item}-${index}`} className="flex gap-2 rounded-md bg-card p-2 text-[11px] text-muted-foreground"><StickyNote className="mt-0.5 size-3 shrink-0 text-sky-300" />{item}<button onClick={() => setNotes((items) => items.filter((_, i) => i !== index))} className="ml-auto self-start text-muted-foreground hover:text-foreground" aria-label="Remove note"><X className="size-3" /></button></div>)}</div></div>
          <div className="mt-auto border-t border-border p-4"><label className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5"><Search className="size-3.5 text-muted-foreground" /><input aria-label="Search document" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search document" className="min-w-0 flex-1 bg-transparent text-xs outline-none" /></label>{query ? (matchCount > 0 ? <div className="mt-2 flex items-center justify-between gap-2"><p className="text-[10px] text-muted-foreground">{matchCount} match{matchCount === 1 ? "" : "es"} on page{matchingPages.length === 1 ? "" : "s"} {matchingPages.map((pageIndex) => pageIndex + 1).join(", ")}</p><button type="button" onClick={goToNextMatch} className="shrink-0 rounded border border-border px-2 py-1 text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">Next match</button></div> : <p className="mt-2 text-[10px] text-muted-foreground">{"No matches for “"}{search.trim()}{"”"}</p>) : <p className="mt-2 text-[10px] text-muted-foreground">{pdfSource ? "Search works on the sample document. Uploaded PDFs open in their original viewer." : "Search is ready"}</p>}</div>
        </aside>
      </div>
    </section>
  )
}

export default PdfApp
