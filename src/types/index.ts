// 勤怠管理システム 共通型定義
// 命名規則：teble命名に合わせたカラム名をそのまま型に使用

// ユーザーロール
type UserRole = 'employee' | 'hr'

// 休暇種別
type LeaveType = 'annual' | 'sick' | 'special' | 'compensatory'

// 申請状況
type LeaveStatus = 'pending' | 'approved' | 'rejected'

// TBL_USERS: ユーザー情報
type User = {
  usxid: string
  usmai: string
  usnam: string
  usrol: UserRole
  usdep: string | null
  uscrt: string
  usupd: string
}

// TBL_ATEND: 勤怠記録
type AttendanceRecord = {
  atxid: string
  atuid: string
  atdat: string         // YYYY-MM-DD
  atsin: string | null  // ISO datetime
  atout: string | null  // ISO datetime
  atbrk: number         // 休憩時間（分）
  atwrk: number | null  // 実労働時間（分）：DB生成
  atovt: number | null  // 残業時間（分）：DB生成
  atnot: string | null  // AI診断メモ
  atflg: boolean        // 法令違反フラグ
  atcrt: string
}

// TBL_LVREQ: 休暇申請
type LeaveRequest = {
  lvxid: string
  lvuid: string
  lvfdt: string   // YYYY-MM-DD
  lvtdt: string   // YYYY-MM-DD
  lvtyp: LeaveType
  lvday: number
  lvsta: LeaveStatus
  lvcmt: string | null
  lvrsn: string | null   // AI判定理由
  lvcrt: string
  lvapd: string | null   // 承認者ID
  lvapt: string | null   // 承認日時
  // JOIN結果
  applicant?: Pick<User, 'usnam' | 'usdep'>
}

// TBL_OVRTM: 月次残業集計
type OvertimeRecord = {
  ovxid: string
  ovuid: string
  ovyea: number
  ovmon: number
  ovtot: number   // 残業合計（分）
  ovspc: boolean  // 特別条項適用フラグ
  ovcrt: string
  ovupd: string
}

// 法令アラート種別
type LaborLawAlertType =
  | 'annual_leave_obligation'   // 年5日有給取得義務
  | 'monthly_overtime_normal'   // 月45時間超過
  | 'monthly_overtime_special'  // 月100時間超過
  | 'yearly_overtime_normal'    // 年360時間超過
  | 'yearly_overtime_special'   // 年720時間超過
  | 'special_36_months'         // 36協定特別条項6ヶ月超

// 法令アラート
type LaborLawAlert = {
  alertType: LaborLawAlertType
  message: string
  severity: 'info' | 'warning' | 'critical'
}

// ダッシュボード集計データ
type DashboardSummary = {
  todayAttendance: AttendanceRecord | null
  monthlyOvertimeMinutes: number
  yearlyOvertimeMinutes: number
  annualLeaveTakenDays: number
  pendingLeaveCount: number
  alerts: LaborLawAlert[]
}

// WASM計算結果
type WorkTimeResult = {
  actual_work_minutes: number
  overtime_minutes: number
  late_night_minutes: number
  is_violation: boolean
  violation_reason: string | null
}

type Article36CheckResult = {
  monthly_exceeds_normal: boolean
  monthly_exceeds_special: boolean
  yearly_exceeds_normal: boolean
  yearly_exceeds_special: boolean
  special_months_exceeded: boolean
  warnings: string[]
  severity: 0 | 1 | 2
}

type AnnualLeaveCheckResult = {
  taken_days: number
  mandatory_days: number
  remaining_mandatory: number
  is_compliant: boolean
  message: string
}

// OpenRouter AI診断結果
type AiDiagnosisResult = {
  diagnosis: string        // 診断テキスト（日本語）
  risk_level: 'low' | 'medium' | 'high'
  recommendation: string   // 推奨アクション
  law_references: string[] // 関連法令
}

type AiLeaveCheckResult = {
  is_applicable: boolean   // 申請可能か
  remaining_days: number   // 残有給日数
  compliance: string       // 法令適合性の説明
  recommendation: string   // 推奨事項
}

type AiApprovalSuggestion = {
  suggestion: 'approve' | 'reject'
  confidence: number       // 0〜1
  reason: string
  law_notes: string        // 法令上の注意点
}

// フォーム送信状態
type FormStatus = 'idle' | 'loading' | 'success' | 'error'

export type {
  UserRole,
  LeaveType,
  LeaveStatus,
  User,
  AttendanceRecord,
  LeaveRequest,
  OvertimeRecord,
  LaborLawAlertType,
  LaborLawAlert,
  DashboardSummary,
  WorkTimeResult,
  Article36CheckResult,
  AnnualLeaveCheckResult,
  AiDiagnosisResult,
  AiLeaveCheckResult,
  AiApprovalSuggestion,
  FormStatus,
}
