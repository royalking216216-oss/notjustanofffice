"use client"

import { useMemo, useRef, useState, type DragEvent } from "react"
import { CalendarDays, CheckCircle2, Circle, Download, Flag, LayoutList, Plus, Upload, Users, X } from "lucide-react"
import { useSuite, type ProjectTask } from "@/components/suite-context"
import { NotifyToggle } from "@/components/apps/notify-toggle"
import { downloadBlob, tasksToCsv } from "@/lib/export-formats"
import { parseDelimited } from "@/lib/delimited"
import { notifyUser } from "@/lib/notifications"
import { useWebWorkspace } from "@/lib/use-web-workspace"
import { cn } from "@/lib/utils"

const TASK_STATUSES = new Set(["Not started", "In progress", "Complete", "Ready"])
const TASK_BOARD_COLUMNS = ["Not started", "In progress", "Ready", "Complete"]
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_TASKS = 500

function formatSavedTime(iso: string | null) {
  if (!iso) return ""
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function parseTasksCsv(text: string): ProjectTask[] {
  const rows = parseDelimited(text)
  if (rows.length < 2) throw new Error("That CSV has no task rows.")

  const header = rows[0].map((cell) => cell.trim().toLowerCase())
  const findColumn = (...names: string[]) =>
    header.findIndex((cell) => names.some((name) => cell === name || cell.startsWith(name)))
  const columns = {
    id: findColumn("id"),
    name: findColumn("task", "name"),
    phase: findColumn("phase"),
    owner: findColumn("owner"),
    duration: findColumn("duration"),
    start: findColumn("start"),
    status: findColumn("status"),
    dependency: findColumn("dependency"),
    milestone: findColumn("milestone"),
    description: findColumn("description"),
  }
  if (columns.name < 0) throw new Error("The CSV needs a Task or Name column.")

  const cell = (row: string[], index: number) => (index >= 0 ? (row[index] ?? "").trim() : "")
  const tasks: ProjectTask[] = []
  rows.slice(1, MAX_TASKS + 1).forEach((row) => {
    const name = cell(row, columns.name)
    if (!name) return
    const rawStatus = cell(row, columns.status)
    const rawDuration = Number(cell(row, columns.duration))
    const rawStart = cell(row, columns.start)
    tasks.push({
      id: cell(row, columns.id) || `T${tasks.length + 1}`,
      name: name.slice(0, 200),
      phase: cell(row, columns.phase) || "Execution",
      owner: cell(row, columns.owner) || "Unassigned",
      duration: Number.isFinite(rawDuration) && rawDuration >= 1 ? Math.min(365, Math.round(rawDuration)) : 1,
      start: DATE_PATTERN.test(rawStart) ? rawStart : "2026-11-13",
      status: TASK_STATUSES.has(rawStatus) ? rawStatus : "Not started",
      dependency: cell(row, columns.dependency),
      milestone: /^(yes|true|1|milestone)$/i.test(cell(row, columns.milestone)),
      description: cell(row, columns.description),
    })
  })
  if (!tasks.length) throw new Error("That CSV has no tasks with a name.")
  return tasks
}

export function ProjectApp() {
  const { projectTasks, setProjectTasks, updateProjectTask } = useSuite()
  const [view, setView] = useState<"gantt" | "tasks" | "resources">("gantt")
  const [dragActive, setDragActive] = useState(false)
  const [importStatus, setImportStatus] = useState<{ tone: "error" | "info"; text: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const tasks = projectTasks

  const { status, updatedAt, error } = useWebWorkspace<ProjectTask[]>(
    "project",
    tasks,
    (remote) => setProjectTasks(remote),
    () => {
      notifyUser("notjustanplan premium pro", "Plan saved to the web", "plan-save")
    },
  )

  const savedTime = formatSavedTime(updatedAt)
  const saveLabel =
    status === "loading"
      ? "Loading saved plan from the web…"
      : status === "saving"
        ? "Saving to the web…"
        : status === "error"
          ? "Couldn't save to the web — retrying on your next change"
          : savedTime
            ? `Saved to the web · ${savedTime}`
            : "Saved to the web"

  const nextTaskId = () => {
    const ids = new Set(tasks.map((task) => task.id))
    let index = tasks.length + 1
    while (ids.has(`T${index}`)) index++
    return `T${index}`
  }

  const addTask = () =>
    setProjectTasks([
      ...tasks,
      {
        id: nextTaskId(),
        name: "New project task",
        phase: "Execution",
        owner: "Unassigned",
        duration: 3,
        start: "2026-11-13",
        status: "Not started",
        dependency: tasks.at(-1)?.id ?? "",
        milestone: false,
        description: "Add acceptance criteria and a clear owner.",
      },
    ])

  const toggleTaskStatus = (task: ProjectTask) => {
    const nextStatus = task.status === "Complete" ? "Not started" : "Complete"
    updateProjectTask(task.id, { status: nextStatus })
    if (nextStatus === "Complete") notifyUser("Task complete", task.name, "plan-task")
  }

  const importPlan = async (file: File) => {
    try {
      if (!/\.(csv|tsv|txt)$/i.test(file.name) && !file.type.startsWith("text/")) {
        throw new Error("Upload a CSV exported from notjustanplan.")
      }
      const imported = parseTasksCsv(await file.text())
      // Uploading a plan replaces the current tasks.
      setProjectTasks(imported)
      setImportStatus({
        tone: "info",
        text: `Imported ${imported.length} task${imported.length === 1 ? "" : "s"} from ${file.name}. It replaced the plan and is saving to the web.`,
      })
    } catch (err) {
      setImportStatus({
        tone: "error",
        text: err instanceof Error ? err.message : "That file couldn't be read as a task list.",
      })
    }
  }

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
    if (file) void importPlan(file)
  }

  const downloadPlan = () => downloadBlob(new Blob([tasksToCsv(tasks)], { type: "text/csv;charset=utf-8" }), "notjustanplan.csv")
  const progress = Math.round((tasks.filter((t) => t.status === "Complete").length / Math.max(tasks.length, 1)) * 100)
  const owners = useMemo(() => Array.from(new Set(tasks.map((task) => task.owner))), [tasks])

  return (
    <div
      className="relative flex h-full min-h-0 flex-col bg-background"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/plain"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void importPlan(file)
        }}
      />
      {dragActive && (
        <div className="pointer-events-none absolute inset-4 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary">
          Drop a plan CSV to upload it
        </div>
      )}

      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><CalendarDays className="size-5" /></div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">notjustanplan premium pro</h1>
              <p className="text-xs text-muted-foreground">Project planning, dependencies, resources, and delivery control</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NotifyToggle />
          <button onClick={() => inputRef.current?.click()} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-accent">
            <Upload className="size-3.5" /> Upload
          </button>
          <span role="status" title={error ?? undefined} className={cn("rounded-full border px-3 py-1.5 text-xs", status === "error" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-card text-muted-foreground")}>{saveLabel}</span>
          <span className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">{tasks.length} tasks</span>
          <button onClick={downloadPlan} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-accent"><Download className="size-3.5" />Download CSV</button>
          <button onClick={addTask} className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground"><Plus className="size-3.5" />New task</button>
        </div>
      </header>

      {importStatus && (
        <div
          role={importStatus.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex shrink-0 items-center justify-between gap-3 border-b px-6 py-2 text-xs",
            importStatus.tone === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-primary/20 bg-primary/10 text-primary",
          )}
        >
          <span>{importStatus.text}</span>
          <button onClick={() => setImportStatus(null)} aria-label="Dismiss message" className="opacity-70 hover:opacity-100">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-1 border-b border-border px-6 py-2">
          <div className="flex rounded-lg border border-border bg-card p-0.5">
            {([["gantt", "Gantt chart"], ["tasks", "Task board"], ["resources", "Resources"]] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setView(key)}
                className={cn("rounded-md px-3 py-1.5 text-xs transition-colors", view === key ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-primary" />{progress}% complete</span>
            <span>{owners.length} owners</span>
          </div>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px]">
          <main className="min-w-0 overflow-auto p-6 scroll-thin">
            {view === "gantt" && (
              <div className="min-w-[760px] overflow-hidden rounded-xl border border-border bg-card">
                <div className="grid grid-cols-[280px_1fr] border-b border-border bg-accent/30 text-xs font-medium">
                  <div className="px-4 py-3">Task name</div>
                  <div className="grid grid-cols-6">
                    <span className="border-l border-border px-3 py-3">Oct 05</span>
                    <span className="border-l border-border px-3 py-3">Oct 12</span>
                    <span className="border-l border-border px-3 py-3">Oct 19</span>
                    <span className="border-l border-border px-3 py-3">Oct 26</span>
                    <span className="border-l border-border px-3 py-3">Nov 02</span>
                    <span className="border-l border-border px-3 py-3">Nov 09</span>
                  </div>
                </div>
                {tasks.map((task, i) => (
                  <div key={task.id} className="grid grid-cols-[280px_1fr] border-b border-border last:border-0">
                    <div className="flex items-center gap-3 px-4 py-3">
                      <button onClick={() => toggleTaskStatus(task)} aria-label={task.status === "Complete" ? `Reopen ${task.name}` : `Mark ${task.name} complete`}>
                        {task.status === "Complete" ? <CheckCircle2 className="size-4 text-primary" /> : <Circle className="size-4 text-muted-foreground" />}
                      </button>
                      <div className="min-w-0">
                        <input value={task.name} aria-label="Task name" onChange={(e) => updateProjectTask(task.id, { name: e.target.value })} className="w-full bg-transparent text-sm outline-none" />
                        <p className="text-[11px] text-muted-foreground">{task.id} · {task.owner} · {task.dependency ? `after ${task.dependency}` : "no dependency"}</p>
                      </div>
                      {task.milestone && <Flag className="ml-auto size-3.5 shrink-0 text-amber-400" />}
                    </div>
                    <div className="relative grid grid-cols-6 items-center bg-[linear-gradient(to_right,transparent_0,transparent_calc(16.666%-1px),hsl(var(--border))_16.666%,transparent_calc(16.666%+1px))]">
                      {Array.from({ length: 6 }).map((_, j) => <span key={j} className="h-full border-l border-border/50" />)}
                      <div
                        className={cn(
                          "absolute top-1/2 h-6 -translate-y-1/2 rounded-md px-2 text-[10px] font-medium leading-6 text-primary-foreground shadow-sm",
                          task.status === "Complete" ? "bg-primary" : task.status === "In progress" ? "bg-primary/75" : "bg-muted-foreground/60",
                        )}
                        style={{ left: `${Math.min(i * 12, 70)}%`, width: `${Math.max(task.duration * 3.5, 9)}%` }}
                      >
                        {task.duration}d
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {view === "tasks" && (
              <div className="grid gap-4 md:grid-cols-2">
                {TASK_BOARD_COLUMNS.map((column) => (
                  <div key={column} className="rounded-xl border border-border bg-card p-3">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-medium">{column}</h2>
                      <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] text-muted-foreground">{tasks.filter((t) => t.status === column).length}</span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {tasks.filter((t) => t.status === column).map((task) => (
                        <div key={task.id} className={cn("rounded-lg border border-border/70 bg-background p-3", task.status === "Complete" && "opacity-80")}>
                          <p className={cn("text-sm font-medium", task.status === "Complete" && "line-through decoration-muted-foreground/60")}>{task.name}</p>
                          <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                            {task.status === "Complete" && <CheckCircle2 className="size-3 shrink-0 text-primary" aria-hidden="true" />}
                            {task.owner} · {task.duration} days
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {view === "resources" && (
              <div className="grid gap-3 md:grid-cols-2">
                {owners.map((owner) => (
                  <div key={owner} className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Users className="size-4" /></div>
                      <div>
                        <p className="text-sm font-medium">{owner}</p>
                        <p className="text-xs text-muted-foreground">{tasks.filter((t) => t.owner === owner).length} assigned tasks</p>
                      </div>
                    </div>
                    <div className="mt-3 h-1.5 rounded-full bg-accent">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(tasks.filter((t) => t.owner === owner).length * 30, 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </main>
          <aside className="flex min-h-0 flex-col border-l border-border bg-card/30">
            <div className="border-b border-border p-5">
              <div className="flex items-center gap-2"><LayoutList className="size-4 text-primary" /><h2 className="text-sm font-semibold">Project controls</h2></div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Track phases, owners, dependencies, and milestones as the plan changes.</p>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-5">
              <div className="mt-auto rounded-lg border border-border bg-background p-3">
                <div className="flex items-center gap-2 text-xs font-medium"><LayoutList className="size-3.5 text-primary" /> Planning checklist</div>
                <ul className="mt-2 flex flex-col gap-2 text-[11px] text-muted-foreground">
                  <li>Dependencies are visible on every task.</li>
                  <li>Flag milestones before setting a baseline.</li>
                  <li>Give every task one accountable owner.</li>
                </ul>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
