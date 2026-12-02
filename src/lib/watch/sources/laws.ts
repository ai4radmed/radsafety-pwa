/**
 * 법령 소식 어댑터 2종 — 공포된 개정(시행 대기)과 입법예고·행정예고. 명세: .spec/src/lib/watch/sources/laws.md
 *
 * 자료는 법령 챗봇 쪽(radsafety-laws 일일 수집 → radsafety-lawbot)이 이미 만든다. 여기서는 그 목록을 읽어
 * "어제 없던 것"을 회원에게 알리기만 한다. 법제처가 공포·공고한 사실이라 사람 검토 없이 자동으로 알린다
 * (2026-12-02 Dr. Ben 결정 — 원안위 속보처럼 판단이 필요한 내용이 아니고, 검토를 기다리다 늦는 손해가 더 크다).
 *
 * 둘 다 window 모드: 목록에서 빠지는 것은 삭제가 아니라 "시행됨"·"기간 지남"이다.
 */

import type { WatchItem, WatchSource } from '../types';
import { sha256 } from './kins-sos';

const UA = 'RadSafety-watch/1.0 (+https://radsafety.kr)';

// ── 공포된 개정(시행 대기) ─────────────────────────────────────────────────────

export const LAWS_UPCOMING_URL = 'https://radsafety-lawbot.vercel.app/api/upcoming.json';
export const LAWS_UPCOMING_PAGE = 'https://radsafety-lawbot.vercel.app/upcoming';

export interface UpcomingRow {
    id: string; // '원자력안전법|제53조의3|2027-01-01'
    date: string;
    title: string;
    kind: string; // 개정 | 신설 | 삭제
    cls: string; // medical | new(분류 전) | other(원자로·핵연료 등)
    note?: string;
    hash: string; // 바뀌는 문장의 지문
}

export function normalizeUpcoming(payload: { items?: UpcomingRow[] }): WatchItem[] {
    if (!Array.isArray(payload.items)) throw new Error('개정 예정 응답 형식 불일치(items 없음)');
    return payload.items.map((r) => ({
        externalId: r.id,
        title: `${r.title} — ${r.date} 시행`,
        category: r.cls === 'new' ? `${r.kind} · 분류 전` : r.kind,
        // 주제 분류(cls)·설명(note)은 사람이 나중에 붙이는 것이라 지문에 넣지 않는다 — 딱지만 바뀌어도 "수정" 알림이 가면 잡음.
        fingerprint: sha256([r.id, r.kind, r.hash].join('')),
        detail: { cls: r.cls, ...(r.note ? { note: r.note } : {}) },
    }));
}

export async function fetchUpcomingItems(fetchImpl: typeof fetch = fetch): Promise<WatchItem[]> {
    const res = await fetchImpl(LAWS_UPCOMING_URL, {
        headers: { 'user-agent': UA },
        signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`개정 예정 HTTP ${res.status}`);
    return normalizeUpcoming((await res.json()) as { items?: UpcomingRow[] });
}

export const lawsUpcomingSource: WatchSource = {
    id: 'laws-upcoming',
    label: '법령 개정 예정(공포됨)',
    guide: '법령 챗봇 → 개정 예정 (바뀌는 문장 비교)',
    link: LAWS_UPCOMING_PAGE,
    mode: 'window',
    // 원자로·핵연료 등 의료기관 밖으로 분류된 것은 알리지 않는다. 아직 분류 전(new)인 새 개정은 알린다 — 검토를 기다리느라 숨지 않게.
    memberFilter: (item) => item.detail?.cls !== 'other',
    fetchItems: () => fetchUpcomingItems(),
};

// ── 입법예고·행정예고(공포 전) ─────────────────────────────────────────────────

export const LAWS_PRENOTICE_URL =
    'https://raw.githubusercontent.com/RadiationSafetyNM/radsafety-laws/main/data/prenotice.json';

export interface PrenoticeRow {
    id: string; // 'ogLmPp-89718'
    kind: string; // 입법예고 | 행정예고
    title: string;
    agency?: string;
    start?: string;
    end?: string;
    topic?: string; // ri-medical | other
    link?: string;
}

export function normalizePrenotice(payload: { items?: PrenoticeRow[] }): WatchItem[] {
    if (!Array.isArray(payload.items)) throw new Error('입법예고 응답 형식 불일치(items 없음)');
    return payload.items.map((r) => ({
        externalId: r.id,
        title: `${r.title}${r.end ? ` — 의견 제출 ${r.end} 까지` : ''}`,
        category: `${r.kind} · 확정 아님`,
        // 진행 단계(법제처심사 등)·예고 기간 종료는 지문에 넣지 않는다 — 날마다 바뀌어 "수정" 알림이 쏟아진다.
        fingerprint: sha256([r.id, r.title, r.start, r.end].map((s) => s ?? '').join('')),
        detail: { topic: r.topic ?? '', ...(r.link ? { url: r.link } : {}) },
    }));
}

export async function fetchPrenoticeItems(fetchImpl: typeof fetch = fetch): Promise<WatchItem[]> {
    const res = await fetchImpl(LAWS_PRENOTICE_URL, {
        headers: { 'user-agent': UA },
        signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`입법예고 HTTP ${res.status}`);
    return normalizePrenotice((await res.json()) as { items?: PrenoticeRow[] });
}

export const lawsPrenoticeSource: WatchSource = {
    id: 'laws-prenotice',
    label: '입법예고·행정예고(확정 아님)',
    guide: '법령 챗봇 → 개정 예정 → 입법예고·행정예고',
    link: LAWS_UPCOMING_PAGE,
    mode: 'window',
    memberFilter: (item) => item.detail?.topic === 'ri-medical',
    fetchItems: () => fetchPrenoticeItems(),
};
