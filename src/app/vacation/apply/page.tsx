'use client'

// 休暇申請画面（/vacation/apply）
// 年次有給休暇・病気休暇・特別休暇・代替休暇の申請とAI法令チェック

import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/context/auth-context'
import { useAttendance } from '@/context/attendance-context'
import Nav from '@/components/nav/nav'
import AiBadge from '@/components/ai-badge/ai-badge'
import { createClient } from '@/lib/supabase/client'
import type { LeaveRequest, AiLeaveCheckResult, FormStatus, LeaveType } from '@/types'
import styles from './apply-page.module.css'

// 休暇種別ラベル
const leaveTypeLabels: Record<LeaveType, string> = {
  annual: '年次有給休暇',
  sick: '病気休暇',
  special: '特別休暇',
  compensatory: '代替休暇',
}

// 申請ステータスラベル
const statusLabels: Record<string, string> = {
  pending: '審査中',
  approved: '承認済み',
  rejected: '否認',
}

export default function VacationApplyPage() {
  const { user } = useAuth()
  const { annualLeaveTakenDays, annualLeaveBalance } = useAttendance()
  const supabase = createClient()

  // フォーム値
  const [leaveType, setLeaveType] = useState<LeaveType>('annual')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [comment, setComment] = useState('')

  // 計算値
  const [calculatedDays, setCalculatedDays] = useState(0)

  // AI法令チェック
  const [aiResult, setAiResult] = useState<AiLeaveCheckResult | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')

  // フォーム状態
  const [formStatus, setFormStatus] = useState<FormStatus>('idle')
  const [formMessage, setFormMessage] = useState('')

  // 申請履歴
  const [leaveHistory, setLeaveHistory] = useState<LeaveRequest[]>([])

  // 申請日数を計算（土日除外なし・簡易計算）
  useEffect(() => {
    if (!fromDate || !toDate) {
      setCalculatedDays(0)
      return
    }
    const from = new Date(fromDate)
    const to = new Date(toDate)
    if (to < from) {
      setCalculatedDays(0)
      return
    }
    const days = Math.floor((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)) + 1
    setCalculatedDays(days)
  }, [fromDate, toDate])

  // 日付・種別変更時にAI法令チェックを自動実行
  const runAiCheck = useCallback(async () => {
    if (!fromDate || !toDate || calculatedDays <= 0) return
    setAiLoading(true)
    setAiError('')

    try {
      const res = await fetch('/api/ai/vacation-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leaveType, fromDate, toDate, days: calculatedDays }),
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error ?? 'AI診断に失敗しました')
      }

      const data: AiLeaveCheckResult = await res.json()
      setAiResult(data)
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI診断中にエラーが発生しました。')
    } finally {
      setAiLoading(false)
    }
  }, [fromDate, toDate, leaveType, calculatedDays])

  useEffect(() => {
    if (fromDate && toDate && calculatedDays > 0) {
      const timer = setTimeout(() => runAiCheck(), 600)
      return () => clearTimeout(timer)
    }
  }, [fromDate, toDate, leaveType, calculatedDays, runAiCheck])

  // 申請履歴を取得
  const fetchHistory = useCallback(async () => {
    if (!user?.usxid) return
    const { data } = await supabase
      .from('TBL_LVREQ')
      .select('*')
      .eq('lvuid', user.usxid)
      .order('lvcrt', { ascending: false })
      .limit(10)

    setLeaveHistory((data ?? []) as LeaveRequest[])
  }, [user?.usxid, supabase])

  useEffect(() => {
    fetchHistory()
  }, [fetchHistory])

  // 休暇申請を送信
  const handleSubmit = async () => {
    if (!user?.usxid || !fromDate || !toDate || calculatedDays <= 0) return
    setFormStatus('loading')
    setFormMessage('')

    try {
      const { error } = await supabase
        .from('TBL_LVREQ')
        .insert({
          lvuid: user.usxid,
          lvfdt: fromDate,
          lvtdt: toDate,
          lvtyp: leaveType,
          lvday: calculatedDays,
          lvsta: 'pending',
          lvcmt: comment || null,
          lvrsn: aiResult?.compliance ?? null,
        })

      if (error) throw new Error(`申請に失敗しました: ${error.message}`)

      setFormStatus('success')
      setFormMessage('休暇申請を送信しました。人事部門の承認をお待ちください。')

      // フォームリセット
      setFromDate('')
      setToDate('')
      setComment('')
      setAiResult(null)
      await fetchHistory()
    } catch (err) {
      setFormStatus('error')
      setFormMessage(err instanceof Error ? err.message : '申請中にエラーが発生しました。')
    }
  }

  const formatDateRange = (from: string, to: string): string => {
    const f = new Date(from).toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' })
    const t = new Date(to).toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' })
    return from === to ? f : `${f} ～ ${t}`
  }

  // 有給残日数が危険水域かチェック（法令チェック：労働基準法第39条）
  const isLeaveBalanceDanger = annualLeaveTakenDays < 5

  return (
    <>
      <Nav />
      <div className={styles.layout}>
        <header className={styles.pageHeader}>
          <h1 className={styles.pageTitle}>休暇申請</h1>
          <p className={styles.pageSubtitle}>
            休暇の種別・期間を入力してください。AI法令チェックが自動で実行されます。
          </p>
        </header>

        <div className={styles.content}>
          {/* ===== 申請フォーム（主役） ===== */}
          <div className={styles.formCard}>
            <div className={styles.formHeader}>
              <h2 className={styles.formTitle}>新規申請</h2>
            </div>
            <div className={styles.formBody}>
              {/* 成功・エラーメッセージ */}
              {formStatus === 'success' && formMessage && (
                <div className={styles.successMsg} role="status">{formMessage}</div>
              )}
              {formStatus === 'error' && formMessage && (
                <div className={styles.errorMsg} role="alert">{formMessage}</div>
              )}

              <div className={styles.formGrid}>
                {/* 休暇種別 */}
                <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
                  <label htmlFor="leaveType" className={styles.label}>休暇種別</label>
                  <select
                    id="leaveType"
                    className={styles.select}
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  >
                    <option value="annual">年次有給休暇</option>
                    <option value="sick">病気休暇</option>
                    <option value="special">特別休暇</option>
                    <option value="compensatory">代替休暇</option>
                  </select>
                </div>

                {/* 開始日 */}
                <div className={styles.formGroup}>
                  <label htmlFor="fromDate" className={styles.label}>開始日</label>
                  <input
                    id="fromDate"
                    type="date"
                    className={styles.input}
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                  />
                </div>

                {/* 終了日 */}
                <div className={styles.formGroup}>
                  <label htmlFor="toDate" className={styles.label}>終了日</label>
                  <input
                    id="toDate"
                    type="date"
                    className={styles.input}
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    min={fromDate || new Date().toISOString().split('T')[0]}
                  />
                </div>

                {/* コメント */}
                <div className={`${styles.formGroup} ${styles.formGroupFull}`}>
                  <label htmlFor="comment" className={styles.label}>申請理由</label>
                  <textarea
                    id="comment"
                    className={styles.textarea}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="任意：申請理由・備考を記入してください"
                    maxLength={500}
                  />
                </div>
              </div>

              {/* 申請日数プレビュー */}
              {calculatedDays > 0 && (
                <div className={styles.daysPreview}>
                  <span className={styles.daysPreviewLabel}>申請日数（暦日）</span>
                  <span className={styles.daysPreviewValue}>{calculatedDays} 日</span>
                </div>
              )}

              <button
                type="button"
                className={styles.submitButton}
                onClick={handleSubmit}
                disabled={
                  formStatus === 'loading' ||
                  !fromDate ||
                  !toDate ||
                  calculatedDays <= 0
                }
              >
                {formStatus === 'loading' && <span className="spinner" aria-hidden="true" />}
                {formStatus === 'loading' ? '申請中...' : '休暇申請を送信'}
              </button>
            </div>
          </div>

          {/* ===== 右カラム ===== */}
          <div className={styles.sideColumn}>
            {/* 有給残日数バナー */}
            <div className={styles.balanceBanner}>
              <span className={styles.balanceTitle}>有給残日数</span>
              <div>
                <span
                  className={styles.balanceValue}
                  style={{ color: isLeaveBalanceDanger ? 'var(--color-danger)' : 'var(--color-brand-700)' }}
                >
                  {annualLeaveBalance}
                </span>
                <span className={styles.balanceUnit}>日</span>
              </div>
              {/* 法令チェック：労働基準法第39条第7項 */}
              <p className={styles.balanceNote}>
                今年の有給取得：{annualLeaveTakenDays}日
                {annualLeaveTakenDays < 5 && (
                  <span style={{ color: 'var(--color-danger)', display: 'block', marginTop: 4 }}>
                    ⚠ 年5日取得義務まで残り{5 - annualLeaveTakenDays}日（労基法第39条）
                  </span>
                )}
              </p>
            </div>

            {/* AI法令チェック */}
            <AiBadge
              type="leave"
              data={aiResult}
              isLoading={aiLoading}
              error={aiError}
            />

            {/* 申請履歴 */}
            <div className={styles.historyCard}>
              <div className={styles.historyHeader}>
                <h2 className={styles.historyTitle}>申請履歴</h2>
              </div>
              {leaveHistory.length === 0 ? (
                <p style={{ padding: '16px', fontSize: 'var(--font-sm)', color: 'var(--color-text-muted)', textAlign: 'center' }}>
                  申請履歴がありません
                </p>
              ) : (
                leaveHistory.map((req) => (
                  <div key={req.lvxid} className={styles.historyItem}>
                    <div className={styles.historyItemHeader}>
                      <span className={styles.historyType}>
                        {leaveTypeLabels[req.lvtyp]}（{req.lvday}日）
                      </span>
                      <span className={`${styles.statusBadge} ${
                        req.lvsta === 'approved'
                          ? styles.statusApproved
                          : req.lvsta === 'rejected'
                          ? styles.statusRejected
                          : styles.statusPending
                      }`}>
                        {statusLabels[req.lvsta]}
                      </span>
                    </div>
                    <div className={styles.historyDateRange}>
                      {formatDateRange(req.lvfdt, req.lvtdt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
