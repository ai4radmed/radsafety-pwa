/**
 * RASIS 공지사항 어댑터. 명세: .spec/src/lib/watch/sources/kins-notice.md
 *
 * SOS·간행물과 같은 구조(프레임 의존 화면 + 로그인 없는 목록 API). 2026-12-03 실측 257건(2010~),
 * 최근 5년은 연 20~30건. 법령 개정·서식 변경, 정기검사 안내, 지침 배포가 올라오는 창구다.
 * 상담센터 운영 시간·시스템 점검 같은 운영 공지가 약 1/8 섞여 있어 회원 알림에서는 뺀다.
 */

import type { WatchItem, WatchSource } from '../types';
import { sha256 } from './kins-sos';

export const KINS_NOTICE_LIST_URL = 'https://rasis.kins.re.kr/rsp/nob/pii/selectNotiblbordList.do';
const BBS_ID = 'BBSMSTR_000000000010';
const MENU_NO = '50000287';
const PAGE_SIZE = 500; // 2026-12-03 기준 257건. 한 페이지에 다 담는다(넘치면 rowCount 불일치로 실패 처리).

export interface NoticeRow {
    nttId: string;
    nttNo?: string;
    nttSj: string;
    atchFileId?: string;
    notiYn?: string;
    frstRegistPnttm?: string;
    useAt?: string;
}

interface NoticeResponse {
    pageInfo?: { rowCount?: number };
    notiList?: NoticeRow[];
}

/** 회원에게 알릴 필요가 없는 운영 공지(상담센터 운영 시간·휴무, 시스템 중단·장애, 기관 이전). */
const OPERATIONAL = /운영 ?시간|휴무|상담시스템|일시 ?(중지|중단)|서비스 ?중지|장애|로그인 오류|이전 안내/;

export function isOperationalNotice(title: string): boolean {
    return OPERATIONAL.test(title);
}

export function normalizeNoticeRows(payload: NoticeResponse): WatchItem[] {
    const all = payload.notiList ?? [];
    const expected = payload.pageInfo?.rowCount;
    if (typeof expected === 'number' && expected !== all.length) {
        throw new Error(`KINS 공지사항 응답 불일치: rowCount=${expected}, rows=${all.length}`);
    }
    return all
        .filter((r) => (r.useAt || 'Y') !== 'N')
        .map((r) => ({
            externalId: String(r.nttId),
            title: (r.nttSj || '').trim(),
            category: (r.notiYn || '').trim() || null,
            // 조회수·수정일은 넣지 않는다(읽기만 해도 바뀌는 잡음). 제목이나 첨부가 바뀌면 "수정".
            fingerprint: sha256([r.nttSj, r.atchFileId].map((s) => s ?? '').join('')),
            detail: {
                nttNo: String(r.nttNo ?? ''),
                regDt: String(r.frstRegistPnttm ?? ''),
            },
        }));
}

export async function fetchNoticeItems(fetchImpl: typeof fetch = fetch): Promise<WatchItem[]> {
    const body = new URLSearchParams({
        radLrgMenuCd: 'RSP',
        searchTy: 'NTT_SJ',
        searchKeyword: '',
        bbsId: BBS_ID,
        nttId: '',
        pageIndex: '1',
        pageSize: String(PAGE_SIZE),
        menuNo: MENU_NO,
    });
    const res = await fetchImpl(KINS_NOTICE_LIST_URL, {
        method: 'POST',
        headers: {
            'content-type': 'application/x-www-form-urlencoded',
            'x-requested-with': 'XMLHttpRequest',
            referer: 'https://rasis.kins.re.kr/',
            'user-agent': 'RadSafety-watch/1.0 (+https://radsafety.kr/kins)',
        },
        body,
        signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`KINS 공지사항 HTTP ${res.status}`);
    const payload = (await res.json()) as NoticeResponse;
    return normalizeNoticeRows(payload);
}

export const kinsNoticeSource: WatchSource = {
    id: 'kins-notice',
    label: 'KINS 공지사항',
    guide: 'RASIS 메인 → 포털 → 알림마당 → 공지사항',
    link: '/kins',
    memberFilter: (item) => !isOperationalNotice(item.title),
    fetchItems: () => fetchNoticeItems(),
};
