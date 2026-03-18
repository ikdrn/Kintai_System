// 勤怠管理システム：Rustコアロジック（WASMターゲット）
// 労働基準法・36協定準拠チェックを担当

use wasm_bindgen::prelude::*;
use serde::{Deserialize, Serialize};

// 法令定数：労働基準法・36協定
// 法令チェック：労働基準法第32条（法定労働時間）
const LEGAL_DAILY_WORK_MINUTES: u32 = 480; // 8時間 = 480分

// 法令チェック：36協定 通常条項（月45時間・年360時間）
const ARTICLE_36_MONTHLY_LIMIT_MINUTES: u32 = 2700; // 45時間 = 2700分
const ARTICLE_36_YEARLY_LIMIT_MINUTES: u32 = 21600; // 360時間 = 21600分

// 法令チェック：36協定 特別条項（月100時間未満・年720時間）
const ARTICLE_36_SPECIAL_MONTHLY_LIMIT_MINUTES: u32 = 5999; // 100時間未満
const ARTICLE_36_SPECIAL_YEARLY_LIMIT_MINUTES: u32 = 43200; // 720時間

// 法令チェック：36協定 特別条項適用上限（年6ヶ月まで）
const ARTICLE_36_SPECIAL_MAX_MONTHS: u32 = 6;

// 法令チェック：労働基準法第39条（年次有給休暇取得義務）
const MANDATORY_ANNUAL_LEAVE_DAYS: u32 = 5;

// 1日の勤務時間計算結果
#[derive(Serialize, Deserialize)]
pub struct WorkTimeResult {
  // 実労働時間（分）
  pub actual_work_minutes: u32,
  // 残業時間（分）：法定労働時間超過分
  pub overtime_minutes: u32,
  // 深夜割増対象時間（分）：22時〜翌5時
  pub late_night_minutes: u32,
  // 法令違反フラグ
  pub is_violation: bool,
  // 違反理由（日本語）
  pub violation_reason: Option<String>,
}

// 36協定チェック結果
#[derive(Serialize, Deserialize)]
pub struct Article36CheckResult {
  // 月次残業が通常条項を超過しているか
  pub monthly_exceeds_normal: bool,
  // 月次残業が特別条項を超過しているか
  pub monthly_exceeds_special: bool,
  // 年次残業が通常条項を超過しているか
  pub yearly_exceeds_normal: bool,
  // 年次残業が特別条項を超過しているか
  pub yearly_exceeds_special: bool,
  // 特別条項適用月数が上限を超過しているか
  pub special_months_exceeded: bool,
  // 警告メッセージ一覧
  pub warnings: Vec<String>,
  // 深刻度（0:正常 1:警告 2:違反）
  pub severity: u8,
}

// 有給休暇義務チェック結果
#[derive(Serialize, Deserialize)]
pub struct AnnualLeaveCheckResult {
  // 今年取得済み有給日数
  pub taken_days: u32,
  // 取得義務日数
  pub mandatory_days: u32,
  // 未達成日数
  pub remaining_mandatory: u32,
  // 義務を達成しているか
  pub is_compliant: bool,
  // 警告メッセージ
  pub message: String,
}

// 勤務時間計算：打刻時刻から実労働時間・残業時間を算出
// 法令チェック：労働基準法第32条・第37条
#[wasm_bindgen]
pub fn calculate_work_time(
  clock_in_minutes: u32,  // 0時からの経過分（例：540 = 9:00）
  clock_out_minutes: u32, // 0時からの経過分（例：1140 = 19:00）
  break_minutes: u32,     // 休憩時間（分）
) -> JsValue {
  // バリデーション：退勤が出勤より前の場合は翌日扱い
  let total_minutes = if clock_out_minutes > clock_in_minutes {
    clock_out_minutes - clock_in_minutes
  } else {
    // 深夜作業などで日をまたぐケース
    (1440 - clock_in_minutes) + clock_out_minutes
  };

  // 法令チェック：労働基準法第34条（休憩時間）
  // 8時間超の場合は60分以上の休憩が必要
  let required_break = if total_minutes > 480 { 60 } else if total_minutes > 360 { 45 } else { 0 };
  let actual_break = if break_minutes < required_break { required_break } else { break_minutes };

  // 実労働時間（休憩除外）
  let actual_work_minutes = if total_minutes > actual_break {
    total_minutes - actual_break
  } else {
    0
  };

  // 残業時間：法定労働時間（8時間）超過分
  let overtime_minutes = if actual_work_minutes > LEGAL_DAILY_WORK_MINUTES {
    actual_work_minutes - LEGAL_DAILY_WORK_MINUTES
  } else {
    0
  };

  // 深夜労働時間計算（22:00〜翌5:00 = 1320分〜翌300分）
  // 法令チェック：労働基準法第37条第4項（深夜割増賃金）
  let late_night_minutes = calculate_late_night_minutes(clock_in_minutes, clock_out_minutes);

  // 法令違反チェック：1日10時間超は特別条項でも問題あり
  let (is_violation, violation_reason) = if actual_work_minutes > 600 {
    // 10時間超は健康障害リスク（過労死ライン考慮）
    (true, Some("1日の実労働時間が10時間を超えています。過重労働に該当する可能性があります。".to_string()))
  } else {
    (false, None)
  };

  let result = WorkTimeResult {
    actual_work_minutes,
    overtime_minutes,
    late_night_minutes,
    is_violation,
    violation_reason,
  };

  serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
}

// 深夜労働時間を計算する内部関数
fn calculate_late_night_minutes(clock_in: u32, clock_out: u32) -> u32 {
  // 深夜時間帯：22:00(1320分)〜翌5:00(300分 + 1440 = 1740分)
  let late_night_start = 1320u32; // 22:00
  let late_night_end = 1740u32;   // 翌5:00（1440 + 300）

  let normalized_out = if clock_out < clock_in {
    clock_out + 1440
  } else {
    clock_out
  };

  let mut late_minutes = 0u32;

  // 22:00以降の作業時間
  if normalized_out > late_night_start {
    let overlap_start = clock_in.max(late_night_start);
    let overlap_end = normalized_out.min(late_night_end);
    if overlap_end > overlap_start {
      late_minutes += overlap_end - overlap_start;
    }
  }

  late_minutes
}

// 36協定違反チェック：月次・年次残業時間が協定範囲内かを検証
// 法令チェック：労働基準法第36条（時間外・休日労働）
#[wasm_bindgen]
pub fn check_article36_compliance(
  monthly_overtime_minutes: u32,    // 当月の残業時間合計（分）
  yearly_overtime_minutes: u32,     // 当年の残業時間合計（分）
  special_provision_months: u32,    // 今年の特別条項適用月数
) -> JsValue {
  let mut warnings: Vec<String> = Vec::new();
  let mut severity: u8 = 0;

  // 月次：通常条項チェック（45時間上限）
  let monthly_exceeds_normal = monthly_overtime_minutes > ARTICLE_36_MONTHLY_LIMIT_MINUTES;
  if monthly_exceeds_normal {
    severity = severity.max(1);
    let hours = monthly_overtime_minutes / 60;
    let mins = monthly_overtime_minutes % 60;
    warnings.push(format!(
      "【36協定違反】当月の残業時間が{}時間{}分となり、通常条項の上限（45時間）を超過しています。",
      hours, mins
    ));
  }

  // 月次：特別条項チェック（100時間未満）
  let monthly_exceeds_special = monthly_overtime_minutes >= ARTICLE_36_SPECIAL_MONTHLY_LIMIT_MINUTES;
  if monthly_exceeds_special {
    severity = 2;
    warnings.push(
      "【重大違反】当月の残業時間が100時間に達しました。特別条項の絶対上限を超過しています。即時対応が必要です。".to_string()
    );
  }

  // 年次：通常条項チェック（360時間上限）
  let yearly_exceeds_normal = yearly_overtime_minutes > ARTICLE_36_YEARLY_LIMIT_MINUTES;
  if yearly_exceeds_normal {
    severity = severity.max(1);
    let hours = yearly_overtime_minutes / 60;
    warnings.push(format!(
      "【36協定違反】年間残業時間が{}時間となり、通常条項の上限（360時間）を超過しています。",
      hours
    ));
  }

  // 年次：特別条項チェック（720時間上限）
  let yearly_exceeds_special = yearly_overtime_minutes > ARTICLE_36_SPECIAL_YEARLY_LIMIT_MINUTES;
  if yearly_exceeds_special {
    severity = 2;
    warnings.push(
      "【重大違反】年間残業時間が特別条項の絶対上限（720時間）を超過しています。".to_string()
    );
  }

  // 特別条項適用月数チェック（年6ヶ月まで）
  let special_months_exceeded = special_provision_months > ARTICLE_36_SPECIAL_MAX_MONTHS;
  if special_months_exceeded {
    severity = 2;
    warnings.push(format!(
      "【36協定違反】特別条項の適用が{}ヶ月目となり、上限（年6ヶ月）を超過しています。",
      special_provision_months
    ));
  }

  let result = Article36CheckResult {
    monthly_exceeds_normal,
    monthly_exceeds_special,
    yearly_exceeds_normal,
    yearly_exceeds_special,
    special_months_exceeded,
    warnings,
    severity,
  };

  serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
}

// 年次有給休暇取得義務チェック
// 法令チェック：労働基準法第39条第7項（年5日取得義務：2019年4月施行）
#[wasm_bindgen]
pub fn check_annual_leave_compliance(
  taken_days: u32,         // 今年取得済み有給日数
  year_progress_ratio: f32, // 年度の進行割合（0.0〜1.0）
) -> JsValue {
  let remaining_mandatory = if taken_days >= MANDATORY_ANNUAL_LEAVE_DAYS {
    0
  } else {
    MANDATORY_ANNUAL_LEAVE_DAYS - taken_days
  };

  let is_compliant = taken_days >= MANDATORY_ANNUAL_LEAVE_DAYS;

  // 年度後半（7月以降）で未達成の場合は警告
  let message = if is_compliant {
    format!(
      "年次有給休暇の取得義務（5日）を達成しています（取得済み：{}日）。",
      taken_days
    )
  } else if year_progress_ratio > 0.75 {
    // 年度の75%経過（10月以降）は緊急警告
    format!(
      "【緊急】年次有給休暇の取得義務まで残り{}日です。年度内に取得しないと労働基準法違反となります。",
      remaining_mandatory
    )
  } else if year_progress_ratio > 0.5 {
    // 年度の50%経過（7月以降）は警告
    format!(
      "【警告】今年の有給休暇取得が{}日不足しています。計画的に取得してください（義務：年5日）。",
      remaining_mandatory
    )
  } else {
    format!(
      "今年の有給休暇取得は{}日です。年5日取得の義務があります（残り{}日必要）。",
      taken_days, remaining_mandatory
    )
  };

  let result = AnnualLeaveCheckResult {
    taken_days,
    mandatory_days: MANDATORY_ANNUAL_LEAVE_DAYS,
    remaining_mandatory,
    is_compliant,
    message,
  };

  serde_wasm_bindgen::to_value(&result).unwrap_or(JsValue::NULL)
}

// 月の残業時間合計を計算（複数の打刻記録から）
#[wasm_bindgen]
pub fn sum_monthly_overtime(overtime_minutes_array: &[u32]) -> u32 {
  overtime_minutes_array.iter().sum()
}

// 時間文字列（HH:MM）を0時からの分数に変換するユーティリティ
#[wasm_bindgen]
pub fn time_str_to_minutes(hour: u32, minute: u32) -> u32 {
  hour * 60 + minute
}

// 分数を時間文字列（HH:MM形式の分解値）に変換
#[wasm_bindgen]
pub fn minutes_to_time_parts(total_minutes: u32) -> JsValue {
  let hours = total_minutes / 60;
  let mins = total_minutes % 60;
  let result = js_sys::Array::new();
  result.push(&JsValue::from_f64(hours as f64));
  result.push(&JsValue::from_f64(mins as f64));
  result.into()
}

// WASM動作確認用ヘルスチェック関数
#[wasm_bindgen]
pub fn health_check() -> String {
  "勤怠管理システム WASM正常稼働中".to_string()
}
