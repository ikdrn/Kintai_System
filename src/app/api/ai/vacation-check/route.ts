// API Route: 休暇申請のAI法令チェック
// 法令チェック：労働基準法第39条（年次有給休暇）

import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { checkLeaveApplication } from '@/lib/openrouter/client'
import type { AiLeaveCheckResult } from '@/types'

export const runtime = 'edge'

type VacationCheckRequest = {
  leaveType: string
  fromDate: string
  toDate: string
  days: number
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

    const body: VacationCheckRequest = await request.json()
    const { leaveType, fromDate, toDate, days } = body

    if (!leaveType || !fromDate || !toDate || !days) {
      return NextResponse.json(
        { error: '休暇種別・開始日・終了日・日数は必須です。' },
        { status: 400 }
      )
    }

    // 今年の有給取得済み日数をDBから取得
    const year = new Date().getFullYear()
    const { data: leaveData } = await supabase
      .from('TBL_LVREQ')
      .select('lvday')
      .eq('lvuid', user.id)
      .eq('lvtyp', 'annual')
      .eq('lvsta', 'approved')
      .gte('lvfdt', `${year}-01-01`)
      .lt('lvfdt', `${year + 1}-01-01`)

    const annualLeaveTaken = (leaveData ?? []).reduce(
      (sum, r) => sum + (r.lvday ?? 0), 0
    )

    // 有給残日数（簡易：付与日数20日として計算）
    const annualLeaveBalance = Math.max(0, 20 - annualLeaveTaken)

    // OpenRouter APIで法令チェック
    const rawResult = await checkLeaveApplication({
      leaveType,
      fromDate,
      toDate,
      days,
      annualLeaveTaken,
      annualLeaveBalance,
    })

    let result: AiLeaveCheckResult
    try {
      const cleaned = rawResult.replace(/```json\n?|\n?```/g, '').trim()
      result = JSON.parse(cleaned)
    } catch {
      result = {
        is_applicable: true,
        remaining_days: annualLeaveBalance,
        compliance: rawResult,
        recommendation: '法令に関する詳細は人事部門にご確認ください。',
      }
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('休暇チェックエラー:', error)
    const message = error instanceof Error ? error.message : '休暇チェック中にエラーが発生しました。'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
