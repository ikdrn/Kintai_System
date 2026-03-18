// ルートレイアウト：全ページ共通のHTML構造とコンテキストプロバイダー

import type { Metadata } from 'next'
import './globals.css'
import { AuthProvider } from '@/context/auth-context'
import { AttendanceProvider } from '@/context/attendance-context'

export const metadata: Metadata = {
  title: '勤怠管理システム',
  description: '労働基準法・36協定準拠の勤怠管理システム',
  robots: 'noindex, nofollow',  // 社内システムのため検索エンジン除外
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ja">
      <body>
        <AuthProvider>
          <AttendanceProvider>
            {children}
          </AttendanceProvider>
        </AuthProvider>
      </body>
    </html>
  )
}
