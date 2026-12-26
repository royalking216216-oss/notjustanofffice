"use client"

import { useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from "react"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Circle, Diamond, Download, Grid3X3, MousePointer2, Redo2, Square, StickyNote, Type, Undo2, Upload, Workflow, ZoomIn, ZoomOut } from "lucide-react"
import { useSuite } from "@/components/suite-context"
import { NotifyToggle } from "@/components/apps/notify-toggle"
import { diagramConnectors, diagramToSvg, downloadBlob, type DiagramShape } from "@/lib/export-formats"
import { notifyUser } from "@/lib/notifications"
import { useWebWorkspace } from "@/lib/use-web-workspace"
import { cn } from "@/lib/utils"

const TOOLS = [
  { kind: "select", label: "Select", icon: MousePointer2 },
  { kind: "process", label: "Process", icon: Square },
  { kind: "decision", label: "Decision", icon: Diamond },
  { kind: "note", label: "Note", icon: StickyNote },
  { kind: "circle", label: "Circle", icon: Circle },
  { kind: "text", label: "Text", icon: Type },
] as const

const SHAPE_KINDS = new Set(["process", "decision", "note", "circle", "text"])
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const MAX_SHAPES = 400

function formatSavedTime(iso: string | null) {
  if (!iso) return ""
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function parseDiagramFile(text: string): DiagramShape[] {
  const parsed = JSON.parse(text) as unknown
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { shapes?: unknown }).shapes)
      ? (parsed as { shapes: unknown[] }).shapes
      : null
  if (!list) throw new Error("Missing shapes list")

  const shapes: DiagramShape[] = []
  for (const item of list.slice(0, MAX_SHAPES)) {
    if (!item || typeof item !== "object") throw new Error("Invalid shape")
    const raw = item as Record<string, unknown>
    if (typeof raw.kind !== "string" || !SHAPE_KINDS.has(raw.kind)) throw new Error("Invalid shape kind")
    if (typeof raw.x !== "number" || typeof raw.y !== "number" || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) {
      throw new Error("Invalid shape position")
    }
    shapes.push({
      id: typeof raw.id === "number" && Number.isFinite(raw.id) ? raw.id : Date.now() + shapes.length,
      kind: raw.kind as DiagramShape["kind"],
      x: Math.round(raw.x),
      y: Math.round(raw.y),
      label: typeof raw.label === "string" ? raw.label.slice(0, 200) : "Shape",
      color: typeof raw.color === "string" && HEX_COLOR_PATTERN.test(raw.color) ? raw.color : "#5eead4",
    })
  }
  if (!shapes.length) throw new Error("Empty diagram")
  return shapes
}

export function VisioApp() {
  const { setActiveApp, diagramShapes: shapes, setDiagramShapes: setShapes } = useSuite()
  const [tool, setTool] = useState<(typeof TOOLS)[number]["kind"]>("select")
  const [selectedId, setSelectedId] = useState(1)
  const [zoom, setZoom] = useState(100)
  const [snap, setSnap] = useState(true)
  const [history, setHistory] = useState<DiagramShape[][]>([])
  const [future, setFuture] = useState<DiagramShape[][]>([])
  const [dragActive, setDragActive] = useState(false)
  const [message, setMessage] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)
  const selected = shapes.find((shape) => shape.id === selectedId)

  const { status, updatedAt, error } = useWebWorkspace<DiagramShape[]>(
    "visio",
    shapes,
    (remote) => setShapes(remote),
    () => {
      notifyUser("notjustanvisio", "Diagram saved to the web", "visio-save")
    },
  )

  const savedTime = formatSavedTime(updatedAt)
  const saveLabel =
    status === "loading"
      ? "Loading saved diagram from the web…"
      : status === "saving"
        ? "Saving to the web…"
        : status === "error"
          ? "Couldn't save to the web — retrying on your next change"
          : savedTime
            ? `Saved to the web · ${savedTime}`
            : "Saved to the web"

  const updateShapes = (next: DiagramShape[]) => {
    setHistory((items) => [...items.slice(-19), shapes])
    setFuture([])
    setShapes(next)
  }

  const addShape = (kind: DiagramShape["kind"]) => {
    const id = Date.now()
    updateShapes([...shapes, { id, kind, x: 180 + (shapes.length % 3) * 250, y: 420 + Math.floor(shapes.length / 3) * 130, label: kind === "decision" ? "New decision" : kind === "note" ? "New note" : "New shape", color: kind === "note" ? "#fbbf24" : kind === "decision" ? "#a78bfa" : "#5eead4" }])
    setSelectedId(id)
    setTool("select")
  }

  const placeText = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (tool !== "text") return
    // Clicks on existing shapes select them instead of dropping a text box on top.
    if ((event.target as Element).closest("g")) return
    const matrix = event.currentTarget.getScreenCTM()
    if (!matrix) return
    const point = event.currentTarget.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const local = point.matrixTransform(matrix.inverse())
    const step = snap ? 20 : 1
    const x = Math.min(820, Math.max(80, Math.round(local.x / step) * step))
    const y = Math.min(600, Math.max(40, Math.round(local.y / step) * step))
    const id = Date.now()
    updateShapes([...shapes, { id, kind: "text", x, y, label: "New text", color: "#5eead4" }])
    setSelectedId(id)
    setTool("select")
  }

  const undo = () => {
    const previous = history.at(-1)
    if (!previous) return
    setFuture((items) => [...items, shapes])
    setShapes(previous)
    setHistory((items) => items.slice(0, -1))
  }

  const redo = () => {
    const next = future.at(-1)
    if (!next) return
    setHistory((items) => [...items, shapes])
    setShapes(next)
    setFuture((items) => items.slice(0, -1))
  }

  const updateSelected = (patch: Partial<DiagramShape>) => {
    if (!selected) return
    updateShapes(shapes.map((shape) => (shape.id === selected.id ? { ...shape, ...patch } : shape)))
  }

  const exportDiagram = () => {
    downloadBlob(new Blob([diagramToSvg(shapes)], { type: "image/svg+xml;charset=utf-8" }), "notjustanvisio-diagram.svg")
  }

  const importDiagram = async (file: File) => {
    try {
      if (!/\.json$/i.test(file.name) && file.type !== "application/json") {
        throw new Error("Unsupported file")
      }
      const imported = parseDiagramFile(await file.text())
      // Uploading a file replaces the diagram on the canvas.
      updateShapes(imported)
      setSelectedId(imported[0].id)
      setTool("select")
      setMessage(`Opened ${imported.length} object${imported.length === 1 ? "" : "s"} from ${file.name}. It replaced the current diagram.`)
    } catch {
      setMessage(`Couldn't read ${file.name}. Upload a notjustanvisio JSON file.`)
    }
  }

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return
    event.preventDefault()
    setDragActive(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false)
  }

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setDragActive(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void importDiagram(file)
  }

  const connectors = useMemo(() => diagramConnectors(shapes), [shapes])

  return (
    <main className="flex h-full min-h-0 flex-col bg-[#0e1720] text-slate-100">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#111e29] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl bg-cyan-300/15 text-cyan-300"><Workflow className="size-5" /></div>
          <div>
            <h1 className="text-sm font-semibold">notjustanvisio</h1>
            <p className={cn("text-[11px]", status === "error" ? "text-rose-300" : "text-slate-400")} role="status">{saveLabel}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NotifyToggle tone="dark" />
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) void importDiagram(file)
            }}
          />
          <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 rounded-md border border-white/10 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10">
            <Upload className="size-3.5" /> Upload
          </button>
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/10 p-1">
            <button onClick={undo} disabled={!history.length} className="rounded p-2 text-slate-400 hover:bg-white/10 disabled:opacity-30" aria-label="Undo"><Undo2 className="size-4" /></button>
            <button onClick={redo} disabled={!future.length} className="rounded p-2 text-slate-400 hover:bg-white/10 disabled:opacity-30" aria-label="Redo"><Redo2 className="size-4" /></button>
            <button onClick={exportDiagram} title="Export an SVG copy" className="ml-1 flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10"><Download className="size-3.5" /> Export SVG</button>
          </div>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-16 shrink-0 flex-col items-center gap-2 border-r border-white/10 bg-[#111e29] px-2 py-4">
          {TOOLS.map(({ kind, label, icon: Icon }) => <button key={kind} title={label} aria-label={label} onClick={() => { setTool(kind); if (kind !== "select" && kind !== "text") addShape(kind) }} className={cn("flex size-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white", tool === kind && "bg-cyan-300/15 text-cyan-300")}><Icon className="size-[18px]" /></button>)}
          <div className="mt-auto flex flex-col gap-2"><button onClick={() => setSnap(!snap)} className={cn("flex size-10 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10", snap && "text-cyan-300")} aria-label="Toggle snap to grid"><Grid3X3 className="size-4" /></button><button onClick={() => setActiveApp("home")} className="flex size-10 items-center justify-center rounded-lg text-xs text-slate-400 hover:bg-white/10">Exit</button></div>
        </aside>
        <section
          className="relative min-w-0 flex-1 overflow-hidden bg-[#15232e]"
          aria-label="Diagram canvas"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="absolute inset-0 opacity-40" style={{ backgroundImage: snap ? "radial-gradient(#78909c 1px, transparent 1px)" : "none", backgroundSize: "20px 20px" }} />
          <div className="absolute left-4 top-4 z-10 rounded-lg border border-white/10 bg-[#111e29]/90 px-3 py-2 text-xs text-slate-400 backdrop-blur"><span className="text-cyan-300">{tool === "select" ? "Select" : tool}</span> tool active{tool === "text" ? " · click the canvas to place it" : ""}</div>
          {dragActive && (
            <div className="pointer-events-none absolute inset-4 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-cyan-300 bg-[#111e29]/95 text-sm font-medium text-cyan-200">
              Drop a notjustanvisio JSON file to upload it
            </div>
          )}
          <svg viewBox="0 0 900 640" className="relative h-full w-full" style={{ transform: `scale(${zoom / 100})`, transformOrigin: "center" }} onClick={placeText}>
            {connectors.map(({ x1, y1, x2, y2 }) => <line key={`${x1}-${y1}-${x2}-${y2}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#64748b" strokeWidth="2" markerEnd="url(#arrow)" />)}
            <defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="none" stroke="#64748b" /></marker></defs>
            {shapes.map((shape) => <g key={shape.id} onClick={() => { setSelectedId(shape.id); setTool("select") }} className="cursor-pointer"><rect x={shape.x - 60} y={shape.y - 32} width="120" height="64" rx={shape.kind === "note" ? 4 : 10} fill={`${shape.color}20`} stroke={selectedId === shape.id ? "#fff" : shape.color} strokeWidth={selectedId === shape.id ? 3 : 1.5} transform={shape.kind === "decision" ? `rotate(45 ${shape.x} ${shape.y})` : undefined} /><text x={shape.x} y={shape.y + 4} textAnchor="middle" fill="#e2e8f0" fontSize="13" fontFamily="Arial">{shape.label}</text></g>)}
          </svg>
          <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-white/10 bg-[#111e29]/95 p-1.5 shadow-xl backdrop-blur"><button onClick={() => setZoom(Math.max(50, zoom - 10))} className="rounded-md p-2 text-slate-400 hover:bg-white/10" aria-label="Zoom out"><ZoomOut className="size-4" /></button><span className="min-w-12 text-center text-xs text-slate-300">{zoom}%</span><button onClick={() => setZoom(Math.min(150, zoom + 10))} className="rounded-md p-2 text-slate-400 hover:bg-white/10" aria-label="Zoom in"><ZoomIn className="size-4" /></button></div>
        </section>
        <aside className="hidden w-64 shrink-0 border-l border-white/10 bg-[#111e29] p-4 lg:block"><div className="flex items-center justify-between"><h2 className="text-xs font-semibold uppercase tracking-widest text-slate-400">Inspector</h2><span className="text-[10px] text-cyan-300">{shapes.length} objects</span></div>{selected ? <div className="mt-5 flex flex-col gap-4"><label className="text-xs text-slate-400">Label<input value={selected.label} onChange={(event) => updateSelected({ label: event.target.value })} className="mt-1.5 w-full rounded-md border border-white/10 bg-black/10 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-300" /></label><label className="text-xs text-slate-400">Color<input type="color" value={selected.color} onChange={(event) => updateSelected({ color: event.target.value })} className="mt-1.5 h-9 w-full rounded-md border border-white/10 bg-black/10" /></label><div className="grid grid-cols-2 gap-2"><button aria-label="Move left" onClick={() => updateSelected({ x: selected.x - (snap ? 20 : 5) })} className="rounded-md border border-white/10 p-2 text-xs text-slate-400 hover:bg-white/10"><ArrowLeft className="mx-auto size-4" /></button><button aria-label="Move right" onClick={() => updateSelected({ x: selected.x + (snap ? 20 : 5) })} className="rounded-md border border-white/10 p-2 text-xs text-slate-400 hover:bg-white/10"><ArrowRight className="mx-auto size-4" /></button><button aria-label="Move up" onClick={() => updateSelected({ y: selected.y - (snap ? 20 : 5) })} className="rounded-md border border-white/10 p-2 text-xs text-slate-400 hover:bg-white/10"><ArrowUp className="mx-auto size-4" /></button><button aria-label="Move down" onClick={() => updateSelected({ y: selected.y + (snap ? 20 : 5) })} className="rounded-md border border-white/10 p-2 text-xs text-slate-400 hover:bg-white/10"><ArrowDown className="mx-auto size-4" /></button></div><button onClick={() => updateShapes(shapes.filter((shape) => shape.id !== selected.id))} className="rounded-md border border-red-400/20 px-3 py-2 text-xs text-red-300 hover:bg-red-400/10">Delete selected object</button></div> : <p className="mt-5 text-xs text-slate-500">Select an object to edit its properties.</p>}</aside>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#111e29] px-4 py-2 text-[11px] text-slate-500">
        <span>Canvas · {snap ? "Snap to grid on" : "Free positioning"}</span>
        {message ? <span role="status" className="text-cyan-300">{message}</span> : <span>{error ?? "Changes save to the web automatically"}</span>}
      </footer>
    </main>
  )
}
