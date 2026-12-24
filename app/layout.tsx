import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist_Mono } from 'next/font/google'
import './globals.css'

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'notjustanoffice — Free office for documents, sheets, slides and PDFs',
  description:
    'A free cloud productivity suite for documents, spreadsheets, presentations, PDFs, code and planning, with shared multi-editor rooms.',
  applicationName: 'notjustanoffice',
  appleWebApp: {
    capable: true,
    title: 'notjustanoffice',
    statusBarStyle: 'black-translucent',
  },
  generator: 'v0.app',
  icons: {
    icon: '/icon.png',
    apple: '/icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#0e0e10',
  colorScheme: 'dark',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${geistMono.variable} bg-background`}>
      <body className="font-sans antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
