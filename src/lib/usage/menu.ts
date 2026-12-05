/**
 * 사용 현황 화면이 "앱 메뉴와 같은 이름·같은 순서"로 집계를 보여 주기 위한 목록. 명세: .spec/src/lib/usage/menu.md
 *
 * 주소(/inspection-prep)로 보여 주면 관리자는 그것이 어느 메뉴인지 알 수 없다(2026-12-05 Dr. Ben).
 * 접속이 0 이어도 줄은 남긴다 — 안 쓰이는 메뉴가 보여야 한다.
 *
 * ⚠️ 왼쪽 메뉴(Sidebar.astro)·첫 화면 카드를 바꾸면 여기도 바꾼다. 시험이 주소가 실제로 있는지 확인한다.
 */
export interface UsageMenuRow {
    label: string;
    /** 이 주소와 그 아래(/resources/… 등)를 한 줄로 합친다. */
    path?: string;
    /** 화면 조회가 아니라 사건 횟수로 세는 줄(챗봇 입장). */
    event?: string;
    /** 집계하지 않는 메뉴 — 이유를 화면에 적는다. */
    untracked?: string;
}

export const USAGE_MENU: readonly UsageMenuRow[] = [
    { label: '홈', path: '/' },
    { label: '정기검사 수검준비', path: '/inspection-prep' },
    { label: '지적권고사례', path: '/findings-recommendations' },
    { label: '사건·사고', path: '/bulletins' },
    { label: '자료실', path: '/resources' },
    { label: 'KINS 공식 자원 (첫 화면 카드)', path: '/kins' },
    { label: '법령 챗봇 입장 (첫 화면 카드)', event: 'lawbot_enter' },
    { label: '이용안내', path: '/guide' },
    { label: '설정', path: '/settings' },
    { label: '마이페이지', path: '/mypage' },
    { label: '알림함', path: '/notifications' },
    { label: '의견보내기', path: '/feedback' },
    { label: '내 의견함', path: '/my-feedback' },
    { label: '개선의견조회', path: '/feedback-query' },
    { label: '제도개선 제안 · 내 제안 · 제안 조회', untracked: '익명 제안과 계정이 이어지지 않도록 집계하지 않습니다' },
];

/** 바깥 자료로 나가는 링크 — 출처별 사건 이름과 화면 표기. 어느 글인지는 남기지 않는다. */
export const USAGE_OUTLINKS: readonly { event: string; label: string; org: 'KINS' | '원안위' | '기타' }[] = [
    { event: 'out_kins_sos', label: '방사선규제해석 SOS', org: 'KINS' },
    { event: 'out_kins_pub', label: '이용자지원간행물', org: 'KINS' },
    { event: 'out_kins_notice', label: 'KINS 공지사항', org: 'KINS' },
    { event: 'out_kins', label: 'KINS 그 밖의 링크(알림 등)', org: 'KINS' },
    { event: 'out_nssc', label: '원자력안전위원회 보도자료', org: '원안위' },
    { event: 'out_nsic', label: 'NSIC 사례집', org: '기타' },
    { event: 'out_lawbot', label: '법령 챗봇 화면(알림에서 바로)', org: '기타' },
];

/** 주소에서 출처 사건 이름을 정한다. 우리 목록에 없는 곳이면 null — 기록하지 않는다. */
export function outEventOf(url: string): string | null {
    let host: string;
    try {
        host = new URL(url, 'https://radsafety.kr').hostname;
    } catch {
        return null;
    }
    if (host.endsWith('kins.re.kr')) return 'out_kins';
    if (host.endsWith('nssc.go.kr')) return 'out_nssc';
    if (host.includes('nsic')) return 'out_nsic';
    if (host.includes('radsafety-lawbot')) return 'out_lawbot';
    return null;
}
