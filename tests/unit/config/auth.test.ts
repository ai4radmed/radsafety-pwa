import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { getCertification, resolveFeedbackRecipients, ROLES, CERTIFICATIONS } from '../../../src/config/auth';

describe('getCertification', () => {
    it('@ksnm.or.kr 도메인은 ksnm 반환', () => {
        expect(getCertification('user@ksnm.or.kr')).toBe('ksnm');
    });

    it('@ksnmt.or.kr 도메인은 ksnmt 반환', () => {
        expect(getCertification('user@ksnmt.or.kr')).toBe('ksnmt');
    });

    it('SPECIAL_GUESTS 이메일은 special 반환', () => {
        expect(getCertification('guest@kins.re.kr')).toBe('special');
    });

    it('기타 이메일은 none 반환', () => {
        expect(getCertification('user@example.com')).toBe('none');
    });

    it('빈 문자열은 none 반환', () => {
        expect(getCertification('')).toBe('none');
    });
});

describe('ROLES', () => {
    it('ADMIN, USER 상수가 정의되어 있어야 함', () => {
        expect(ROLES.ADMIN).toBe('admin');
        expect(ROLES.USER).toBe('user');
    });
});

describe('CERTIFICATIONS', () => {
    it('KSNM, KSNMT, SPECIAL, NONE 상수가 정의되어 있어야 함', () => {
        expect(CERTIFICATIONS.KSNM).toBe('ksnm');
        expect(CERTIFICATIONS.KSNMT).toBe('ksnmt');
        expect(CERTIFICATIONS.SPECIAL).toBe('special');
        expect(CERTIFICATIONS.NONE).toBe('none');
    });
});

describe('resolveFeedbackRecipients', () => {
    const devs = ['dev1@example.com', 'dev2@example.com'];
    const admins = ['admin1@example.com', 'admin2@example.com'];

    it('[월간점검] 제목 + 관리자 발신은 개발자 목록으로만 라우팅', () => {
        expect(resolveFeedbackRecipients('[월간점검] 의견 발송 테스트', true, devs, admins)).toEqual(devs);
    });

    it('[월간점검] 제목이라도 일반 사용자 발신은 관리자 전원에게', () => {
        expect(resolveFeedbackRecipients('[월간점검] 흉내낸 제목', false, devs, admins)).toEqual(admins);
    });

    it('일반 제목은 관리자 발신이어도 관리자 전원에게', () => {
        expect(resolveFeedbackRecipients('로그인 오류 문의', true, devs, admins)).toEqual(admins);
    });

    it('개발자 목록이 비어 있으면 관리자 전원(안전 기본값)', () => {
        expect(resolveFeedbackRecipients('[월간점검] 테스트', true, [], admins)).toEqual(admins);
    });

    it('접두어는 제목 시작 위치만 인정', () => {
        expect(resolveFeedbackRecipients('의견 [월간점검] 아님', true, devs, admins)).toEqual(admins);
    });
});

// 2026-12-04 — 관리자 이메일이 브라우저에 내려가는 코드나 공개 저장소에 들어가지 않게 한다.
describe('관리자 이메일 비노출', () => {
    const src = fs.readFileSync('src/config/auth.ts', 'utf-8');

    it('클라이언트가 가져다 쓰는 설정 파일은 PUBLIC_ADMIN_EMAILS 를 읽지 않는다', () => {
        expect(src).not.toMatch(/import\.meta\.env\.PUBLIC_ADMIN_EMAILS/);
    });

    it('코드에 실제 메일 주소를 직접 적지 않는다(기관 예시 주소만 허용)', () => {
        const found = src.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
        expect(found.filter((e) => !/@(kins\.re\.kr|ksnm\.or\.kr|ksnmt\.or\.kr)$/.test(e))).toEqual([]);
    });

    it('이메일로 관리자를 나열하던 가짜 설정 화면은 없다', () => {
        expect(fs.existsSync('src/pages/admin/settings.astro')).toBe(false);
    });
});
