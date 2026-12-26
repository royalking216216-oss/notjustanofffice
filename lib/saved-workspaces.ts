import { pool } from "@/lib/db"
import type { DiagramShape, ExportTask } from "@/lib/export-formats"

export const SAVED_WORKSPACE_KINDS = ["visio", "project"] as const
export type SavedWorkspaceKind = (typeof SAVED_WORKSPACE_KINDS)[number]
export type SavedWorkspaceData = DiagramShape[] | ExportTask[]

const OWNER_ID_PATTERN = /^[a-f0-9]{32}$/
const SHAPE_KINDS: DiagramShape["kind"][] = ["process", "decision", "note", "circle", "text"]
const TASK_STATUSES = ["Not started", "In progress", "Complete", "Ready"]
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_SHAPES = 400
const MAX_TASKS = 500

export function isValidWorkspaceOwner(value: unknown): value is string {
  return typeof value === "string" && OWNER_ID_PATTERN.test(value)
}

export function isSavedWorkspaceKind(value: unknown): value is SavedWorkspaceKind {
  return typeof value === "string" && (SAVED_WORKSPACE_KINDS as readonly string[]).includes(value)
}

function boundedNumber(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  return Math.min(max, Math.max(min, value))
}

function boundedText(value: unknown, max: number) {
  return typeof value === "string" ? value.slice(0, max) : ""
}

export function normalizeShapes(input: unknown): DiagramShape[] | null {
  if (!Array.isArray(input) || input.length > MAX_SHAPES) return null
  const shapes: DiagramShape[] = []
  for (const item of input) {
    if (!item || typeof item !== "object") return null
    const raw = item as Record<string, unknown>
    if (typeof raw.kind !== "string" || !SHAPE_KINDS.includes(raw.kind as DiagramShape["kind"])) return null
    const x = boundedNumber(raw.x, -10000, 10000)
    const y = boundedNumber(raw.y, -10000, 10000)
    if (x === null || y === null) return null
    const id = boundedNumber(raw.id, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
    shapes.push({
      id: id === null ? shapes.length + 1 : Math.round(id),
      kind: raw.kind as DiagramShape["kind"],
      x: Math.round(x),
      y: Math.round(y),
      label: boundedText(raw.label, 200),
      color: typeof raw.color === "string" && HEX_COLOR_PATTERN.test(raw.color) ? raw.color : "#5eead4",
    })
  }
  return shapes
}

export function normalizeTasks(input: unknown): ExportTask[] | null {
  if (!Array.isArray(input) || input.length > MAX_TASKS) return null
  const tasks: ExportTask[] = []
  for (const item of input) {
    if (!item || typeof item !== "object") return null
    const raw = item as Record<string, unknown>
    const name = boundedText(raw.name, 200).trim()
    if (!name) return null
    const start = typeof raw.start === "string" && DATE_PATTERN.test(raw.start) ? raw.start : ""
    const duration = boundedNumber(raw.duration, 1, 365)
    tasks.push({
      id: boundedText(raw.id, 40).trim() || `T${tasks.length + 1}`,
      name,
      phase: boundedText(raw.phase, 80).trim() || "Execution",
      owner: boundedText(raw.owner, 80).trim() || "Unassigned",
      duration: duration === null ? 1 : Math.round(duration),
      start,
      status: typeof raw.status === "string" && TASK_STATUSES.includes(raw.status) ? raw.status : "Not started",
      dependency: boundedText(raw.dependency, 40).trim(),
      milestone: raw.milestone === true,
      description: boundedText(raw.description, 1000),
    })
  }
  return tasks
}

export function normalizeWorkspaceData(kind: SavedWorkspaceKind, input: unknown): SavedWorkspaceData | null {
  return kind === "visio" ? normalizeShapes(input) : normalizeTasks(input)
}

let schemaPromise: Promise<void> | null = null

function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = pool
      .query(
        `CREATE TABLE IF NOT EXISTS saved_workspaces (
          owner_id text NOT NULL,
          kind text NOT NULL,
          payload jsonb NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (owner_id, kind)
        )`,
      )
      .then(() => undefined)
      .catch((error) => {
        schemaPromise = null
        throw error
      })
  }
  return schemaPromise
}

export async function getSavedWorkspace(ownerId: string, kind: SavedWorkspaceKind) {
  await ensureSchema()
  const { rows } = await pool.query<{ payload: unknown; updated_at: Date }>(
    "SELECT payload, updated_at FROM saved_workspaces WHERE owner_id = $1 AND kind = $2",
    [ownerId, kind],
  )
  const row = rows[0]
  if (!row) return null
  const data = normalizeWorkspaceData(kind, row.payload)
  if (!data) return null
  return { data, updatedAt: row.updated_at.toISOString() }
}

export async function saveWorkspace(ownerId: string, kind: SavedWorkspaceKind, data: SavedWorkspaceData) {
  await ensureSchema()
  const { rows } = await pool.query<{ updated_at: Date }>(
    `INSERT INTO saved_workspaces (owner_id, kind, payload)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (owner_id, kind)
     DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()
     RETURNING updated_at`,
    [ownerId, kind, JSON.stringify(data)],
  )
  return { data, updatedAt: rows[0].updated_at.toISOString() }
}

export async function deleteSavedWorkspace(ownerId: string, kind: SavedWorkspaceKind) {
  await ensureSchema()
  await pool.query("DELETE FROM saved_workspaces WHERE owner_id = $1 AND kind = $2", [ownerId, kind])
}
