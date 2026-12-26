"use client"

import { useEffect, useRef, useState } from "react"

export type WebWorkspaceKind = "visio" | "project"
export type WebSaveStatus = "loading" | "saved" | "saving" | "error"

const OWNER_STORAGE_KEY = "notjustanoffice:workspace-owner"
const OWNER_HEADER = "x-workspace-owner"
const OWNER_PATTERN = /^[a-f0-9]{32}$/
const SAVE_DEBOUNCE_MS = 1100
// Set while a workspace is being deleted so a pending autosave can't recreate it.
const deletingKinds = new Set<WebWorkspaceKind>()

export function getWorkspaceOwnerId() {
  if (typeof window === "undefined") return ""
  const stored = window.localStorage.getItem(OWNER_STORAGE_KEY)
  if (stored && OWNER_PATTERN.test(stored)) return stored
  const bytes = new Uint8Array(16)
  window.crypto.getRandomValues(bytes)
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  window.localStorage.setItem(OWNER_STORAGE_KEY, id)
  return id
}

export async function deleteWebWorkspace(kind: WebWorkspaceKind) {
  deletingKinds.add(kind)
  try {
    await fetch(`/api/workspaces/${kind}`, {
      method: "DELETE",
      headers: { [OWNER_HEADER]: getWorkspaceOwnerId() },
      keepalive: true,
    })
  } catch {
    // Best effort: the next save rebuilds the workspace.
  }
}

export function useWebWorkspace<T>(
  kind: WebWorkspaceKind,
  value: T,
  applyRemote: (data: T) => void,
  onSaved?: (updatedAt: string) => void,
) {
  const [status, setStatus] = useState<WebSaveStatus>("loading")
  const [ready, setReady] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const lastSavedRef = useRef<string | null>(null)
  const pendingRef = useRef<{ serialized: string; value: T } | null>(null)
  const applyRef = useRef(applyRemote)
  const savedRef = useRef(onSaved)
  applyRef.current = applyRemote
  savedRef.current = onSaved

  useEffect(() => {
    let cancelled = false
    deletingKinds.delete(kind)
    const owner = getWorkspaceOwnerId()
    ;(async () => {
      try {
        const response = await fetch(`/api/workspaces/${kind}`, {
          headers: { [OWNER_HEADER]: owner },
          cache: "no-store",
        })
        if (!response.ok) throw new Error(`Request failed (${response.status})`)
        const payload = (await response.json()) as { data: T | null; updatedAt: string | null }
        if (cancelled) return
        if (payload.data) {
          applyRef.current(payload.data)
          lastSavedRef.current = JSON.stringify(payload.data)
          setUpdatedAt(payload.updatedAt)
        }
        setStatus("saved")
      } catch {
        if (cancelled) return
        setError("Couldn't reach web storage. Your work stays on this device for now.")
        setStatus("error")
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [kind])

  useEffect(() => {
    if (!ready) return
    const serialized = JSON.stringify(value)
    if (serialized === lastSavedRef.current) return
    pendingRef.current = { serialized, value }
    setStatus("saving")
    const timer = window.setTimeout(async () => {
      if (deletingKinds.has(kind)) return
      try {
        const response = await fetch(`/api/workspaces/${kind}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", [OWNER_HEADER]: getWorkspaceOwnerId() },
          body: JSON.stringify({ data: value }),
        })
        if (!response.ok) throw new Error(`Request failed (${response.status})`)
        const payload = (await response.json()) as { updatedAt: string }
        lastSavedRef.current = serialized
        if (pendingRef.current?.serialized === serialized) pendingRef.current = null
        setUpdatedAt(payload.updatedAt)
        setError(null)
        setStatus("saved")
        savedRef.current?.(payload.updatedAt)
      } catch {
        setError("Couldn't save to the web. We'll retry on your next change.")
        setStatus("error")
      }
    }, SAVE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [kind, ready, value])

  // Flush an edit that was still inside the debounce window when the workspace closes.
  useEffect(() => {
    return () => {
      const pending = pendingRef.current
      if (!pending) return
      pendingRef.current = null
      if (deletingKinds.has(kind)) return
      void fetch(`/api/workspaces/${kind}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", [OWNER_HEADER]: getWorkspaceOwnerId() },
        body: JSON.stringify({ data: pending.value }),
        keepalive: true,
      }).catch(() => {})
    }
  }, [kind])

  return { status, updatedAt, error }
}
