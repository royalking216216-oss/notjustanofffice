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

const differ = new diff_match_patch()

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
  const { rows } = await pool.query<CodeRoomRow>(
    "SELECT code, content, version, updated_at FROM code_rooms WHERE code = $1",
    [code],
  )
  return rows[0] ? toCodeRoom(rows[0]) : null
}

export async function saveCodeRoomEdit(code: string, baseContent: string, editedContent: string) {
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
