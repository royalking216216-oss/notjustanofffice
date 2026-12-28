"use client"

import { useDeferredValue, useEffect, useRef, useState, type FormEvent } from "react"
import useSWR from "swr"
import { AlertTriangle, ArrowRight, Copy, Download, Plus, Trash2 } from "lucide-react"
import type { CodeRoom } from "@/lib/code-rooms"
import { useSuite } from "@/components/suite-context"
import { cn } from "@/lib/utils"
import { PdfRoomBody, SheetRoomBody, SlideRoomBody } from "@/components/apps/room-document-bodies"
import { parsePdfRoom, parseSheetRoom, parseSlideRoom } from "@/lib/room-documents"
import { buildPdfBlob, buildSlidesPptx, downloadBlob, evaluateSheet } from "@/lib/export-formats"
import { buildXlsxBlob } from "@/lib/xlsx"

const roomStarter = `<!doctype html>\n<html lang="en">\n  <head><title>Shared room</title></head>\n  <body>\n    <h1>Shared HTML room</h1>\n    <p>Anyone with the room code can edit this document.</p>\n  </body>\n</html>`

const SAVE_DELAY_MS = 600
const POLL_INTERVAL_MS = 2000
const ROOM_CODE_LENGTH = 6

type SaveStatus = "synced" | "pending" | "saving" | "error"
export type RoomVariant = "html" | "text" | "sheet" | "pdf" | "slide"

const saveLabels: Record<SaveStatus, string> = {
  synced: "All changes saved",
  pending: "Unsaved changes",
  saving: "Saving...",
  error: "Save failed",
}

const HEARTBEAT_INTERVAL_MS = 4000

type RoomPresence = { activeCount: number }

const buttonClass = "flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent disabled:opacity-50"

async function downloadRoomDocument(content: string, variant: RoomVariant, code: string) {
  const name = `room-${code.toLowerCase()}`
  if (variant === "sheet") {
    const cells = parseSheetRoom(content)
    downloadBlob(await buildXlsxBlob(cells, evaluateSheet(cells)), `${name}.xlsx`)
    return
  }
  if (variant === "slide") {
    const slides = parseSlideRoom(content)
    downloadBlob(
      await buildSlidesPptx(slides.length ? slides : [{ id: "room", title: "Shared deck", bullets: [] }]),
      `${name}.pptx`,
    )
    return
  }
  if (variant === "pdf") {
    const lines = parsePdfRoom(content).map((block) => block.text.trim()).filter(Boolean)
    downloadBlob(await buildPdfBlob(lines.length ? [{ title: "Shared PDF document", lines }] : []), `${name}.pdf`)
    return
  }
  if (variant === "html") {
    downloadBlob(new Blob([content], { type: "text/html;charset=utf-8" }), `${name}.html`)
    return
  }
  downloadBlob(new Blob([content], { type: "text/plain;charset=utf-8" }), `${name}.txt`)
}

async function fetchRoom(url: string): Promise<CodeRoom> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Room request failed with ${response.status}`)
  return response.json()
}

export function MultiEditor({
  variant = "html",
  starter = roomStarter,
  onRoomActiveChange,
}: {
  variant?: RoomVariant
  starter?: string
  onRoomActiveChange?: (active: boolean) => void
}) {
  const [roomCode, setRoomCode] = useState<string | null>(null)

  useEffect(() => {
    onRoomActiveChange?.(Boolean(roomCode))
  }, [onRoomActiveChange, roomCode])

  if (roomCode) return <RoomEditor key={roomCode} code={roomCode} variant={variant} onLeave={() => setRoomCode(null)} />
  return <RoomEntry starter={starter} onOpen={setRoomCode} />
}

function RoomEntry({ starter, onOpen }: { starter: string; onOpen: (code: string) => void }) {
  const [joinCode, setJoinCode] = useState("")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")

  const makeRoom = async () => {
    setCreating(true)
    setError("")
    const response = await fetch("/api/code/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: starter }),
    })
    setCreating(false)
    if (!response.ok) {
      setError("Could not make a room. Try again.")
      return
    }
    const room: CodeRoom = await response.json()
    onOpen(room.code)
  }

  const joinRoom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const code = joinCode.trim().toUpperCase()
    if (code.length !== ROOM_CODE_LENGTH) {
      setError(`Enter the ${ROOM_CODE_LENGTH}-character room code`)
      return
    }
    setError("")
    onOpen(code)
  }

  return (
    <section className="flex h-full min-h-0 flex-col items-center justify-center gap-6 bg-background p-6">
      <div className="max-w-md text-center">
        <h2 className="text-lg font-semibold text-foreground">Multi editor</h2>
        <p className="text-sm text-muted-foreground">Make a shared room, or join one with its code.</p>
      </div>
      <div className="grid w-full max-w-2xl gap-4 md:grid-cols-2">
        <div className="flex flex-col items-start gap-4 rounded-xl border border-border bg-card p-5">
          <div>
            <p className="text-sm font-semibold text-foreground">Make a room</p>
            <p className="text-xs text-muted-foreground">Create a new shared document with its own code.</p>
          </div>
          <button type="button" onClick={makeRoom} disabled={creating} className={cn(buttonClass, "bg-primary text-primary-foreground hover:bg-primary/90")}>
            <Plus className="size-3.5" />
            {creating ? "Making room..." : "Make"}
          </button>
        </div>
        <form onSubmit={joinRoom} className="flex flex-col items-start gap-4 rounded-xl border border-border bg-card p-5">
          <div className="w-full">
            <label htmlFor="room-code" className="text-sm font-semibold text-foreground">Join with code</label>
            <p className="mb-3 text-xs text-muted-foreground">Enter the code someone shared with you.</p>
            <input
              id="room-code"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              maxLength={ROOM_CODE_LENGTH}
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm tracking-widest text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <button type="submit" className={cn(buttonClass, "bg-primary text-primary-foreground hover:bg-primary/90")}>
            Join
            <ArrowRight className="size-3.5" />
          </button>
        </form>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </section>
  )
}

function RoomEditor({ code, variant, onLeave }: { code: string; variant: RoomVariant; onLeave: () => void }) {
  const { registerRoomExitHandler } = useSuite()
  const [participantId] = useState(() => {
    if (typeof window === "undefined") return crypto.randomUUID()
    const storageKey = `notjustanoffice-room-${code}`
    const existing = sessionStorage.getItem(storageKey)
    if (existing) return existing
    const created = crypto.randomUUID()
    sessionStorage.setItem(storageKey, created)
    return created
  })
  const [leaveWarning, setLeaveWarning] = useState(false)
  const [leaveMessage, setLeaveMessage] = useState("")
  const [leaving, setLeaving] = useState(false)
  const { data: room, error, mutate } = useSWR<CodeRoom>(
    `/api/code/rooms?code=${encodeURIComponent(code)}`,
    fetchRoom,
    { refreshInterval: POLL_INTERVAL_MS },
  )
  const { data: presence } = useSWR<RoomPresence>(
    room ? `/api/code/room-presence?code=${encodeURIComponent(code)}&participant=${participantId}` : null,
    async () => {
      const response = await fetch("/api/code/room-presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, participantId }),
      })
      if (!response.ok) throw new Error(`Room presence failed with ${response.status}`)
      return response.json()
    },
    { refreshInterval: HEARTBEAT_INTERVAL_MS, dedupingInterval: 0 },
  )
  // `draft` is what the editor shows while this person has unsaved edits.
  // `null` means the editor follows the shared room content from polling.
  const [draft, setDraft] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("synced")
  const draftRef = useRef<string | null>(null)
  // The content our pending edits were typed on top of; sent as the merge base.
  const baseRef = useRef<string | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Saves run one at a time so each request's base matches what the server last merged.
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const pendingNavigationRef = useRef<(() => void) | null>(null)
  const roomExitRequestRef = useRef<((navigate: () => void) => void) | null>(null)

  const isHtml = variant === "html"
  const content = draft ?? room?.content ?? ""
  const previewContent = useDeferredValue(content)

  const sendEdit = async (editedContent: string) => {
    const base = baseRef.current ?? editedContent
    const response = await fetch("/api/code/rooms", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, base, content: editedContent }),
    })
    if (!response.ok) throw new Error(`Save failed with ${response.status}`)
    return (await response.json()) as CodeRoom
  }

  const runSave = async (editedContent: string) => {
    setSaveStatus("saving")
    try {
      const saved = await sendEdit(editedContent)
      await mutate(saved, { revalidate: false })
      if (draftRef.current === editedContent) {
        // Nothing was typed after this save, so follow the merged room content.
        draftRef.current = null
        baseRef.current = null
        setDraft(null)
        setSaveStatus("synced")
      } else {
        // Newer typing is still pending; it is relative to the text we just sent.
        baseRef.current = editedContent
        setSaveStatus("pending")
      }
    } catch {
      setSaveStatus("error")
    }
  }

  const queueSave = (editedContent: string) => {
    saveQueue.current = saveQueue.current.then(() => runSave(editedContent))
  }

  const handleChange = (nextContent: string) => {
    if (baseRef.current === null) baseRef.current = content
    draftRef.current = nextContent
    setDraft(nextContent)
    setSaveStatus("pending")
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => queueSave(nextContent), SAVE_DELAY_MS)
  }

  const finishRoomLeave = async (action: "keep" | "delete", navigateAfterLeave?: () => void) => {
    if (leaving) return
    setLeaving(true)
    setLeaveMessage("")
    clearTimeout(saveTimer.current)
    if (action === "keep" && draftRef.current !== null) queueSave(draftRef.current)
    await saveQueue.current

    if (action === "keep" && draftRef.current !== null) {
      setLeaveMessage("Your latest changes could not be saved. Stay in the room and try again.")
      setLeaving(false)
      setLeaveWarning(true)
      return
    }

    const response = await fetch("/api/code/room-presence", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, participantId, action }),
    }).catch(() => null)
    if (!response?.ok) {
      setLeaveMessage("Could not leave the room. Your document is still available; please try again.")
      setLeaving(false)
      setLeaveWarning(true)
      return
    }
    if (navigateAfterLeave) navigateAfterLeave()
    else onLeave()
  }

  const dismissLeaveWarning = () => {
    if (leaving) return
    pendingNavigationRef.current = null
    setLeaveWarning(false)
    setLeaveMessage("")
  }

  const requestLeave = () => {
    pendingNavigationRef.current = null
    if ((presence?.activeCount ?? 0) <= 1) {
      setLeaveWarning(true)
      return
    }
    void finishRoomLeave("keep")
  }

  roomExitRequestRef.current = (navigate) => {
    pendingNavigationRef.current = navigate
    setLeaveWarning(true)
  }

  useEffect(() => {
    registerRoomExitHandler((navigate) => roomExitRequestRef.current?.(navigate))
    return () => registerRoomExitHandler(null)
  }, [registerRoomExitHandler])

  const copyCode = () => {
    void navigator.clipboard?.writeText(code)
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
            <span className="text-xs text-muted-foreground">Room</span>
            <span className="font-mono text-sm font-semibold tracking-widest text-foreground">{code}</span>
          </div>
          <button type="button" onClick={copyCode} aria-label="Copy room code" className={buttonClass}>
            <Copy className="size-3.5" />
            Copy code
          </button>
        </div>
        <div className="flex items-center gap-3">
          <p role="status" aria-live="polite" className={cn("text-xs", saveStatus === "error" ? "text-destructive" : "text-muted-foreground")}>
            {saveLabels[saveStatus]}{presence ? ` · ${presence.activeCount} active editor${presence.activeCount === 1 ? "" : "s"}` : " · Checking presence"}
          </p>
          <button type="button" onClick={requestLeave} disabled={leaving} className={buttonClass}>
            Leave room
          </button>
        </div>
      </header>

      {leaveWarning ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="room-leave-title"
          aria-describedby="room-leave-description"
          onClick={dismissLeaveWarning}
          onKeyDown={(event) => {
            if (event.key === "Escape") dismissLeaveWarning()
          }}
        >
          <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="room-leave-title" className="text-lg font-semibold">Leaving this shared room?</h2>
                <p id="room-leave-description" className="mt-2 text-sm leading-6 text-muted-foreground">
                  Download a copy to keep this room, or delete its saved document and leave. Deletion only happens if no other editor is active when you confirm.
                </p>
                <p className="mt-2 text-xs text-muted-foreground">{presence?.activeCount ?? 1} active editor{presence?.activeCount === 1 ? "" : "s"} detected.</p>
              </div>
            </div>
            {leaveMessage ? <p role="alert" className="mt-4 text-sm text-destructive">{leaveMessage}</p> : null}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={leaving}
                onClick={() => void finishRoomLeave("delete", pendingNavigationRef.current ?? undefined)}
                className="flex items-center justify-center gap-2 rounded-lg border border-destructive/40 px-4 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {leaving ? "Leaving..." : "Delete & leave"}
              </button>
              <button
                type="button"
                autoFocus
                disabled={leaving}
                onClick={() => {
                  void downloadRoomDocument(content, variant, code).then(() =>
                    finishRoomLeave("keep", pendingNavigationRef.current ?? undefined),
                  )
                }}
                className="flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Download className="size-4" aria-hidden="true" />
                {leaving ? "Leaving..." : "Download & leave"}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="p-6 text-sm text-destructive">
          Room {code} could not be opened. Check the code and try again.
        </p>
      ) : !room ? (
        <p role="status" className="p-6 text-sm text-muted-foreground">Opening room...</p>
      ) : (
        <div className={cn("grid min-h-0 flex-1", isHtml && "md:grid-cols-2")}>
          {variant === "sheet" ? <SheetRoomBody content={content} onChange={handleChange} /> : null}
          {variant === "pdf" ? <PdfRoomBody content={content} onChange={handleChange} /> : null}
          {variant === "slide" ? <SlideRoomBody content={content} onChange={handleChange} /> : null}
          {variant === "html" || variant === "text" ? (
            <textarea
              aria-label={isHtml ? "HTML source" : "Shared document text"}
              placeholder={isHtml ? undefined : "Start typing. Anyone with the room code can edit this."}
              spellCheck={!isHtml}
              value={content}
              onChange={(event) => handleChange(event.target.value)}
              className={cn(
                "h-full min-h-[240px] w-full resize-none bg-background text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isHtml
                  ? "border-b border-border p-4 font-mono text-xs leading-6 md:border-b-0 md:border-r"
                  : "p-6 text-sm leading-7",
              )}
            />
          ) : null}
          {isHtml ? (
            <iframe
              title="Live preview"
              sandbox="allow-scripts"
              srcDoc={previewContent}
              className="h-full min-h-[240px] w-full"
            />
          ) : null}
        </div>
      )}
    </section>
  )
}
