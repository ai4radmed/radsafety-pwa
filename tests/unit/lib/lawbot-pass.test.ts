import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { makePass, memberTag, PASS_TTL_SEC } from '../../../src/lib/lawbot-pass';

const SECRET = 'test-secret-0123456789abcdef';
const USER = '11111111-2222-3333-4444-555555555555';

describe('lawbot-pass', () => {
    it('입장권은 챗봇이 기대하는 형식이다', () => {
        expect(makePass(SECRET, USER)).toMatch(/^\d{10}\.[0-9a-f]{16}\.[0-9a-f]{64}$/);
    });

    it('만료 시각은 지금 + 120초', () => {
        const [exp] = makePass(SECRET, USER, 1_800_000_000).split('.');
        expect(Number(exp)).toBe(1_800_000_000 + PASS_TTL_SEC);
        expect(PASS_TTL_SEC).toBe(120);
    });

    it('서명은 "pass:" 머리말 + 본문의 HMAC-SHA256 이다(챗봇 pass.ts 와 같은 계산)', () => {
        const [exp, tag, sig] = makePass(SECRET, USER, 1_800_000_000).split('.');
        expect(sig).toBe(createHmac('sha256', SECRET).update(`pass:${exp}.${tag}`).digest('hex'));
    });

    it('같은 회원은 회원표지가 같고, 다른 회원·다른 비밀값이면 달라진다', () => {
        expect(memberTag(SECRET, USER)).toBe(memberTag(SECRET, USER));
        expect(memberTag(SECRET, USER)).not.toBe(memberTag(SECRET, USER.replace('1', '9')));
        expect(memberTag(SECRET, USER)).not.toBe(memberTag(SECRET + 'x', USER));
    });

    it('회원 번호가 입장권에 그대로 실리지 않는다', () => {
        expect(makePass(SECRET, USER)).not.toContain(USER.slice(0, 8));
    });
});
