"use client"

import { useEffect, useRef, useState } from "react"
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist"
import { cn } from "@/lib/utils"

type PdfHighlightRect = {
  left: number
  top: number
  width: number
  height: number
}

export interface LoadedPdf {
  doc: PDFDocumentProxy
  destroy: () => Promise<void>
  numPages: number
  pageTexts: string[]
  pageSizes: { width: number; height: number }[]
}

const DEFAULT_PAGE_SIZE = { width: 612, height: 792 }
const MAX_SEARCH_HIGHLIGHTS_PER_PAGE = 60

let workerConfigured = false

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist")
  if (!workerConfigured && typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"
    workerConfigured = true
  }
  return pdfjs
}

export async function loadPdfFromBlob(blob: Blob): Promise<LoadedPdf> {
  const pdfjs = await getPdfJs()
  const data = new Uint8Array(await blob.arrayBuffer())
  const task = pdfjs.getDocument({ data })
  const doc = await task.promise
  const pageSizes: { width: number; height: number }[] = []
  const pageTexts: string[] = []

  for (let i = 1; i <= doc.numPages; i++) {
    try {
      const pdfPage = await doc.getPage(i)
      const viewport = pdfPage.getViewport({ scale: 1 })
      pageSizes.push({ width: viewport.width, height: viewport.height })
      const content = await pdfPage.getTextContent()
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
      pageTexts.push(text)
    } catch {
      pageSizes.push(DEFAULT_PAGE_SIZE)
      pageTexts.push("")
    }
  }

  return { doc, destroy: () => task.destroy(), numPages: doc.numPages, pageTexts, pageSizes }
}

function isCancelledError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: string }).name === "RenderingCancelledException"
  )
}

export function NativePdfThumbnail({
  doc,
  pageNumber,
  pageSize,
  active,
  hasMatch,
  onClick,
}: {
  doc: PDFDocumentProxy
  pageNumber: number
  pageSize: { width: number; height: number }
  active: boolean
  hasMatch?: boolean
  onClick: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    let renderTask: RenderTask | null = null
    setReady(false)

    const render = async () => {
      try {
        const pdfPage = await doc.getPage(pageNumber)
        if (cancelled) return
        const canvas = canvasRef.current
        if (!canvas) return
        const baseViewport = pdfPage.getViewport({ scale: 1 })
        const targetCssWidth = 152
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const scale = (targetCssWidth / baseViewport.width) * dpr
        const viewport = pdfPage.getViewport({ scale })

        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))

        renderTask = pdfPage.render({ canvas, viewport })
        await renderTask.promise
        if (!cancelled) setReady(true)
      } catch (error) {
        if (!isCancelledError(error) && !cancelled) setReady(false)
      }
    }

    void render()
    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [doc, pageNumber])

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group w-full rounded-lg border p-2 text-left transition-all",
        active
          ? "border-primary/70 bg-primary/10 shadow-sm shadow-primary/10"
          : "border-border bg-card/50 hover:border-muted-foreground/40 hover:bg-card",
      )}
    >
      <div
        className="relative mb-2 w-full overflow-hidden rounded-[3px] border border-white/10 bg-white shadow-sm"
        style={{ aspectRatio: `${pageSize.width} / ${pageSize.height}` }}
      >
        <canvas
          ref={canvasRef}
          className={cn("block h-full w-full transition-opacity duration-200", ready ? "opacity-100" : "opacity-0")}
        />
        {!ready && <div className="absolute inset-0 animate-pulse bg-[#ecece8]" />}
      </div>
      <div className="flex items-center justify-between px-0.5">
        <span className={cn("text-[11px] font-medium", active ? "text-foreground" : "text-muted-foreground")}>
          Page {pageNumber}
        </span>
        <span className="flex items-center gap-1.5">
          {hasMatch && (
            <span className="rounded bg-amber-300/20 px-1 py-0.5 text-[9px] font-medium text-amber-200">Match</span>
          )}
          {active && <span className="size-1.5 rounded-full bg-primary" />}
        </span>
      </div>
    </button>
  )
}

export function NativePdfPageCanvas({
  doc,
  pageNumber,
  pageSize,
  baseWidth,
  zoom,
  searchQuery,
  registerRef,
}: {
  doc: PDFDocumentProxy
  pageNumber: number
  pageSize: { width: number; height: number }
  baseWidth: number
  zoom: number
  searchQuery?: string
  registerRef?: (el: HTMLDivElement | null) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [rendered, setRendered] = useState(false)
  const [shouldRender, setShouldRender] = useState(pageNumber <= 3)
  const [highlights, setHighlights] = useState<PdfHighlightRect[]>([])

  const cssWidth = Math.max(240, Math.round(baseWidth * (zoom / 100)))
  const cssHeight = Math.round(cssWidth * (pageSize.height / pageSize.width))

  useEffect(() => {
    const el = containerRef.current
    if (!el || shouldRender) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldRender(true)
          observer.disconnect()
        }
      },
      { rootMargin: "700px 0px" },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [shouldRender])

  useEffect(() => {
    if (!shouldRender) return
    let cancelled = false
    let renderTask: RenderTask | null = null

    const renderPage = async () => {
      try {
        const pdfPage = await doc.getPage(pageNumber)
        if (cancelled) return
        const canvas = canvasRef.current
        if (!canvas) return

        const baseViewport = pdfPage.getViewport({ scale: 1 })
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
        const scale = (cssWidth / baseViewport.width) * dpr
        const viewport = pdfPage.getViewport({ scale })

        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))

        renderTask = pdfPage.render({ canvas, viewport })
        await renderTask.promise
        if (!cancelled) setRendered(true)
      } catch (error) {
        if (!isCancelledError(error) && !cancelled) setRendered(false)
      }
    }

    void renderPage()
    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [doc, pageNumber, cssWidth, shouldRender])

  useEffect(() => {
    const normalized = searchQuery?.trim().toLowerCase() ?? ""
    if (!normalized || !shouldRender) {
      setHighlights([])
      return
    }
    let cancelled = false
    const computeHighlights = async () => {
      try {
        const pdfPage = await doc.getPage(pageNumber)
        const viewport = pdfPage.getViewport({ scale: 1 })
        const content = await pdfPage.getTextContent()
        if (cancelled) return

        const rects: PdfHighlightRect[] = []
        for (const item of content.items) {
          if (rects.length >= MAX_SEARCH_HIGHLIGHTS_PER_PAGE) break
          if (!("str" in item) || !item.str) continue
          const lower = item.str.toLowerCase()
          let idx = lower.indexOf(normalized)
          if (idx === -1) continue

          const [, , , sy, tx, ty] = item.transform
          const itemHeight = Math.max(Math.abs(item.height || sy || 10), 6)
          const itemWidth = item.width || 0

          while (idx !== -1 && rects.length < MAX_SEARCH_HIGHLIGHTS_PER_PAGE) {
            const startRatio = item.str.length > 0 ? idx / item.str.length : 0
            const endRatio = item.str.length > 0 ? (idx + normalized.length) / item.str.length : 1
            const x = tx + itemWidth * startRatio
            const w = Math.max(itemWidth * (endRatio - startRatio), 6)
            const [vx1, vy1] = viewport.convertToViewportPoint(x, ty)
            const [vx2, vy2] = viewport.convertToViewportPoint(x + w, ty + itemHeight)
            const left = (Math.min(vx1, vx2) / viewport.width) * 100
            const top = (Math.min(vy1, vy2) / viewport.height) * 100
            const width = (Math.abs(vx2 - vx1) / viewport.width) * 100
            const height = (Math.abs(vy2 - vy1) / viewport.height) * 100
            rects.push({ left, top, width, height })
            idx = lower.indexOf(normalized, idx + normalized.length)
          }
        }
        setHighlights(rects)
      } catch {
        if (!cancelled) setHighlights([])
      }
    }
    void computeHighlights()
    return () => {
      cancelled = true
    }
  }, [doc, pageNumber, searchQuery, shouldRender])

  return (
    <div
      ref={(el) => {
        containerRef.current = el
        registerRef?.(el)
      }}
      data-page-number={pageNumber}
      style={{ width: cssWidth, height: cssHeight }}
      className="relative shrink-0 scroll-mt-6 overflow-hidden rounded-[4px] bg-white shadow-[0_18px_50px_-12px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
    >
      <canvas
        ref={canvasRef}
        className={cn("block h-full w-full transition-opacity duration-200", rendered ? "opacity-100" : "opacity-0")}
      />
      {!rendered && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#fafaf8] text-xs text-[#8a8a84]">
          Rendering page {pageNumber}…
        </div>
      )}
      {highlights.length > 0 && (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {highlights.map((rect, index) => (
            <span
              key={index}
              className="absolute rounded-[2px] bg-amber-300/45 ring-1 ring-amber-500/40"
              style={{
                left: `${rect.left}%`,
                top: `${rect.top}%`,
                width: `${rect.width}%`,
                height: `${rect.height}%`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export async function printPdfDocument(doc: PDFDocumentProxy) {
  const images: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const pdfPage = await doc.getPage(i)
    const viewport = pdfPage.getViewport({ scale: 2 })
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    await pdfPage.render({ canvas, viewport }).promise
    images.push(canvas.toDataURL("image/png"))
  }

  const iframe = document.createElement("iframe")
  iframe.style.position = "fixed"
  iframe.style.right = "0"
  iframe.style.bottom = "0"
  iframe.style.width = "0"
  iframe.style.height = "0"
  iframe.style.border = "0"
  iframe.setAttribute("aria-hidden", "true")
  document.body.appendChild(iframe)

  const docObj = iframe.contentDocument
  if (!docObj) {
    iframe.remove()
    return
  }

  const pagesHtml = images
    .map((src) => `<div class="page"><img src="${src}" alt="" /></div>`)
    .join("")
  docObj.open()
  docObj.write(`<!doctype html><html><head><title>Print PDF</title><style>
    @page { margin: 0; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #fff; }
    .page { page-break-after: always; display: flex; justify-content: center; align-items: flex-start; }
    .page:last-child { page-break-after: auto; }
    img { width: 100%; height: auto; display: block; }
  </style></head><body>${pagesHtml}</body></html>`)
  docObj.close()

  const triggerPrint = () => {
    iframe.contentWindow?.focus()
    iframe.contentWindow?.print()
    window.setTimeout(() => iframe.remove(), 1500)
  }

  const imgs = Array.from(docObj.querySelectorAll("img"))
  await Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.onload = () => resolve()
            img.onerror = () => resolve()
          }),
    ),
  )
  triggerPrint()
}
