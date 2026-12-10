import { NextResponse } from "next/server"
import {
  createCodeRoom,
  getCodeRoom,
  isValidRoomCode,
  isValidRoomContent,
  saveCodeRoomEdit,
} from "@/lib/code-rooms"

type RoomRequestBody = { code?: unknown; base?: unknown; content?: unknown }

async function readBody(request: Request): Promise<RoomRequestBody> {
  return (await request.json().catch(() => null)) ?? {}
}

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code")?.toUpperCase() ?? ""
  if (!isValidRoomCode(code)) return NextResponse.json({ error: "Invalid room code" }, { status: 400 })

  const room = await getCodeRoom(code)
  if (!room) return NextResponse.json({ error: "Room not found" }, { status: 404 })
  return NextResponse.json(room)
}

export async function POST(request: Request) {
  const { content = "" } = await readBody(request)
  if (!isValidRoomContent(content)) return NextResponse.json({ error: "Invalid content" }, { status: 400 })

  const room = await createCodeRoom(content)
  return NextResponse.json(room, { status: 201 })
}

export async function PUT(request: Request) {
  const { code, base, content } = await readBody(request)
  const roomCode = typeof code === "string" ? code.toUpperCase() : ""
  if (!isValidRoomCode(roomCode)) return NextResponse.json({ error: "Invalid room code" }, { status: 400 })
  if (!isValidRoomContent(base) || !isValidRoomContent(content)) {
    return NextResponse.json({ error: "Invalid content" }, { status: 400 })
  }

  const room = await saveCodeRoomEdit(roomCode, base, content)
  if (!room) return NextResponse.json({ error: "Room not found" }, { status: 404 })
  return NextResponse.json(room)
}
