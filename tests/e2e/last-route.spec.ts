import { test, expect } from '@playwright/test';

/**
 * 마지막 방문 경로 복원 E2E
 * 명세: .spec/tests/e2e/last-route.spec.md
 *
 * 홈(/) 첫 진입 시 localStorage의 last_route가 있으면 해당 경로로 리다이렉트되는지 검증.
 * 비로그인 상태로 돈다 — 공개 경로는 복원되고, 회원 전용 경로는 복원되지 않아야 한다(2026-12-04).
 */

test.describe('마지막 경로 복원', () => {
    test('홈(/) 첫 진입 시 localStorage에 저장된 공개 경로로 리다이렉트된다', async ({ page }) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => {
            localStorage.setItem('last_route', JSON.stringify({ path: '/inspection-prep' }));
        });

        await page.goto('/');
        await page.waitForURL('**/inspection-prep**', { timeout: 5000 });
        await expect(page).toHaveURL(/\/inspection-prep/);
    });

    test('비로그인이면 저장된 회원 전용 경로를 되살리지 않고 홈에 머문다(로그인 벽 방지)', async ({ page }) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        // 예전에는 복원(/notifications) → 비로그인 가드(/login?from=…) 순으로 튕겨, 앱을 열자마자
        // "이 메뉴는 회원 전용입니다" 가 떴다. 이제 홈에 머물고 저장값은 남는다(로그인하면 그리로 간다).
        await page.evaluate(() => {
            localStorage.setItem('last_route', JSON.stringify({ path: '/notifications' }));
        });

        await page.goto('/');
        await page.waitForLoadState('networkidle');
        await expect(page).toHaveURL(/\/$/);
        expect(await page.evaluate(() => localStorage.getItem('last_route'))).toContain('/notifications');
    });
});
