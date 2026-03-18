'use client'

// 法令違反アラートモーダル
// 年5日有給未取得・36協定超過などを視覚的に通知

import { useEffect } from 'react'
import type { LaborLawAlert } from '@/types'
import styles from './alert-modal.module.css'

type AlertModalProps = {
  alerts: LaborLawAlert[]
  onClose: () => void
}

export default function AlertModal({ alerts, onClose }: AlertModalProps) {
  // Escキーで閉じる
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    // モーダル表示中はスクロール禁止
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  // 最も深刻なアラートの重要度を取得
  const maxSeverity = alerts.reduce<'info' | 'warning' | 'critical'>(
    (max, alert) => {
      if (alert.severity === 'critical') return 'critical'
      if (alert.severity === 'warning' && max !== 'critical') return 'warning'
      return max
    },
    'info'
  )

  const headerClass = {
    critical: styles.headerCritical,
    warning: styles.headerWarning,
    info: styles.headerInfo,
  }[maxSeverity]

  const headerIcon = {
    critical: '🚨',
    warning: '⚠️',
    info: 'ℹ️',
  }[maxSeverity]

  const headerTitle = maxSeverity === 'critical'
    ? '労働基準法違反の可能性があります'
    : maxSeverity === 'warning'
    ? '法令遵守状況の確認が必要です'
    : '勤怠に関するお知らせ'

  const headerSubtitle = `${alerts.length}件のアラートがあります`

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={styles.modal}>
        {/* ヘッダー：重要度で色が変わる */}
        <div className={`${styles.header} ${headerClass}`}>
          <span className={styles.headerIcon} aria-hidden="true">{headerIcon}</span>
          <div className={styles.headerContent}>
            <div id="alert-modal-title" className={styles.headerTitle}>
              {headerTitle}
            </div>
            <div className={styles.headerSubtitle}>{headerSubtitle}</div>
          </div>
        </div>

        {/* アラート一覧 */}
        <div className={styles.body}>
          <ul className={styles.alertList}>
            {alerts.map((alert, index) => (
              <li
                key={index}
                className={`${styles.alertItem} ${
                  alert.severity === 'critical'
                    ? styles.alertItemCritical
                    : styles.alertItemWarning
                }`}
              >
                {alert.message}
              </li>
            ))}
          </ul>

          {/* 法令注記 */}
          <p className={styles.lawNote}>
            ※ このアラートは労働基準法・36協定に基づき自動判定されています。
            詳細は人事部門または法務担当者にご確認ください。
          </p>
        </div>

        {/* フッター */}
        <div className={styles.footer}>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
          >
            確認しました
          </button>
        </div>
      </div>
    </div>
  )
}
