import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

/**
 * 인증 라우트 prerender = false 검증
 *
 * /auth/callback이 프리렌더링되면
 * Content-Type: application/octet-stream → 브라우저가 다운로드 (test_strategy.md)
 *
 * /auth/confirm(매직링크/이메일 OTP 확인)은 Stage C(privacy_redesign_plan.md 1단계,
 * 2026-09-18)로 라우트 자체가 삭제됨 — 해당 검증도 함께 제거.
 */

const PAGES_DIR = path.resolve('src/pages');

describe('auth 라우트 prerender 검증', () => {
    it('callback.ts에 prerender = false가 있어야 한다', () => {
        const file = path.join(PAGES_DIR, 'auth', 'callback.ts');
        expect(fs.existsSync(file), 'auth/callback.ts 파일이 존재해야 함').toBe(true);

        const content = fs.readFileSync(file, 'utf-8');
        const hasPrerender = /export\s+const\s+prerender\s*=\s*false/.test(content);
        expect(hasPrerender, 'auth/callback.ts에 prerender = false가 있어야 함').toBe(true);
    });

    // 2026-12-04 — 카카오로 처음 가입한 직후 실제 이메일이 남는 틈을 닫는다.
    it('callback 이 로그인 직후 실제 이메일을 임시 가짜 주소로 바꾼다(가짜·시험 주소는 그대로)', async () => {
        const content = fs.readFileSync(path.join(PAGES_DIR, 'auth', 'callback.ts'), 'utf-8');
        expect(content).toMatch(/needsEmailScrub\(u\.email\)/);
        expect(content).toMatch(/updateUserById\(u\.id, \{\s*email: placeholderEmail\(u\.id\)/);
        // 순수 함수는 같은 규칙을 그대로 옮겨 검증한다(라우트 파일은 astro 런타임에 묶여 직접 import 하지 않는다)
        const needs = (e: string | null) => !!e && !e.endsWith('@radsafety.invalid') && !e.endsWith('@radsafety.kr');
        expect(needs('someone@kakao.com')).toBe(true);
        expect(needs('benkorea@radsafety.invalid')).toBe(false);
        expect(needs('test-user@radsafety.kr')).toBe(false);
        expect(needs(null)).toBe(false);
    });
});
