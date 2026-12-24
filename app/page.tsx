"use client"

import { SuiteProvider, useSuite } from "@/components/suite-context"
import { SuiteShell } from "@/components/suite-shell"
import { HomeDashboard } from "@/components/apps/home-dashboard"
import { WordApp } from "@/components/apps/word-app"
import { SheetApp } from "@/components/apps/sheet-app"
import { SlideApp } from "@/components/apps/slide-app"
import { ProjectApp } from "@/components/apps/project-app"
import { CodeApp } from "@/components/apps/code-app"
import { PdfApp } from "@/components/apps/pdf-app"
import { VisioApp } from "@/components/apps/visio-app"
import { DownloadApp } from "@/components/apps/download-app"

function Workspace() {
  const { activeApp } = useSuite()
  switch (activeApp) {
    case "download":
      return <DownloadApp />
    case "word":
      return <WordApp />
    case "sheet":
      return <SheetApp />
    case "slide":
      return <SlideApp />
    case "pdf":
      return <PdfApp />
    case "visio":
      return <VisioApp />
    case "project":
      return <ProjectApp />
    case "code":
      return <CodeApp />
    default:
      return <HomeDashboard />
  }
}

export default function Page() {
  return (
    <SuiteProvider>
      <SuiteShell>
        <Workspace />
      </SuiteShell>
    </SuiteProvider>
  )
}
