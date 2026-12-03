# 명세: src/lib/watch/sources/kins-notice.ts

## 역할 요약

RASIS **공지사항** 어댑터(2026-12-03 신설). SOS·간행물과 같은 구조(프레임 의존 화면 `/rsp/nob/pii/RadSafeInfoSysPtcp010101.do` + 로그인 없는 목록 API). 실측 257건(2010~), 최근 5년 연 20~30건. 법령 개정·서식 변경, 정기검사 안내, 지침 배포, SOS 갱신 소식이 올라온다.

## Public API

| 이름                            | 설명                                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `KINS_NOTICE_LIST_URL`          | `https://rasis.kins.re.kr/rsp/nob/pii/selectNotiblbordList.do`                                              |
| `normalizeNoticeRows(payload)`  | 순수. `notiList[]` → `WatchItem[]`. `useAt='N'` 제외. rowCount 불일치 throw.                                |
| `isOperationalNotice(title)`    | 순수. 운영 공지(운영 시간·휴무·일시 중단·장애·로그인 오류·기관 이전) 판정.                                  |
| `fetchNoticeItems(fetchImpl?)`  | POST `radLrgMenuCd=RSP&searchTy=NTT_SJ&bbsId=BBSMSTR_000000000010&pageIndex=1&pageSize=500&menuNo=50000287` |
| `kinsNoticeSource: WatchSource` | `id 'kins-notice'`, label `KINS 공지사항`, guide `RASIS 메인 → 포털 → 알림마당 → 공지사항`, link `/kins`    |

## 매핑

| WatchItem     | 응답 필드                     | 비고                                        |
| ------------- | ----------------------------- | ------------------------------------------- |
| `externalId`  | `nttId`                       | 게시물 고유 id                              |
| `title`       | `nttSj`                       |                                             |
| `category`    | `notiYn`                      | "중요" 또는 null                            |
| `fingerprint` | sha256(`nttSj`, `atchFileId`) | 조회수·수정일·중요 표시는 넣지 않는다(잡음) |
| `detail`      | `{ nttNo, regDt }`            | 순번·등록일                                 |

## 핵심 규칙

1. **운영 공지는 회원 알림에서 뺀다**(`memberFilter`). 관리자 요약에는 "관련 N"으로 구분돼 남는다. 실측 257건 중 약 1/8. 판정은 제목 낱말이며 "자체점검"·"누설점검"·"교육 잠정 중단" 같은 업무 공지를 잡지 않도록 "일시 중단/중지", "운영 시간" 등 구체 표현만 쓴다(테스트에 반례 고정).
2. 의료 전용 판정은 하지 않는다 — 건강진단·정기검사 공지는 모든 허가기관에 해당한다.
3. 본문(`nttCn`)은 목록 응답에 비어 오며 저장하지 않는다. 알림은 제목 + 경로 안내.
4. 최초 실행은 엔진이 baseline 으로 저장만 한다(기존 257건 알림 없음).
5. 나머지(UA 표기·pageSize)는 `kins-sos.md` 와 동일.

## 관련

- `.spec/src/lib/watch/engine.md`, `kins-sos.md` · 테스트 `tests/unit/lib/watch/kins-notice.test.ts`
