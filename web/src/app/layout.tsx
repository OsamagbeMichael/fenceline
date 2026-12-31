import type { Metadata } from 'next'
import { Barlow } from 'next/font/google'
import './globals.css'

const barlow = Barlow({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-barlow' })

export const metadata: Metadata = {
  title: 'Fenceline',
  description: 'A camera spots people entering a zone. An operator checks each alert before a commander responds.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={barlow.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  )
}
