# 명세: src/lib/login-method.ts

## 역할

이번 로그인에 쓴 수단(카카오 / 아이디)을 접근 토큰에서 읽는다. 마이페이지의 "○○ 로그인 중" 표시에만 쓴다.

## 왜 필요한가 (2026-12-04 실기기 확인)

`app_metadata.provider` 는 계정을 **처음 만든** 수단이다. 아이디(Supabase email)로 만든 뒤 카카오를 연결한 계정은 카카오로 들어와도 `email` 이라, 마이페이지가 "아이디 로그인 중"으로 잘못 표시했다.

## 규칙

- 접근 토큰(JWT) payload 의 `amr` 에서 timestamp 가 가장 늦은 항목의 `method`: `oauth` → `kakao`(이 앱의 OAuth 는 카카오뿐), `password` → `id`.
- 토큰이 없거나 못 읽거나 다른 방법이면 `null` — 부르는 쪽이 종전 기준(`provider`)으로 표시한다.
- **`provider` 값은 바꾸지 않는다.** 비밀번호 카드의 "카카오 전용 계정" 판정 등 다른 곳이 그 값을 쓴다.
