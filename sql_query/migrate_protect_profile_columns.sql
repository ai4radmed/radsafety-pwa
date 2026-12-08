-- 회원이 자기 권한 칸을 스스로 바꾸지 못하게 막는다 + 시험 계정 표시 칸(is_test). (2026-12-08)
--
-- 발견(운영 실측 2026-12-08): RLS 정책 "Users can update their own profile" 은 행만 가리고 칸은 가리지 않는다.
--   그래서 로그인한 사람은 누구나(승인 대기 중이어도) 브라우저에서 Supabase 를 직접 불러
--   자기 profiles 행의 is_admin·status·can_publish·reject_count 를 바꿀 수 있었다 — 일회용 진단 계정으로
--   is_admin=true, status='active' 가 실제로 들어가는 것을 확인했다(계정은 즉시 삭제).
--   앱 화면에는 그런 경로가 없지만 API 는 열려 있었다.
-- 조치: BEFORE INSERT/UPDATE 트리거가 브라우저에서 온 요청(auth.uid() 가 있음)의 권한 칸을 되돌린다.
--   관리자도 예외가 아니다 — 권한 변경은 전부 서버 액션(서비스 롤, auth.uid() 가 NULL)이 한다
--   (setAdminRole·approveMember·rejectMember·setPublishPermission·reviewSubmission·claimUsername).
--   SQL Editor(Dr. Ben)도 auth.uid() 가 NULL 이라 영향이 없다.
-- 회원이 스스로 바꿀 수 있는 칸: society·hospital_id·hospital_request·provider (그대로 둔다).
--
-- is_test: 개발자 점검용 계정(monthly-check, test-user, test-admin, 아침 점검의 zzhealth…)에 표시한다.
--   회원 목록·인원 수에서 빼기 위한 것 — 관리자가 판단할 필요가 없는 줄이다.
--
-- ⚠️ Dr. Ben 수동 실행 전용(Supabase SQL Editor, RadSafety 프로젝트). 멱등. 코드 배포 **전에** 실행한다
--   (새 코드는 is_test 칸을 읽는다).
-- 되돌리기: drop trigger if exists protect_profile_columns on public.profiles;

alter table public.profiles add column if not exists is_test boolean not null default false;

create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- 서버(서비스 롤)·SQL Editor 는 auth.uid() 가 NULL — 손대지 않는다.
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_admin := false;
    new.can_publish := false;
    new.reject_count := 0;
    new.status := 'pending';
    new.is_test := false;
    new.username := null;
  else
    new.id := old.id;
    new.is_admin := old.is_admin;
    new.can_publish := old.can_publish;
    new.reject_count := old.reject_count;
    new.status := old.status;
    new.is_test := old.is_test;
    new.username := old.username;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

drop trigger if exists protect_profile_columns on public.profiles;
create trigger protect_profile_columns before insert or update on public.profiles
  for each row execute function public.protect_profile_columns();

-- 시험 계정 표시 — 아이디 monthly-check, 그리고 로그인 주소가 @radsafety.kr 인 계정(test-user, test-admin).
update public.profiles p set is_test = true
where p.username = 'monthly-check'
   or exists (select 1 from auth.users u where u.id = p.id and u.email like '%@radsafety.kr');

-- 확인(건수만): 시험 계정 3, 관리자 수는 실제 관리자 + test-admin.
select
  (select count(*) from public.profiles where is_test) as "시험계정",
  (select count(*) from public.profiles where is_admin) as "관리자",
  (select count(*) from public.profiles where is_admin and not is_test) as "실제관리자";
