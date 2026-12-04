-- 로그인 계정 기록에 이름·이메일이 쌓이지 않게 하는 트리거 (2026-12-04, 운영 적용 완료 — Dr. Ben 수동 실행).
--
-- 배경: 로그인 화면은 "앱은 실명·이메일을 보관하지 않습니다"라고 안내한다. 그런데
--   · 카카오는 로그인할 때마다 이메일 등을 넘겨주고, Supabase 가 그것을 auth.identities.identity_data 와
--     auth.users.raw_user_meta_data 에 다시 적는다(운영 실측 — 지워도 다음 로그인에 다시 채워졌다).
--   · 9월 재설계 때 만든 migrate_finalize_username.sql 은 실행하지 않아, 미전환 계정의 실제 이메일이 남아 있었다.
-- 2026-12-04 에 남은 것을 한 번 지우고(아래 "한 번 실행한 정리"), 다시 쌓이지 않게 이 트리거를 달았다.
--
-- 확인된 사실(Dr. Ben 계정으로 운영 시험): 가짜 이메일 + 이메일 없는 카카오 identity 로도 카카오 로그인,
-- 아이디/비밀번호 로그인, 관리자 권한이 모두 유지된다. 카카오는 identity 의 provider_id 로 계정을 찾는다.
--
-- auth.users.email 칸은 이 트리거가 다루지 않는다 — 앱이 다룬다:
--   · 아이디 가입: 처음부터 <아이디>@radsafety.invalid
--   · 카카오 가입: /auth/callback 이 로그인 직후 u_<id 앞 8자>@radsafety.invalid 로, 아이디를 정하면 <아이디>@…
-- (auth.users 에 INSERT 되는 순간 이메일을 바꾸는 방식은 Supabase 가입 흐름에 끼어들어 시험 없이 넣기 위험해 택하지 않았다.)
--
-- 시험 계정(@radsafety.kr)의 부가 정보도 같은 규칙으로 지워진다 — 이름·이메일 키가 없으면 달라지는 것이 없다.
--
-- ⚠️ Dr. Ben 수동 실행 전용(Supabase SQL Editor, RadSafety 프로젝트). CI/CD 는 실행하지 않는다.
-- 멱등 — 여러 번 실행해도 같다. DB 를 다시 만들 때 rebuild_all_tables.sql 뒤에 이 파일을 실행한다.
-- 되돌리기:
--   drop trigger if exists strip_personal_identities on auth.identities;
--   drop trigger if exists strip_personal_users on auth.users;

create or replace function public.strip_auth_personal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'identities' then
    if new.provider = 'kakao' then
      new.identity_data := new.identity_data - 'email' - 'name' - 'full_name' - 'nickname'
        - 'user_name' - 'preferred_username' - 'avatar_url' - 'picture';
    end if;
  else
    new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb)
      - 'email' - 'name' - 'full_name' - 'nickname'
      - 'user_name' - 'preferred_username' - 'avatar_url' - 'picture';
  end if;
  return new;
end $$;

drop trigger if exists strip_personal_identities on auth.identities;
create trigger strip_personal_identities before insert or update on auth.identities
  for each row execute function public.strip_auth_personal();

drop trigger if exists strip_personal_users on auth.users;
create trigger strip_personal_users before insert or update on auth.users
  for each row execute function public.strip_auth_personal();

-- ── 한 번 실행한 정리(2026-12-04, 기록용 — 다시 실행해도 대상 0건) ─────────────────────────────
-- 1) 실제 이메일이 남은 계정(시험 계정 제외) → u_<id 앞 8자>@radsafety.invalid, 부가 정보의 이름·이메일 키 제거
--    결과: 미전환 이메일 계정 5 + 카카오 계정 등 15(누적). email identity 의 identity_data.email 도 같은 값으로.
-- 2) 카카오 identity_data 의 이름·이메일 키 제거 — 9건.
-- 3) 확인 조회(개인정보 값 없이 건수만) — 0·0·0 이어야 한다:
-- select
--   (select count(*) from auth.users
--     where email not like '%@radsafety.invalid' and email not like '%@radsafety.kr') as "실제이메일_남음",
--   (select count(*) from auth.users
--     where raw_user_meta_data::text ~ '"(email|name|full_name|nickname|avatar_url|picture)"') as "부가정보에_개인정보",
--   (select count(*) from auth.identities
--     where provider = 'kakao'
--       and identity_data::text ~ '"(email|name|full_name|nickname|avatar_url|picture)"') as "카카오기록에_개인정보";
