import { randomInt } from "node:crypto"
import { diff_match_patch } from "diff-match-patch"
import { pool } from "@/lib/db"

export type CodeRoom = {
  code: string
  content: string
  version: number
  updatedAt: string
}

type CodeRoomRow = {
  code: string
  content: string
  version: number
  updated_at: Date
}

export const MAX_ROOM_CONTENT_LENGTH = 200_000

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
const ROOM_CODE_LENGTH = 6
const ROOM_CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
const UNIQUE_VIOLATION_CODE = "23505"
const MAX_CODE_ATTEMPTS = 5
const PRESENCE_TTL_SECONDS = 15

const differ = new diff_match_patch()

let schemaPromise: Promise<void> | null = null

// Rooms live in Postgres; create their tables on first use so a fresh database works without a manual migration.
function ensureRoomSchema() {
  if (!schemaPromise) {
    schemaPromise = pool
      .query(
        `CREATE TABLE IF NOT EXISTS code_rooms (
          code text PRIMARY KEY,
          content text NOT NULL DEFAULT '',
          version integer NOT NULL DEFAULT 1,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS code_room_presence (
          room_code text NOT NULL,
          participant_id text NOT NULL,
          last_seen timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (room_code, participant_id)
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

export function isValidRoomCode(code: string) {
  return ROOM_CODE_PATTERN.test(code)
}

export function isValidRoomContent(content: unknown): content is string {
  return typeof content === "string" && content.length <= MAX_ROOM_CONTENT_LENGTH
}

function generateRoomCode() {
  return Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join("")
}

function toCodeRoom(row: CodeRoomRow): CodeRoom {
  return { code: row.code, content: row.content, version: row.version, updatedAt: row.updated_at.toISOString() }
}

// Applies one client's edit (base -> edited) onto the stored content. Edits
// touching different parts of the text combine cleanly; overlapping edits are
// fuzzy-matched by diff-match-patch so neither person's typing is dropped.
function mergeRoomEdit(baseContent: string, editedContent: string, currentContent: string) {
  if (baseContent === editedContent) return currentContent
  if (baseContent === currentContent) return editedContent
  const [mergedContent] = differ.patch_apply(differ.patch_make(baseContent, editedContent), currentContent)
  return mergedContent
}

export async function createCodeRoom(content: string) {
  await ensureRoomSchema()
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    try {
      const { rows } = await pool.query<CodeRoomRow>(
        "INSERT INTO code_rooms (code, content) VALUES ($1, $2) RETURNING code, content, version, updated_at",
        [generateRoomCode(), content],
      )
      return toCodeRoom(rows[0])
    } catch (error) {
      if ((error as { code?: string }).code !== UNIQUE_VIOLATION_CODE) throw error
    }
  }
  throw new Error("Could not allocate a unique room code")
}

export async function getCodeRoom(code: string) {
  await ensureRoomSchema()
  const { rows } = await pool.query<CodeRoomRow>(
    "SELECT code, content, version, updated_at FROM code_rooms WHERE code = $1",
    [code],
  )
  return rows[0] ? toCodeRoom(rows[0]) : null
}

export async function saveCodeRoomEdit(code: string, baseContent: string, editedContent: string) {
  await ensureRoomSchema()
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const { rows: currentRows } = await client.query<Pick<CodeRoomRow, "content">>(
      "SELECT content FROM code_rooms WHERE code = $1 FOR UPDATE",
      [code],
    )
    if (!currentRows[0]) {
      await client.query("ROLLBACK")
      return null
    }
    const mergedContent = mergeRoomEdit(baseContent, editedContent, currentRows[0].content)
    const { rows } = await client.query<CodeRoomRow>(
      "UPDATE code_rooms SET content = $2, version = version + 1, updated_at = now() WHERE code = $1 RETURNING code, content, version, updated_at",
      [code, mergedContent],
    )
    await client.query("COMMIT")
    return toCodeRoom(rows[0])
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}

export type RoomLeaveResult = { deleted: boolean; activeCount: number }

export async function registerCodeRoomPresence(code: string, participantId: string) {
  await ensureRoomSchema()
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const { rows: rooms } = await client.query("SELECT code FROM code_rooms WHERE code = $1 FOR UPDATE", [code])
    if (!rooms[0]) {
      await client.query("ROLLBACK")
      return null
    }
    await client.query(
      "DELETE FROM code_room_presence WHERE room_code = $1 AND last_seen < now() - ($2::int * interval '1 second')",
      [code, PRESENCE_TTL_SECONDS],
    )
    await client.query(
      "INSERT INTO code_room_presence (room_code, participant_id, last_seen) VALUES ($1, $2, now()) ON CONFLICT (room_code, participant_id) DO UPDATE SET last_seen = now()",
      [code, participantId],
    )
    const { rows } = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM code_room_presence WHERE room_code = $1 AND last_seen >= now() - ($2::int * interval '1 second')",
      [code, PRESENCE_TTL_SECONDS],
    )
    await client.query("COMMIT")
    return Number(rows[0]?.count ?? 0)
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}

export async function leaveCodeRoom(code: string, participantId: string, action: "keep" | "delete"): Promise<RoomLeaveResult | null> {
  await ensureRoomSchema()
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const { rows: rooms } = await client.query("SELECT code FROM code_rooms WHERE code = $1 FOR UPDATE", [code])
    if (!rooms[0]) {
      await client.query("ROLLBACK")
      return null
    }
    await client.query(
      "DELETE FROM code_room_presence WHERE room_code = $1 AND last_seen < now() - ($2::int * interval '1 second')",
      [code, PRESENCE_TTL_SECONDS],
    )
    await client.query("DELETE FROM code_room_presence WHERE room_code = $1 AND participant_id = $2", [code, participantId])
    const { rows } = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM code_room_presence WHERE room_code = $1 AND last_seen >= now() - ($2::int * interval '1 second')",
      [code, PRESENCE_TTL_SECONDS],
    )
    const activeCount = Number(rows[0]?.count ?? 0)
    const deleted = action === "delete" && activeCount === 0
    if (deleted) {
      await client.query("DELETE FROM code_room_presence WHERE room_code = $1", [code])
      await client.query("DELETE FROM code_rooms WHERE code = $1", [code])
    }
    await client.query("COMMIT")
    return { deleted, activeCount }
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}
