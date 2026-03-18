'use client'

// ログイン画面（/login）
// Supabase Authによるメール・パスワード認証

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { FormStatus } from '@/types'
import styles from './login-page.module.css'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<FormStatus>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setStatus('loading')
    setErrorMessage('')

    try {
      // Supabase Authでサインイン
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (error) {
        // エラーメッセージを日本語化
        const msgMap: Record<string, string> = {
          'Invalid login credentials': 'メールアドレスまたはパスワードが正しくありません。',
          'Email not confirmed': 'メールアドレスの確認が完了していません。受信ボックスをご確認ください。',
          'Too many requests': 'ログイン試行回数が多すぎます。しばらく待ってから再試行してください。',
        }
        throw new Error(msgMap[error.message] ?? `ログインに失敗しました: ${error.message}`)
      }

      setStatus('success')
      // ログイン成功後はダッシュボードへ即遷移
      router.push('/')
      router.refresh()
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'ログイン中にエラーが発生しました。')
    }
  }

  const isLoading = status === 'loading'

  return (
    <main className={styles.page}>
      <div>
        {/* ブランド */}
        <div className={styles.brand}>
          <div className={styles.brandIcon}>勤</div>
          <span className={styles.brandTitle}>勤怠管理システム</span>
          <span className={styles.brandSubtitle}>労働基準法・36協定準拠</span>
        </div>

        {/* ログインカード */}
        <div className={styles.card}>
          <h1 className={styles.cardTitle}>ログイン</h1>

          {/* エラーメッセージ */}
          {status === 'error' && errorMessage && (
            <div className={styles.error} role="alert">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className={styles.formGroup}>
              <label htmlFor="email" className={styles.label}>
                メールアドレス
              </label>
              <input
                id="email"
                type="email"
                className={styles.input}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                required
                autoComplete="email"
                disabled={isLoading}
                aria-describedby={status === 'error' ? 'login-error' : undefined}
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="password" className={styles.label}>
                パスワード
              </label>
              <input
                id="password"
                type="password"
                className={styles.input}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="パスワードを入力"
                required
                autoComplete="current-password"
                disabled={isLoading}
              />
            </div>

            <button
              type="submit"
              className={styles.submitButton}
              disabled={isLoading || !email || !password}
            >
              {isLoading && <span className="spinner" aria-hidden="true" />}
              {isLoading ? 'ログイン中...' : 'ログイン'}
            </button>
          </form>

          <p className={styles.note}>
            アカウントに関するお問い合わせは<br />
            人事部門（内線：xxxx）までご連絡ください。
          </p>
        </div>
      </div>
    </main>
  )
}
