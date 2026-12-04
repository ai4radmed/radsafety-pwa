import { describe, it, expect } from 'vitest';
import { loginMethodFromToken } from '../../../src/lib/login-method';

const token = (payload: unknown) =>
    `h.${Buffer.from(JSON.stringify(payload)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;

describe('loginMethodFromToken', () => {
    it('oauth 로 들어온 세션은 카카오', () => {
        expect(loginMethodFromToken(token({ amr: [{ method: 'oauth', timestamp: 10 }] }))).toBe('kakao');
    });

    it('password 로 들어온 세션은 아이디', () => {
        expect(loginMethodFromToken(token({ amr: [{ method: 'password', timestamp: 10 }] }))).toBe('id');
    });

    it('기록이 여럿이면 가장 최근 것', () => {
        const amr = [
            { method: 'password', timestamp: 5 },
            { method: 'oauth', timestamp: 9 },
        ];
        expect(loginMethodFromToken(token({ amr }))).toBe('kakao');
    });

    it('토큰이 없거나 깨졌거나 amr 이 없으면 null', () => {
        expect(loginMethodFromToken(null)).toBeNull();
        expect(loginMethodFromToken('not-a-token')).toBeNull();
        expect(loginMethodFromToken(token({ sub: 'x' }))).toBeNull();
        expect(loginMethodFromToken(token({ amr: [{ method: 'otp', timestamp: 1 }] }))).toBeNull();
    });
});
