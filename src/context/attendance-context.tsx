'use client'

// 勤怠データコンテキスト
// ダッシュボードと各画面で共有する勤怠・残業・有給データ

import { createContext, useContext, useState, useCallback, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useAuth } from './auth-context'
import type { AttendanceRecord, OvertimeRecord, LaborLawAlert } from '@/types'
import { checkArticle36Compliance, checkAnnualLeaveCompliance, getYearProgressRatio } from '@/lib/wasm/loader'

type AttendanceContextValue = {
  todayAttendance: AttendanceRecord | null
  monthlyOvertimeMinutes: number
  yearlyOvertimeMinutes: number
  annualLeaveTakenDays: number
  annualLeaveBalance: number
  alerts: LaborLawAlert[]
  isLoading: boolean
  refreshAttendance: () => Promise<void>
}

const AttendanceContext = createContext<AttendanceContextValue | null>(null)

export function AttendanceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const supabase = createClient()

  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord | null>(null)
  const [monthlyOvertimeMinutes, setMonthlyOvertimeMinutes] = useState(0)
  const [yearlyOvertimeMinutes, setYearlyOvertimeMinutes] = useState(0)
  const [annualLeaveTakenDays, setAnnualLeaveTakenDays] = useState(0)
  const [annualLeaveBalance, setAnnualLeaveBalance] = useState(20) // デフォルト20日
  const [alerts, setAlerts] = useState<LaborLawAlert[]>([])
  const [isLoading, setIsLoading] = useState(false)

  // 法令チェックアラートを生成
  // 法令チェック：労働基準法第32条・第36条・第39条
  const generateAlerts = useCallback(async (
    monthly: number,
    yearly: number,
    specialMonths: number,
    leaveTaken: number
  ) => {
    const newAlerts: LaborLawAlert[] = []

    // 36協定チェック（WASM/フォールバック）
    const article36 = await checkArticle36Compliance(monthly, yearly, specialMonths)
    article36.warnings.forEach((msg) => {
      const severity = article36.severity === 2 ? 'critical' : 'warning'
      newAlerts.push({
        alertType: monthly > 5999 ? 'monthly_overtime_special' : 'monthly_overtime_normal',
        message: msg,
        severity,
      })
    })

    // 有給取得義務チェック（WASM/フォールバック）
    const leaveCheck = await checkAnnualLeaveCompliance(leaveTaken, getYearProgressRatio())
    if (!leaveCheck.is_compliant) {
      newAlerts.push({
        alertType: 'annual_leave_obligation',
        message: leaveCheck.message,
        severity: getYearProgressRatio() > 0.75 ? 'critical' : 'warning',
      })
    }

    setAlerts(newAlerts)
  }, [])

  // 勤怠データを取得・集計
  const refreshAttendance = useCallback(async () => {
    if (!user?.usxid) return
    setIsLoading(true)

    try {
      const now = new Date()
      const todayStr = now.toISOString().split('T')[0]
      const year = now.getFullYear()
      const month = now.getMonth() + 1

      // 今日の勤怠取得
      const { data: todayData } = await supabase
        .from('TBL_ATEND')
        .select('*')
        .eq('atuid', user.usxid)
        .eq('atdat', todayStr)
        .single()

      setTodayAttendance(todayData as AttendanceRecord | null)

      // 当月の残業合計（分）
      const monthStart = `${year}-${String(month).padStart(2, '0')}-01`
      const nextMonth = month === 12 ? 1 : month + 1
      const nextYear = month === 12 ? year + 1 : year
      const monthEnd = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`

      const { data: monthlyData } = await supabase
        .from('TBL_ATEND')
        .select('atovt')
        .eq('atuid', user.usxid)
        .gte('atdat', monthStart)
        .lt('atdat', monthEnd)

      const monthlyTotal = (monthlyData ?? []).reduce(
        (sum, r) => sum + (r.atovt ?? 0), 0
      )
      setMonthlyOvertimeMinutes(monthlyTotal)

      // 年間残業合計（分）
      const { data: yearlyData } = await supabase
        .from('TBL_ATEND')
        .select('atovt')
        .eq('atuid', user.usxid)
        .gte('atdat', `${year}-01-01`)
        .lt('atdat', `${year + 1}-01-01`)

      const yearlyTotal = (yearlyData ?? []).reduce(
        (sum, r) => sum + (r.atovt ?? 0), 0
      )
      setYearlyOvertimeMinutes(yearlyTotal)

      // 今年の年次有給取得日数
      // 法令チェック：労働基準法第39条第7項（年5日取得義務）
      const { data: leaveData } = await supabase
        .from('TBL_LVREQ')
        .select('lvday')
        .eq('lvuid', user.usxid)
        .eq('lvtyp', 'annual')
        .eq('lvsta', 'approved')
        .gte('lvfdt', `${year}-01-01`)
        .lt('lvfdt', `${year + 1}-01-01`)

      const leaveTaken = (leaveData ?? []).reduce((sum, r) => sum + (r.lvday ?? 0), 0)
      setAnnualLeaveTakenDays(leaveTaken)

      // 特別条項適用月数（簡易計算）
      const { data: ovrtmData } = await supabase
        .from('TBL_OVRTM')
        .select('ovspc')
        .eq('ovuid', user.usxid)
        .eq('ovyea', year)

      const specialMonths = (ovrtmData as OvertimeRecord[] | null ?? [])
        .filter((r) => r.ovspc).length

      await generateAlerts(monthlyTotal, yearlyTotal, specialMonths, leaveTaken)
    } catch (error) {
      console.error('勤怠データの取得に失敗しました:', error)
    } finally {
      setIsLoading(false)
    }
  }, [user, supabase, generateAlerts])

  useEffect(() => {
    if (user?.usxid) {
      refreshAttendance()
    }
  }, [user?.usxid, refreshAttendance])

  return (
    <AttendanceContext.Provider value={{
      todayAttendance,
      monthlyOvertimeMinutes,
      yearlyOvertimeMinutes,
      annualLeaveTakenDays,
      annualLeaveBalance,
      alerts,
      isLoading,
      refreshAttendance,
    }}>
      {children}
    </AttendanceContext.Provider>
  )
}

export function useAttendance() {
  const context = useContext(AttendanceContext)
  if (!context) {
    throw new Error('useAttendance は AttendanceProvider 内でのみ使用できます')
  }
  return context
}
