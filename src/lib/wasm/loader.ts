// WASM動的ローダー
// RustコンパイルのWASMを優先ロード、失敗時はTypeScriptフォールバックへ切り替え

import type {
  WorkTimeResult,
  Article36CheckResult,
  AnnualLeaveCheckResult,
} from '@/types'

import {
  calculateWorkTime as fallbackCalculateWorkTime,
  checkArticle36Compliance as fallbackCheckArticle36,
  checkAnnualLeaveCompliance as fallbackCheckAnnualLeave,
  timeToMinutes as fallbackTimeToMinutes,
  minutesToTimeParts as fallbackMinutesToTimeParts,
} from './fallback'

// WASMモジュールの型（wasm-pack生成物）
type WasmModule = {
  calculate_work_time: (clockIn: number, clockOut: number, breakMin: number) => unknown
  check_article36_compliance: (monthly: number, yearly: number, specialMonths: number) => unknown
  check_annual_leave_compliance: (taken: number, progress: number) => unknown
  time_str_to_minutes: (hour: number, minute: number) => number
  health_check: () => string
}

let wasmModule: WasmModule | null = null
let wasmLoadAttempted = false

// WASMモジュールを非同期でロードする
// エラー処理：ロード失敗時はTypeScriptフォールバックを使用
async function loadWasm(): Promise<WasmModule | null> {
  if (wasmLoadAttempted) return wasmModule
  wasmLoadAttempted = true

  try {
    // wasm-pack出力の動的インポート（ビルド後に/public/wasm-pkg/に配置）
    const wasm = await import('/public/wasm-pkg/kintai_wasm.js' as string)
    await wasm.default()
    wasmModule = wasm as WasmModule
    console.log('WASM正常ロード:', wasm.health_check?.() ?? 'OK')
    return wasmModule
  } catch (error) {
    // WASMが未ビルドの場合はフォールバックを使用（開発時は正常動作）
    console.info('WASMロード未完了 → TypeScriptフォールバックを使用します:', error)
    return null
  }
}

// 1日の勤務時間を計算する（WASM優先）
// 法令チェック：労働基準法第32条・第34条
export async function calculateWorkTime(
  clockInHour: number,
  clockInMinute: number,
  clockOutHour: number,
  clockOutMinute: number,
  breakMinutes: number
): Promise<WorkTimeResult> {
  const clockInMins = clockInHour * 60 + clockInMinute
  const clockOutMins = clockOutHour * 60 + clockOutMinute

  const wasm = await loadWasm()
  if (wasm) {
    try {
      return wasm.calculate_work_time(clockInMins, clockOutMins, breakMinutes) as WorkTimeResult
    } catch {
      // WASM実行エラー時もフォールバック
    }
  }

  return fallbackCalculateWorkTime(clockInMins, clockOutMins, breakMinutes)
}

// 36協定コンプライアンスチェック（WASM優先）
// 法令チェック：労働基準法第36条
export async function checkArticle36Compliance(
  monthlyOvertimeMinutes: number,
  yearlyOvertimeMinutes: number,
  specialProvisionMonths: number
): Promise<Article36CheckResult> {
  const wasm = await loadWasm()
  if (wasm) {
    try {
      return wasm.check_article36_compliance(
        monthlyOvertimeMinutes,
        yearlyOvertimeMinutes,
        specialProvisionMonths
      ) as Article36CheckResult
    } catch {
      // フォールバック
    }
  }

  return fallbackCheckArticle36(monthlyOvertimeMinutes, yearlyOvertimeMinutes, specialProvisionMonths)
}

// 年次有給休暇取得義務チェック（WASM優先）
// 法令チェック：労働基準法第39条第7項
export async function checkAnnualLeaveCompliance(
  takenDays: number,
  yearProgressRatio: number
): Promise<AnnualLeaveCheckResult> {
  const wasm = await loadWasm()
  if (wasm) {
    try {
      return wasm.check_annual_leave_compliance(takenDays, yearProgressRatio) as AnnualLeaveCheckResult
    } catch {
      // フォールバック
    }
  }

  return fallbackCheckAnnualLeave(takenDays, yearProgressRatio)
}

// ユーティリティ：時分を分数に変換
export function timeToMinutes(hour: number, minute: number): number {
  return fallbackTimeToMinutes(hour, minute)
}

// ユーティリティ：分数を時分に変換
export function minutesToTimeParts(totalMinutes: number): [number, number] {
  return fallbackMinutesToTimeParts(totalMinutes)
}

// 年の進行割合を計算（法令チェック用）
export function getYearProgressRatio(): number {
  const now = new Date()
  const startOfYear = new Date(now.getFullYear(), 0, 1)
  const endOfYear = new Date(now.getFullYear() + 1, 0, 1)
  return (now.getTime() - startOfYear.getTime()) / (endOfYear.getTime() - startOfYear.getTime())
}
