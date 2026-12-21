"use client"

import { useState } from "react"
import { ArrowLeft } from "lucide-react"
import { MultiEditor, type RoomVariant } from "@/components/apps/code-multi-editor"

export function MultiRoomView({
  label,
  variant = "text",
  starter = "",
  onClose,
}: {
  label: string
  variant?: RoomVariant
  starter?: string
  onClose: () => void
}) {
  const [roomActive, setRoomActive] = useState(false)

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
        {!roomActive ? (
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back
          </button>
        ) : null}
        <span className="text-xs font-medium text-foreground">{label} multi editor</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <MultiEditor variant={variant} starter={starter} onRoomActiveChange={setRoomActive} />
      </div>
    </div>
  )
}
