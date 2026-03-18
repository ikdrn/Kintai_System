// OpenRouter APIクライアント
// gpt-4oとclaude-3.5-sonnetを切り替え可能な統一インターフェース

type OpenRouterMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type OpenRouterResponse = {
  choices: Array<{
    message: {
      content: string
    }
  }>
  usage?: {
    prompt_tokens: number
    completion_tokens: number
    total_tokens: number
  }
}

// OpenRouter API呼び出し共通関数
// エラー処理：すべてtry-catchでユーザー向け日本語メッセージを返す
export async function callOpenRouter(
  messages: OpenRouterMessage[],
  options?: {
    model?: string
    maxTokens?: number
    temperature?: number
  }
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    throw new Error('OpenRouter APIキーが設定されていません。環境変数を確認してください。')
  }

  // モデルは環境変数で切り替え（デフォルト: claude-3.5-sonnet）
  const model = options?.model
    ?? process.env.OPENROUTER_MODEL
    ?? 'anthropic/claude-3.5-sonnet'

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.NEXT_PUBLIC_OPENROUTER_SITE_URL ?? 'http://localhost:3000',
        'X-Title': process.env.NEXT_PUBLIC_OPENROUTER_SITE_NAME ?? '勤怠管理システム',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: options?.maxTokens ?? 1024,
        temperature: options?.temperature ?? 0.3,
      }),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(
        `OpenRouter APIエラー (${response.status}): ${JSON.stringify(errorData)}`
      )
    }

    const data: OpenRouterResponse = await response.json()
    const content = data.choices[0]?.message?.content

    if (!content) {
      throw new Error('AIからの応答が空でした。しばらく待ってから再試行してください。')
    }

    return content
  } catch (error) {
    if (error instanceof Error) {
      throw error
    }
    throw new Error('AI診断中に予期しないエラーが発生しました。')
  }
}

// 打刻内容の法令違反リアルタイム診断
// 法令チェック：労働基準法第32条・第36条・第37条
export async function diagnosePunchRecord(params: {
  clockIn: string
  clockOut: string
  breakMinutes: number
  monthlyOvertimeMinutes: number
  yearlyOvertimeMinutes: number
  date: string
}): Promise<string> {
  const workMinutes = calculateWorkMinutes(params)
  const overtimeMinutes = Math.max(0, workMinutes - 480)

  const systemPrompt = `あなたは日本の労働基準法・36協定の専門家AIです。
勤怠データを分析し、法令違反の可能性を日本語で簡潔に診断してください。
回答は必ず以下のJSON形式で返してください：
{
  "diagnosis": "診断結果（1〜2文）",
  "risk_level": "low|medium|high",
  "recommendation": "推奨アクション（1文）",
  "law_references": ["関連法令1", "関連法令2"]
}`

  const userMessage = `以下の勤怠データを診断してください：
- 打刻日: ${params.date}
- 出勤: ${params.clockIn}
- 退勤: ${params.clockOut}
- 休憩: ${params.breakMinutes}分
- 本日の実労働時間: ${Math.floor(workMinutes / 60)}時間${workMinutes % 60}分
- 本日の残業時間: ${Math.floor(overtimeMinutes / 60)}時間${overtimeMinutes % 60}分
- 当月累計残業: ${Math.floor(params.monthlyOvertimeMinutes / 60)}時間${params.monthlyOvertimeMinutes % 60}分
- 年間累計残業: ${Math.floor(params.yearlyOvertimeMinutes / 60)}時間${params.yearlyOvertimeMinutes % 60}分`

  const result = await callOpenRouter([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ], { maxTokens: 512, temperature: 0.2 })

  return result
}

// 休暇申請の適法性チェック
// 法令チェック：労働基準法第39条（年次有給休暇）
export async function checkLeaveApplication(params: {
  leaveType: string
  fromDate: string
  toDate: string
  days: number
  annualLeaveTaken: number
  annualLeaveBalance: number
}): Promise<string> {
  const systemPrompt = `あなたは日本の労働基準法・有給休暇に精通した法務AIです。
休暇申請を分析し、取得可能日数・法令適合性を日本語で診断してください。
回答は必ず以下のJSON形式で返してください：
{
  "is_applicable": true|false,
  "remaining_days": 残有給日数,
  "compliance": "法令適合性の説明（1〜2文）",
  "recommendation": "推奨事項（1文）"
}`

  const leaveTypeLabels: Record<string, string> = {
    annual: '年次有給休暇',
    sick: '病気休暇',
    special: '特別休暇',
    compensatory: '代替休暇',
  }

  const userMessage = `以下の休暇申請を診断してください：
- 休暇種別: ${leaveTypeLabels[params.leaveType] ?? params.leaveType}
- 開始日: ${params.fromDate}
- 終了日: ${params.toDate}
- 申請日数: ${params.days}日
- 今年の有給取得済み: ${params.annualLeaveTaken}日
- 有給残日数: ${params.annualLeaveBalance}日
- 年5日取得義務の充足状況: ${params.annualLeaveTaken >= 5 ? '達成済み' : `未達成（あと${5 - params.annualLeaveTaken}日必要）`}`

  return callOpenRouter([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ], { maxTokens: 512, temperature: 0.2 })
}

// 人事向け承認推奨AI診断
export async function suggestLeaveApproval(params: {
  applicantName: string
  leaveType: string
  days: number
  fromDate: string
  toDate: string
  comment: string
  annualLeaveTaken: number
  monthlyOvertimeMinutes: number
}): Promise<string> {
  const systemPrompt = `あなたは日本の労働基準法・人事管理の専門家AIです。
休暇申請を分析し、承認推奨か否認推奨かを判定してください。
回答は必ず以下のJSON形式で返してください：
{
  "suggestion": "approve|reject",
  "confidence": 0.0〜1.0,
  "reason": "判定理由（1〜2文）",
  "law_notes": "関連する法令上の注意点（1文）"
}`

  const leaveTypeLabels: Record<string, string> = {
    annual: '年次有給休暇',
    sick: '病気休暇',
    special: '特別休暇',
    compensatory: '代替休暇',
  }

  const userMessage = `以下の休暇申請を審査してください：
- 申請者: ${params.applicantName}
- 休暇種別: ${leaveTypeLabels[params.leaveType] ?? params.leaveType}
- 申請日数: ${params.days}日（${params.fromDate} ～ ${params.toDate}）
- 申請理由: ${params.comment || '（記載なし）'}
- 今年の有給取得済み: ${params.annualLeaveTaken}日
- 当月の残業時間: ${Math.floor(params.monthlyOvertimeMinutes / 60)}時間${params.monthlyOvertimeMinutes % 60}分`

  return callOpenRouter([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ], { maxTokens: 512, temperature: 0.2 })
}

// ユーティリティ：実労働時間計算（OpenRouter呼び出し前の事前計算）
function calculateWorkMinutes(params: {
  clockIn: string
  clockOut: string
  breakMinutes: number
}): number {
  try {
    const inTime = new Date(`2000-01-01T${params.clockIn}:00`)
    const outTime = new Date(`2000-01-01T${params.clockOut}:00`)
    let totalMinutes = (outTime.getTime() - inTime.getTime()) / 60000
    if (totalMinutes < 0) totalMinutes += 1440 // 日をまたぐケース
    return Math.max(0, totalMinutes - params.breakMinutes)
  } catch {
    return 0
  }
}
