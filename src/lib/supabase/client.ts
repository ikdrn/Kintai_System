// Supabaseクライアント（ブラウザ側）
// Next.js App Router対応のクライアントサイドSupabaseクライアント

import { createBrowserClient } from '@supabase/ssr'

// ブラウザ用Supabaseクライアントを生成する関数
// 法令チェック：個人情報保護法準拠のセキュアな接続
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
