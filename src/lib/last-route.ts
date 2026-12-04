/**
 * 마지막 방문 경로 저장/복원. 유효기간 없음.
 * 명세: .spec/src/lib/last-route.md
 */

import { isPublicPath } from './public-paths';

const KEY = 'last_route';
const CHECKED_KEY = 'last_route_checked';

const EXCLUDE_PREFIXES = ['/login', '/auth', '/offline', '/api', '/claim-username', '/admin'];
const EXCLUDE_EXACT = new Set(['/']);

function isExcluded(path: string): boolean {
    if (EXCLUDE_EXACT.has(path)) return true;
    return EXCLUDE_PREFIXES.some((p) => path === p || path.startsWith(p + '/'));
}

export function saveLastRoute(): void {
    if (typeof window === 'undefined') return;
    const path = window.location.pathname + window.location.search;
    if (isExcluded(path)) return;
    try {
        localStorage.setItem(KEY, JSON.stringify({ path }));
    } catch {
        // ignore
    }
}

export function getLastRoute(): { path: string } | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        const data = JSON.parse(raw) as { path?: string };
        if (typeof data?.path !== 'string') return null;
        // 제외 규칙이 추가되기 전에 저장된 값(예: /admin/*)이 남아 있을 수 있어 읽을 때도 거른다.
        if (isExcluded(data.path)) {
            localStorage.removeItem(KEY);
            return null;
        }
        return { path: data.path };
    } catch {
        return null;
    }
}

/**
 * 홈(/)에서만 호출. 이 탭에서 아직 복원 안 했고 저장된 경로가 있으면 해당 경로로 replace.
 * @param loggedIn 로그인 여부. false 이고 저장된 경로가 회원 전용이면 복원하지 않는다(홈에 머문다).
 * @returns 복원 수행 여부(리다이렉트 발생 시 true)
 */
export function restoreLastRouteIfNeeded(loggedIn = true): boolean {
    if (typeof window === 'undefined') return false;
    if (window.location.pathname !== '/') return false;
    try {
        if (sessionStorage.getItem(CHECKED_KEY)) return false;
        const last = getLastRoute();
        if (!last || last.path === '/') return false;
        sessionStorage.setItem(CHECKED_KEY, 'true');
        // 로그인이 풀린 채 회원 전용 화면을 되살리면 앱을 열자마자 "회원 전용입니다" 벽이 뜬다(2026-12-04 실기기 확인).
        // 이때는 홈에 둔다. 저장된 경로는 지우지 않는다 — 로그인하면 로그인 화면이 그리로 보낸다.
        if (!loggedIn && !isPublicPath(last.path.split('?')[0])) return false;
        window.location.replace(last.path);
        return true;
    } catch {
        return false;
    }
}
