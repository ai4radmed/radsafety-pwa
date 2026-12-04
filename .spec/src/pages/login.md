# 명세: src/pages/login.astro

## 역할 요약

로그인 페이지. 카카오 OAuth, 아이디/비밀번호(UsernamePasswordForm, Stage 1-A), PUBLIC_DEV_MODE 시 테스트 사용자/관리자 로그인 버튼. 이메일 6자리 OTP(EmailOtpForm)는 Stage C(2026-09-18, `documents/privacy_redesign_plan.md` 1단계 마이그레이션 C)로 제거됨 — 아이디/비밀번호가 유일한 비-OAuth 로그인 경로.

## Props

없음.

## 사이드 이펙트

- Supabase signInWithOAuth, signInWithPassword.
- `astro:actions`의 `signUpWithUsername`/`signInWithUsername` (UsernamePasswordForm 경유, `.spec/src/components/auth/UsernamePasswordForm.md` 참조).
- 세션 쿠키 설정.

## 핵심 규칙

1. publicPaths. 미인증 접근 가능.
2. 표시 순서: 카카오 → **아이디/비밀번호(UsernamePasswordForm)** → (PUBLIC_DEV_MODE) 개발자 로그인. 구분선(`.divider`)으로 섹션을 나눈다.
3. PUBLIC_DEV_MODE=true 시 [테스트 사용자 로그인], [테스트 관리자 로그인], [세션 초기화] 표시.
4. DEV_TEST_USER_EMAIL, DEV_TEST_USER_PASSWORD 등 env 사용.
5. **[iOS PWA 호환성 제약]**: 인증 진행 시 외부 브라우저(Safari 새 창)로의 화면 전환(Redirect)을 발생시켜서는 안 됩니다. 아이디/비밀번호 방식은 리다이렉트 없이 폼 제출 → `signInWithPassword`로 PWA 내부에서 세션이 완결돼 이 원칙을 만족한다(과거 이메일 OTP가 하던 역할을 이제 이 경로가 담당).

## 회원 전용 메뉴 안내 (2026-09-19)

- `auth-handler.ts`가 회원 전용 경로에서 튕길 때 `/login?from=<경로>`로 보낸다. 페이지의 별도 `<script>`가 `from` 쿼리가 있으면 `#memberOnlyHint`("이 메뉴는 회원 전용입니다…")를 보인다. 그 외 로그인 흐름 변경 없음.

## 카카오 동의 항목 최소화 · 처리방침 링크 (2026-09-20)

- `signInWithOAuth` `queryParams.scope = 'account_email'` — 닉네임(`profile_nickname`)은 더 이상 요청하지 않는다. 이메일은 Supabase 계정 생성에 필요해 남기되 첫 접속 게이트가 즉시 파생 주소로 교체(앱 미보관). `documents/external_services_guide.md` §4-3.
- 아이디 폼 아래 `.privacy-link`: "가입·로그인하면 개인정보처리방침에 동의…" + `/privacy` 링크.

## 예전 이메일 인증번호 회원 안내 (2026-12-04)

- `#rejoinNotice` — 개인정보처리방침 문구 아래 한 문단. "예전에 이메일 인증번호로 로그인하시던 분은 「아이디 만들기」로 다시 가입해 주십시오 … 카카오로 가입하신 분은 카카오로 그대로 로그인".
- 계기: 이메일 인증번호 로그인은 2026-09 에 없앴고(1단계 C), 비밀번호를 정한 적 없는 이메일 전용 계정은 로그인할 수 없다(재가입 — `documents/privacy_redesign_plan.md` "미전환 사용자 처리"). 그런데 화면에 그 설명이 없어, 돌아온 회원이 왜 안 되는지 알 수 없었다. 로그인이 막힌 회원에게는 앱 안의 공지(알림함)가 닿지 않으므로 이 화면이 유일한 안내 자리다.
