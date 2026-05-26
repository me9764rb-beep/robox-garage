import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'רובוקס גראז׳',
  description: 'מערכת ניהול מוסך',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className="antialiased">{children}</body>
    </html>
  )
}
