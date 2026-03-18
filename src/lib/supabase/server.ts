// Supabaseクライアント（サーバー側）
// Next.js App Router対応のサーバーサイドSupabaseクライアント

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// サーバーコンポーネント・Route Handler用クライアントを生成
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Server Componentからの呼び出し時はset不可（無視）
          }
        },
      },
    }
  )
}

// サービスロールクライアント（管理者操作用）
// 法令チェック：アクセス制御を厳格に適用
export async function createAdminClient() {
  const { createClient: createSupabaseClient } = await import('@supabase/supabase-js')
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  )
}
