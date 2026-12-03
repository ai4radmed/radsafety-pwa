# 명세: src/lib/watch/sources/laws.ts

## 역할 요약

**법령 소식** 어댑터 2종. 자료는 법령 챗봇 쪽(radsafety-laws 일일 수집 → radsafety-lawbot)이 만들고, 여기서는 목록을 읽어 새로 생긴 것을 회원에게 알린다. 법제처가 공포·공고한 사실이라 **사람 검토 없이 자동 알림**(2026-12-02 Dr. Ben 결정 — 원안위 속보와 달리 판단할 것이 없고, 검토 대기로 늦는 손해가 더 크다).

## Public API

| 이름                               | 설명                                                                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `LAWS_UPCOMING_URL`                | `https://radsafety-lawbot.vercel.app/api/upcoming.json` — 챗봇 「개정 예정」 화면과 같은 함수의 출력(접근 코드 불필요) |
| `normalizeUpcoming(payload)`       | 순수. `items[]` → `WatchItem[]`. `items` 가 배열이 아니면 throw.                                                       |
| `lawsUpcomingSource: WatchSource`  | `id 'laws-upcoming'`, window 모드, 회원 필터 `cls !== 'other'`                                                         |
| `LAWS_PRENOTICE_URL`               | radsafety-laws 공개 저장소의 `data/prenotice.json`(raw)                                                                |
| `normalizePrenotice(payload)`      | 순수. `items[]` → `WatchItem[]`. `items` 가 배열이 아니면 throw.                                                       |
| `lawsPrenoticeSource: WatchSource` | `id 'laws-prenotice'`, window 모드, 회원 필터 `topic === 'ri-medical'`                                                 |

## 매핑

| 소스           | externalId         | title                                 | category                      | fingerprint                   | detail            |
| -------------- | ------------------ | ------------------------------------- | ----------------------------- | ----------------------------- | ----------------- |
| laws-upcoming  | `법령\|조\|시행일` | `<조문 제목> — <시행일> 시행`         | `개정` 등(분류 전이면 덧붙임) | sha256(id, kind, hash)        | `{ cls, note? }`  |
| laws-prenotice | `ogLmPp-<seq>` 등  | `<안 제목> — 의견 제출 <마감일> 까지` | `입법예고 · 확정 아님` 등     | sha256(id, title, start, end) | `{ topic, url? }` |

## 핵심 규칙

1. **window 모드** — 목록에서 빠지는 것은 삭제가 아니라 "시행됨"·"수집 기간(400일) 지남"이다. 누락·삭제 판정을 하지 않는다.
2. **지문에 넣지 않는 것** — 개정 예정의 주제 분류·설명(사람이 나중에 붙임), 예고의 진행 단계·기간 종료 여부(날마다 바뀜). 넣으면 내용 변화 없이 "수정" 알림이 나간다. 개정 예정의 `hash`(바뀌는 문장 지문)는 넣는다 — 시행 전에 다시 개정되면 알려야 한다.
3. **회원 필터** — 개정 예정은 `other`(원자로·핵연료 등)만 빼고 `new`(분류 전)는 알린다(새 개정이 분류를 기다리느라 숨지 않게). 예고는 수집기가 `ri-medical` 로 분류한 것만.
4. 최초 실행은 엔진 규칙대로 baseline(회원 알림 없음). 이후 새로 생긴 것만 소스당 하루 한 통으로 묶여 나간다.
5. 예고에는 "확정 아님"을 category·label 양쪽에 적는다 — 알림만 읽고 확정된 개정으로 오해하지 않게.

## laws-amended (2026-12-03 추가)

- `lawsAmendedSource`: `id 'laws-amended'`, label `법령 개정 시행`, window 모드, 회원 필터 `cls === 'medical'`, link = 챗봇 `/amended`.
- 원천 `LAWS_AMENDED_URL` = 챗봇 `/api/amended.json`(radsafety-laws 의 `data/amend-history.json` — 최근 1년에 시행된 개정, 조문별 전후 본문).
- externalId = 조문·시행일 위치값(화면의 `#위치`와 같다). 지문 = `id·kind·date` — 전후 본문 지문(`hash`)은 넣지 않는다(미러 재가공으로 흔들린다).
- 개정 예정(`laws-upcoming`)과의 관계: 예정으로 알린 것이 시행되는 날 한 번 더 "시행"으로 알린다. 공포와 동시에 시행돼 예정 목록에 뜨지 않은 개정도 여기서 잡힌다.
- 첫 실행은 baseline(기존 70여 건 알림 없음).
