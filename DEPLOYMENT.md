# 勤怠管理システム デプロイ手順

## 1. プロジェクト構成

```
kintai-system/
├── rust-wasm/           # Rust WASMコアロジック
│   ├── Cargo.toml
│   └── src/lib.rs       # 勤怠計算・法令チェック
├── src/
│   ├── app/             # Next.js App Router
│   │   ├── page.tsx     # ダッシュボード (/)
│   │   ├── login/       # ログイン (/login)
│   │   ├── attendance/  # 勤怠入力 (/attendance)
│   │   └── vacation/
│   │       ├── apply/   # 休暇申請 (/vacation/apply)
│   │       └── approve/ # 休暇承認 (/vacation/approve)
│   ├── components/      # 共通コンポーネント
│   ├── context/         # React Context
│   ├── lib/             # Supabase・OpenRouter・WASMクライアント
│   └── types/           # TypeScript型定義
├── supabase/
│   └── migrations/      # DBマイグレーション
└── public/
    └── wasm-pkg/        # WASMビルド成果物（要ビルド）
```

---

## 2. Supabaseセットアップ

### 2-1. プロジェクト作成
1. [Supabase](https://supabase.com) でプロジェクトを新規作成
2. Project URL と Anon Key を控える

### 2-2. DBマイグレーション実行
Supabase SQL Editorを開き、以下のファイルを順番に実行：
```
supabase/migrations/001_initial_schema.sql
```

### 2-3. テーブル確認
以下のテーブルが作成されていることを確認：
- `TBL_USERS`  - ユーザー情報
- `TBL_ATEND`  - 勤怠記録
- `TBL_LVREQ`  - 休暇申請
- `TBL_OVRTM`  - 月次残業集計

### 2-4. テストユーザー作成
Supabase Dashboard > Authentication > Users から以下を作成：

**社員アカウント:**
- Email: employee@example.com
- Password: （任意）
- User Metadata:
  ```json
  { "full_name": "田中 太郎", "role": "employee" }
  ```

**人事アカウント:**
- Email: hr@example.com
- Password: （任意）
- User Metadata:
  ```json
  { "full_name": "山田 花子", "role": "hr" }
  ```

### 2-5. RLS確認
各テーブルの RLS Policy が正しく設定されているか確認してください。

---

## 3. OpenRouter APIキー取得

1. [OpenRouter](https://openrouter.ai) にサインアップ
2. API Keys ページでキーを生成
3. 使用モデルを選択：
   - `anthropic/claude-3.5-sonnet`（推奨・高精度）
   - `openai/gpt-4o`（代替）

---

## 4. Rust WASM ビルド

### 4-1. 前提ツールのインストール
```bash
# Rustインストール（未インストールの場合）
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# WASMターゲット追加
rustup target add wasm32-unknown-unknown

# wasm-packインストール
curl https://rustwasm.github.io/wasm-pack/installer/init.sh -sSf | sh
```

### 4-2. WASMビルド
```bash
cd rust-wasm
wasm-pack build --target web --out-dir ../public/wasm-pkg
```

ビルド成功後、`public/wasm-pkg/` に以下が生成される：
- `kintai_wasm_bg.wasm` - WASMバイナリ
- `kintai_wasm.js` - JavaScriptバインディング

> **注意:** WASMが未ビルドの場合、TypeScriptフォールバック実装が自動使用されます。
> すべての法令チェック機能は引き続き正常動作します。

---

## 5. ローカル開発

```bash
# 依存関係インストール
npm install

# 環境変数設定
cp .env.local.example .env.local
# .env.local を編集して実際の値を設定

# 開発サーバー起動
npm run dev
```

アクセス: http://localhost:3000

---

## 6. Vercelデプロイ

### 6-1. Vercel CLI インストール
```bash
npm install -g vercel
```

### 6-2. プロジェクト初期化
```bash
vercel login
vercel link
```

### 6-3. 環境変数を Vercel に設定
```bash
# Supabase設定
vercel env add NEXT_PUBLIC_SUPABASE_URL
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY
vercel env add SUPABASE_SERVICE_ROLE_KEY

# OpenRouter設定
vercel env add OPENROUTER_API_KEY
vercel env add OPENROUTER_MODEL  # 値: anthropic/claude-3.5-sonnet
vercel env add NEXT_PUBLIC_OPENROUTER_SITE_URL  # 値: https://your-domain.vercel.app
vercel env add NEXT_PUBLIC_OPENROUTER_SITE_NAME  # 値: 勤怠管理システム
```

または Vercel Dashboard > Settings > Environment Variables から GUI設定も可能。

### 6-4. デプロイ実行
```bash
# WASMを先にビルド（任意・未ビルドでもTS fallbackが動作）
npm run wasm:build

# Vercelにデプロイ
vercel --prod
```

---

## 7. Vercelデプロイ完了後の動作確認手順

### Step 1: ログイン確認
1. `https://your-domain.vercel.app/login` にアクセス
2. 社員アカウントでログイン
3. ダッシュボードに遷移することを確認

### Step 2: ダッシュボード確認
1. 今日の出勤ボタンが表示されることを確認
2. 「出勤」ボタンをクリックして打刻
3. 出勤時刻が更新されることを確認
4. 法令アラートモーダルが表示される場合は「確認しました」で閉じる

### Step 3: 勤怠入力確認
1. `/attendance` に遷移
2. 退勤時刻を入力
3. AI診断が自動実行されることを確認（右パネルに結果表示）
4. 「勤怠を保存」をクリック
5. 保存成功メッセージを確認

### Step 4: 休暇申請確認
1. `/vacation/apply` に遷移
2. 年次有給休暇を選択
3. 開始日・終了日を入力
4. AI法令チェックが自動実行されることを確認
5. 「休暇申請を送信」をクリック

### Step 5: 人事機能確認（人事アカウント）
1. 人事アカウントでログイン
2. ナビに「休暇承認」が表示されることを確認
3. `/vacation/approve` で申請一覧を確認
4. 「AI承認推奨を取得」をクリック
5. 承認・否認ボタンをクリックして動作確認

### Step 6: アクセス制御確認
1. 社員アカウントで `/vacation/approve` に直接アクセス
2. ダッシュボードにリダイレクトされることを確認（middleware動作）

### Step 7: レスポンシブ確認
1. スマートフォンサイズ（375px）でアクセス
2. 全画面が正しくレイアウトされることを確認

---

## 8. トラブルシューティング

### WASM が読み込まれない
- TypeScriptフォールバックが自動使用されます
- 法令チェック機能は正常動作します
- WASMをビルドして `public/wasm-pkg/` に配置してください

### AI診断が動作しない
- `OPENROUTER_API_KEY` が正しく設定されているか確認
- OpenRouterのクレジット残高を確認
- ログをVercel Dashboard > Functions で確認

### RLS エラー
- Supabase でRLSポリシーが正しく設定されているか確認
- `auth.uid()` がユーザーIDと一致しているか確認

### 認証が機能しない
- `NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_ANON_KEY` を確認
- Supabase Dashboard > Authentication > URL Configuration で
  Site URL を Vercelのドメインに設定

---

## 9. 法令遵守に関する注意事項

本システムは以下の法令に基づきチェックを実施します：
- **労働基準法第32条** - 法定労働時間（1日8時間・週40時間）
- **労働基準法第34条** - 休憩時間（6h超→45分、8h超→60分）
- **労働基準法第36条** - 36協定（月45h/年360h・特別条項月100h/年720h）
- **労働基準法第37条** - 時間外割増・深夜割増賃金
- **労働基準法第39条** - 年次有給休暇（年5日取得義務）

> **免責事項:** 本システムのAI診断は参考情報です。
> 法的判断は必ず資格を持つ社会保険労務士・弁護士にご確認ください。
