"use client"

import { Download } from "lucide-react"
import { usePwaInstall } from "@/components/use-pwa-install"

export function PwaInstallButton() {
  const { canInstall, install } = usePwaInstall()

  if (!canInstall) return null

  return (
    <button
      type="button"
      onClick={install}
      className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/50 hover:text-foreground"
    >
      <Download className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">Install app</span>
      <span className="sr-only sm:hidden">Install app</span>
    </button>
  )
}
