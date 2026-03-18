// API Route: 打刻のAI法令診断
// 法令チェック：労働基準法第32条・第36条・第37条

import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { diagnosePunchRecord } from '@/lib/openrouter/client'
import type { AiDiagnosisResult } from '@/types'

export const runtime = 'edge'

type DiagnoseRequest = {
  clockIn: string           // HH:MM形式
  clockOut: string          // HH:MM形式
  breakMinutes: number
  date: string              // YYYY-MM-DD
  monthlyOvertimeMinutes: number
  yearlyOvertimeMinutes: number
}

export async function POST(request: NextRequest) {
  try {
    // 認証チェック
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: '認証されていません。ログインしてください。' },
        { status: 401 }
      )
    }

    const body: DiagnoseRequest = await request.json()
    const { clockIn, clockOut, breakMinutes, date, monthlyOvertimeMinutes, yearlyOvertimeMinutes } = body

    // バリデーション
    if (!clockIn || !clockOut || !date) {
      return NextResponse.json(
        { error: '出勤時刻・退勤時刻・日付は必須です。' },
        { status: 400 }
      )
    }

    // OpenRouter APIで診断
    const rawResult = await diagnosePunchRecord({
      clockIn,
      clockOut,
      breakMinutes: breakMinutes ?? 60,
      monthlyOvertimeMinutes: monthlyOvertimeMinutes ?? 0,
      yearlyOvertimeMinutes: yearlyOvertimeMinutes ?? 0,
      date,
    })

    // JSON解析（AIの出力をパース）
    let diagnosis: AiDiagnosisResult
    try {
      // コードブロック除去してからパース
      const cleaned = rawResult.replace(/```json\n?|\n?```/g, '').trim()
      diagnosis = JSON.parse(cleaned)
    } catch {
      // パース失敗時はテキストをそのまま返す
      diagnosis = {
        diagnosis: rawResult,
        risk_level: 'medium',
        recommendation: '法令に関する詳細は人事部門にご確認ください。',
        law_references: ['労働基準法第32条', '労働基準法第36条'],
      }
    }

    return NextResponse.json(diagnosis)
  } catch (error) {
    console.error('AI診断エラー:', error)
    const message = error instanceof Error ? error.message : 'AI診断中にエラーが発生しました。'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
