"use client"

import { useEffect, useState } from "react"
import { FileText, Table2, Presentation, LayoutGrid, Sparkles, Code2, CalendarDays, FileKey2, AlertTriangle, Workflow, Download, Trash2 } from "lucide-react"
import { useSuite, type AppKey } from "@/components/suite-context"
import { cn } from "@/lib/utils"

const NAV: { key: AppKey; label: string; sub: string; icon: typeof FileText; color: string }[] = [
  { key: "home", label: "Home", sub: "Dashboard", icon: LayoutGrid, color: "#9aa0a6" },
  { key: "word", label: "notjustaword", sub: "Documents", icon: FileText, color: "#4285f4" },
  { key: "sheet", label: "notjustaexcel", sub: "Spreadsheets", icon: Table2, color: "#34a853" },
  { key: "slide", label: "notjustaslide", sub: "PowerPoint", icon: Presentation, color: "#fbbc04" },
  { key: "pdf", label: "notjustanpdf", sub: "PDF workspace", icon: FileKey2, color: "#fb7185" },
  { key: "visio", label: "notjustanvisio", sub: "Diagrams + vectors", icon: Workflow, color: "#5eead4" },
  { key: "project", label: "notjustanplan premium pro", sub: "Planning", icon: CalendarDays, color: "#a78bfa" },
  { key: "code", label: "notjustacode", sub: "HTML + Preview", icon: Code2, color: "#67e8f9" },
  { key: "download", label: "download", sub: "Desktop + web app", icon: Download, color: "#5fc6e0" },
]

export function SuiteShell({ children }: { children: React.ReactNode }) {
  const { activeApp, setActiveApp, pendingWorkspaceExitApp, confirmWorkspaceExit, cancelWorkspaceExit } = useSuite()
  const [showProductNotice, setShowProductNotice] = useState(false)

  useEffect(() => {
    const hasSeenNotice = document.cookie.split("; ").some((cookie) => cookie.startsWith("notjustanoffice-product-notice="))
    if (!hasSeenNotice) setShowProductNotice(true)
  }, [])

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
  }, [])

  const dismissProductNotice = () => {
    document.cookie = "notjustanoffice-product-notice=seen; Max-Age=31536000; Path=/; SameSite=Lax"
    setShowProductNotice(false)
  }

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-background">
      {/* Top bar */}
      <header className="z-40 flex h-14 shrink-0 items-center justify-between border-b border-border bg-background/80 px-4 backdrop-blur">
        <button onClick={() => setActiveApp("home")} className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Sparkles className="size-4" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">
            notjustanoffice<span className="text-primary">.</span>
          </span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Sidebar */}
        <nav className="flex w-16 shrink-0 flex-col items-center gap-1 border-r border-border bg-sidebar py-3 lg:w-56 lg:items-stretch lg:px-3">
          {NAV.map((item) => {
            const Icon = item.icon
            const active = activeApp === item.key
            return (
              <button
                key={item.key}
                title={`${item.label} — ${item.sub}`}
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveApp(item.key)}
                className={cn(
                  "group flex items-center gap-3 rounded-lg px-0 py-2.5 transition-colors lg:px-3",
                  "justify-center lg:justify-start",
                  active ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/50",
                )}
              >
                <span
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ color: item.color, background: active ? `${item.color}1f` : "transparent" }}
                >
                  <Icon className="size-[18px]" />
                </span>
                <span className="hidden flex-col items-start leading-tight lg:flex">
                  <span className={cn("text-sm", active ? "font-medium text-foreground" : "text-muted-foreground")}>
                    {item.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{item.sub}</span>
                </span>
              </button>
            )
          })}
          <div className="mt-auto hidden lg:block">
            <div className="rounded-lg border border-border bg-card/50 p-3 text-[11px] leading-relaxed text-muted-foreground">
              Your work stays saved across every app in the suite.
            </div>
          </div>
        </nav>

        {/* Workspace */}
        <main className="min-w-0 flex-1 overflow-hidden">{children}</main>
      </div>

      {pendingWorkspaceExitApp && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="workspace-exit-title"
          aria-describedby="workspace-exit-description"
          onClick={cancelWorkspaceExit}
          onKeyDown={(event) => {
            if (event.key === "Escape") cancelWorkspaceExit()
          }}
        >
          <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="workspace-exit-title" className="text-lg font-semibold">Leaving this workspace?</h2>
                <p id="workspace-exit-description" className="mt-2 text-sm leading-6 text-muted-foreground">
                  Download a backup of your current workspace data, or delete its current data before leaving.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => confirmWorkspaceExit("delete")}
                className="flex items-center justify-center gap-2 rounded-lg border border-destructive/40 px-4 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete &amp; leave
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => confirmWorkspaceExit("download")}
                className="flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Download className="size-4" aria-hidden="true" />
                Download &amp; leave
              </button>
            </div>
          </section>
        </div>
      )}

      {showProductNotice && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="product-notice-title">
          <div className="w-full max-w-md rounded-2xl border border-amber-400/30 bg-card p-6 shadow-2xl">
            <div className="flex items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-300">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="product-notice-title" className="text-lg font-semibold">Important product notice</h2>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">notjustanoffice is an independent productivity product. It is not made by, affiliated with, endorsed by, or sponsored by Microsoft, Microsoft 365, Office, Word, Excel, or PowerPoint.</p>
                <p className="mt-3 text-xs leading-5 text-muted-foreground/80">Product names are used only to describe compatible workflows and comparisons.</p>
              </div>
            </div>
            <button onClick={dismissProductNotice} autoFocus className="mt-6 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">I understand</button>
          </div>
        </div>
      )}
    </div>
  )
}
