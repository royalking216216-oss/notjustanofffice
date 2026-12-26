"use client"

import { useEffect, useRef, useState } from "react"
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Download,
  Check,
  ShieldAlert,
  LockKeyhole,
  Upload,
  Users,
  X,
} from "lucide-react"
import { useSuite } from "@/components/suite-context"
import { cn } from "@/lib/utils"
import mammoth from "mammoth/mammoth.browser"
import { buildDocxBlob, buildLegacyDocHtml } from "@/lib/word-export"
import { MultiRoomView } from "@/components/apps/multi-room-view"

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
const ACTIVE_ATTRIBUTE = /^on/i
const ACTIVE_URL = /^(\s)*(javascript|vbscript|data):/i
const RISKY_TAGS = ["script", "iframe", "object", "embed", "form", "link", "meta", "style"]

function containsActiveMarkup(markup: string) {
  const doc = new DOMParser().parseFromString(markup, "text/html")
  if (RISKY_TAGS.some((tag) => doc.getElementsByTagName(tag).length > 0)) return true
  return Array.from(doc.getElementsByTagName("*")).some((node) =>
    Array.from(node.attributes).some(
      (attribute) =>
        ACTIVE_ATTRIBUTE.test(attribute.name) ||
        (/^(href|src|xlink:href)$/i.test(attribute.name) && ACTIVE_URL.test(attribute.value)),
    ),
  )
}

const TOOLS = [
  { cmd: "bold", icon: Bold, label: "Bold" },
  { cmd: "italic", icon: Italic, label: "Italic" },
  { cmd: "underline", icon: Underline, label: "Underline" },
  { cmd: "insertUnorderedList", icon: List, label: "Bullet list" },
  { cmd: "insertOrderedList", icon: ListOrdered, label: "Numbered list" },
  { cmd: "justifyLeft", icon: AlignLeft, label: "Align left" },
  { cmd: "justifyCenter", icon: AlignCenter, label: "Align center" },
  { cmd: "justifyRight", icon: AlignRight, label: "Align right" },
]

export function WordApp() {
  const { docContent, setDocContent, docTitle, setDocTitle } = useSuite()
  const editorRef = useRef<HTMLDivElement>(null)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const [securityWarning, setSecurityWarning] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [readOnly, setReadOnly] = useState(false)
  const [roomOpen, setRoomOpen] = useState(false)
  const [dropActive, setDropActive] = useState(false)

  // Hydrate editor from shared context once on mount / app switch.
  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== docContent) {
      editorRef.current.innerHTML = docContent
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const exec = (cmd: string) => {
    if (readOnly) return
    editorRef.current?.focus()
    document.execCommand(cmd, false)
    setDocContent(editorRef.current?.innerHTML ?? "")
  }

  const safeName = () => (docTitle.trim() || "Untitled Document").replace(/[^\w\s-]/g, "").trim() || "document"

  const triggerDownload = (blob: Blob, ext: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${safeName()}.${ext}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    setDownloadOpen(false)
    setDownloaded(true)
    setTimeout(() => setDownloaded(false), 2000)
  }

  const exportedBody = () => sanitizeImportedHtml(editorRef.current?.innerHTML ?? docContent)
  const displayTitle = () => docTitle.trim() || "Untitled Document"

  const downloadDocx = async () => {
    const blob = await buildDocxBlob(exportedBody(), displayTitle())
    triggerDownload(blob, "docx")
  }

  const downloadDoc = () => {
    const html = buildLegacyDocHtml(exportedBody(), displayTitle())
    triggerDownload(new Blob([html], { type: "application/msword;charset=utf-8" }), "doc")
  }

  const downloadHtml = () => {
    const body = editorRef.current?.innerHTML ?? docContent
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${safeName()}</title><style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;color:#1a1a1a;max-width:740px;margin:48px auto;padding:0 24px;}ul,ol{padding-left:24px;}</style></head><body>${body}</body></html>`
    triggerDownload(new Blob([html], { type: "text/html" }), "html")
  }

  const downloadTxt = () => {
    const text = editorRef.current?.innerText ?? ""
    triggerDownload(new Blob([text], { type: "text/plain" }), "txt")
  }

  const inspectFile = async (file: File): Promise<{ suspicious: boolean; reason?: string; encrypted: boolean }> => {
    const name = file.name.toLowerCase()
    const encrypted = /\.(enc|encrypted|locked)$/i.test(name) || /encrypted/i.test(file.type)
    if (encrypted) return { suspicious: true, encrypted: true, reason: "This file appears to be encrypted or locked. It was opened in read-only mode." }

    if (/\.docx$/i.test(name) || file.type === DOCX_MIME) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const signature = new TextDecoder("latin1").decode(bytes)
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        return { suspicious: true, encrypted: false, reason: "This file does not have a valid DOCX container signature. It was opened in read-only mode." }
      }
      const indicators: Array<[RegExp, string]> = [
        [/vbaProject\.bin/i, "embedded VBA macro"],
        [/activeX|oleObject|embeddings/i, "embedded executable object"],
        [/externalLinks|TargetMode="External"/i, "external link"],
        [/encryptedPackage|EncryptionInfo|EncryptedPackage/i, "encrypted package"],
        [/\.(msi|exe|dll)\b|powershell|wscript|cmd\.exe/i, "executable or script reference"],
      ]
      const match = indicators.find(([pattern]) => pattern.test(signature))
      if (match) return { suspicious: true, encrypted: /encrypt/i.test(match[1]), reason: `Potentially unsafe content detected: ${match[1]}. The document is read-only until you verify it.` }
    }

    if (/\.(html?|svg)$/i.test(name) || file.type.includes("html") || file.type.includes("svg")) {
      const text = await file.text()
      if (containsActiveMarkup(text)) {
        return { suspicious: true, encrypted: false, reason: "Active scripts or embedded content were detected. The document is read-only and unsafe markup will be removed." }
      }
    }
    return { suspicious: false, encrypted: false }
  }

  const sanitizeImportedHtml = (html: string) => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(html, "text/html")
    RISKY_TAGS.forEach((tag) => Array.from(doc.getElementsByTagName(tag)).forEach((node) => node.remove()))
    doc.querySelectorAll("*").forEach((node) => {
      Array.from(node.attributes).forEach((attribute) => {
        if (ACTIVE_ATTRIBUTE.test(attribute.name) || (/^(href|src|xlink:href)$/i.test(attribute.name) && ACTIVE_URL.test(attribute.value))) {
          node.removeAttribute(attribute.name)
        }
      })
    })
    return doc.body.innerHTML
  }

  const importDocumentFile = async (file: File) => {
    setImportError(null)
    const name = file.name.toLowerCase()
    const isDocx = /\.docx$/i.test(name) || file.type === DOCX_MIME
    const isLegacyDoc = /\.doc$/i.test(name) || file.type === "application/msword"
    if (isLegacyDoc) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const isBinaryWordFile = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0
      if (isBinaryWordFile) {
        setImportError(`${file.name} is a legacy binary Word file, which can't be read in the browser. Save it as .docx and upload it again.`)
        return
      }
    }

    const inspection = await inspectFile(file)
    setSecurityWarning(inspection.reason ?? null)
    setReadOnly(inspection.suspicious)
    let imported: string
    try {
      if (isDocx) {
        const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
        imported = result.value
      } else if (/\.html?$/i.test(name) || file.type.includes("html") || isLegacyDoc) {
        // Legacy .doc files saved as web pages are HTML, so they can be read and sanitized like any other HTML file.
        imported = await file.text()
      } else {
        const text = await file.text()
        imported = `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>" )}</p>`
      }
    } catch {
      setSecurityWarning("This file could not be safely parsed. It was opened in read-only mode.")
      setReadOnly(true)
      imported = `<p>Unable to safely render this file. Download it only after verifying its source.</p>`
    }
    imported = sanitizeImportedHtml(imported)
    if (editorRef.current) editorRef.current.innerHTML = imported
    setDocContent(imported)
    setDocTitle(file.name.replace(/\.[^.]+$/, "") || "Imported document")
  }

  const handleDocumentDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDropActive(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void importDocumentFile(file)
  }

  const handleDocumentDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return
    event.preventDefault()
    setDropActive(true)
  }

  const handleDocumentDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropActive(false)
  }

  const openDocument = () => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = ".txt,.md,.html,.htm,.doc,.docx,text/plain,text/html,text/markdown"
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      await importDocumentFile(file)
    }
    input.click()
  }

  const downloadMd = () => {
    // Lightweight HTML → Markdown for headings, lists, bold/italic and paragraphs.
    const el = editorRef.current
    const src = el?.innerHTML ?? docContent
    const md = src
      .replace(/<h1[^>]*>(.*?)<\/h1>/gi, "# $1\n\n")
      .replace(/<h2[^>]*>(.*?)<\/h2>/gi, "## $1\n\n")
      .replace(/<h3[^>]*>(.*?)<\/h3>/gi, "### $1\n\n")
      .replace(/<(strong|b)>(.*?)<\/\1>/gi, "**$2**")
      .replace(/<(em|i)>(.*?)<\/\1>/gi, "_$2_")
      .replace(/<li[^>]*>(.*?)<\/li>/gi, "- $1\n")
      .replace(/<\/(ul|ol)>/gi, "\n")
      .replace(/<(ul|ol)[^>]*>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<(div|p)[^>]*>/gi, "\n\n")
      .replace(/<\/(p|div)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
    triggerDownload(new Blob([md], { type: "text/markdown" }), "md")
  }

  if (roomOpen) return <MultiRoomView label="Word" onClose={() => setRoomOpen(false)} />

  return (
    <div
      className="relative flex h-full min-w-0"
      onDragOver={handleDocumentDragOver}
      onDragLeave={handleDocumentDragLeave}
      onDrop={handleDocumentDrop}
    >
      {dropActive && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary">
          Drop a document to upload it
        </div>
      )}
      {/* Document canvas */}
      <div className="flex min-w-0 flex-1 flex-col bg-background/50">
        {/* Formatting bar */}
        <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-2">
          <input
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            aria-label="Document title"
            className="mr-2 max-w-[180px] flex-1 truncate bg-transparent text-sm font-medium outline-none"
          />
          <div className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <button onClick={openDocument} className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" aria-label="Upload document">
            <Upload className="size-3.5" /> <span>Upload</span>
          </button>
          <div className="flex items-center gap-0.5">
            {TOOLS.map((t) => {
              const TI = t.icon
              return (
                <button
                  key={t.cmd}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => exec(t.cmd)}
                  title={t.label}
                  aria-label={t.label}
                  className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <TI className="size-4" />
                </button>
              )
            })}
          </div>

          <button
            onClick={() => setRoomOpen(true)}
            className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Users className="size-3.5" /> <span className="hidden sm:inline">Multi editor</span>
          </button>

          {/* Download */}
          <div className="relative">
            <button
              onClick={() => setDownloadOpen((o) => !o)}
              onBlur={() => setTimeout(() => setDownloadOpen(false), 150)}
              className={cn(
                "flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium transition-colors",
                downloaded
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {downloaded ? <Check className="size-3.5" /> : <Download className="size-3.5" />}
              {downloaded ? "Saved" : "Download"}
            </button>
            {downloadOpen && (
              <div className="absolute right-0 top-full z-20 mt-1.5 w-44 overflow-hidden rounded-lg border border-border bg-popover py-1 shadow-2xl shadow-black/40">
                {[
                  { label: "Word (.docx)", hint: "Microsoft Word", fn: downloadDocx },
                  { label: "Word (.doc)", hint: "Legacy Word format", fn: downloadDoc },
                  { label: "Web page (.html)", hint: "Formatted HTML", fn: downloadHtml },
                  { label: "Markdown (.md)", hint: "Plain markup", fn: downloadMd },
                  { label: "Plain text (.txt)", hint: "Text only", fn: downloadTxt },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={opt.fn}
                    className="flex w-full flex-col items-start px-3 py-1.5 text-left transition-colors hover:bg-accent"
                  >
                    <span className="text-sm text-foreground">{opt.label}</span>
                    <span className="text-[11px] text-muted-foreground">{opt.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {importError && (
          <div role="alert" className="flex items-start gap-3 border-b border-rose-400/30 bg-rose-500/10 px-4 py-3 text-rose-200">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-rose-300" />
            <p className="min-w-0 flex-1 text-xs leading-5">{importError}</p>
            <button type="button" onClick={() => setImportError(null)} aria-label="Dismiss upload error" className="text-rose-200/70 hover:text-rose-100">
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {securityWarning && (
          <div role="alert" className="flex items-start gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-amber-100">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold">Security warning — read-only mode</p>
              <p className="mt-0.5 text-xs leading-5 text-amber-100/70">{securityWarning} This is a heuristic safety check, not a guarantee that a file is malware-free. Verify the source before sharing or downloading it.</p>
            </div>
            <LockKeyhole className="size-3.5 shrink-0 text-amber-400/70" />
          </div>
        )}

        {/* Paper */}
        <div className="flex-1 overflow-auto scroll-thin px-4 py-8">
          <div className="mx-auto min-h-[60vh] w-full max-w-[760px] rounded-lg bg-card p-10 shadow-2xl shadow-black/30 ring-1 ring-border lg:p-16">
            <div
              ref={editorRef}
              contentEditable={!readOnly}
              suppressContentEditableWarning
              onInput={(e) => { if (!readOnly) setDocContent((e.target as HTMLDivElement).innerHTML) }}
              data-placeholder="Start writing your document…"
              className={cn(
                "min-h-[50vh] text-[15px] leading-7 text-foreground outline-none",
                "[&:empty]:before:text-muted-foreground [&:empty]:before:content-[attr(data-placeholder)]",
                "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6",
              )}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
