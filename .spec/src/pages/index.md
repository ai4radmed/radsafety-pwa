# 명세: src/pages/index.astro

## 역할 요약

홈 페이지. RadSafety 앱 소개, 수검준비·지적권고사례·자료실·의견보내기 카드 링크, 로그인 CTA 제공.

## Props

없음. DashboardLayout 기본 사용.

## 사이드 이펙트

- astro:page-load 시 `restoreLastRouteIfNeeded()` 호출. 저장된 마지막 경로가 있고 이 탭에서 미복원이면 해당 경로로 `replace` 리다이렉트(명세: `.spec/src/lib/last-route.md`).

## 핵심 규칙

1. publicPaths에 포함되어 미인증 접근 가능.
2. 카드 링크: /inspection-prep, /findings-recommendations, /resources, /login.
3. 의견보내기: "앱 오류 및 개선사항을 관리자에게 보내기" 문구 사용.
4. **면책 조치**: 메인 안내 하단에 규정 개정 및 규제 당국 견해 차이에 대한 주의 문구를 노출하여 정보가 참고용임을 명시. 문구: "※ 주의: 제공되는 자료는 관련규정의 개정이나 규제 당국의 최신 견해와 차이가 있을 수 있으므로 참고용으로만 활용하시길 바랍니다."

## KINS 공식 자원 카드 (2026-09-20, K-2)

- 카드 그리드에 `/kins` 카드 추가(shield 아이콘). 의견보내기 카드는 `data-member-only` — 비가입자에게 숨김(Sidebar `setMemberOnly`가 처리).

## 법령 챗봇 카드 (2026-11-23)

- KINS 카드 다음에 `#lawbotCard` — 새 탭(`rel="noopener noreferrer"`)으로 `/api/lawbot-pass` 를 연다. 법령 챗봇은 별개 프로젝트·자체 주소다(2026-09-20 결정).
- **(2026-12-02 변경)** 접근 코드 대신 회원 입장권: `/api/lawbot-pass` 가 로그인·가입 승인을 확인하고 입장권을 붙여 챗봇으로 보낸다(`.spec/src/pages/api/lawbot-pass.md`). 문구는 "승인 회원 하루 5건" — 횟수를 바꾸면 챗봇 환경값 `LAWBOT_ASK_PER_MEMBER` 와 이 문구를 함께 고친다.
- `data-member-only` — 비가입자에게 숨김. 승인 대기 회원에게는 카드가 보이지만 누르면 "승인 후 이용" 안내가 나온다.
- **(2026-12-04) 비로그인 안내 카드 `#lawbotCardGuest`** — `data-guest-only`, `/login` 으로 간다. 문구 "회원 전용 — 로그인하면 이용할 수 있습니다". 계기: 비로그인 방문자는 챗봇이 있다는 사실 자체를 알 수 없었다(Dr. Ben 실기기 확인). 세션 확인 전에는 숨겨 두고(`style="display: none"`), 확인이 끝나 비로그인이면 Sidebar `setGuestOnly(true)` 가 켠다. 로그인하면 이 카드는 사라지고 `#lawbotCard` 가 보인다.

## 최신 사건·사고 배너 (2026-09-20, K-1 후속)

카드 그리드 위 `#latestBulletin`(`data-member-only`, 기본 `hidden`). 로그인 사용자일 때만 `bulletins` 에서 `status=published AND relevant AND parent_id IS NULL` 을 `published_at` 내림차순 1건 조회해 제목·사고일·출처를 채우고 표시(`/bulletins` 링크). 비로그인·0건·오류는 숨김 유지 — 홈은 항상 열려야 하므로 실패를 삼킨다.
