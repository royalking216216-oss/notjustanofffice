"use client"

import {
  Apple,
  Check,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  Monitor,
  ShieldAlert,
  Smartphone,
  Tablet,
} from "lucide-react"
import { TourVideo } from "@/components/apps/tour-video"

const DESKTOP_VERSION = "1.1.0"
const RELEASE_BASE = `https://github.com/royalking216216-oss/notjustanofffice/releases/download/v${DESKTOP_VERSION}`
const WINDOWS_INSTALLER_URL = `${RELEASE_BASE}/notjustanoffice-${DESKTOP_VERSION}-windows-setup.exe`
const MAC_INSTALLER_URL = `${RELEASE_BASE}/notjustanoffice-${DESKTOP_VERSION}-mac-universal.dmg`

const DOWNLOADS = [
  {
    key: "windows",
    icon: Monitor,
    title: "Windows",
    description: "Desktop app for Windows 10 and 11 with its own window, taskbar icon, and Start-menu shortcut.",
    meta: ["Windows 10 / 11", "64-bit", "v1.1.0", "Free"],
    buttonLabel: "Download for Windows",
    buttonDetail: ".exe installer",
    href: WINDOWS_INSTALLER_URL,
    warning:
      "Windows may show a SmartScreen warning because the installer is not code-signed. Choose More info, then Run anyway.",
  },
  {
    key: "macos",
    icon: Apple,
    title: "macOS",
    description: "Universal desktop app for Apple silicon and Intel Macs, with native menus and a Dock icon.",
    meta: ["macOS 12 or later", "Apple silicon + Intel", "v1.1.0", "Free"],
    buttonLabel: "Download for Mac",
    buttonDetail: ".dmg installer",
    href: MAC_INSTALLER_URL,
    warning:
      "On first launch, right-click the app and choose Open — or approve it in System Settings → Privacy & Security → Open Anyway.",
  },
]

const DEVICES = [
  {
    icon: Monitor,
    device: "Windows PCs",
    requirement: "Windows 10 or 11, 64-bit",
    download: "Desktop app (.exe)",
    web: true,
    note: "Own window and Start-menu shortcut",
  },
  {
    icon: Apple,
    device: "Mac computers",
    requirement: "macOS 12 Monterey or later",
    download: "Desktop app (.dmg)",
    web: true,
    note: "Universal — Apple silicon and Intel",
  },
  {
    icon: Tablet,
    device: "iPhone and iPad",
    requirement: "iOS 16 or later",
    download: null,
    web: true,
    note: "Use Safari and add it to your Home Screen",
  },
  {
    icon: Smartphone,
    device: "Android phones and tablets",
    requirement: "Android 10 or later",
    download: null,
    web: true,
    note: "Use Chrome and add it to your Home Screen",
  },
  {
    icon: Laptop,
    device: "Chromebooks and Linux",
    requirement: "Any modern browser",
    download: null,
    web: true,
    note: "Use the full web app — nothing to install",
  },
]

export function DownloadApp() {
  return (
    <div className="h-full overflow-auto scroll-thin">
      <div className="mx-auto max-w-5xl px-6 py-10 lg:py-14">
        <header>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Download className="size-3.5" />
              download
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <Check className="size-3.5" />
              Free to use
            </span>
          </div>
          <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight lg:text-4xl">
            One office. Every device.
          </h1>
          <p className="mt-3 max-w-2xl text-pretty leading-relaxed text-muted-foreground">
            Get the full notjustanoffice experience as a free desktop app on Windows or macOS — or open the web app
            on any device, with every workspace and live room included.
          </p>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            {[
              "Free — no subscription",
              "Documents, sheets, PDFs and code",
              "Live rooms included",
              "Windows, macOS and web",
            ].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <Check className="size-3.5 shrink-0 text-primary" />
                {item}
              </li>
            ))}
          </ul>
        </header>

        <section aria-label="Desktop downloads" className="mt-8 grid gap-4 lg:grid-cols-2">
          {DOWNLOADS.map((download) => {
            const Icon = download.icon
            return (
              <article key={download.key} className="flex flex-col rounded-2xl border border-border bg-card p-6">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
                    Desktop app
                  </span>
                </div>

                <h2 className="mt-5 text-xl font-semibold tracking-tight">{download.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{download.description}</p>

                <div className="mt-5 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  {download.meta.map((item) => (
                    <span key={item} className="rounded-lg border border-border bg-background/40 px-2.5 py-1">
                      {item}
                    </span>
                  ))}
                </div>

                <a
                  href={download.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Download className="size-4 shrink-0" />
                  {download.buttonLabel}
                  <span className="hidden font-normal text-primary-foreground/70 sm:inline">{download.buttonDetail}</span>
                </a>

                <div className="mt-4 flex gap-2.5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
                  <p>{download.warning}</p>
                </div>
              </article>
            )
          })}
        </section>

        <section aria-label="Web app" className="mt-4 rounded-2xl border border-border bg-card p-6">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Globe className="size-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight">Web app</h2>
                  <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                    Free
                  </span>
                  <span className="rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                    Nothing to install
                  </span>
                </div>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  Not ready to download, or on a phone, tablet, Chromebook, or Linux? Open the full suite free in
                  any modern browser — all seven workspaces, formula evaluation, file import, and shared live rooms
                  are there.
                </p>
                <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                  {["Works on any OS", "Same files and live rooms", "Always up to date"].map((item) => (
                    <li key={item} className="flex items-center gap-1.5">
                      <Check className="size-3.5 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col">
              <a
                href="/"
                target="_blank"
                rel="noopener"
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background/40 px-4 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/5"
              >
                <Globe className="size-4 text-primary" />
                Open web app — free
                <ExternalLink className="size-3.5 text-muted-foreground" />
              </a>
              <p className="max-w-44 text-center text-[11px] leading-relaxed text-muted-foreground sm:text-left lg:text-center">
                Free in your browser. On phones, use your browser menu to add it to your Home Screen.
              </p>
            </div>
          </div>
        </section>

        <TourVideo />

        <section aria-labelledby="supported-devices" className="mt-4 rounded-2xl border border-border bg-card/60 p-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="supported-devices" className="text-lg font-semibold tracking-tight">
                Supported devices
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Desktop downloads are available for Windows and Mac. Everything else uses the web app.
              </p>
            </div>
            <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
              {DEVICES.length} device types
            </span>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <caption className="sr-only">Download availability and web support by device</caption>
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th scope="col" className="pb-3 pr-4 font-medium">
                    Device
                  </th>
                  <th scope="col" className="pb-3 pr-4 font-medium">
                    Requirements
                  </th>
                  <th scope="col" className="pb-3 pr-4 font-medium">
                    Desktop download
                  </th>
                  <th scope="col" className="pb-3 pr-4 font-medium">
                    Web app
                  </th>
                  <th scope="col" className="pb-3 font-medium">
                    Good to know
                  </th>
                </tr>
              </thead>
              <tbody>
                {DEVICES.map((device) => {
                  const Icon = device.icon
                  return (
                    <tr key={device.device} className="border-b border-border/60 last:border-0">
                      <th scope="row" className="py-3.5 pr-4 font-medium text-foreground">
                        <span className="flex items-center gap-2.5">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Icon className="size-3.5" />
                          </span>
                          {device.device}
                        </span>
                      </th>
                      <td className="py-3.5 pr-4 text-xs text-muted-foreground">{device.requirement}</td>
                      <td className="py-3.5 pr-4">
                        {device.download ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
                            <Download className="size-3" />
                            {device.download}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Not available</span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4">
                        {device.web ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
                            <Check className="size-3.5 text-primary" />
                            Full web app
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Not available</span>
                        )}
                      </td>
                      <td className="py-3.5 text-xs text-muted-foreground">{device.note}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-border bg-card/50 px-4 py-3 text-xs text-muted-foreground">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Download className="size-3.5" />
          </span>
          <p>
            The Windows and Mac apps open the free, live notjustanoffice site, so improvements to documents, sheets,
            slides, PDFs, diagrams, code, plans, and rooms appear without downloading a new version.
          </p>
        </div>

        <div className="mt-4 flex gap-2.5 rounded-2xl border border-amber-400/25 bg-amber-400/5 px-4 py-3 text-xs leading-relaxed text-amber-100/85">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <p>
            <span className="font-medium text-amber-100">Independent product:</span> notjustanoffice is not made by,
            affiliated with, endorsed by, or sponsored by Microsoft, Microsoft 365, Office, Word, Excel or PowerPoint.
            Product names are used only to describe compatible workflows and comparisons.
          </p>
        </div>
      </div>
    </div>
  )
}
