'use client'

// 認証コンテキスト
// Supabase Authセッションとユーザー情報を全体で共有

import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import type { Session } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import type { User, UserRole } from '@/types'

type AuthContextValue = {
  session: Session | null
  user: User | null
  role: UserRole | null
  isLoading: boolean
  signOut: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

// 認証コンテキストプロバイダー
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const supabase = createClient()

  // TBL_USERSからユーザー情報を取得
  const fetchUser = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('TBL_USERS')
        .select('*')
        .eq('usxid', userId)
        .single()

      if (error) throw error
      setUser(data as User)
    } catch (error) {
      console.error('ユーザー情報の取得に失敗しました:', error)
      setUser(null)
    }
  }, [supabase])

  // ユーザー情報を再取得（外部から呼び出し可能）
  const refreshUser = useCallback(async () => {
    if (session?.user?.id) {
      await fetchUser(session.user.id)
    }
  }, [session, fetchUser])

  useEffect(() => {
    // セッション初期取得
    const initSession = async () => {
      const { data: { session: currentSession } } = await supabase.auth.getSession()
      setSession(currentSession)
      if (currentSession?.user?.id) {
        await fetchUser(currentSession.user.id)
      }
      setIsLoading(false)
    }

    initSession()

    // セッション変更リスナー
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        setSession(newSession)
        if (newSession?.user?.id) {
          await fetchUser(newSession.user.id)
        } else {
          setUser(null)
        }
        if (event === 'SIGNED_OUT') {
          setUser(null)
        }
      }
    )

    return () => subscription.unsubscribe()
  }, [supabase, fetchUser])

  // サインアウト処理
  const signOut = async () => {
    try {
      await supabase.auth.signOut()
    } catch (error) {
      console.error('サインアウト中にエラーが発生しました:', error)
      throw new Error('サインアウトに失敗しました。しばらく待ってから再試行してください。')
    }
  }

  const role = user?.usrol ?? null

  return (
    <AuthContext.Provider value={{ session, user, role, isLoading, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

// 認証コンテキストを使用するカスタムフック
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth は AuthProvider 内でのみ使用できます')
  }
  return context
}
