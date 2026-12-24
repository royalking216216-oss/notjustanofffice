"use client"

import {
  AppWindow,
  CheckCircle2,
  Download,
  Laptop,
  ShieldAlert,
  Smartphone,
  Tablet,
} from "lucide-react"
import { usePwaInstall } from "@/components/use-pwa-install"

const WINDOWS_INSTALLER_URL =
  "https://github.com/royalking216216-oss/notjustanofffice/releases/download/v1.0.0/notjustanoffice-1.0.0-windows-setup.exe"

const INSTALL_STEPS = [
  {
    icon: Laptop,
    title: "Windows or Mac",
    body: "Open this page in Chrome or Edge, then choose Install app in the address bar or browser menu.",
  },
  {
    icon: Smartphone,
    title: "Android",
    body: "In Chrome, open the menu and tap Install app or Add to Home screen.",
  },
  {
    icon: Tablet,
    title: "iPhone or iPad",
    body: "In Safari, tap Share, then Add to Home Screen.",
  },
]

export function DownloadApp() {
  const { canInstall, isInstalled, install } = usePwaInstall()

  return (
    <div className="h-full overflow-auto scroll-thin">
      <div className="mx-auto max-w-5xl px-6 py-10 lg:py-14">
        <header>
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            <Download className="size-3.5" />
            download
          </span>
          <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight lg:text-4xl">
            Take notjustanoffice with you.
          </h1>
          <p className="mt-3 max-w-2xl text-pretty leading-relaxed text-muted-foreground">
            Two ways to use it like a real app: install the Windows desktop app, or add notjustanoffice to your home
            screen or dock on any device. Both open the same suite, so your documents and live rooms are always where
            you left them.
          </p>
        </header>

        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <article className="flex flex-col rounded-2xl border border-border bg-card p-6">
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <AppWindow className="size-5" />
              </span>
              <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
                v1.0.0
              </span>
            </div>

            <h2 className="mt-5 text-xl font-semibold tracking-tight">Windows desktop app</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              A dedicated window for notjustanoffice with its own desktop and Start-menu shortcut. Site updates arrive
              automatically, so there is nothing to reinstall later.
            </p>

            <div className="mt-5 flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span className="rounded-lg border border-border bg-background/40 px-2.5 py-1">Windows 10 or 11</span>
              <span className="rounded-lg border border-border bg-background/40 px-2.5 py-1">64-bit</span>
              <span className="rounded-lg border border-border bg-background/40 px-2.5 py-1">116 MB</span>
              <span className="rounded-lg border border-border bg-background/40 px-2.5 py-1">Internet required</span>
            </div>

            <a
              href={WINDOWS_INSTALLER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Download className="size-4" />
              Download for Windows (.exe)
            </a>

            <div className="mt-4 flex gap-2.5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
              <p>
                Windows may show a SmartScreen warning because the installer is not code-signed. Choose{" "}
                <span className="font-semibold">More info</span>, then <span className="font-semibold">Run anyway</span>.
              </p>
            </div>
          </article>

          <article className="flex flex-col rounded-2xl border border-border bg-card p-6">
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Smartphone className="size-5" />
              </span>
              <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
                Free
              </span>
            </div>

            <h2 className="mt-5 text-xl font-semibold tracking-tight">Installable app</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Add notjustanoffice to your phone, tablet, or another computer. It gets its own icon, opens full-screen
              without the browser bars, and stays in sync with everything else.
            </p>

            <div className="mt-5">
              {isInstalled ? (
                <div className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 text-sm font-medium text-primary">
                  <CheckCircle2 className="size-4" />
                  App installed on this device
                </div>
              ) : canInstall ? (
                <button
                  type="button"
                  onClick={install}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Download className="size-4" />
                  Install app on this device
                </button>
              ) : (
                <div className="rounded-xl border border-dashed border-border bg-background/40 p-3 text-xs leading-relaxed text-muted-foreground">
                  Open this page in Chrome, Edge, or Safari, then install it from the browser&apos;s menu using the
                  steps below.
                </div>
              )}
            </div>

            <ul className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {INSTALL_STEPS.map((step) => {
                const Icon = step.icon
                return (
                  <li key={step.title} className="rounded-xl border border-border/70 bg-background/40 p-3">
                    <Icon className="size-4 text-primary" />
                    <p className="mt-2 text-xs font-medium text-foreground">{step.title}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{step.body}</p>
                  </li>
                )
              })}
            </ul>
          </article>
        </div>

        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-border bg-card/50 px-4 py-3 text-xs text-muted-foreground">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Download className="size-3.5" />
          </span>
          <p>
            The desktop installer opens the live notjustanoffice site, so improvements to documents, sheets, slides,
            and rooms appear without downloading a new version.
          </p>
        </div>
      </div>
    </div>
  )
}
