-- 勤怠管理システム 初期スキーマ
-- テーブル命名規則: TBL_ + 英大文字5文字（計9文字）
-- カラム命名規則: テーブル名後半5文字の先頭2文字 + 任意3文字（計5文字・全小文字）

-- ============================================================
-- 拡張機能
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- TBL_USERS: ユーザー情報テーブル
-- カラムプレフィックス: us
-- ============================================================
CREATE TABLE IF NOT EXISTS "TBL_USERS" (
  usxid UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  usmai VARCHAR(255) NOT NULL UNIQUE,       -- メールアドレス
  usnam VARCHAR(100) NOT NULL,              -- 氏名
  usrol VARCHAR(20) NOT NULL DEFAULT 'employee' CHECK (usrol IN ('employee', 'hr')),  -- ロール
  usdep VARCHAR(100),                       -- 部署
  uscrt TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- レコード作成日時
  usupd TIMESTAMPTZ NOT NULL DEFAULT NOW()  -- レコード更新日時
);

-- RLS有効化
ALTER TABLE "TBL_USERS" ENABLE ROW LEVEL SECURITY;

-- ユーザーは自分のレコードのみ参照可能
CREATE POLICY "users_select_own" ON "TBL_USERS"
  FOR SELECT USING (auth.uid() = usxid);

-- 人事ロールは全ユーザーを参照可能
CREATE POLICY "hr_select_all_users" ON "TBL_USERS"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM "TBL_USERS" u
      WHERE u.usxid = auth.uid() AND u.usrol = 'hr'
    )
  );

-- ユーザーは自分のレコードのみ更新可能
CREATE POLICY "users_update_own" ON "TBL_USERS"
  FOR UPDATE USING (auth.uid() = usxid);

-- ============================================================
-- TBL_ATEND: 勤怠記録テーブル
-- カラムプレフィックス: at
-- ============================================================
CREATE TABLE IF NOT EXISTS "TBL_ATEND" (
  atxid UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  atuid UUID NOT NULL REFERENCES "TBL_USERS"(usxid) ON DELETE CASCADE, -- ユーザーID
  atdat DATE NOT NULL,                      -- 勤務日
  atsin TIMESTAMPTZ,                        -- 出勤打刻時刻
  atout TIMESTAMPTZ,                        -- 退勤打刻時刻
  atbrk INTEGER NOT NULL DEFAULT 60,        -- 休憩時間（分）
  atwrk INTEGER GENERATED ALWAYS AS (      -- 実労働時間（分）：自動計算
    CASE
      WHEN atsin IS NOT NULL AND atout IS NOT NULL
      THEN GREATEST(0, EXTRACT(EPOCH FROM (atout - atsin))::INTEGER / 60 - atbrk)
      ELSE NULL
    END
  ) STORED,
  atovt INTEGER GENERATED ALWAYS AS (      -- 残業時間（分）：自動計算
    CASE
      WHEN atsin IS NOT NULL AND atout IS NOT NULL
      THEN GREATEST(0, EXTRACT(EPOCH FROM (atout - atsin))::INTEGER / 60 - atbrk - 480)
      ELSE NULL
    END
  ) STORED,
  atnot TEXT,                               -- AI診断メモ
  atflg BOOLEAN NOT NULL DEFAULT FALSE,     -- 法令違反フラグ
  atcrt TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- レコード作成日時
  UNIQUE(atuid, atdat)
);

-- RLS有効化
ALTER TABLE "TBL_ATEND" ENABLE ROW LEVEL SECURITY;

-- 社員は自分の勤怠のみ参照可能
CREATE POLICY "employee_select_own_attendance" ON "TBL_ATEND"
  FOR SELECT USING (auth.uid() = atuid);

-- 人事は全勤怠を参照可能
CREATE POLICY "hr_select_all_attendance" ON "TBL_ATEND"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM "TBL_USERS" u
      WHERE u.usxid = auth.uid() AND u.usrol = 'hr'
    )
  );

-- 社員は自分の勤怠のみ登録・更新可能
CREATE POLICY "employee_insert_own_attendance" ON "TBL_ATEND"
  FOR INSERT WITH CHECK (auth.uid() = atuid);

CREATE POLICY "employee_update_own_attendance" ON "TBL_ATEND"
  FOR UPDATE USING (auth.uid() = atuid);

-- ============================================================
-- TBL_LVREQ: 休暇申請テーブル
-- カラムプレフィックス: lv
-- ============================================================
CREATE TABLE IF NOT EXISTS "TBL_LVREQ" (
  lvxid UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  lvuid UUID NOT NULL REFERENCES "TBL_USERS"(usxid) ON DELETE CASCADE, -- 申請者ID
  lvfdt DATE NOT NULL,                      -- 休暇開始日
  lvtdt DATE NOT NULL,                      -- 休暇終了日
  lvtyp VARCHAR(20) NOT NULL CHECK (lvtyp IN ('annual', 'sick', 'special', 'compensatory')), -- 休暇種別
  lvday NUMERIC(4,1) NOT NULL,              -- 取得日数（半日考慮）
  lvsta VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (lvsta IN ('pending', 'approved', 'rejected')), -- 申請状況
  lvcmt TEXT,                               -- 申請コメント
  lvrsn TEXT,                               -- AI判定理由
  lvcrt TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- 申請日時
  lvapd UUID REFERENCES "TBL_USERS"(usxid),-- 承認者ID
  lvapt TIMESTAMPTZ,                        -- 承認日時
  CHECK (lvfdt <= lvtdt)
);

-- RLS有効化
ALTER TABLE "TBL_LVREQ" ENABLE ROW LEVEL SECURITY;

-- 社員は自分の申請のみ参照可能
CREATE POLICY "employee_select_own_leave" ON "TBL_LVREQ"
  FOR SELECT USING (auth.uid() = lvuid);

-- 人事は全申請を参照可能
CREATE POLICY "hr_select_all_leave" ON "TBL_LVREQ"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM "TBL_USERS" u
      WHERE u.usxid = auth.uid() AND u.usrol = 'hr'
    )
  );

-- 社員は自分の申請のみ登録可能
CREATE POLICY "employee_insert_own_leave" ON "TBL_LVREQ"
  FOR INSERT WITH CHECK (auth.uid() = lvuid);

-- 人事のみ承認ステータスを更新可能
CREATE POLICY "hr_update_leave_status" ON "TBL_LVREQ"
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM "TBL_USERS" u
      WHERE u.usxid = auth.uid() AND u.usrol = 'hr'
    )
  );

-- ============================================================
-- TBL_OVRTM: 月次残業集計テーブル
-- カラムプレフィックス: ov
-- ============================================================
CREATE TABLE IF NOT EXISTS "TBL_OVRTM" (
  ovxid UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ovuid UUID NOT NULL REFERENCES "TBL_USERS"(usxid) ON DELETE CASCADE, -- ユーザーID
  ovyea INTEGER NOT NULL,                   -- 集計年
  ovmon INTEGER NOT NULL CHECK (ovmon BETWEEN 1 AND 12), -- 集計月
  ovtot INTEGER NOT NULL DEFAULT 0,         -- 月間残業合計（分）
  ovspc BOOLEAN NOT NULL DEFAULT FALSE,     -- 特別条項適用フラグ
  ovcrt TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- レコード作成日時
  ovupd TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- レコード更新日時
  UNIQUE(ovuid, ovyea, ovmon)
);

-- RLS有効化
ALTER TABLE "TBL_OVRTM" ENABLE ROW LEVEL SECURITY;

-- 社員は自分の残業集計のみ参照可能
CREATE POLICY "employee_select_own_overtime" ON "TBL_OVRTM"
  FOR SELECT USING (auth.uid() = ovuid);

-- 人事は全残業集計を参照可能
CREATE POLICY "hr_select_all_overtime" ON "TBL_OVRTM"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM "TBL_USERS" u
      WHERE u.usxid = auth.uid() AND u.usrol = 'hr'
    )
  );

CREATE POLICY "employee_upsert_own_overtime" ON "TBL_OVRTM"
  FOR ALL USING (auth.uid() = ovuid);

-- ============================================================
-- Authトリガー：新規ユーザー登録時にTBL_USERSへ自動INSERT
-- ============================================================
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO "TBL_USERS" (usxid, usmai, usnam, usrol)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    COALESCE(NEW.raw_user_meta_data->>'role', 'employee')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 既存トリガーがあれば削除して再作成
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ============================================================
-- ビュー：月次残業サマリー（法令チェック用）
-- ============================================================
CREATE OR REPLACE VIEW v_monthly_overtime_summary AS
SELECT
  u.usxid,
  u.usnam,
  u.usdep,
  EXTRACT(YEAR FROM a.atdat)::INTEGER AS work_year,
  EXTRACT(MONTH FROM a.atdat)::INTEGER AS work_month,
  COALESCE(SUM(a.atovt), 0)::INTEGER AS total_overtime_minutes,
  COUNT(*)::INTEGER AS work_days,
  -- 36協定通常条項超過フラグ（45時間=2700分）
  COALESCE(SUM(a.atovt), 0) > 2700 AS exceeds_normal_36,
  -- 36協定特別条項超過フラグ（100時間未満=5999分）
  COALESCE(SUM(a.atovt), 0) >= 5999 AS exceeds_special_36
FROM "TBL_USERS" u
LEFT JOIN "TBL_ATEND" a ON u.usxid = a.atuid
WHERE a.atdat IS NOT NULL
GROUP BY u.usxid, u.usnam, u.usdep, work_year, work_month;

-- ============================================================
-- サンプルデータ（開発・テスト用）
-- ============================================================
-- ※ 本番環境では実行しないこと。Supabase AuthのUUIDと一致させる必要があります。

-- サンプルユーザー（Supabase Auth UIから事前作成が必要）
-- INSERT INTO "TBL_USERS" (usxid, usmai, usnam, usrol, usdep)
-- VALUES
--   ('00000000-0000-0000-0000-000000000001', 'employee@example.com', '田中 太郎', 'employee', '営業部'),
--   ('00000000-0000-0000-0000-000000000002', 'hr@example.com', '山田 花子', 'hr', '人事部');

-- サンプル勤怠データ（2026年3月）
-- INSERT INTO "TBL_ATEND" (atuid, atdat, atsin, atout, atbrk)
-- VALUES
--   ('00000000-0000-0000-0000-000000000001', '2026-03-02', '2026-03-02 09:00:00+09', '2026-03-02 18:30:00+09', 60),
--   ('00000000-0000-0000-0000-000000000001', '2026-03-03', '2026-03-03 08:45:00+09', '2026-03-03 21:00:00+09', 60),
--   ('00000000-0000-0000-0000-000000000001', '2026-03-04', '2026-03-04 09:00:00+09', '2026-03-04 19:00:00+09', 60);

-- サンプル休暇申請
-- INSERT INTO "TBL_LVREQ" (lvuid, lvfdt, lvtdt, lvtyp, lvday, lvsta, lvcmt)
-- VALUES
--   ('00000000-0000-0000-0000-000000000001', '2026-03-10', '2026-03-10', 'annual', 1.0, 'approved', '私用のため'),
--   ('00000000-0000-0000-0000-000000000001', '2026-03-17', '2026-03-18', 'annual', 2.0, 'pending', '家族旅行');
