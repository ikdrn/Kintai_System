'use client'

// 勤怠入力画面（/attendance）
// 打刻の詳細入力・修正とAI法令診断を提供

import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/context/auth-context'
import { useAttendance } from '@/context/attendance-context'
import Nav from '@/components/nav/nav'
import AiBadge from '@/components/ai-badge/ai-badge'
import { createClient } from '@/lib/supabase/client'
import { calculateWorkTime, minutesToTimeParts } from '@/lib/wasm/loader'
import type { AttendanceRecord, AiDiagnosisResult, FormStatus } from '@/types'
import styles from './attendance-page.module.css'

export default function AttendancePage() {
  const { user } = useAuth()
  const { monthlyOvertimeMinutes, yearlyOvertimeMinutes, refreshAttendance } = useAttendance()
  const supabase = createClient()

  // 表示日付（デフォルト：今日）
  const [displayDate, setDisplayDate] = useState(() => {
    return new Date().toISOString().split('T')[0]
  })

  // フォーム値
  const [clockIn, setClockIn] = useState('')
  const [clockOut, setClockOut] = useState('')
  const [breakMinutes, setBreakMinutes] = useState(60)
  const [note, setNote] = useState('')

  // 計算結果（WASM）
  const [workMinutes, setWorkMinutes] = useState(0)
  const [overtimeMinutes, setOvertimeMinutes] = useState(0)

  // AI診断
  const [aiDiagnosis, setAiDiagnosis] = useState<AiDiagnosisResult | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')

  // フォーム状態
  const [formStatus, setFormStatus] = useState<FormStatus>('idle')
  const [formMessage, setFormMessage] = useState('')

  // 月次履歴
  const [monthHistory, setMonthHistory] = useState<AttendanceRecord[]>([])

  // 表示日付の記録を取得
  const fetchRecord = useCallback(async () => {
    if (!user?.usxid) return
    const { data } = await supabase
      .from('TBL_ATEND')
      .select('*')
      .eq('atuid', user.usxid)
      .eq('atdat', displayDate)
      .single()

    if (data) {
      const record = data as AttendanceRecord
      setClockIn(record.atsin ? new Date(record.atsin).toTimeString().slice(0, 5) : '')
      setClockOut(record.atout ? new Date(record.atout).toTimeString().slice(0, 5) : '')
      setBreakMinutes(record.atbrk)
      setNote(record.atnot ?? '')
    } else {
      setClockIn('')
      setClockOut('')
      setBreakMinutes(60)
      setNote('')
    }
    setAiDiagnosis(null)
    setAiError('')
  }, [user?.usxid, displayDate, supabase])

  // 月次履歴を取得
  const fetchMonthHistory = useCallback(async () => {
    if (!user?.usxid) return
    const d = new Date(displayDate)
    const year = d.getFullYear()
    const month = d.getMonth() + 1
    const start = `${year}-${String(month).padStart(2, '0')}-01`
    const nextMonth = month === 12 ? 1 : month + 1
    const nextYear = month === 12 ? year + 1 : year
    const end = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`

    const { data } = await supabase
      .from('TBL_ATEND')
      .select('*')
      .eq('atuid', user.usxid)
      .gte('atdat', start)
      .lt('atdat', end)
      .order('atdat', { ascending: false })

    setMonthHistory((data ?? []) as AttendanceRecord[])
  }, [user?.usxid, displayDate, supabase])

  useEffect(() => {
    fetchRecord()
    fetchMonthHistory()
  }, [fetchRecord, fetchMonthHistory])

  // 時間変更時にWASMで実働時間をリアルタイム計算
  useEffect(() => {
    if (!clockIn || !clockOut) {
      setWorkMinutes(0)
      setOvertimeMinutes(0)
      return
    }

    const [inH, inM] = clockIn.split(':').map(Number)
    const [outH, outM] = clockOut.split(':').map(Number)

    // 法令チェック：労働基準法第32条（WASMで計算）
    calculateWorkTime(inH, inM, outH, outM, breakMinutes).then((result) => {
      setWorkMinutes(result.actual_work_minutes)
      setOvertimeMinutes(result.overtime_minutes)
    })
  }, [clockIn, clockOut, breakMinutes])

  // AI法令診断（入力完了後に自動実行）
  const runAiDiagnosis = useCallback(async () => {
    if (!clockIn || !clockOut) return
    setAiLoading(true)
    setAiError('')

    try {
      const res = await fetch('/api/ai/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clockIn,
          clockOut,
          breakMinutes,
          date: displayDate,
          monthlyOvertimeMinutes,
          yearlyOvertimeMinutes,
        }),
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error ?? 'AI診断に失敗しました')
      }

      const data: AiDiagnosisResult = await res.json()
      setAiDiagnosis(data)
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI診断中にエラーが発生しました。')
    } finally {
      setAiLoading(false)
    }
  }, [clockIn, clockOut, breakMinutes, displayDate, monthlyOvertimeMinutes, yearlyOvertimeMinutes])

  // 退勤時刻が入力されたらAI診断を起動
  useEffect(() => {
    if (clockIn && clockOut) {
      const timer = setTimeout(() => runAiDiagnosis(), 800)
      return () => clearTimeout(timer)
    }
  }, [clockIn, clockOut, breakMinutes, runAiDiagnosis])

  // 勤怠保存
  const handleSave = async () => {
    if (!user?.usxid || !clockIn) return
    setFormStatus('loading')
    setFormMessage('')

    try {
      const sinDate = clockIn
        ? new Date(`${displayDate}T${clockIn}:00`).toISOString()
        : null
      const outDate = clockOut
        ? new Date(`${displayDate}T${clockOut}:00`).toISOString()
        : null

      const { error } = await supabase
        .from('TBL_ATEND')
        .upsert({
          atuid: user.usxid,
          atdat: displayDate,
          atsin: sinDate,
          atout: outDate,
          atbrk: breakMinutes,
          atnot: note || null,
          atflg: (aiDiagnosis?.risk_level === 'high'),
        }, { onConflict: 'atuid,atdat' })

      if (error) throw new Error(`保存に失敗しました: ${error.message}`)

      setFormStatus('success')
      setFormMessage('勤怠を保存しました。')
      await refreshAttendance()
      await fetchMonthHistory()
    } catch (err) {
      setFormStatus('error')
      setFormMessage(err instanceof Error ? err.message : '保存中にエラーが発生しました。')
    }
  }

  // 日付ナビゲーション
  const navigateDate = (direction: 1 | -1) => {
    const d = new Date(displayDate)
    d.setDate(d.getDate() + direction)
    setDisplayDate(d.toISOString().split('T')[0])
  }

  const formatDateLabel = (dateStr: string): string => {
    return new Date(dateStr).toLocaleDateString('ja-JP', {
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    })
  }

  const formatTime = (isoStr: string | null): string => {
    if (!isoStr) return '—'
    return new Date(isoStr).toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }

  const [wrkH, wrkM] = minutesToTimeParts(workMinutes)
  const [ovtH, ovtM] = minutesToTimeParts(overtimeMinutes)
  const isViolation = overtimeMinutes > 120  // 2時間超過で赤表示

  return (
    <>
      <Nav />
      <div className={styles.layout}>
        <header className={styles.pageHeader}>
          <h1 className={styles.pageTitle}>勤怠入力</h1>
          <p className={styles.pageSubtitle}>
            打刻の登録・修正ができます。退勤時刻入力後にAI法令診断を自動実行します。
          </p>
        </header>

        <div className={styles.content}>
          {/* ===== 入力フォーム（主役） ===== */}
          <div className={styles.formCard}>
            <div className={styles.formHeader}>
              <h2 className={styles.formTitle}>打刻入力</h2>
            </div>
            <div className={styles.formBody}>
              {/* 日付ナビゲーション */}
              <div className={styles.dateNav}>
                <button
                  type="button"
                  className={styles.dateNavBtn}
                  onClick={() => navigateDate(-1)}
                >
                  ← 前日
                </button>
                <span className={styles.currentDate}>{formatDateLabel(displayDate)}</span>
                <button
                  type="button"
                  className={styles.dateNavBtn}
                  onClick={() => navigateDate(1)}
                  disabled={displayDate >= new Date().toISOString().split('T')[0]}
                >
                  翌日 →
                </button>
              </div>

              {/* 成功・エラーメッセージ */}
              {formStatus === 'success' && formMessage && (
                <div className={styles.successMsg} role="status">{formMessage}</div>
              )}
              {formStatus === 'error' && formMessage && (
                <div className={styles.errorMsg} role="alert">{formMessage}</div>
              )}

              {/* フォームグリッド */}
              <div className={styles.formGrid}>
                <div className={styles.formGroup}>
                  <label htmlFor="clockIn" className={styles.label}>出勤時刻</label>
                  <input
                    id="clockIn"
                    type="time"
                    className={styles.input}
                    value={clockIn}
                    onChange={(e) => setClockIn(e.target.value)}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="clockOut" className={styles.label}>退勤時刻</label>
                  <input
                    id="clockOut"
                    type="time"
                    className={styles.input}
                    value={clockOut}
                    onChange={(e) => setClockOut(e.target.value)}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="breakMinutes" className={styles.label}>
                    休憩時間（分）
                  </label>
                  <input
                    id="breakMinutes"
                    type="number"
                    className={styles.input}
                    value={breakMinutes}
                    onChange={(e) => setBreakMinutes(Number(e.target.value))}
                    min={0}
                    max={480}
                    step={15}
                  />
                  {/* 法令チェック：労働基準法第34条（休憩時間義務） */}
                  <span className={styles.inputNote}>
                    8h超：60分以上必須（労基法第34条）
                  </span>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.label}>備考</label>
                  <input
                    type="text"
                    className={styles.input}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="テレワーク・外出など"
                    maxLength={100}
                  />
                </div>
              </div>

              {/* 実働時間プレビュー（WASMで計算） */}
              {(clockIn && clockOut) && (
                <div className={styles.workTimePreview}>
                  <div className={styles.previewItem}>
                    <span className={styles.previewLabel}>実働時間</span>
                    <span className={styles.previewValue}>{wrkH}h {wrkM}m</span>
                  </div>
                  <div className={styles.previewItem}>
                    <span className={styles.previewLabel}>残業時間</span>
                    <span className={
                      isViolation
                        ? `${styles.previewValue} ${styles.previewValueDanger}`
                        : styles.previewValue
                    }>
                      {ovtH}h {ovtM}m
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                className={styles.submitButton}
                onClick={handleSave}
                disabled={formStatus === 'loading' || !clockIn}
              >
                {formStatus === 'loading' && <span className="spinner" aria-hidden="true" />}
                {formStatus === 'loading' ? '保存中...' : '勤怠を保存'}
              </button>
            </div>
          </div>

          {/* ===== 右カラム：AI診断 + 月次履歴 ===== */}
          <div className={styles.sideColumn}>
            {/* AI法令診断 */}
            <AiBadge
              type="diagnosis"
              data={aiDiagnosis}
              isLoading={aiLoading}
              error={aiError}
            />

            {/* 当月の勤怠履歴 */}
            <div className={styles.historyCard}>
              <div className={styles.historyHeader}>
                <h2 className={styles.historyTitle}>
                  {new Date(displayDate).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long' })}の記録
                </h2>
              </div>
              <div className={styles.historyList}>
                {monthHistory.length === 0 ? (
                  <p style={{ padding: '16px', fontSize: 'var(--font-sm)', color: 'var(--color-text-muted)', textAlign: 'center' }}>
                    記録がありません
                  </p>
                ) : (
                  monthHistory.map((r) => {
                    const [ovH, ovMin] = minutesToTimeParts(r.atovt ?? 0)
                    return (
                      <div
                        key={r.atxid}
                        className={styles.historyItem}
                        style={{
                          cursor: 'pointer',
                          background: r.atdat === displayDate ? 'var(--color-action-light)' : undefined,
                        }}
                        onClick={() => setDisplayDate(r.atdat)}
                      >
                        <div>
                          <div className={styles.historyDate}>
                            {new Date(r.atdat).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' })}
                          </div>
                          <div className={styles.historyTimes}>
                            {formatTime(r.atsin)} – {formatTime(r.atout)}
                          </div>
                        </div>
                        <span
                          className={styles.historyOvertime}
                          style={{
                            color: (r.atovt ?? 0) > 120
                              ? 'var(--color-danger)'
                              : (r.atovt ?? 0) > 0
                              ? 'var(--color-warning)'
                              : 'var(--color-text-muted)',
                          }}
                        >
                          {(r.atovt ?? 0) > 0 ? `+${ovH}h${ovMin}m` : '—'}
                        </span>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
