// Next.js Middleware：認証チェック・ロールベースアクセス制御
// 法令チェック：個人情報保護法準拠のアクセス制御

import { createServerClient } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // セッション確認（必ずgetUser()を使用してセキュリティを担保）
  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // 未認証ユーザーを/loginにリダイレクト
  if (!user && pathname !== '/login') {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // 認証済みユーザーが/loginにアクセスした場合は/にリダイレクト
  if (user && pathname === '/login') {
    return NextResponse.redirect(new URL('/', request.url))
  }

  // /vacation/approve は人事ロールのみアクセス可能
  // 社員ロールはアクセス禁止（403相当の/にリダイレクト）
  if (user && pathname.startsWith('/vacation/approve')) {
    const { data: userData } = await supabase
      .from('TBL_USERS')
      .select('usrol')
      .eq('usxid', user.id)
      .single()

    if (!userData || userData.usrol !== 'hr') {
      // 権限なしは403相当でダッシュボードへリダイレクト
      const redirectUrl = new URL('/', request.url)
      redirectUrl.searchParams.set('error', 'unauthorized')
      return NextResponse.redirect(redirectUrl)
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    // 静的ファイルとAPIルート以外のすべてのパスに適用
    '/((?!_next/static|_next/image|favicon.ico|wasm-pkg|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
