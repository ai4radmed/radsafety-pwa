// 관리자 판정은 `profiles.is_admin`(DB) 단일 기준이다 — 이 파일은 이메일로 관리자를 가리지 않는다.
// 2026-12-04: 환경변수 `PUBLIC_ADMIN_EMAILS` 읽기와 코드에 직접 적힌 관리자 주소를 없앴다. `PUBLIC_` 변수는
// 브라우저에 내려가는 코드에 그대로 박히고, 이 저장소는 공개 저장소다. 관리자 알림 메일의 수신자는
// 서버 전용 `ADMIN_NOTIFY_EMAILS`(src/lib/admin-notify.ts)가 갖는다.

export const SPECIAL_GUESTS = ['guest@kins.re.kr'];

// Role Definitions
export const ROLES = {
    ADMIN: 'admin',
    USER: 'user',
} as const;

// Certification Definitions
export const CERTIFICATIONS = {
    KSNM: 'ksnm', // Korean Society of Nuclear Medicine
    KSNMT: 'ksnmt', // Korean Society of Nuclear Medicine Technology
    SPECIAL: 'special',
    NONE: 'none',
} as const;

export function getCertification(email: string): 'ksnm' | 'ksnmt' | 'special' | 'none' {
    if (!email) return CERTIFICATIONS.NONE;
    if (SPECIAL_GUESTS.includes(email)) return CERTIFICATIONS.SPECIAL;

    // Domain-based auto-certification (Example)
    if (email.endsWith('@ksnm.or.kr')) return CERTIFICATIONS.KSNM;
    if (email.endsWith('@ksnmt.or.kr')) return CERTIFICATIONS.KSNMT;

    return CERTIFICATIONS.NONE;
}

// 월간 점검 위저드가 보내는 테스트성 발송물의 제목 접두어
export const MONTHLY_CHECK_PREFIX = '[월간점검]';

/**
 * 의견 이메일 수신자 결정 — 개발자/관리자 수신 분리.
 * 테스트성 의견(제목이 [월간점검] 시작 + 발신자가 관리자)만 개발자 목록으로 라우팅한다.
 * 일반 사용자가 같은 접두어를 써도 관리자 전원에게 정상 전달(실제 의견이 묻히지 않게).
 * 발신자가 관리자인지는 호출자가 DB(`profiles.is_admin`)에서 확인해 넘긴다 — 이메일을 보관하지 않으므로
 * 이메일로는 판단할 수 없다(2026-12-04). 두 목록 모두 서버 전용 env 라 호출자가 주입한다.
 */
export function resolveFeedbackRecipients(
    title: string,
    senderIsAdmin: boolean,
    developerEmails: string[],
    adminEmails: string[],
): string[] {
    if (developerEmails.length > 0 && title.startsWith(MONTHLY_CHECK_PREFIX) && senderIsAdmin) {
        return developerEmails;
    }
    return adminEmails;
}
