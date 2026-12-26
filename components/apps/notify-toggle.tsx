"use client"

import { useEffect, useState } from "react"
import { Bell, BellRing } from "lucide-react"
import { enableAppNotifications, getNotificationState, type NotificationState } from "@/lib/notifications"
import { cn } from "@/lib/utils"

type NotifyToggleProps = {
  tone?: "light" | "dark"
  className?: string
}

export function NotifyToggle({ tone = "light", className }: NotifyToggleProps) {
  const [state, setState] = useState<NotificationState>("default")

  useEffect(() => {
    setState(getNotificationState())
  }, [])

  if (state === "unsupported") return null

  const granted = state === "granted"
  const denied = state === "denied"
  const label = granted ? "Notifications on" : denied ? "Notifications blocked" : "Enable notifications"
  const title = granted
    ? "Save notices are delivered as system notifications"
    : denied
      ? "Notifications are blocked in this browser's site settings"
      : "Allow notifications to get a system alert when your work saves"

  const handleClick = async () => {
    if (granted || denied) return
    setState(await enableAppNotifications())
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={denied}
      aria-pressed={granted}
      title={title}
      className={cn(
        "flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        tone === "dark"
          ? granted
            ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-200"
            : "border-white/10 text-slate-300 hover:bg-white/10"
          : granted
            ? "border-primary/40 bg-primary/10 text-primary"
            : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
        className,
      )}
    >
      {granted ? <BellRing className="size-3.5" aria-hidden="true" /> : <Bell className="size-3.5" aria-hidden="true" />}
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}
