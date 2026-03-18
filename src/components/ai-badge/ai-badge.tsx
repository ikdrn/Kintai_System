'use client'

// AI診断結果表示コンポーネント
// OpenRouter APIの診断結果をユーザーフレンドリーに表示

import type { AiDiagnosisResult, AiLeaveCheckResult, AiApprovalSuggestion } from '@/types'
import styles from './ai-badge.module.css'

type AiBadgeProps =
  | { type: 'diagnosis'; data: AiDiagnosisResult | null; isLoading: boolean; error?: string }
  | { type: 'leave'; data: AiLeaveCheckResult | null; isLoading: boolean; error?: string }
  | { type: 'approval'; data: AiApprovalSuggestion | null; isLoading: boolean; error?: string }

export default function AiBadge(props: AiBadgeProps) {
  const { isLoading, error } = props

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.headerLabel}>AI 法令診断</span>
        {/* リスクレベルバッジ（診断結果がある場合） */}
        {props.type === 'diagnosis' && props.data && (
          <span className={`${styles.badge} ${
            props.data.risk_level === 'high'
              ? styles.badgeHigh
              : props.data.risk_level === 'medium'
              ? styles.badgeMedium
              : styles.badgeLow
          }`}>
            {props.data.risk_level === 'high' ? '要注意'
              : props.data.risk_level === 'medium' ? '軽微なリスク'
              : '問題なし'}
          </span>
        )}
        {props.type === 'approval' && props.data && (
          <span className={`${styles.badge} ${
            props.data.suggestion === 'approve' ? styles.badgeLow : styles.badgeHigh
          }`}>
            {props.data.suggestion === 'approve' ? '承認推奨' : '否認推奨'}
          </span>
        )}
      </div>

      {isLoading && (
        <div className={styles.loading}>
          <span className="spinner" aria-hidden="true" />
          AI診断中...
        </div>
      )}

      {error && !isLoading && (
        <div className={styles.error}>
          AI診断を取得できませんでした: {error}
        </div>
      )}

      {!isLoading && !error && props.type === 'diagnosis' && props.data && (
        <div className={styles.content}>
          <p className={styles.diagnosis}>{props.data.diagnosis}</p>
          <p className={styles.recommendation}>{props.data.recommendation}</p>
          {props.data.law_references.length > 0 && (
            <div className={styles.lawRefs}>
              {props.data.law_references.map((ref, i) => (
                <span key={i} className={styles.lawRef}>{ref}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {!isLoading && !error && props.type === 'leave' && props.data && (
        <div className={styles.content}>
          <p className={styles.diagnosis}>{props.data.compliance}</p>
          <p className={styles.recommendation}>{props.data.recommendation}</p>
          <p style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)', marginTop: '8px' }}>
            残有給日数: {props.data.remaining_days}日
          </p>
        </div>
      )}

      {!isLoading && !error && props.type === 'approval' && props.data && (
        <div className={styles.content}>
          <p className={styles.diagnosis}>{props.data.reason}</p>
          <p className={styles.recommendation}>{props.data.law_notes}</p>
          <p style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)', marginTop: '8px' }}>
            判定信頼度: {Math.round(props.data.confidence * 100)}%
          </p>
        </div>
      )}
    </div>
  )
}
