"use client"

import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from "react"
import { CODE_STARTER } from "@/lib/code-template"

export type AppKey = "home" | "word" | "sheet" | "slide" | "pdf" | "visio" | "code" | "project" | "download"

export interface ProjectTask {
  id: string
  name: string
  phase: string
  owner: string
  duration: number
  start: string
  status: string
  dependency: string
  milestone: boolean
  description: string
}

export interface Slide {
  id: string
  title: string
  bullets: string[]
}

interface SuiteState {
  // ── Navigation ──
  activeApp: AppKey
  setActiveApp: (a: AppKey) => void
  codeContent: string
  setCodeContent: (content: string) => void
  codeMode: "single" | "multi" | null
  setCodeMode: (mode: "single" | "multi" | null) => void
  pendingWorkspaceExitApp: AppKey | null
  confirmWorkspaceExit: (choice: "download" | "delete") => void
  cancelWorkspaceExit: () => void
  registerRoomExitHandler: (handler: ((navigate: () => void) => void) | null) => void

  // ── notjustaword ──
  docContent: string
  setDocContent: (c: string) => void
  docTitle: string
  setDocTitle: (t: string) => void

  // ── notjustaexcel ──
  cells: Record<string, string>
  setCell: (ref: string, value: string) => void
  setCellsBulk: (entries: Record<string, string>) => void

  // ── notjustaslide ──
  slides: Slide[]
  setSlides: (s: Slide[]) => void
  activeSlide: number
  setActiveSlide: (i: number) => void
  updateSlide: (i: number, patch: Partial<Slide>) => void

  // ── notjustanplan premium pro ──
  projectTasks: ProjectTask[]
  setProjectTasks: (tasks: ProjectTask[]) => void
  updateProjectTask: (id: string, patch: Partial<ProjectTask>) => void
}

const SuiteContext = createContext<SuiteState | null>(null)

const STARTER_SLIDES: Slide[] = [
  {
    id: "s1",
    title: "notjustaslide",
    bullets: ["A presentation that builds itself", "Edit every slide in place", "Share the deck in a live room"],
  },
]

export function SuiteProvider({ children }: { children: ReactNode }) {
  const [activeApp, setActiveAppState] = useState<AppKey>("home")
  const [codeContent, setCodeContent] = useState(CODE_STARTER)
  const [codeMode, setCodeMode] = useState<"single" | "multi" | null>(null)
  const [pendingWorkspaceExitApp, setPendingWorkspaceExitApp] = useState<AppKey | null>(null)
  const roomExitHandlerRef = useRef<((navigate: () => void) => void) | null>(null)

  const registerRoomExitHandler = useCallback((handler: ((navigate: () => void) => void) | null) => {
    roomExitHandlerRef.current = handler
  }, [])

  const setActiveApp = useCallback((app: AppKey) => {
    if (app === activeApp) return
    if (roomExitHandlerRef.current) {
      roomExitHandlerRef.current(() => setActiveAppState(app))
      return
    }
    // The download page is a utility screen, not a workspace, so it never triggers the workspace exit prompt.
    if (app === "download" || activeApp === "download") {
      setActiveAppState(app)
      return
    }
    if (activeApp !== "home") {
      setPendingWorkspaceExitApp(app)
      return
    }
    setActiveAppState(app)
  }, [activeApp])

  const [docContent, setDocContent] = useState<string>("")
  const [docTitle, setDocTitle] = useState<string>("Untitled document")

  const [cells, setCells] = useState<Record<string, string>>({
    A1: "Quarter",
    B1: "Revenue",
    A2: "Q1",
    B2: "120000",
    A3: "Q2",
    B3: "145000",
    A4: "Q3",
    B4: "168000",
    A5: "Q4",
    B5: "192000",
  })

  const [slides, setSlides] = useState<Slide[]>(STARTER_SLIDES)
  const [activeSlide, setActiveSlide] = useState(0)
  const [projectTasks, setProjectTasks] = useState<ProjectTask[]>([])

  const confirmWorkspaceExit = useCallback((choice: "download" | "delete") => {
    if (!pendingWorkspaceExitApp) return
    if (choice === "download") {
      const workspaceData = {
        app: activeApp,
        exportedAt: new Date().toISOString(),
        code: codeContent,
        document: { title: docTitle, content: docContent },
        spreadsheet: cells,
        slides,
        projectTasks,
      }
      const isCode = activeApp === "code"
      const file = isCode
        ? new Blob([codeContent], { type: "text/html;charset=utf-8" })
        : new Blob([JSON.stringify(workspaceData, null, 2)], { type: "application/json;charset=utf-8" })
      const url = URL.createObjectURL(file)
      const link = document.createElement("a")
      link.href = url
      link.download = isCode ? "notjustacode.html" : `notjustanoffice-${activeApp}-workspace.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } else {
      if (activeApp === "code") setCodeContent(CODE_STARTER)
      if (activeApp === "word") {
        setDocContent("")
        setDocTitle("Untitled document")
      }
      if (activeApp === "sheet") setCells({})
      if (activeApp === "slide") {
        setSlides(STARTER_SLIDES)
        setActiveSlide(0)
      }
      if (activeApp === "project") setProjectTasks([])
    }
    const nextApp = pendingWorkspaceExitApp
    setPendingWorkspaceExitApp(null)
    if (activeApp === "code") setCodeMode(null)
    setActiveAppState(nextApp)
  }, [activeApp, cells, codeContent, docContent, docTitle, pendingWorkspaceExitApp, projectTasks, slides])

  const cancelWorkspaceExit = useCallback(() => setPendingWorkspaceExitApp(null), [])

  const updateProjectTask = useCallback((id: string, patch: Partial<ProjectTask>) => {
    setProjectTasks((prev) => prev.map((task) => (task.id === id ? { ...task, ...patch } : task)))
  }, [])

  const setCell = useCallback((ref: string, value: string) => {
    setCells((prev) => {
      const next = { ...prev }
      if (value === "") delete next[ref]
      else next[ref] = value
      return next
    })
  }, [])

  const setCellsBulk = useCallback((entries: Record<string, string>) => {
    setCells((prev) => ({ ...prev, ...entries }))
  }, [])

  const updateSlide = useCallback((i: number, patch: Partial<Slide>) => {
    setSlides((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)))
  }, [])

  return (
    <SuiteContext.Provider
      value={{
        activeApp,
        setActiveApp,
        codeContent,
        setCodeContent,
        codeMode,
        setCodeMode,
        pendingWorkspaceExitApp,
        confirmWorkspaceExit,
        cancelWorkspaceExit,
        registerRoomExitHandler,
        docContent,
        setDocContent,
        docTitle,
        setDocTitle,
        cells,
        setCell,
        setCellsBulk,
        slides,
        setSlides,
        activeSlide,
        setActiveSlide,
        updateSlide,
        projectTasks,
        setProjectTasks,
        updateProjectTask,
      }}
    >
      {children}
    </SuiteContext.Provider>
  )
}

export function useSuite() {
  const ctx = useContext(SuiteContext)
  if (!ctx) throw new Error("useSuite must be used within SuiteProvider")
  return ctx
}
