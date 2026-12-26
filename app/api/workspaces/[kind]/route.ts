import { NextResponse } from "next/server"
import {
  deleteSavedWorkspace,
  getSavedWorkspace,
  isSavedWorkspaceKind,
  isValidWorkspaceOwner,
  normalizeWorkspaceData,
  saveWorkspace,
} from "@/lib/saved-workspaces"

export const runtime = "nodejs"

const OWNER_HEADER = "x-workspace-owner"
const MAX_BODY_BYTES = 300_000

type RouteContext = { params: Promise<{ kind: string }> }

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export async function GET(request: Request, { params }: RouteContext) {
  const { kind } = await params
  if (!isSavedWorkspaceKind(kind)) return NextResponse.json({ error: "Unknown workspace" }, { status: 404 })

  const owner = request.headers.get(OWNER_HEADER)
  if (!isValidWorkspaceOwner(owner)) {
    return NextResponse.json({ error: "Invalid workspace owner" }, { status: 400 })
  }

  try {
    const saved = await getSavedWorkspace(owner, kind)
    return NextResponse.json(saved ?? { data: null, updatedAt: null })
  } catch (error) {
    console.error("[workspaces] load failed", error)
    return NextResponse.json({ error: "Could not load workspace" }, { status: 500 })
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  const { kind } = await params
  if (!isSavedWorkspaceKind(kind)) return NextResponse.json({ error: "Unknown workspace" }, { status: 404 })

  const owner = request.headers.get(OWNER_HEADER)
  if (!isValidWorkspaceOwner(owner)) {
    return NextResponse.json({ error: "Invalid workspace owner" }, { status: 400 })
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Workspace is too large to save" }, { status: 413 })
  }

  const body = await readJson(request)
  if (!body) return NextResponse.json({ error: "Invalid request body" }, { status: 400 })

  const data = normalizeWorkspaceData(kind, body.data)
  if (!data) return NextResponse.json({ error: "Invalid workspace data" }, { status: 400 })

  if (JSON.stringify(data).length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Workspace is too large to save" }, { status: 413 })
  }

  try {
    const saved = await saveWorkspace(owner, kind, data)
    return NextResponse.json(saved)
  } catch (error) {
    console.error("[workspaces] save failed", error)
    return NextResponse.json({ error: "Could not save workspace" }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { kind } = await params
  if (!isSavedWorkspaceKind(kind)) return NextResponse.json({ error: "Unknown workspace" }, { status: 404 })

  const owner = request.headers.get(OWNER_HEADER)
  if (!isValidWorkspaceOwner(owner)) {
    return NextResponse.json({ error: "Invalid workspace owner" }, { status: 400 })
  }

  try {
    await deleteSavedWorkspace(owner, kind)
    return NextResponse.json({ deleted: true })
  } catch (error) {
    console.error("[workspaces] delete failed", error)
    return NextResponse.json({ error: "Could not delete workspace" }, { status: 500 })
  }
}
