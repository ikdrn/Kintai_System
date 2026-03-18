'use client'

// ダッシュボード（メイン画面 /）
// 今日の出退勤・月次残業・有給状況・法令アラートを一覧表示

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { useAuth } from '@/context/auth-context'
import { useAttendance } from '@/context/attendance-context'
import Nav from '@/components/nav/nav'
import AlertModal from '@/components/alert-modal/alert-modal'
import { createClient } from '@/lib/supabase/client'
import { minutesToTimeParts } from '@/lib/wasm/loader'
import type { AttendanceRecord } from '@/types'
import styles from './dashboard.module.css'

export default function DashboardPage() {
  const { user } = useAuth()
  const {
    todayAttendance,
    monthlyOvertimeMinutes,
    yearlyOvertimeMinutes,
    annualLeaveTakenDays,
    alerts,
    isLoading,
    refreshAttendance,
  } = useAttendance()

  const supabase = createClient()
  const [recentHistory, setRecentHistory] = useState<AttendanceRecord[]>([])
  const [showAlertModal, setShowAlertModal] = useState(false)
  const [clockingIn, setClockingIn] = useState(false)
  const [clockingOut, setClockingOut] = useState(false)

  // 直近5日の勤怠履歴を取得
  const fetchHistory = useCallback(async () => {
    if (!user?.usxid) return
    const today = new Date().toISOString().split('T')[0]
    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
      .toISOString().split('T')[0]

    const { data } = await supabase
      .from('TBL_ATEND')
      .select('*')
      .eq('atuid', user.usxid)
      .gte('atdat', fiveDaysAgo)
      .lte('atdat', today)
      .order('atdat', { ascending: false })
      .limit(7)

    setRecentHistory((data ?? []) as AttendanceRecord[])
  }, [user?.usxid, supabase])

  useEffect(() => {
    fetchHistory()
  }, [fetchHistory, todayAttendance])

  // 法令チェック：年5日有給未取得アラートを起動時に表示
  useEffect(() => {
    if (alerts.length > 0 && !isLoading) {
      setShowAlertModal(true)
    }
  }, [alerts, isLoading])

  // 出勤打刻
  const handleClockIn = async () => {
    if (!user?.usxid || clockingIn) return
    setClockingIn(true)
    try {
      const now = new Date()
      const todayStr = now.toISOString().split('T')[0]
      const { error } = await supabase
        .from('TBL_ATEND')
        .upsert({
          atuid: user.usxid,
          atdat: todayStr,
          atsin: now.toISOString(),
          atbrk: 60,
        }, { onConflict: 'atuid,atdat' })

      if (error) throw new Error(`出勤打刻に失敗しました: ${error.message}`)
      await refreshAttendance()
    } catch (err) {
      alert(err instanceof Error ? err.message : '出勤打刻中にエラーが発生しました。')
    } finally {
      setClockingIn(false)
    }
  }

  // 退勤打刻
  const handleClockOut = async () => {
    if (!user?.usxid || clockingOut || !todayAttendance?.atsin) return
    setClockingOut(true)
    try {
      const now = new Date()
      const { error } = await supabase
        .from('TBL_ATEND')
        .update({ atout: now.toISOString() })
        .eq('atxid', todayAttendance.atxid)

      if (error) throw new Error(`退勤打刻に失敗しました: ${error.message}`)
      await refreshAttendance()
    } catch (err) {
      alert(err instanceof Error ? err.message : '退勤打刻中にエラーが発生しました。')
    } finally {
      setClockingOut(false)
    }
  }

  // 時刻フォーマット
  const formatTime = (isoStr: string | null): string => {
    if (!isoStr) return '--:--'
    return new Date(isoStr).toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }

  // 日付フォーマット
  const formatDate = (dateStr: string): string => {
    return new Date(dateStr).toLocaleDateString('ja-JP', {
      month: 'long',
      day: 'numeric',
      weekday: 'short',
    })
  }

  // 今日の日付
  const today = new Date()
  const todayLabel = today.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })

  const greetingHour = today.getHours()
  const greeting = greetingHour < 12 ? 'おはようございます' : greetingHour < 17 ? 'こんにちは' : 'おつかれさまです'

  // 残業時間の表示用フォーマット
  const [monthlyHours, monthlyMins] = minutesToTimeParts(monthlyOvertimeMinutes)
  const [yearlyHours] = minutesToTimeParts(yearlyOvertimeMinutes)

  // 残業時間に応じた色分け
  const getOvertimeColorClass = (minutes: number, limit: number): string => {
    if (minutes > limit * 0.9) return styles.statValueDanger
    if (minutes > limit * 0.7) return styles.statValueWarning
    return styles.statValueNormal
  }

  // 有給取得の色分け（法令チェック：労働基準法第39条）
  const leaveColorClass = annualLeaveTakenDays >= 5
    ? styles.statValueNormal
    : styles.statValueDanger

  return (
    <>
      <Nav />
      <div className={styles.layout}>
        {/* ページヘッダー */}
        <header className={styles.pageHeader}>
          <p className={styles.greeting}>{greeting}、{user?.usnam ?? ''}さん</p>
          <h1 className={styles.pageTitle}>ダッシュボード</h1>
          <p className={styles.dateLabel}>{todayLabel}</p>
        </header>

        <div className={styles.content}>
          {/* ===== 今日の出退勤（主役） ===== */}
          <div className={styles.todayCard}>
            {/* 出勤状況 */}
            <div className={styles.todayStatus}>
              <span className={styles.todayStatusLabel}>出勤</span>
              <div className={styles.todayTime}>
                {formatTime(todayAttendance?.atsin ?? null)}
              </div>
              {todayAttendance?.atsin && (
                <div className={styles.todaySubtime}>
                  {formatDate(todayAttendance.atdat)}
                </div>
              )}
            </div>

            <div className={styles.todayDivider} />

            {/* 退勤状況 */}
            <div className={styles.todayStatus}>
              <span className={styles.todayStatusLabel}>退勤</span>
              <div className={styles.todayTime}>
                {formatTime(todayAttendance?.atout ?? null)}
              </div>
              {todayAttendance?.atwrk != null && (
                <div className={styles.todaySubtime}>
                  実働 {minutesToTimeParts(todayAttendance.atwrk)[0]}h{minutesToTimeParts(todayAttendance.atwrk)[1]}m
                </div>
              )}
            </div>

            <div className={styles.todayDivider} />

            {/* 打刻アクション */}
            <div className={styles.todayActions}>
              {!todayAttendance?.atsin ? (
                <button
                  type="button"
                  className={styles.clockInButton}
                  onClick={handleClockIn}
                  disabled={clockingIn || isLoading}
                >
                  {clockingIn ? '打刻中...' : '出勤'}
                </button>
              ) : !todayAttendance?.atout ? (
                <button
                  type="button"
                  className={styles.clockOutButton}
                  onClick={handleClockOut}
                  disabled={clockingOut || isLoading}
                >
                  {clockingOut ? '打刻中...' : '退勤'}
                </button>
              ) : (
                <span className={styles.completedBadge}>
                  ✓ 本日完了
                </span>
              )}
              <Link
                href="/attendance"
                style={{
                  fontSize: 'var(--font-xs)',
                  color: 'var(--color-action)',
                  textAlign: 'center',
                }}
              >
                詳細入力 →
              </Link>
            </div>
          </div>

          {/* ===== 統計カード ===== */}
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>今月の残業</span>
              <div className={getOvertimeColorClass(monthlyOvertimeMinutes, 2700)}>
                <span className={styles.statValue}>{monthlyHours}</span>
                <span className={styles.statUnit}>h {monthlyMins}m</span>
              </div>
              {/* 法令チェック：36協定通常条項（月45時間上限） */}
              <span className={styles.statNote}>上限 45h（36協定）</span>
            </div>

            <div className={styles.statCard}>
              <span className={styles.statLabel}>年間の残業</span>
              <div className={getOvertimeColorClass(yearlyOvertimeMinutes, 21600)}>
                <span className={styles.statValue}>{yearlyHours}</span>
                <span className={styles.statUnit}>h</span>
              </div>
              {/* 法令チェック：36協定通常条項（年360時間上限） */}
              <span className={styles.statNote}>上限 360h（36協定）</span>
            </div>

            <div className={styles.statCard}>
              <span className={styles.statLabel}>今年の有給取得</span>
              {/* 法令チェック：労働基準法第39条（年5日取得義務） */}
              <div className={leaveColorClass}>
                <span className={styles.statValue}>{annualLeaveTakenDays}</span>
                <span className={styles.statUnit}>日</span>
              </div>
              <span className={styles.statNote}>
                {annualLeaveTakenDays >= 5 ? '義務達成 ✓' : `義務まで残り${5 - annualLeaveTakenDays}日`}
              </span>
            </div>
          </div>

          {/* ===== 直近の勤怠履歴 ===== */}
          <section className={styles.historySection}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>直近の勤怠</h2>
              <Link href="/attendance" className={styles.sectionLink}>
                すべて見る
              </Link>
            </div>
            <table className={styles.historyTable}>
              <thead>
                <tr>
                  <th>日付</th>
                  <th>出勤</th>
                  <th>退勤</th>
                  <th>実働</th>
                  <th>残業</th>
                </tr>
              </thead>
              <tbody>
                {recentHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--color-text-muted)' }}>
                      勤怠記録がありません
                    </td>
                  </tr>
                ) : (
                  recentHistory.map((record) => {
                    const [ovtHours, ovtMins] = minutesToTimeParts(record.atovt ?? 0)
                    const [wrkHours, wrkMins] = minutesToTimeParts(record.atwrk ?? 0)
                    const ovtMinutes = record.atovt ?? 0
                    const badgeClass = ovtMinutes > 120
                      ? styles.overtimeDanger
                      : ovtMinutes > 0
                      ? styles.overtimeWarning
                      : styles.overtimeNormal

                    return (
                      <tr key={record.atxid}>
                        <td>{formatDate(record.atdat)}</td>
                        <td>{formatTime(record.atsin)}</td>
                        <td>{formatTime(record.atout)}</td>
                        <td>
                          {record.atwrk != null
                            ? `${wrkHours}h${wrkMins}m`
                            : '—'}
                        </td>
                        <td>
                          <span className={`${styles.overtimeBadge} ${badgeClass}`}>
                            {ovtMinutes > 0 ? `+${ovtHours}h${ovtMins}m` : '—'}
                          </span>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </section>

          {/* ===== アラートパネル ===== */}
          <aside className={styles.alertsPanel}>
            <div className={styles.alertsPanelHeader}>
              <h2 className={styles.alertsPanelTitle}>
                法令チェック
                {alerts.length > 0 && (
                  <span style={{
                    marginLeft: '8px',
                    fontSize: 'var(--font-xs)',
                    fontWeight: 700,
                    color: 'white',
                    background: 'var(--color-danger)',
                    padding: '1px 6px',
                    borderRadius: '999px',
                  }}>
                    {alerts.length}
                  </span>
                )}
              </h2>
            </div>
            {alerts.length === 0 ? (
              <p className={styles.noAlerts}>
                現在、法令違反のアラートはありません。
              </p>
            ) : (
              alerts.map((alert, i) => (
                <div
                  key={i}
                  className={`${styles.alertItem} ${
                    alert.severity === 'critical'
                      ? styles.alertItemCritical
                      : styles.alertItemWarning
                  }`}
                >
                  {alert.message}
                </div>
              ))
            )}
          </aside>
        </div>
      </div>

      {/* 法令アラートモーダル（年5日有給未取得など） */}
      {showAlertModal && alerts.length > 0 && (
        <AlertModal
          alerts={alerts}
          onClose={() => setShowAlertModal(false)}
        />
      )}
    </>
  )
}
