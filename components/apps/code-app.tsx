"use client"

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react"
import { ArrowLeft, Code2, Copy, Download, Eye, FileCode2, Maximize2, Monitor, Play, Plus, Smartphone, Tablet, TerminalSquare, Upload, Users } from "lucide-react"
import { cn } from "@/lib/utils"
import { MultiEditor } from "@/components/apps/code-multi-editor"
import { CODE_STARTER } from "@/lib/code-template"
import { useSuite } from "@/components/suite-context"

type PreviewKind = "web"
type Device = "phone" | "tablet" | "desktop"

const starter = CODE_STARTER

function runPythonPreview(source: string) {
  const variables = new Map<string, unknown>()
  const output: string[] = []
  const resolve = (value: string): unknown => {
    const trimmed = value.trim()
    if (variables.has(trimmed)) return variables.get(trimmed)
    if (/^['\"].*['\"]$/.test(trimmed)) return trimmed.slice(1, -1)
    if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed)
    const lenMatch = trimmed.match(/^len\(([^)]+)\)$/)
    if (lenMatch) {
      const resolved = resolve(lenMatch[1])
      return Array.isArray(resolved) || typeof resolved === "string" ? resolved.length : 0
    }
    try { return JSON.parse(trimmed.replaceAll("'", '"')) } catch { return trimmed }
  }
  source.split("\n").forEach((line) => {
    const statement = line.trim()
    if (!statement || statement.startsWith("#")) return
    const assignment = statement.match(/^(\w+)\s*=\s*(.+)$/)
    if (assignment) { variables.set(assignment[1], resolve(assignment[2])); return }
    const print = statement.match(/^print\((.*)\)$/)
    if (print) output.push(print[1].split(",").map(resolve).join(" "))
  })
  return output.length ? output.join("\n") : "No printable output. Try print(...) in your Python code."
}

const modes: Array<{ id: PreviewKind; label: string }> = [{ id: "web", label: "HTML" }]

const samples: Record<PreviewKind, string> = { web: starter }

function MarkdownPreview({ value }: { value: string }) {
  return <article className="prose prose-invert max-w-none text-sm leading-7">{value.split("\n").map((line, index) => <p key={`${line}-${index}`} className={cn(line.startsWith("# ") && "text-2xl font-semibold", line.startsWith("## ") && "text-lg font-semibold", line.startsWith("- ") && "pl-4 text-muted-foreground", line.startsWith("> ") && "border-l-2 border-primary pl-4 italic text-muted-foreground")}>{line.replace(/^#{1,2} |^- |^> /, "") || "\u00a0"}</p>)}</article>
}

function DataPreview({ value }: { value: string }) {
  try { return <pre className="overflow-auto rounded-xl bg-background/70 p-4 text-xs leading-6 text-cyan-100">{JSON.stringify(JSON.parse(value), null, 2)}</pre> } catch { return <pre className="overflow-auto rounded-xl bg-background/70 p-4 text-xs leading-6 text-cyan-100">{value}</pre> }
}

function TablePreview({ kind }: { kind: "python" | "sql" }) {
  const rows = kind === "python" ? [["stdout", "Loaded 4 workspaces"], ["stdout", "Ready"]] : [["code", "active", "Kingsoft"], ["word", "active", "Kingsoft"], ["notjustanvisio", "draft", "Kingsoft"]]
  return <div className="overflow-hidden rounded-xl border border-border"><div className="grid grid-cols-2 border-b border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground">{kind === "python" ? <><span>Stream</span><span>Output</span></> : <><span>workspace</span><span>status / owner</span></>}</div>{rows.map((row, index) => <div key={index} className="grid grid-cols-2 border-b border-border/60 px-3 py-3 font-mono text-xs last:border-0"><span>{row[0]}</span><span className="text-primary">{row.slice(1).join(" · ")}</span></div>)}</div>
}

type CodeMode = "single" | "multi"

const codeModes: Array<{ id: CodeMode; title: string; description: string; icon: typeof FileCode2 }> = [
  { id: "single", title: "Single editor", description: "Write and preview one HTML document on your own.", icon: FileCode2 },
  { id: "multi", title: "Multi editor", description: "Make a shared room, or join one with its code.", icon: Users },
]

export function CodeApp() {
  const { codeMode: mode, setCodeMode: setMode } = useSuite()
  const [roomActive, setRoomActive] = useState(false)

  useEffect(() => {
    // A shared link carries its HTML in the hash, so go straight to the single editor.
    if (window.location.hash.startsWith("#code-preview=")) setMode("single")
  }, [setMode])

  if (!mode) return <ModeChooser onSelect={setMode} />

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2">
        {!(mode === "multi" && roomActive) ? (
          <button type="button" onClick={() => setMode(null)} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent">
            <ArrowLeft className="size-3.5" />
            Change editor
          </button>
        ) : null}
        <span className="text-xs text-muted-foreground">{mode === "single" ? "Single editor" : "Multi editor"}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{mode === "single" ? <SingleEditor /> : <MultiEditor onRoomActiveChange={setRoomActive} />}</div>
    </div>
  )
}

function ModeChooser({ onSelect }: { onSelect: (mode: CodeMode) => void }) {
  return (
    <section className="flex h-full min-h-0 flex-col items-center justify-center gap-6 bg-background p-6">
      <div className="text-center">
        <h1 className="text-lg font-semibold text-foreground">notjustacode</h1>
        <p className="text-sm text-muted-foreground">Choose how you want to work.</p>
      </div>
      <div className="grid w-full max-w-2xl gap-4 md:grid-cols-2">
        {codeModes.map(({ id, title, description, icon: Icon }) => (
          <button key={id} type="button" onClick={() => onSelect(id)} className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-5 text-left hover:bg-accent">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Icon className="size-5" />
            </span>
            <span className="text-sm font-semibold text-foreground">{title}</span>
            <span className="text-xs text-muted-foreground">{description}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function SingleEditor() {
  const { codeContent: code, setCodeContent: setCode } = useSuite()
  const [kind, setKind] = useState<PreviewKind>("web")
  const [device, setDevice] = useState<Device>("desktop")
  const [split, setSplit] = useState(true)
  const [message, setMessage] = useState("")
  const [runOutput, setRunOutput] = useState("")
  const [runKey, setRunKey] = useState(0)
  const [dragActive, setDragActive] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const current = code
  useEffect(() => {
    const prefix = "#code-preview="
    if (!window.location.hash.startsWith(prefix)) return
    try {
      const shared = decodeURIComponent(window.location.hash.slice(prefix.length))
      if (shared.trim()) {
        setCode(shared)
        setMessage("Loaded the shared HTML from this link")
      }
    } catch {
      setMessage("That share link is damaged, so the starter code is shown instead")
    }
    window.history.replaceState(null, "", window.location.pathname + window.location.search)
  }, [setCode])
  const importHtml = async (file: File) => {
    if (!/\.(html?|txt)$/i.test(file.name) && !file.type.startsWith("text/")) { setMessage("Upload an .html or .txt file to open it here."); return }
    const text = await file.text()
    if (!text.trim()) { setMessage(`${file.name} is empty.`); return }
    setCode(text)
    setMessage(`Loaded ${file.name}`)
  }
  const handleDragOver = (event: DragEvent<HTMLDivElement>) => { if (!event.dataTransfer.types.includes("Files")) return; event.preventDefault(); setDragActive(true) }
  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false) }
  const handleDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragActive(false); const file = event.dataTransfer.files?.[0]; if (file) void importHtml(file) }
  const runCode = () => { setRunKey((value) => value + 1); setMessage("HTML preview refreshed") }
  const previewFrame = useMemo(() => ({ __html: current }), [current, runKey])
  const reset = () => { setCode(starter); setMessage("") }
  const exportHtml = () => { const blob = new Blob([current], { type: "text/html" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `notjustacode-${kind}-preview.html`; link.click(); URL.revokeObjectURL(url) }
  const share = async () => {
    const maxPayload = 6000
    let payload = encodeURIComponent(current)
    let truncated = false
    if (payload.length > maxPayload) {
      let end = maxPayload
      // Never cut inside a %XX escape, or the link would decode to broken HTML.
      if (payload[end - 1] === "%") end -= 1
      else if (payload[end - 2] === "%") end -= 2
      payload = payload.slice(0, end)
      truncated = true
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}#code-preview=${payload}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setMessage(truncated ? "Share link copied (long documents are shortened to fit a link)" : "Share link copied")
    } catch {
      window.location.hash = `code-preview=${payload}`
      setMessage("Copy the share link from your address bar")
    }
  }
  const deviceClass = device === "phone" ? "max-w-[390px]" : device === "tablet" ? "max-w-[768px]" : "max-w-full"
  return <div className="relative flex h-full min-h-0 flex-col bg-background" onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}><input ref={fileInputRef} type="file" accept=".html,.htm,.txt,text/html,text/plain" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void importHtml(file) }} />{dragActive && <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary">Drop an HTML file to upload it</div>}<header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4"><div className="flex items-center gap-3"><div className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><Code2 className="size-5" /></div><div><h1 className="text-lg font-semibold">notjustacode</h1><p className="text-xs text-muted-foreground">HTML + Preview</p></div></div><div className="flex items-center gap-2"><button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent"><Upload className="size-3.5" />Upload</button><button onClick={share} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent"><Copy className="size-3.5" />Share</button><button onClick={exportHtml} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent"><Download className="size-3.5" />Export HTML</button></div></header><div className="flex min-h-0 flex-1 flex-col"><div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border px-4 py-2"><span className="rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">HTML only</span><button onClick={() => setSplit((value) => !value)} className={cn("rounded-md px-3 py-1.5 text-xs", split ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent")}><Maximize2 className="mr-1 inline size-3.5" />{split ? "Split" : "Preview only"}</button><div className="ml-auto flex items-center gap-1 rounded-md border border-border p-0.5"><button aria-label="Phone preview" onClick={() => setDevice("phone")} className={cn("rounded px-2 py-1", device === "phone" && "bg-accent")}><Smartphone className="size-3.5" /></button><button aria-label="Tablet preview" onClick={() => setDevice("tablet")} className={cn("rounded px-2 py-1", device === "tablet" && "bg-accent")}><Tablet className="size-3.5" /></button><button aria-label="Desktop preview" onClick={() => setDevice("desktop")} className={cn("rounded px-2 py-1", device === "desktop" && "bg-accent")}><Monitor className="size-3.5" /></button></div><button onClick={runCode} hidden className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"><Play className="mr-1 inline size-3.5" />Run</button><button onClick={reset} className="flex items-center gap-1 rounded-md px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"><Plus className="size-3.5" />Reset</button></div><div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">{split && <div className="flex min-h-0 flex-col border-b border-border lg:border-b-0 lg:border-r"><div className="flex items-center justify-between border-b border-border px-4 py-2 text-xs text-muted-foreground"><span className="flex items-center gap-2"><FileCode2 className="size-3.5" />Source</span><span>{message || "Auto-refresh enabled"}</span></div><textarea aria-label="Code editor" value={code} onChange={(event) => setCode(event.target.value)} spellCheck={false} className="min-h-[260px] flex-1 resize-none bg-[#0b1017] p-5 font-mono text-xs leading-6 text-cyan-50 outline-none" /></div>}<div className="min-h-0 overflow-auto bg-accent/15 p-5"><div className={cn("mx-auto min-h-[520px] overflow-hidden rounded-2xl border border-border bg-white shadow-2xl transition-all", deviceClass)}>{kind === "web" ? <iframe title="HTML live preview" srcDoc={current} className="h-[620px] w-full border-0" sandbox="allow-scripts" /> : kind === "react" ? <div className="flex min-h-[520px] items-center justify-center bg-background p-8"><section className="w-full max-w-md rounded-2xl border border-border bg-card p-7 shadow-xl"><span className="text-xs font-medium text-primary">React component</span><h2 className="mt-3 text-3xl font-semibold">Hello, builder.</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Preview component structure and styling before wiring it into your app.</p><button className="mt-6 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Get started</button></section></div> : kind === "svg" ? <div className="flex min-h-[520px] items-center justify-center bg-white p-8" dangerouslySetInnerHTML={previewFrame} /> : kind === "markdown" ? <div className="min-h-[520px] bg-background p-8"><MarkdownPreview value={current} /></div> : kind === "data" ? <div className="min-h-[520px] bg-background p-6"><DataPreview value={current} /></div> : kind === "python" ? <div className="min-h-[520px] bg-background p-6"><div className="mb-4 rounded-xl border border-border bg-[#090d12] p-4 font-mono text-xs leading-6 text-emerald-300"><div className="mb-2 text-muted-foreground">Python output</div>{runOutput || "Press Run to execute supported Python print statements."}</div><TablePreview kind="python" /></div> : kind === "sql" ? <div className="min-h-[520px] bg-background p-6"><TablePreview kind="sql" /></div> : kind === "console" ? <pre className="min-h-[520px] whitespace-pre-wrap bg-[#090d12] p-6 font-mono text-xs leading-7 text-muted-foreground"><span className="text-cyan-300">INFO</span>  Preview started{"\n"}<span className="text-emerald-300">INFO</span>  Hot reload complete{"\n"}<span className="text-amber-300">WARN</span>  Add a key prop to dynamic lists{"\n"}<span className="text-emerald-300">PASS</span>  No runtime errors detected</pre> : kind === "api" ? <pre className="min-h-[520px] whitespace-pre-wrap bg-background p-6 font-mono text-xs leading-6 text-emerald-200">{current}</pre> : kind === "three" ? <div className="flex min-h-[520px] items-center justify-center bg-[radial-gradient(circle_at_50%_35%,#164e63,#07111c_65%)]"><div className="size-40 rotate-12 rounded-2xl border-4 border-cyan-200/70 bg-cyan-300/20 shadow-[0_0_60px_rgba(103,232,249,.5)]" /><span className="absolute mt-64 text-xs text-cyan-100/70">Three.js scene preview</span></div> : <div className="flex min-h-[520px] items-center justify-center bg-slate-950"><canvas width="480" height="260" className="max-w-[90%] rounded-xl bg-slate-900" ref={(canvas) => { if (canvas) { const ctx = canvas.getContext("2d"); if (ctx) { ctx.fillStyle = "#082f49"; ctx.fillRect(0, 0, 480, 260); ctx.fillStyle = "#67e8f9"; ctx.beginPath(); ctx.arc(240, 130, 72, 0, Math.PI * 2); ctx.fill() } } }} /></div>}</div></div></div></div></div>
}
