-- 옛 가입 트리거 제거 (2026-12-06, 운영 적용 완료 — Dr. Ben 수동 실행).
--
-- 증상: 새로 가입하면 누구나 "Database error creating new user"(Supabase Auth 500).
--   2026-12-05 회원 신고로 발견. 마지막 가입 성공은 2026-09-18 이었다.
-- 원인: auth.users 에 새 행이 생기면 public.profiles 에 행을 미리 만들어 주던 트리거
--   on_auth_user_created → public.handle_new_user() 가 대시보드에만 있었다(이 저장소에 정의 없음).
--   2026-09-19 migrate_drop_legacy_profile_columns.sql 로 profiles 의 옛 칸을 지운 뒤부터 이 함수의
--   INSERT 가 실패했고, 그 실패가 auth.users INSERT 전체를 되돌렸다. 그 뒤 가입자가 없어 드러나지 않았다.
-- 조치: 트리거만 뗀다. 프로필 행은 앱이 직접 만든다(signUpWithUsername, auth-handler 의 upsert).
-- 확인: 서비스 키로 진단 계정 생성 → 프로필 upsert → 삭제가 모두 통과(2026-12-06).
--
-- ⚠️ Dr. Ben 수동 실행 전용(Supabase SQL Editor, RadSafety 프로젝트). 멱등.
-- DB 를 다시 만들 때 이 트리거를 되살리지 않는다.

drop trigger if exists on_auth_user_created on auth.users;

-- 함수 public.handle_new_user() 는 남겨 두었다(되돌리기용, 아무도 부르지 않는다).
-- auth.users 에 남은 사용자 트리거는 strip_personal_users 하나다 — 확인 조회:
-- select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal;
