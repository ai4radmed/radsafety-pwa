# 명세: src/pages/admin/members.astro

## 역할 요약

**회원 목록**(관리자, 읽기 전용). 2단계 2-2(2026-09-19)에서 옛 "회원명부 등록"(엑셀 업로드 → `allowed_members`)을 대체 — 앱은 명부·실명·이메일을 갖지 않는다. 경로 `/admin/members`·사이드바 항목은 유지하되 라벨을 "회원 목록"으로 바꿈.

## Props

없음.

## 사이드 이펙트

- `profiles` select(`… is_admin, can_publish, reject_count, created_at`, 가입일 내림차순), `hospitals_custom` select(기관 이름 해석).
- `actions.setPublishPermission` 호출(게시 권한 부여/회수). 그 외 쓰기 없음. 승인·거절·기관 등록 요청 처리는 `admin/member-approval.astro`(링크 제공).

## 핵심 규칙

1. **접근 제어**: `is_admin` 만. 비관리자는 alert 후 `/mypage`. `export const prerender = false`.
2. **컬럼**: 아이디(`@username`, 관리자면 `ADMIN` 배지) · 로그인(카카오/아이디) · 소속기관(정적 `HOSPITALS` + `hospitals_custom` 합집합에서 이름, 요청 중이면 `🆕 요청: <기관명>` 배지) · 소속학회 · 상태(`pending`/`active`/`suspended`/`banned` 한글) · 가입일. **실명·이메일 컬럼 없음**(DB에도 없음).
3. **필터**: 아이디 부분일치 검색 + 상태 select. 클라이언트 필터(전체 조회 후) — 수백 명 규모 전제.
4. 사용자 입력·DB 문자열은 `escapeHtml` 로 렌더.
5. **게시 권한 열(2-1, 2026-09-19)** `publishCell`: 관리자/`제출 차단(반려 N회)`/`직접 게시 가능`/`첫 제출 검토 대기` + 반려 누적 배지 + **부여/회수** 버튼(`actions.setPublishPermission`, `confirm()` 후, 알림 발송). 관리자 행에는 버튼 없음. **`banned`·`pending` 행에도 버튼 없음**(2026-09-20 — 로그인 못 하는 계정의 권한 조작은 무의미하고, 비슷한 이름의 거절 계정을 잘못 누른 실사례). 승인·거절은 `member-approval`에서.

## 이력

- 2026-09-19: 2-2 — 엑셀 명부 업로드 페이지 삭제, 회원 목록으로 교체.

## 관리자 열 (2026-09-20)

`상태` 와 `게시 권한` 사이에 `관리자` 열. 셀 = `ADMIN` 배지 또는 `—` + **지정/해제** 버튼(`actions.setAdminRole`, confirm 후). 표 colspan 은 8.

- **본인 행에는 버튼이 없다**(`r.id === currentUser.id`, `(본인)` 표기) — 서버도 자기 해제를 막지만, 실수로 누르는 경로 자체를 없앤다.
- `pending`·`banned` 이면서 관리자가 아닌 행에도 버튼 없음(부여 대상이 아님). 이미 관리자인 비활성 계정은 해제할 수 있다.
- 마지막 관리자 해제는 서버가 거부한다.

## 아이디 미설정 계정 접기 (2026-12-08)

- 기본 목록과 인원 수는 **아이디를 정한 회원만**. 아이디가 없는 계정(9월 재설계 이전 가입 후 재로그인하지 않은 카카오 회원, 시험 계정)은 표 맨 아래 「아이디 미설정 N명」 한 줄로 접고, 펼치기 버튼으로 본다.
- 아이디 검색 중에는 접힌 줄을 내지 않는다(아이디가 없어 검색 대상이 아니다). 상태 필터는 두 묶음 모두에 적용된다.
- **시험 계정(`profiles.is_test`, 2026-12-08)**: 개발자 점검용 계정(monthly-check·test-user·test-admin)은 목록·인원 수·접힌 줄 어디에도 넣지 않고, 맨 아래 「개발자 점검용 시험 계정 N개」 한 줄(보기 버튼)로만 남긴다. 그래서 접힌 「아이디 미설정」 줄은 카카오 옛 회원만이다. 이메일 인증번호 전용 옛 계정 5개는 2026-12-08 삭제.
- **권한 칸 보호**: `is_admin·status·can_publish·reject_count·is_test·username` 은 브라우저에서 못 바꾼다(DB 트리거 `protect_profile_columns`, `sql_query/migrate_protect_profile_columns.sql`). 이 화면의 권한 버튼은 전부 서버 액션을 부른다 — 브라우저에서 `profiles` 를 직접 update 하는 코드를 넣으면 조용히 무시된다.
