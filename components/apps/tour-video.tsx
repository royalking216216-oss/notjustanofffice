"use client"

import { Play } from "lucide-react"

const TOUR_SRC = "/promo/notjustanoffice-tour.mp4"
const TOUR_POSTER = "/promo/notjustanoffice-tour-poster.jpg"

export function TourVideo() {
  return (
    <section
      aria-labelledby="tour-video-title"
      className="mt-8 overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Play className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="tour-video-title" className="text-sm font-semibold tracking-tight">
              Watch the 43-second tour
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Every frame is the live app — documents, sheets, slides, PDFs, diagrams, plans, code and live rooms.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
          Real app · 0:43
        </span>
      </div>
      <div className="px-5 pb-5">
        <video
          className="aspect-video w-full rounded-xl border border-border bg-background"
          controls
          preload="metadata"
          playsInline
          width={1920}
          height={1080}
          poster={TOUR_POSTER}
          aria-label="notjustanoffice live app tour video"
        >
          <source src={TOUR_SRC} type="video/mp4" />
          Your browser cannot play this video.{" "}
          <a href={TOUR_SRC} className="underline">
            Download the tour as MP4
          </a>
          .
        </video>
      </div>
    </section>
  )
}
