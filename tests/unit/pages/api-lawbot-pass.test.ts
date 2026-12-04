import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

/**
 * /api/lawbot-pass — 승인 회원만 입장권을 받는 경계가 명세(.spec/src/pages/api/lawbot-pass.md)와
 * 일치하는지 정적으로 검증한다. 입장권 계산은 tests/unit/lib/lawbot-pass.test.ts 가 맡는다.
 */
const ROUTE = fs.readFileSync(path.resolve('src/pages/api/lawbot-pass.ts'), 'utf-8');
const HOME = fs.readFileSync(path.resolve('src/pages/index.astro'), 'utf-8');

describe('/api/lawbot-pass', () => {
    it('SSR 라우트이고 비로그인은 /login 으로 보낸다', () => {
        expect(ROUTE).toContain('export const prerender = false');
        expect(ROUTE).toMatch(/auth\.getUser\(\)/);
        expect(ROUTE).toMatch(/if \(!user\) return redirect\('\/login', 302\)/);
    });

    it('승인 여부는 서버에서 profiles.status 로 판정한다', () => {
        expect(ROUTE).toMatch(/supabaseAdmin\s*\.from\('profiles'\)/);
        expect(ROUTE).toMatch(/profile\?\.status !== 'active'/);
        expect(ROUTE).toMatch(/page\(403,/);
    });

    it('비밀값이 없으면 입장권을 만들지 않는다', () => {
        expect(ROUTE).toMatch(/if \(!PASS_SECRET \|\| PASS_SECRET\.length < 16\)/);
        const guard = ROUTE.indexOf('if (!PASS_SECRET');
        expect(guard).toBeGreaterThan(-1);
        expect(ROUTE.indexOf('makePass(PASS_SECRET')).toBeGreaterThan(guard);
    });

    it('승인 확인이 입장권 발급보다 먼저다', () => {
        expect(ROUTE.indexOf("profile?.status !== 'active'")).toBeLessThan(ROUTE.indexOf('makePass(PASS_SECRET'));
    });

    it('응답은 no-store 이고 챗봇의 /enter?pass= 로 보낸다', () => {
        expect(ROUTE).toContain("'Cache-Control': 'no-store'");
        expect(ROUTE).toContain("'Referrer-Policy': 'no-referrer'");
        expect(ROUTE).toMatch(/\$\{LAWBOT_URL\}\/enter\?pass=/);
    });

    it('첫 화면 카드가 이 경로를 가리킨다', () => {
        expect(HOME).toMatch(/href="\/api\/lawbot-pass"\s+class="card secondary"\s+id="lawbotCard"/);
        expect(HOME).toContain('승인 회원 하루 5건');
    });

    it('비로그인 안내 카드는 로그인으로 보내고 세션 확인 전에는 숨겨 둔다', () => {
        expect(HOME).toMatch(
            /href="\/login"\s+class="card secondary"\s+id="lawbotCardGuest"\s+data-guest-only\s+style="display: none;"/,
        );
        expect(HOME).toContain('로그인하면 이용할 수 있습니다');
    });
});
