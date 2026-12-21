import { NextResponse } from "next/server"
import { isValidRoomCode, leaveCodeRoom, registerCodeRoomPresence } from "@/lib/code-rooms"

const PARTICIPANT_ID_PATTERN = /^[a-zA-Z0-9-]{16,80}$/

type PresenceBody = { code?: unknown; participantId?: unknown; action?: unknown }

async function readBody(request: Request): Promise<PresenceBody> {
  return (await request.json().catch(() => null)) ?? {}
}

function validateIdentity(body: PresenceBody) {
  const code = typeof body.code === "string" ? body.code.toUpperCase() : ""
  const participantId = typeof body.participantId === "string" ? body.participantId : ""
  return isValidRoomCode(code) && PARTICIPANT_ID_PATTERN.test(participantId) ? { code, participantId } : null
}

export async function POST(request: Request) {
  const body = await readBody(request)
  const identity = validateIdentity(body)
  if (!identity) return NextResponse.json({ error: "Invalid room presence" }, { status: 400 })

  const activeCount = await registerCodeRoomPresence(identity.code, identity.participantId)
  if (activeCount === null) return NextResponse.json({ error: "Room not found" }, { status: 404 })
  return NextResponse.json({ activeCount })
}

export async function DELETE(request: Request) {
  const body = await readBody(request)
  const identity = validateIdentity(body)
  if (!identity || (body.action !== "keep" && body.action !== "delete")) {
    return NextResponse.json({ error: "Invalid room leave request" }, { status: 400 })
  }

  const result = await leaveCodeRoom(identity.code, identity.participantId, body.action)
  if (!result) return NextResponse.json({ error: "Room not found" }, { status: 404 })
  return NextResponse.json(result)
}
