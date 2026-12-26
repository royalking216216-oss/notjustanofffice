export type PdfPage = { title: string; lines: string[] }

export const SAMPLE_PDF_PAGES: PdfPage[] = [
  { title: "Cover page", lines: ["notjustanoffice", "The modern cloud office suite", "Product brief · 2026"] },
  { title: "Overview", lines: ["One workspace. Every format.", "Documents, spreadsheets, presentations, projects, code, and PDFs — connected in one secure workspace."] },
  { title: "Security by design", lines: ["Your files stay yours.", "Protected imports and read-only safeguards help keep sensitive work secure."] },
]
