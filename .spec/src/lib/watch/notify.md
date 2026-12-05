# 명세: src/lib/watch/notify.ts

## 역할 summary

감시 결과(`SourceRunResult[]`)를 **회원 알림(앱 내 + 웹푸시)** 과 **관리자 텔레그램** 으로 전달. 엔진과 분리해 dry-run 에서 통째로 건너뛸 수 있게 한다.

## Public API

| 이름                                      | 설명                                                                                                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `buildMemberNotification(source, result)` | 순수. 신규+수정 0건이면 `null`. 제목 `"<label> 신규 N건 · 수정 M건"`, 본문 = 최대 5줄 `[관리번호] 분류 · 제목` + `… 외 K건` + `경로: <guide>`. |
| `buildAdminSummary(results)`              | 순수. 알릴 것 없으면 `null`. 변화(신규·수정·삭제)·baseline·연속 실패 ≥ `FAILURE_ALERT_THRESHOLD`(3) 만 적는다.                                 |
| `notifyWatchResults(sources, results)`    | 위 둘을 실행. 회원 = `profiles.status='active'` 전원, `createBulkNotifications(type 'system_notice', link source.link, 60일)`. 텔레그램 1통.   |

## 사이드 이펙트

`notifications` insert(소스당 실행당 **1건**), 웹푸시(helper 가 담당), 텔레그램 `sendMessage`. 전달 실패는 로그만 — cron 응답을 실패로 바꾸지 않는다.

## 핵심 규칙

1. **묶음 알림** — 한 실행에 여러 건이 와도 소스당 1건. 알림함 폭주 방지.
2. **삭제는 회원에게 알리지 않는다** — 관리자 텔레그램에만("삭제 N").
3. **보고 모드 = env `WATCH_REPORT`**: 기본은 **`changes`** — 변화·baseline·3회 연속 실패만 보고하고 조용한 정상은 침묵한다(2026-12-05 Dr. Ben — 아침마다 오는 "변화 없음"이 다른 알림을 묻었다). 감시가 살아 있는지는 아침 점검의 자가진단 `watch-fresh`(마지막 실행 30시간 이내)가 대신 본다. 감시를 손본 뒤 며칠 지켜볼 때만 Vercel env `WATCH_REPORT=all` 로 매일 보고를 켠다. (2026-09-20~12-05 는 `all` 이 기본이었다.)
4. baseline 은 관리자에게만 "N건 저장" 1통 — 첫 배포가 제대로 붙었는지 확인용.
5. 수신 대상은 `active` 만(pending·suspended·banned 제외). 관리자도 active 면 받는다.
6. 링크는 소스의 `link` — RASIS 는 앱 내 `/kins`(직접 주소 없음), 원안위는 목록 페이지 URL. 알림함은 `window.location.href = link` 라 외부 URL 도 열린다. 건별 직접 주소는 본문 줄에.
7. **회원 필터** — `memberFilter`(관련 판정)를 통과한 건만 회원에게; 관리자 요약엔 전체 신규 + "관련 N".
8. **`notifyMembers:false` 소스(원안위·NSIC)** 는 감시 단계에서 회원 알림을 보내지 않는다 — K-1 게시(`reviewBulletin`) 시점에 사건 단위로 알린다(속보·확정본 중복 알림 방지). 관리자 텔레그램은 그대로.

## 관련

- `.spec/src/lib/notification-helper.md`, `.spec/src/lib/telegram.md` · 테스트 `tests/unit/lib/watch/notify.test.ts`
