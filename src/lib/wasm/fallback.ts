// WASM未ロード時のTypeScriptフォールバック実装
// Rust/WASMと同じロジックをTypeScriptで再現
// 法令チェック：労働基準法・36協定の定数

// 法令定数
const LEGAL_DAILY_WORK_MINUTES = 480  // 8時間
const ARTICLE_36_MONTHLY_LIMIT = 2700  // 45時間
const ARTICLE_36_SPECIAL_MONTHLY_LIMIT = 5999  // 100時間未満
const ARTICLE_36_YEARLY_LIMIT = 21600  // 360時間
const ARTICLE_36_SPECIAL_YEARLY_LIMIT = 43200  // 720時間
const ARTICLE_36_SPECIAL_MAX_MONTHS = 6
const MANDATORY_ANNUAL_LEAVE_DAYS = 5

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

// 1日の勤務時間計算（Rustフォールバック）
// 法令チェック：労働基準法第32条・第34条・第37条
export function calculateWorkTime(
  clockInMinutes: number,
  clockOutMinutes: number,
  breakMinutes: number
): WorkTimeResult {
  // 退勤が出勤より前は翌日扱い
  const totalMinutes = clockOutMinutes > clockInMinutes
    ? clockOutMinutes - clockInMinutes
    : (1440 - clockInMinutes) + clockOutMinutes

  // 法令チェック：労働基準法第34条（休憩時間義務）
  const requiredBreak = totalMinutes > 480 ? 60 : totalMinutes > 360 ? 45 : 0
  const actualBreak = Math.max(breakMinutes, requiredBreak)

  const actualWorkMinutes = Math.max(0, totalMinutes - actualBreak)
  const overtimeMinutes = Math.max(0, actualWorkMinutes - LEGAL_DAILY_WORK_MINUTES)

  // 深夜労働時間（22:00〜翌5:00）
  const lateNightMinutes = calculateLateNightMinutes(clockInMinutes, clockOutMinutes)

  // 法令違反チェック：10時間超
  const isViolation = actualWorkMinutes > 600
  const violationReason = isViolation
    ? '1日の実労働時間が10時間を超えています。過重労働に該当する可能性があります。'
    : null

  return {
    actual_work_minutes: actualWorkMinutes,
    overtime_minutes: overtimeMinutes,
    late_night_minutes: lateNightMinutes,
    is_violation: isViolation,
    violation_reason: violationReason,
  }
}

// 深夜労働時間計算
function calculateLateNightMinutes(clockIn: number, clockOut: number): number {
  const lateNightStart = 1320  // 22:00
  const lateNightEnd = 1740    // 翌5:00

  const normalizedOut = clockOut < clockIn ? clockOut + 1440 : clockOut
  let lateMinutes = 0

  if (normalizedOut > lateNightStart) {
    const overlapStart = Math.max(clockIn, lateNightStart)
    const overlapEnd = Math.min(normalizedOut, lateNightEnd)
    if (overlapEnd > overlapStart) {
      lateMinutes += overlapEnd - overlapStart
    }
  }

  return lateMinutes
}

// 36協定違反チェック（Rustフォールバック）
// 法令チェック：労働基準法第36条
export function checkArticle36Compliance(
  monthlyOvertimeMinutes: number,
  yearlyOvertimeMinutes: number,
  specialProvisionMonths: number
): Article36CheckResult {
  const warnings: string[] = []
  let severity: 0 | 1 | 2 = 0

  const monthlyExceedsNormal = monthlyOvertimeMinutes > ARTICLE_36_MONTHLY_LIMIT
  if (monthlyExceedsNormal) {
    severity = Math.max(severity, 1) as 0 | 1 | 2
    const hours = Math.floor(monthlyOvertimeMinutes / 60)
    const mins = monthlyOvertimeMinutes % 60
    warnings.push(
      `【36協定違反】当月の残業時間が${hours}時間${mins}分となり、通常条項の上限（45時間）を超過しています。`
    )
  }

  const monthlyExceedsSpecial = monthlyOvertimeMinutes >= ARTICLE_36_SPECIAL_MONTHLY_LIMIT
  if (monthlyExceedsSpecial) {
    severity = 2
    warnings.push(
      '【重大違反】当月の残業時間が100時間に達しました。特別条項の絶対上限を超過しています。即時対応が必要です。'
    )
  }

  const yearlyExceedsNormal = yearlyOvertimeMinutes > ARTICLE_36_YEARLY_LIMIT
  if (yearlyExceedsNormal) {
    severity = Math.max(severity, 1) as 0 | 1 | 2
    const hours = Math.floor(yearlyOvertimeMinutes / 60)
    warnings.push(
      `【36協定違反】年間残業時間が${hours}時間となり、通常条項の上限（360時間）を超過しています。`
    )
  }

  const yearlyExceedsSpecial = yearlyOvertimeMinutes > ARTICLE_36_SPECIAL_YEARLY_LIMIT
  if (yearlyExceedsSpecial) {
    severity = 2
    warnings.push('【重大違反】年間残業時間が特別条項の絶対上限（720時間）を超過しています。')
  }

  const specialMonthsExceeded = specialProvisionMonths > ARTICLE_36_SPECIAL_MAX_MONTHS
  if (specialMonthsExceeded) {
    severity = 2
    warnings.push(
      `【36協定違反】特別条項の適用が${specialProvisionMonths}ヶ月目となり、上限（年6ヶ月）を超過しています。`
    )
  }

  return {
    monthly_exceeds_normal: monthlyExceedsNormal,
    monthly_exceeds_special: monthlyExceedsSpecial,
    yearly_exceeds_normal: yearlyExceedsNormal,
    yearly_exceeds_special: yearlyExceedsSpecial,
    special_months_exceeded: specialMonthsExceeded,
    warnings,
    severity,
  }
}

// 年次有給休暇取得義務チェック（Rustフォールバック）
// 法令チェック：労働基準法第39条第7項
export function checkAnnualLeaveCompliance(
  takenDays: number,
  yearProgressRatio: number
): AnnualLeaveCheckResult {
  const remainingMandatory = Math.max(0, MANDATORY_ANNUAL_LEAVE_DAYS - takenDays)
  const isCompliant = takenDays >= MANDATORY_ANNUAL_LEAVE_DAYS

  let message: string
  if (isCompliant) {
    message = `年次有給休暇の取得義務（5日）を達成しています（取得済み：${takenDays}日）。`
  } else if (yearProgressRatio > 0.75) {
    message = `【緊急】年次有給休暇の取得義務まで残り${remainingMandatory}日です。年度内に取得しないと労働基準法違反となります。`
  } else if (yearProgressRatio > 0.5) {
    message = `【警告】今年の有給休暇取得が${remainingMandatory}日不足しています。計画的に取得してください（義務：年5日）。`
  } else {
    message = `今年の有給休暇取得は${takenDays}日です。年5日取得の義務があります（残り${remainingMandatory}日必要）。`
  }

  return {
    taken_days: takenDays,
    mandatory_days: MANDATORY_ANNUAL_LEAVE_DAYS,
    remaining_mandatory: remainingMandatory,
    is_compliant: isCompliant,
    message,
  }
}

// ユーティリティ：時分を分数に変換
export function timeToMinutes(hour: number, minute: number): number {
  return hour * 60 + minute
}

// ユーティリティ：分数を時分に変換
export function minutesToTimeParts(totalMinutes: number): [number, number] {
  return [Math.floor(totalMinutes / 60), totalMinutes % 60]
}
