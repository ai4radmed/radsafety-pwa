import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { isMonitorRequest, MONITOR_HEADER } from '../../../src/lib/usage/monitor';
import { isAdminDevice } from '../../../src/lib/usage/optout';

// 시험 환경(브라우저 흉내)의 Request 는 cookie·sec-fetch-* 같은 금지 머리글을 지운다 — 머리글만 흉내 낸다.
const req = (headers: Record<string, string>) => {
    const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    return { headers: { get: (k: string) => map.get(k.toLowerCase()) ?? null } } as unknown as Request;
};
// 실제 브라우저가 화면을 열 때 붙이는 머리글(3겹 판정)
const NAV = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };
const CHROME =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';
const IOS =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

describe('usage/monitor — 사람이 아닌 요청', () => {
    it('실제 브라우저는 사람으로 본다', () => {
        expect(isMonitorRequest(req({ 'user-agent': CHROME, ...NAV }))).toBe(false);
        expect(isMonitorRequest(req({ 'user-agent': IOS, ...NAV }))).toBe(false);
    });

    it('화면 전환 라우터의 fetch 도 사람이다 — navigate 가 아니어도 머리글이 있으면 된다', () => {
        expect(
            isMonitorRequest(req({ 'user-agent': CHROME, 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' })),
        ).toBe(false);
    });

    it('브라우저처럼 꾸민 식별 문자열이어도 Sec-Fetch 머리글이 없으면 기계다', () => {
        expect(isMonitorRequest(req({ 'user-agent': CHROME }))).toBe(true);
        expect(isMonitorRequest(req({ 'user-agent': IOS }))).toBe(true);
    });

    it('미리 불러오기는 화면을 연 것이 아니다', () => {
        expect(isMonitorRequest(req({ 'user-agent': CHROME, ...NAV, 'sec-purpose': 'prefetch' }))).toBe(true);
        expect(isMonitorRequest(req({ 'user-agent': CHROME, ...NAV, 'sec-purpose': 'prefetch;prerender' }))).toBe(true);
        expect(isMonitorRequest(req({ 'user-agent': CHROME, ...NAV, purpose: 'prefetch' }))).toBe(true);
    });

    it('우리 무인 점검은 헤더로 스스로 밝힌다 — 브라우저 식별 문자열이 진짜여도 빠진다', () => {
        expect(isMonitorRequest(req({ 'user-agent': CHROME, ...NAV, [MONITOR_HEADER]: 'playwright' }))).toBe(true);
    });

    it('헤드리스 브라우저·크롤러·명령줄 도구는 거른다', () => {
        for (const ua of [
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/129.0.0.0 Safari/537.36',
            'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
            'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
            'curl/8.5.0',
            'node',
            'undici',
            'vercel-screenshot/1.0',
        ]) {
            expect(isMonitorRequest(req({ 'user-agent': ua, ...NAV })), ua).toBe(true);
        }
    });

    it('식별 문자열이 없으면 브라우저가 아니다', () => {
        expect(isMonitorRequest(req({}))).toBe(true);
    });
});

describe('무인 점검이 헤더를 붙이는지 (소스 계약)', () => {
    const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf-8');

    it('check-production 과 Playwright 가 헤더를 보낸다', () => {
        expect(read('scripts/check-production.mjs')).toMatch(/'x-radsafety-monitor'/);
        expect(read('playwright.config.ts')).toMatch(/extraHTTPHeaders: \{ 'x-radsafety-monitor'/);
    });

    it('미들웨어와 수집구가 같은 판정을 쓴다', () => {
        expect(read('src/middleware.ts')).toMatch(/!isMonitorRequest\(request\)/);
        expect(read('src/pages/api/track.ts')).toMatch(/if \(isMonitorRequest\(request\)\) return/);
    });
});

describe('usage/optout — 관리자 기기 표식', () => {
    // 시험 환경(브라우저 흉내)의 Request 는 cookie 머리글을 지운다 — 머리글만 흉내 낸 요청으로 시험한다.
    const withCookie = (cookie: string) =>
        ({
            headers: {
                get: (k: string) =>
                    k === 'cookie' ? cookie : k === 'user-agent' ? CHROME : k === 'sec-fetch-mode' ? 'navigate' : null,
            },
        }) as unknown as Request;

    it('표식이 1 이면 관리자 기기다 — 버리지 않고 관리자로 센다(사람이 아닌 요청 판정과는 별개)', () => {
        expect(isAdminDevice(withCookie('a=b; rs_no_usage=1; c=d'))).toBe(true);
        expect(isMonitorRequest(withCookie('rs_no_usage=1'))).toBe(false);
    });

    it('표식이 0 이거나 없으면 일반 기기다 — 비슷한 이름의 쿠키에 속지 않는다', () => {
        expect(isAdminDevice(withCookie('rs_no_usage=0'))).toBe(false);
        expect(isAdminDevice(withCookie('xrs_no_usage=1; rs_no_usage_x=1'))).toBe(false);
        expect(isAdminDevice(undefined)).toBe(false);
    });

    it('관리자 확인 직후 표식을 남기고, 기록 지점이 그 표식을 읽고, 화면이 세 칸으로 보여 준다', () => {
        const read = (f: string) => fs.readFileSync(path.resolve(f), 'utf-8');
        expect(read('src/lib/auth-handler.ts')).toMatch(/if \(profile\.is_admin\) markAdminDevice\(\)/);
        expect(read('src/middleware.ts')).toMatch(/adminDevice: isAdminDevice\(request\)/);
        expect(read('src/pages/api/track.ts')).toMatch(/adminDevice: isAdminDevice\(request\)/);
        const PAGE = read('src/pages/admin/usage.astro');
        expect(PAGE).toMatch(/rs_no_usage/);
        expect(PAGE).toMatch(/집계 기간: /);
        expect(PAGE).toMatch(/<th>비회원<\/th><th class="adm">관리자<\/th>/);
    });
});

describe('usage/menu — 메뉴별 이용·바깥 자료 출처', () => {
    it('메뉴의 주소마다 화면 파일이 있고, 왼쪽 메뉴에 있는 것은 같은 주소를 쓴다', async () => {
        const { USAGE_MENU } = await import('../../../src/lib/usage/menu');
        for (const m of USAGE_MENU) {
            if (!m.path) continue;
            const name = m.path === '/' ? 'index' : m.path.slice(1);
            expect(fs.existsSync(path.resolve(`src/pages/${name}.astro`)), m.path).toBe(true);
        }
    });

    it('바깥 자료 출처는 모두 허용된 사건이고, 화면의 링크가 그 이름을 쓴다', async () => {
        const { USAGE_OUTLINKS, outEventOf } = await import('../../../src/lib/usage/menu');
        const { isKnownEvent } = await import('../../../src/lib/usage/events');
        for (const o of USAGE_OUTLINKS) expect(isKnownEvent(o.event), o.event).toBe(true);
        expect(isKnownEvent('lawbot_enter')).toBe(true);
        const KINS = fs.readFileSync(path.resolve('src/pages/kins.astro'), 'utf-8');
        for (const e of ['out_kins_sos', 'out_kins_pub', 'out_kins_notice', 'out_nssc']) expect(KINS).toContain(e);
        expect(outEventOf('https://rasis.kins.re.kr/x')).toBe('out_kins');
        expect(outEventOf('https://www.nssc.go.kr/ko/x')).toBe('out_nssc');
        expect(outEventOf('https://radsafety-lawbot.vercel.app/upcoming')).toBe('out_lawbot');
        expect(outEventOf('/mypage')).toBeNull();
    });
});
