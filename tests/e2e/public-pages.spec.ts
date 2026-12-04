import { test, expect } from '@playwright/test';

/**
 * 공개 페이지 E2E 테스트
 *
 * 비로그인 상태에서 접근 가능한 페이지들의 렌더링 및 UI 요소를 검증합니다.
 * 수동 체크리스트 3-1, 3-2 항목을 자동화합니다.
 *
 * 참고:
 * 2계층(공개/회원, 2026-09-19): 홈·수검준비·지적권고사례(목록)·자료실(다운로드)·이용안내·설정은 비로그인도 접근.
 */

test.describe('공개 페이지 렌더링 (비로그인)', () => {
    test('홈페이지(/) — 타이틀 및 주요 카드 존재', async ({ page }) => {
        await page.goto('/');
        await expect(page).toHaveTitle(/RadSafety|방사선/);
        // 홈 페이지는 h3 카드 구조 사용
        await expect(page.locator('h3').first()).toBeVisible();
        // 주요 네비게이션 링크 존재
        const links = page.locator(
            'a[href="/inspection-prep"], a[href="/resources"], a[href="/findings-recommendations"]',
        );
        await expect(links.first()).toBeVisible();
    });

    test('홈페이지(/) — 법령 챗봇 카드는 비로그인에게 숨김', async ({ page }) => {
        await page.goto('/');
        const card = page.locator('#lawbotCard');
        await expect(card).toHaveAttribute('target', '_blank');
        await expect(card).toHaveAttribute('href', '/api/lawbot-pass');
        await expect(card).toBeHidden();
    });

    test('홈페이지(/) — 비로그인에게는 법령 챗봇 안내 카드(로그인으로 연결)가 보인다', async ({ page }) => {
        await page.goto('/');
        const guest = page.locator('#lawbotCardGuest');
        await expect(guest).toBeVisible();
        await expect(guest).toHaveAttribute('href', '/login');
        await expect(guest).toContainText('회원 전용');
    });

    test('로그인 페이지(/login) — 예전 이메일 인증번호 회원에게 재가입 안내가 보인다', async ({ page }) => {
        await page.goto('/login');
        const notice = page.locator('#rejoinNotice');
        await expect(notice).toBeVisible();
        await expect(notice).toContainText('아이디 만들기');
        await expect(notice).toContainText('카카오');
    });

    test('로그인 페이지(/login) — 카카오 버튼 및 아이디/비밀번호 폼 존재', async ({ page }) => {
        await page.goto('/login');
        // 카카오 로그인 버튼
        const kakaoBtn = page.locator('a[href*="kakao"], button:has-text("카카오")');
        await expect(kakaoBtn.first()).toBeVisible();
        // 아이디/비밀번호 폼 (UsernamePasswordForm, Stage 1-A)
        await expect(page.locator('#usernameAuthForm')).toBeVisible();
        await expect(page.locator('#usernameInput')).toBeVisible();
        await expect(page.locator('#usernameAuthSubmitBtn')).toBeVisible();
        // 회원가입 전용 필드(소속기관·소속학회)는 로그인 탭에서는 숨겨져야 함 — author CSS 가
        // [hidden] 을 무력화해 항상 노출되던 회귀 방지 (UsernamePasswordForm 명세 참조)
        await expect(page.locator('#signupOnlyFields')).toBeHidden();
    });

    test('/privacy — 개인정보처리방침이 비로그인에도 열리고 로그인 페이지에서 링크된다', async ({ page }) => {
        await page.goto('/privacy');
        await page.waitForLoadState('networkidle');
        expect(page.url()).toContain('/privacy');
        await expect(page.locator('h1')).toHaveText('개인정보처리방침');
        await page.goto('/login');
        await expect(page.locator('a[href="/privacy"]').first()).toBeVisible();
    });

    test('/kins — KINS 공식 자원 링크 4건이 비로그인에도 열린다 (K-2)', async ({ page }) => {
        await page.goto('/kins');
        await page.waitForLoadState('networkidle');
        expect(page.url()).toContain('/kins');
        await expect(page.locator('.link-card')).toHaveCount(4);
        await expect(page.locator('.link-card[href^="https://rasis.kins.re.kr"]')).toHaveCount(3);
        await expect(page.locator('.link-card[href*="nssc.go.kr"]')).toHaveCount(1);
        // 규제해석 SOS 는 직접 주소로 열고, 활용 안내(키워드로 업무별 찾기)를 함께 보여 준다
        await expect(page.locator('.link-card[href="https://rasis.kins.re.kr/?SOS1=true"]')).toHaveCount(1);
        await expect(page.locator('#sos-howto')).toContainText('키워드를 눌러 업무별로');
    });

    test('/guide — 비로그인도 열린다 (공개 계층)', async ({ page }) => {
        await page.goto('/guide');
        await page.waitForLoadState('networkidle');
        expect(page.url()).toContain('/guide');
    });

    test('/inspection-prep — 비로그인도 열린다 (공개 계층)', async ({ page }) => {
        await page.goto('/inspection-prep');
        await page.waitForLoadState('networkidle');
        expect(page.url()).toContain('/inspection-prep');
    });

    test('/resources — 비로그인도 목록이 열리고 업로드 버튼은 없다', async ({ page }) => {
        await page.goto('/resources');
        await page.waitForLoadState('networkidle');
        expect(page.url()).toContain('/resources');
        await expect(page.locator('#openModalBtn')).toBeHidden();
    });

    test('/findings-recommendations — 비로그인은 목록만: 카드 클릭 시 회원 전용 안내(confirm) 후 상세는 열리지 않는다', async ({
        page,
    }) => {
        await page.goto('/findings-recommendations');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('#registerBtn')).toBeHidden();
        const card = page.locator('.finding-item').first();
        if ((await card.count()) === 0) test.skip(true, '정적 사례 없음');
        let dialogText = '';
        page.once('dialog', async (d) => {
            dialogText = d.message();
            await d.dismiss();
        });
        await card.click();
        expect(dialogText).toContain('회원 전용');
        await expect(page.locator('#detailModal')).not.toHaveClass(/open/);
        // 비가입자에게는 사용자 메뉴가 없다
        await expect(page.locator('#userNavGroup a[href="/mypage"]')).toBeHidden();
    });
});

test.describe('로그인 페이지 UI 상세', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/login');
    });

    test('아이디·비밀번호 입력란 → 클릭 가능 상태', async ({ page }) => {
        const usernameInput = page.locator('#usernameInput');
        const passwordInput = page.locator('#passwordInput');
        const button = page.locator('#usernameAuthSubmitBtn');
        await expect(usernameInput).toBeEnabled();
        await expect(passwordInput).toBeEnabled();
        await expect(button).toBeEnabled();
    });

    test('아이디·비밀번호 미입력 → 폼 제출 차단 (HTML validation)', async ({ page }) => {
        const button = page.locator('#usernameAuthSubmitBtn');
        await button.click();
        // 미입력 시 브라우저 validation으로 제출 안 됨 → URL 유지
        await page.waitForTimeout(300);
        expect(page.url()).toContain('/login');
    });
});

test.describe('개발자 모드 패널 (PUBLIC_DEV_MODE)', () => {
    /**
     * 로컬 dev 서버는 .env에 PUBLIC_DEV_MODE=true가 설정된 상태로 실행됩니다.
     * 따라서 E2E 테스트에서는 개발자 모드 패널이 항상 렌더링됩니다.
     *
     * 보안 핵심 검증:
     * - devLoginPanel이 존재하면 data-* 속성 값이 비어 있지 않아야 함 (환경변수 미설정 감지)
     * - devLoginPanel이 존재하지 않는 환경(Production)에서는 버튼 DOM이 없어야 함
     */
    test('/login — PUBLIC_DEV_MODE=true 시 개발자 모드 패널 존재', async ({ page }) => {
        await page.goto('/login');
        await page.waitForLoadState('networkidle');

        const devPanel = page.locator('#devLoginPanel');
        const panelCount = await devPanel.count();

        if (panelCount === 0) {
            // PUBLIC_DEV_MODE=true가 아닌 환경 (CI 등) — 패널 부재 자체가 정상
            console.log('  ℹ PUBLIC_DEV_MODE 미설정 환경: 개발자 모드 패널 없음 (정상)');
            return;
        }

        // 패널이 있을 때: 버튼 두 개 모두 존재해야 함
        await expect(page.locator('#devLoginUserBtn')).toBeVisible();
        await expect(page.locator('#devLoginAdminBtn')).toBeVisible();
        console.log('  ✓ 개발자 모드 패널 및 버튼 2개 존재 확인');
    });

    test('/login — 개발자 모드 패널이 있으면 data-* 환경변수 값이 비어 있지 않음', async ({ page }) => {
        await page.goto('/login');
        await page.waitForLoadState('networkidle');

        const devPanel = page.locator('#devLoginPanel');
        if ((await devPanel.count()) === 0) {
            // PUBLIC_DEV_MODE 미설정 환경 — skip
            return;
        }

        // 환경변수 미설정 시 빈 문자열로 전달됨을 조기 감지
        const userEmail = await devPanel.getAttribute('data-user-email');
        const userPassword = await devPanel.getAttribute('data-user-password');
        const adminEmail = await devPanel.getAttribute('data-admin-email');
        const adminPassword = await devPanel.getAttribute('data-admin-password');

        expect(userEmail, 'DEV_TEST_USER_EMAIL 환경변수 미설정').toBeTruthy();
        expect(userPassword, 'DEV_TEST_USER_PASSWORD 환경변수 미설정').toBeTruthy();
        expect(adminEmail, 'DEV_TEST_ADMIN_EMAIL 환경변수 미설정').toBeTruthy();
        expect(adminPassword, 'DEV_TEST_ADMIN_PASSWORD 환경변수 미설정').toBeTruthy();
        console.log('  ✓ 개발자 모드 data-* 속성 모두 설정됨');
    });

    test('/login — 개발자 모드 패널은 일반 로그인 UI와 함께 공존', async ({ page }) => {
        await page.goto('/login');
        await page.waitForLoadState('networkidle');

        // 일반 로그인 UI(아이디/비밀번호)는 항상 존재해야 함
        await expect(page.locator('#usernameAuthForm')).toBeVisible();
        await expect(page.locator('#usernameInput')).toBeVisible();

        // 개발자 모드 패널 유무와 무관하게 카카오 버튼도 존재
        const kakaoBtn = page.locator('a[href*="kakao"], button:has-text("카카오")');
        await expect(kakaoBtn.first()).toBeVisible();

        console.log('  ✓ 일반 로그인 UI와 개발자 모드 패널 공존 확인');
    });

    test('/login — 개발자 모드 버튼은 disabled 속성이 초기에 없음 (클릭 가능)', async ({ page }) => {
        await page.goto('/login');
        await page.waitForLoadState('networkidle');

        const devPanel = page.locator('#devLoginPanel');
        if ((await devPanel.count()) === 0) {
            return;
        }

        const userBtn = page.locator('#devLoginUserBtn');
        const adminBtn = page.locator('#devLoginAdminBtn');

        await expect(userBtn).toBeEnabled();
        await expect(adminBtn).toBeEnabled();
        console.log('  ✓ 개발자 모드 버튼 초기 상태: 클릭 가능');
    });
});
