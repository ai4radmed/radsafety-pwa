/**
 * 이 기기가 관리자 기기라는 표식(쿠키). 이 기기의 접속은 버리지 않고 '관리자'로 따로 센다. 명세: .spec/src/lib/usage/optout.md
 *
 * 왜: 개발자·관리자가 로그아웃·재로그인을 되풀이하며 시험하면 "회원 전용 벽 이탈" 같은 수치가
 * 시험 횟수로 채워진다(2026-12-05 실측 53/47). 그 수치는 로그아웃 상태에서 생기므로 계정으로는
 * 걸러낼 수 없다 — 그래서 **기기**에 표식을 남긴다. 관리자로 한 번 로그인한 기기는 로그아웃 뒤에도
 * '관리자'로 세어진다(회원·비회원 수치에 섞이지 않는다).
 *
 * 표식에는 누구인지가 없다. 값은 '1'(관리자 기기) · '0'(관리자가 직접 "일반 기기로 센다"로 돌려 둠) 둘뿐이다.
 * 누구든 스스로 켤 수 있지만 결과는 "내 접속이 관리자 칸으로 간다"뿐이라 지킬 비밀이 아니다.
 * 쿠키 이름(rs_no_usage)은 처음 설계(집계에서 빼기)의 흔적이다 — 이미 심긴 기기가 있어 그대로 둔다.
 */
export const USAGE_OPTOUT_COOKIE = 'rs_no_usage';
const ONE_YEAR = 60 * 60 * 24 * 365;

/** 쿠키 머리글에서 표식 값을 읽는다. 없으면 null. 서버·브라우저 공용. */
export function readOptout(cookieHeader: string | null | undefined): '1' | '0' | null {
    const m = (cookieHeader ?? '').match(new RegExp(`(?:^|;\\s*)${USAGE_OPTOUT_COOKIE}=([01])(?:;|$)`));
    return m ? (m[1] as '1' | '0') : null;
}

/** 요청이 관리자 기기에서 왔는가. 서버 전용. */
export function isAdminDevice(request: Request | null | undefined): boolean {
    return readOptout(request?.headers?.get('cookie')) === '1';
}

/** 브라우저 전용 — 표식을 쓴다. */
export function writeOptout(value: '1' | '0'): void {
    try {
        document.cookie = `${USAGE_OPTOUT_COOKIE}=${value}; Max-Age=${ONE_YEAR}; Path=/; SameSite=Lax; Secure`;
    } catch {
        // 쿠키가 막힌 브라우저 — 집계에 들어갈 뿐 앱은 그대로 돈다
    }
}

/** 브라우저 전용 — 관리자로 로그인한 기기에 표식을 남긴다. 관리자가 '0' 으로 돌려 둔 기기는 건드리지 않는다. */
export function markAdminDevice(): void {
    try {
        if (readOptout(document.cookie) === null) writeOptout('1');
    } catch {
        // 위와 같음
    }
}
