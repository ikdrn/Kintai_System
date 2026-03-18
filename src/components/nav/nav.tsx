'use client'

// グローバルナビゲーションバー
// ロールに応じてメニューを動的表示

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/context/auth-context'
import styles from './nav.module.css'

export default function Nav() {
  const pathname = usePathname()
  const router = useRouter()
  const { user, role, signOut } = useAuth()

  if (!user) return null

  const handleSignOut = async () => {
    try {
      await signOut()
      router.push('/login')
    } catch {
      alert('サインアウトに失敗しました。しばらく待ってから再試行してください。')
    }
  }

  const roleLabel = role === 'hr' ? '人事' : '社員'

  return (
    <nav className={styles.nav}>
      <div className={styles.navInner}>
        {/* ブランドロゴ */}
        <Link href="/" className={styles.brand}>
          <div className={styles.brandIcon}>勤</div>
          <span className={styles.brandName}>勤怠管理システム</span>
        </Link>

        {/* ナビリンク */}
        <ul className={styles.navLinks}>
          <li>
            <Link
              href="/"
              className={`${styles.navLink} ${pathname === '/' ? styles.navLinkActive : ''}`}
            >
              ダッシュボード
            </Link>
          </li>
          <li>
            <Link
              href="/attendance"
              className={`${styles.navLink} ${pathname === '/attendance' ? styles.navLinkActive : ''}`}
            >
              勤怠入力
            </Link>
          </li>
          <li>
            <Link
              href="/vacation/apply"
              className={`${styles.navLink} ${pathname === '/vacation/apply' ? styles.navLinkActive : ''}`}
            >
              休暇申請
            </Link>
          </li>
          {/* 人事ロールのみ表示 */}
          {role === 'hr' && (
            <li>
              <Link
                href="/vacation/approve"
                className={`${styles.navLink} ${pathname === '/vacation/approve' ? styles.navLinkActive : ''}`}
              >
                休暇承認
              </Link>
            </li>
          )}
        </ul>

        {/* ユーザー情報 */}
        <div className={styles.userArea}>
          <div className={styles.userInfo}>
            <span className={styles.userName}>{user.usnam ?? user.usmai}</span>
            <span className={styles.userRole}>{roleLabel} · {user.usdep ?? '—'}</span>
          </div>
          <button
            type="button"
            className={styles.signOutButton}
            onClick={handleSignOut}
          >
            ログアウト
          </button>
        </div>
      </div>
    </nav>
  )
}
