"use client"

import { FileText, Table2, Presentation, ArrowRight, FileKey2, CalendarDays, Code2, Zap, ShieldCheck, Workflow } from "lucide-react"
import { useSuite, type AppKey } from "@/components/suite-context"
import { TourVideo } from "@/components/apps/tour-video"

const CARDS: {
  key: AppKey
  title: string
  desc: string
  icon: typeof FileText
  color: string
  cta: string
}[] = [
  {
    key: "word",
    title: "notjustaword",
    desc: "A focused writing canvas with formatting, file import, and shared multi-editor rooms.",
    icon: FileText,
    color: "#4285f4",
    cta: "Open document",
  },
  {
    key: "sheet",
    title: "notjustaexcel",
    desc: "A live spreadsheet with formula evaluation and shared multi-editor rooms.",
    icon: Table2,
    color: "#34a853",
    cta: "Open spreadsheet",
  },
  {
    key: "slide",
    title: "notjustaslide",
    desc: "Build decks slide by slide with editable bullets and shared multi-editor rooms.",
    icon: Presentation,
    color: "#fbbc04",
    cta: "Open presentation",
  },
  {
    key: "pdf",
    title: "notjustanpdf",
    desc: "Review and annotate PDFs in a protected workspace, with shared text rooms.",
    icon: FileKey2,
    color: "#fb7185",
    cta: "Open PDF",
  },
  {
    key: "project",
    title: "notjustanplan premium pro",
    desc: "Track milestones, owners, and dependencies in one delivery timeline.",
    icon: CalendarDays,
    color: "#a78bfa",
    cta: "Open plan",
  },
  {
    key: "code",
    title: "notjustacode",
    desc: "Build HTML, CSS, and JavaScript with a live preview and shared rooms.",
    icon: Code2,
    color: "#67e8f9",
    cta: "Open code",
  },
  {
    key: "visio",
    title: "notjustanvisio",
    desc: "Map systems, processes, and ideas with editable vector diagrams.",
    icon: Workflow,
    color: "#5eead4",
    cta: "Open diagram",
  },
]

export function HomeDashboard() {
  const { setActiveApp } = useSuite()

  return (
    <div className="h-full overflow-auto scroll-thin">
      <div className="mx-auto max-w-5xl px-6 py-10 lg:py-16">
        <h1 className="text-balance text-4xl font-semibold tracking-tight lg:text-5xl">
          One office.<br />
          <span className="text-muted-foreground">Every document, in one place.</span>
        </h1>
        <p className="mt-4 max-w-xl text-pretty leading-relaxed text-muted-foreground">
          Documents, spreadsheets, presentations, PDFs, planning, diagrams, and code in one free suite. Share any
          document in a live room with a code, and everyone edits the same copy.
        </p>

        <TourVideo />

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary/15 text-primary"><Zap className="size-4" /></span>
              <div><p className="text-sm font-medium">Start with a workspace</p><p className="text-xs text-muted-foreground">Your work stays in one shared suite — free to use.</p></div>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-emerald-300"><ShieldCheck className="size-3.5" /> Private by default</span>
          </div>
          {CARDS.map((c) => {
            const Icon = c.icon
            return (
              <button
                key={c.key}
                onClick={() => setActiveApp(c.key)}
                className="group flex flex-col rounded-2xl border border-border bg-card p-5 text-left transition-all hover:-translate-y-0.5 hover:border-foreground/20"
              >
                <span
                  className="flex size-11 items-center justify-center rounded-xl"
                  style={{ color: c.color, background: `${c.color}1a` }}
                >
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-medium">{c.title}</h3>
                <p className="mt-1 flex-1 text-sm leading-relaxed text-muted-foreground">{c.desc}</p>
                <span className="mt-4 flex items-center gap-1.5 text-sm font-medium text-foreground">
                  {c.cta}
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            )
          })}
        </div>

        <div className="mt-8 rounded-2xl border border-border bg-card/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">Suite at a glance</h2><p className="mt-1 text-xs text-muted-foreground">Focused workspaces that share one suite.</p></div><span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">{CARDS.length} workspaces</span></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[{ label: "Create", value: "Documents, sheets, decks", key: "word" as AppKey }, { label: "Plan", value: "Tasks and milestones", key: "project" as AppKey }, { label: "Build", value: "Code and live preview", key: "code" as AppKey }].map((item) => <button key={item.label} onClick={() => setActiveApp(item.key)} className="rounded-xl border border-border/70 bg-background/40 p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"><p className="text-xs font-medium text-primary">{item.label}</p><p className="mt-1 text-sm">{item.value}</p><p className="mt-2 text-[11px] text-muted-foreground">Open workspace <ArrowRight className="ml-1 inline size-3" /></p></button>)}
          </div>
        </div>
      </div>
    </div>
  )
}
