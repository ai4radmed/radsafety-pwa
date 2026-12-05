-- 사용성 집계에 "누구의 접속인가" 구분을 넣는다 (2026-12-05).
--   member = 로그인한 회원 · guest = 비회원(비로그인) · admin = 관리자가 로그인했던 기기
-- 관리자 화면이 세 가지를 따로 보여 주기 위한 것. 개인 식별 정보는 늘지 않는다(값 3종뿐).
--
-- ⚠️ 코드 배포 **전에** 실행한다. 순서가 바뀌어도 기록은 이어지지만(구분 없이), 집계 갱신은 실패한다.
-- 실행 위치: Supabase 프로젝트 RadSafety(회원 앱). 여러 번 실행해도 안전하다.

BEGIN;

ALTER TABLE public.usage_events     ADD COLUMN IF NOT EXISTS who text;
ALTER TABLE public.usage_daily      ADD COLUMN IF NOT EXISTS who text NOT NULL DEFAULT 'member';
ALTER TABLE public.usage_page_daily ADD COLUMN IF NOT EXISTS who text NOT NULL DEFAULT 'member';

ALTER TABLE public.usage_daily      DROP CONSTRAINT IF EXISTS usage_daily_pkey;
ALTER TABLE public.usage_daily      ADD PRIMARY KEY (day, event, who);
ALTER TABLE public.usage_page_daily DROP CONSTRAINT IF EXISTS usage_page_daily_pkey;
ALTER TABLE public.usage_page_daily ADD PRIMARY KEY (day, page, event, who);

COMMENT ON COLUMN public.usage_events.who IS 'member | guest | admin(관리자 기기). 이 칸이 생기기 전의 행은 NULL';

COMMIT;
