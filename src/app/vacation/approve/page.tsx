'use client'

// 休暇承認画面（/vacation/approve）
// 人事ロールのみアクセス可能（middlewareでブロック）

import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/context/auth-context'
import Nav from '@/components/nav/nav'
import AiBadge from '@/components/ai-badge/ai-badge'
import { createClient } from '@/lib/supabase/client'
import type { LeaveRequest, AiApprovalSuggestion } from '@/types'
import styles from './approve-page.module.css'

type FilterStatus = 'pending' | 'approved' | 'rejected' | 'all'

// 休暇種別ラベル
const leaveTypeLabels: Record<string, string> = {
  annual: '年次有給休暇',
  sick: '病気休暇',
  special: '特別休暇',
  compensatory: '代替休暇',
}

export default function VacationApprovePage() {
  const { user, role } = useAuth()
  const supabase = createClient()

  const [requests, setRequests] = useState<LeaveRequest[]>([])
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('pending')
  const [isLoading, setIsLoading] = useState(true)

  // AI推奨（申請ID → 推奨結果）
  const [aiSuggestions, setAiSuggestions] = useState<Record<string, AiApprovalSuggestion | null>>({})
  const [aiLoadingIds, setAiLoadingIds] = useState<Set<string>>(new Set())

  // 処理中の申請ID
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set())

  // 申請一覧を取得（申請者情報含む）
  const fetchRequests = useCallback(async () => {
    setIsLoading(true)
    try {
      let query = supabase
        .from('TBL_LVREQ')
        .select(`
          *,
          TBL_USERS!TBL_LVREQ_lvuid_fkey (
            usnam,
            usdep
          )
        `)
        .order('lvcrt', { ascending: false })

      if (filterStatus !== 'all') {
        query = query.eq('lvsta', filterStatus)
      }

      const { data, error } = await query
      if (error) throw error

      // 型変換：JOINデータを整形
      const formattedData = (data ?? []).map((r) => ({
        ...r,
        applicant: r['TBL_USERS'] as { usnam: string; usdep: string | null } | undefined,
      })) as LeaveRequest[]

      setRequests(formattedData)
    } catch (err) {
      console.error('申請取得エラー:', err)
    } finally {
      setIsLoading(false)
    }
  }, [supabase, filterStatus])

  useEffect(() => {
    if (role === 'hr') {
      fetchRequests()
    }
  }, [role, fetchRequests])

  // AI承認推奨を取得
  const fetchAiSuggestion = async (requestId: string) => {
    if (aiLoadingIds.has(requestId) || aiSuggestions[requestId] !== undefined) return

    setAiLoadingIds((prev) => new Set(prev).add(requestId))

    try {
      const res = await fetch('/api/ai/approve-suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leaveRequestId: requestId }),
      })

      if (!res.ok) {
        throw new Error('AI推奨の取得に失敗しました')
      }

      const data: AiApprovalSuggestion = await res.json()
      setAiSuggestions((prev) => ({ ...prev, [requestId]: data }))
    } catch (err) {
      setAiSuggestions((prev) => ({ ...prev, [requestId]: null }))
      console.error('AI推奨エラー:', err)
    } finally {
      setAiLoadingIds((prev) => {
        const next = new Set(prev)
        next.delete(requestId)
        return next
      })
    }
  }

  // 承認処理
  const handleApprove = async (requestId: string) => {
    if (processingIds.has(requestId)) return
    setProcessingIds((prev) => new Set(prev).add(requestId))

    try {
      const { error } = await supabase
        .from('TBL_LVREQ')
        .update({
          lvsta: 'approved',
          lvapd: user?.usxid,
          lvapt: new Date().toISOString(),
        })
        .eq('lvxid', requestId)

      if (error) throw new Error(`承認に失敗しました: ${error.message}`)
      await fetchRequests()
    } catch (err) {
      alert(err instanceof Error ? err.message : '承認中にエラーが発生しました。')
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev)
        next.delete(requestId)
        return next
      })
    }
  }

  // 否認処理
  const handleReject = async (requestId: string) => {
    if (processingIds.has(requestId)) return
    const confirmed = window.confirm('この申請を否認しますか？')
    if (!confirmed) return

    setProcessingIds((prev) => new Set(prev).add(requestId))

    try {
      const { error } = await supabase
        .from('TBL_LVREQ')
        .update({
          lvsta: 'rejected',
          lvapd: user?.usxid,
          lvapt: new Date().toISOString(),
        })
        .eq('lvxid', requestId)

      if (error) throw new Error(`否認に失敗しました: ${error.message}`)
      await fetchRequests()
    } catch (err) {
      alert(err instanceof Error ? err.message : '否認処理中にエラーが発生しました。')
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev)
        next.delete(requestId)
        return next
      })
    }
  }

  const formatDateRange = (from: string, to: string): string => {
    const f = new Date(from).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })
    const t = new Date(to).toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' })
    return from === to ? f : `${f} ～ ${t}`
  }

  const formatAppliedAt = (isoStr: string): string => {
    return new Date(isoStr).toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }

  // 人事ロール以外はアクセス不可（middlewareでブロック済みだが二重チェック）
  if (role !== 'hr') {
    return (
      <>
        <Nav />
        <div style={{ padding: '64px 24px', textAlign: 'center', color: 'var(--color-danger)' }}>
          このページは人事ロールのみアクセスできます。
        </div>
      </>
    )
  }

  const pendingCount = requests.filter((r) => r.lvsta === 'pending').length

  return (
    <>
      <Nav />
      <div className={styles.layout}>
        {/* ページヘッダー */}
        <header className={styles.pageHeader}>
          <div className={styles.pageHeaderLeft}>
            <h1 className={styles.pageTitle}>
              休暇承認
              {filterStatus === 'pending' && pendingCount > 0 && (
                <span style={{
                  marginLeft: '12px',
                  fontSize: 'var(--font-base)',
                  color: 'white',
                  background: 'var(--color-danger)',
                  padding: '2px 10px',
                  borderRadius: '999px',
                  fontWeight: 600,
                }}>
                  {pendingCount}件
                </span>
              )}
            </h1>
            <p className={styles.pageSubtitle}>
              従業員の休暇申請を確認・承認してください。AIが承認推奨を自動判定します。
            </p>
          </div>
          <span className={styles.hrBadge}>人事専用</span>
        </header>

        {/* フィルター */}
        <div className={styles.filterBar}>
          {(['pending', 'all', 'approved', 'rejected'] as FilterStatus[]).map((status) => (
            <button
              key={status}
              type="button"
              className={`${styles.filterBtn} ${filterStatus === status ? styles.filterBtnActive : ''}`}
              onClick={() => setFilterStatus(status)}
            >
              {status === 'pending' ? '承認待ち'
                : status === 'all' ? 'すべて'
                : status === 'approved' ? '承認済み'
                : '否認'}
            </button>
          ))}
        </div>

        <div className={styles.content}>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
              <span className="spinner" aria-hidden="true" />
            </div>
          ) : requests.length === 0 ? (
            <div className={styles.empty}>
              該当する申請がありません。
            </div>
          ) : (
            requests.map((req) => (
              <div key={req.lvxid} className={styles.requestCard}>
                {/* カードヘッダー：申請者情報 */}
                <div className={styles.requestCardHeader}>
                  <div className={styles.applicantInfo}>
                    <div className={styles.applicantName}>
                      {req.applicant?.usnam ?? '—'}
                    </div>
                    <div className={styles.applicantDept}>
                      {req.applicant?.usdep ?? '部署不明'}
                    </div>
                  </div>
                  <div className={styles.requestMeta}>
                    <span className={styles.leaveTypeLabel}>
                      {leaveTypeLabels[req.lvtyp] ?? req.lvtyp}
                    </span>
                    <span className={styles.leaveDays}>{req.lvday}日間</span>
                  </div>
                </div>

                {/* カードボディ：申請詳細 */}
                <div className={styles.requestCardBody}>
                  <div className={styles.detailItem}>
                    <span className={styles.detailLabel}>期間</span>
                    <span className={styles.detailValue}>
                      {formatDateRange(req.lvfdt, req.lvtdt)}
                    </span>
                  </div>
                  <div className={styles.detailItem}>
                    <span className={styles.detailLabel}>申請日</span>
                    <span className={styles.detailValue}>{formatAppliedAt(req.lvcrt)}</span>
                  </div>
                  <div className={styles.detailItem}>
                    <span className={styles.detailLabel}>ステータス</span>
                    <span className={styles.detailValue}>
                      {req.lvsta === 'pending' ? '審査中'
                        : req.lvsta === 'approved' ? '承認済み'
                        : '否認'}
                    </span>
                  </div>
                </div>

                {/* AI承認推奨（承認待ちのみ表示・クリックで取得） */}
                {req.lvsta === 'pending' && (
                  <div className={styles.aiSection}>
                    {aiSuggestions[req.lvxid] === undefined && !aiLoadingIds.has(req.lvxid) ? (
                      <button
                        type="button"
                        onClick={() => fetchAiSuggestion(req.lvxid)}
                        style={{
                          fontSize: 'var(--font-xs)',
                          color: 'var(--color-action)',
                          background: 'none',
                          border: '1px solid var(--color-action)',
                          borderRadius: 'var(--radius-sm)',
                          padding: '4px 12px',
                          cursor: 'pointer',
                        }}
                      >
                        AI承認推奨を取得
                      </button>
                    ) : (
                      <AiBadge
                        type="approval"
                        data={aiSuggestions[req.lvxid] ?? null}
                        isLoading={aiLoadingIds.has(req.lvxid)}
                      />
                    )}
                  </div>
                )}

                {/* カードフッター：承認アクション */}
                <div className={styles.requestCardFooter}>
                  <span className={styles.requestComment}>
                    {req.lvcmt ? `"${req.lvcmt}"` : '（申請理由なし）'}
                  </span>
                  {req.lvsta === 'pending' && (
                    <div className={styles.actionButtons}>
                      <button
                        type="button"
                        className={styles.rejectButton}
                        onClick={() => handleReject(req.lvxid)}
                        disabled={processingIds.has(req.lvxid)}
                      >
                        否認
                      </button>
                      <button
                        type="button"
                        className={styles.approveButton}
                        onClick={() => handleApprove(req.lvxid)}
                        disabled={processingIds.has(req.lvxid)}
                      >
                        {processingIds.has(req.lvxid) ? '処理中...' : '承認'}
                      </button>
                    </div>
                  )}
                  {req.lvsta !== 'pending' && (
                    <span className={`${styles.statusBadgeLarge} ${
                      req.lvsta === 'approved'
                        ? ''
                        : ''
                    }`}
                    style={{
                      background: req.lvsta === 'approved'
                        ? 'var(--color-success-light)'
                        : 'var(--color-danger-light)',
                      color: req.lvsta === 'approved'
                        ? 'var(--color-success-text)'
                        : 'var(--color-danger-text)',
                    }}>
                      {req.lvsta === 'approved' ? '✓ 承認済み' : '✗ 否認'}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )
}
