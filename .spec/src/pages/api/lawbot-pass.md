# 명세: src/pages/api/lawbot-pass.ts

## 역할 요약

GET /api/lawbot-pass. 첫 화면 「법령 챗봇」 카드의 목적지. 승인된 회원인지 서버에서 확인하고 입장권을 붙여 챗봇으로 돌려보낸다(2026-12-02, 접근 코드 대체).

## 동작

| 조건                                  | 응답                                                     |
| ------------------------------------- | -------------------------------------------------------- |
| 비로그인                              | 302 `/login`                                             |
| 회원 상태 조회 실패                   | 503 안내 화면                                            |
| `profiles.status` 가 `active` 가 아님 | 403 안내 화면("가입이 승인된 회원이 이용할 수 있습니다") |
| `LAWBOT_PASS_SECRET` 없음(16자 미만)  | 503 안내 화면 — 입장권을 만들지 않는다                   |
| 승인된 회원                           | 302 `LAWBOT_URL/enter?pass=<입장권>`                     |

## 규칙

1. 승인 여부는 서비스 키로 `profiles.status` 를 읽어 판정한다(클라이언트가 보낸 값은 믿지 않는다). `pending`·`suspended`·`banned` 는 모두 거부.
2. 응답은 `Cache-Control: no-store`, 성공 응답은 `Referrer-Policy: no-referrer`.
3. 비밀값·입장권을 로그에 남기지 않는다.
4. 하루 질문 횟수(5건)는 챗봇이 센다 — 앱은 횟수를 모른다.

## 테스트

`tests/unit/pages/api-lawbot-pass.test.ts` (정적 검증)
