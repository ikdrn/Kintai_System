// API Route: 人事向け承認推奨AIサジェスト
// 人事ロールのみアクセス可能

import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { suggestLeaveApproval } from '@/lib/openrouter/client'
import type { AiApprovalSuggestion } from '@/types'

export const runtime = 'edge'

type ApproveSuggestRequest = {
  leaveRequestId: string
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: '認証されていません。ログインしてください。' },
        { status: 401 }
      )
    }

    // 人事ロール確認
    const { data: userData } = await supabase
      .from('TBL_USERS')
      .select('usrol')
      .eq('usxid', user.id)
      .single()

    if (!userData || userData.usrol !== 'hr') {
      return NextResponse.json(
        { error: 'この機能は人事ロールのみ使用できます。' },
        { status: 403 }
      )
    }

    const body: ApproveSuggestRequest = await request.json()
    const { leaveRequestId } = body

    if (!leaveRequestId) {
      return NextResponse.json(
        { error: '休暇申請IDは必須です。' },
        { status: 400 }
      )
    }

    // 休暇申請データを取得（申請者情報含む）
    const { data: leaveReq, error: leaveError } = await supabase
      .from('TBL_LVREQ')
      .select(`
        *,
        TBL_USERS!TBL_LVREQ_lvuid_fkey (
          usnam,
          usdep
        )
      `)
      .eq('lvxid', leaveRequestId)
      .single()

    if (leaveError || !leaveReq) {
      return NextResponse.json(
        { error: '申請データが見つかりませんでした。' },
        { status: 404 }
      )
    }

    // 申請者の今年の有給取得日数を集計
    const year = new Date().getFullYear()
    const { data: leaveData } = await supabase
      .from('TBL_LVREQ')
      .select('lvday')
      .eq('lvuid', leaveReq.lvuid)
      .eq('lvtyp', 'annual')
      .eq('lvsta', 'approved')
      .gte('lvfdt', `${year}-01-01`)
      .lt('lvfdt', `${year + 1}-01-01`)

    const annualLeaveTaken = (leaveData ?? []).reduce(
      (sum: number, r: { lvday: number }) => sum + (r.lvday ?? 0), 0
    )

    // 当月の残業時間を取得
    const now = new Date()
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
    const { data: atendData } = await supabase
      .from('TBL_ATEND')
      .select('atovt')
      .eq('atuid', leaveReq.lvuid)
      .gte('atdat', monthStart)

    const monthlyOvertimeMinutes = (atendData ?? []).reduce(
      (sum: number, r: { atovt: number | null }) => sum + (r.atovt ?? 0), 0
    )

    // OpenRouterでAI承認推奨取得
    const applicantName = (leaveReq as Record<string, unknown>)['TBL_USERS']
      ? ((leaveReq as Record<string, Record<string, string>>)['TBL_USERS']['usnam'] ?? '不明')
      : '不明'

    const rawResult = await suggestLeaveApproval({
      applicantName,
      leaveType: leaveReq.lvtyp,
      days: leaveReq.lvday,
      fromDate: leaveReq.lvfdt,
      toDate: leaveReq.lvtdt,
      comment: leaveReq.lvcmt ?? '',
      annualLeaveTaken,
      monthlyOvertimeMinutes,
    })

    let suggestion: AiApprovalSuggestion
    try {
      const cleaned = rawResult.replace(/```json\n?|\n?```/g, '').trim()
      suggestion = JSON.parse(cleaned)
    } catch {
      suggestion = {
        suggestion: 'approve',
        confidence: 0.5,
        reason: rawResult,
        law_notes: '法令に関する詳細は法務部門にご確認ください。',
      }
    }

    return NextResponse.json(suggestion)
  } catch (error) {
    console.error('承認推奨エラー:', error)
    const message = error instanceof Error ? error.message : '承認推奨の取得中にエラーが発生しました。'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
