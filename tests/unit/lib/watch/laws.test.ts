import { describe, it, expect, vi } from 'vitest';
import {
    normalizeUpcoming,
    normalizePrenotice,
    fetchUpcomingItems,
    fetchPrenoticeItems,
    lawsUpcomingSource,
    lawsAmendedSource,
    normalizeAmended,
    fetchAmendedItems,
    LAWS_AMENDED_URL,
    lawsPrenoticeSource,
    LAWS_UPCOMING_URL,
    LAWS_PRENOTICE_URL,
    type UpcomingRow,
    type PrenoticeRow,
} from '../../../../src/lib/watch/sources/laws';
import { buildMemberNotification } from '../../../../src/lib/watch/notify';

// 명세: .spec/src/lib/watch/sources/laws.md — 2026-12-02 실측 응답 형태를 축약한 픽스처.
const up = (over: Partial<UpcomingRow> = {}): UpcomingRow => ({
    id: '원자력안전법|제53조의3|2027-01-01',
    date: '2027-01-01',
    title: '원자력안전법 제53조의3(방사선안전관리자)',
    kind: '개정',
    cls: 'medical',
    note: "방사선안전관리자를 '방사선작업종사자 중'에서 선임하도록 명시합니다.",
    hash: '275456f65a988063',
    ...over,
});

const pre = (over: Partial<PrenoticeRow> = {}): PrenoticeRow => ({
    id: 'ogLmPp-88888',
    kind: '입법예고',
    title: '원자력안전법 시행령 일부개정령안',
    agency: '원자력안전위원회',
    start: '2026-09-18',
    end: '2026-10-28',
    topic: 'ri-medical',
    link: 'https://opinion.lawmaking.go.kr/gcom/ogLmPp/88888',
    ...over,
});

describe('watch/sources laws-upcoming', () => {
    it('조문 제목에 시행일을 붙이고, 분류 전(new)은 category 에 표시한다', () => {
        const [a, b] = normalizeUpcoming({ items: [up(), up({ id: 'x|제1조|2027-03-16', cls: 'new' })] });
        expect(a.externalId).toBe('원자력안전법|제53조의3|2027-01-01');
        expect(a.title).toBe('원자력안전법 제53조의3(방사선안전관리자) — 2027-01-01 시행');
        expect(a.category).toBe('개정');
        expect(b.category).toBe('개정 · 분류 전');
    });

    it('지문 — 바뀌는 문장(hash)이 달라지면 바뀌고, 주제 분류·설명만 달라지면 그대로다', () => {
        const [base] = normalizeUpcoming({ items: [up()] });
        const [relabeled] = normalizeUpcoming({ items: [up({ cls: 'other', note: '다른 설명' })] });
        const [reamended] = normalizeUpcoming({ items: [up({ hash: 'ffff' })] });
        expect(relabeled.fingerprint).toBe(base.fingerprint);
        expect(reamended.fingerprint).not.toBe(base.fingerprint);
    });

    it('회원 필터 — other 만 빼고 medical·new 는 알린다. window 모드', () => {
        const [m, n, o] = normalizeUpcoming({
            items: [up(), up({ id: 'b', cls: 'new' }), up({ id: 'c', cls: 'other' })],
        });
        expect(lawsUpcomingSource.id).toBe('laws-upcoming');
        expect(lawsUpcomingSource.mode).toBe('window');
        expect(lawsUpcomingSource.memberFilter!(m)).toBe(true);
        expect(lawsUpcomingSource.memberFilter!(n)).toBe(true);
        expect(lawsUpcomingSource.memberFilter!(o)).toBe(false);
    });

    it('fetch — items 가 없거나 HTTP 오류면 throw', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [up()] }) });
        expect(await fetchUpcomingItems(fetchMock as unknown as typeof fetch)).toHaveLength(1);
        expect(fetchMock.mock.calls[0][0]).toBe(LAWS_UPCOMING_URL);

        fetchMock.mockResolvedValue({ ok: true, json: async () => ({ error: '목록을 만들지 못했습니다' }) });
        await expect(fetchUpcomingItems(fetchMock as unknown as typeof fetch)).rejects.toThrow('형식 불일치');
        fetchMock.mockResolvedValue({ ok: false, status: 502 });
        await expect(fetchUpcomingItems(fetchMock as unknown as typeof fetch)).rejects.toThrow('HTTP 502');
    });

    it('회원 알림 문안 — 관련 건만 세고 other 는 빠진다', () => {
        const items = normalizeUpcoming({ items: [up(), up({ id: 'c', title: '원자로 조문', cls: 'other' })] });
        const note = buildMemberNotification(lawsUpcomingSource, {
            source: 'laws-upcoming',
            label: lawsUpcomingSource.label,
            status: 'ok',
            count: 2,
            added: items,
            changed: [],
            removed: [],
            consecutiveFailures: 0,
        });
        expect(note!.title).toBe('법령 개정 예정(공포됨) 신규 1건');
        expect(note!.message).toContain('개정 · 원자력안전법 제53조의3(방사선안전관리자) — 2027-01-01 시행');
        expect(note!.message).not.toContain('원자로 조문');
    });
});

describe('watch/sources laws-prenotice', () => {
    it('의견 제출 마감일과 "확정 아님"을 싣고, 원문 주소를 detail.url 로 넘긴다', () => {
        const [a] = normalizePrenotice({ items: [pre()] });
        expect(a.externalId).toBe('ogLmPp-88888');
        expect(a.title).toBe('원자력안전법 시행령 일부개정령안 — 의견 제출 2026-10-28 까지');
        expect(a.category).toBe('입법예고 · 확정 아님');
        expect(a.detail?.url).toBe('https://opinion.lawmaking.go.kr/gcom/ogLmPp/88888');
    });

    it('지문 — 제목·기간이 바뀌면 바뀌고, 그 밖의 필드(진행 단계 등)는 무관하다', () => {
        const [base] = normalizePrenotice({ items: [pre()] });
        const [staged] = normalizePrenotice({
            items: [{ ...pre(), stage: '법제처심사', open: false } as PrenoticeRow],
        });
        const [extended] = normalizePrenotice({ items: [pre({ end: '2026-11-10' })] });
        expect(staged.fingerprint).toBe(base.fingerprint);
        expect(extended.fingerprint).not.toBe(base.fingerprint);
    });

    it('회원 필터 — ri-medical 만. window 모드', () => {
        const [m, o] = normalizePrenotice({ items: [pre(), pre({ id: 'x', topic: 'other' })] });
        expect(lawsPrenoticeSource.id).toBe('laws-prenotice');
        expect(lawsPrenoticeSource.mode).toBe('window');
        expect(lawsPrenoticeSource.memberFilter!(m)).toBe(true);
        expect(lawsPrenoticeSource.memberFilter!(o)).toBe(false);
    });

    it('fetch — 공개 저장소 raw 주소를 읽고, items 가 없으면 throw', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [pre()] }) });
        expect(await fetchPrenoticeItems(fetchMock as unknown as typeof fetch)).toHaveLength(1);
        expect(fetchMock.mock.calls[0][0]).toBe(LAWS_PRENOTICE_URL);
        fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
        await expect(fetchPrenoticeItems(fetchMock as unknown as typeof fetch)).rejects.toThrow('형식 불일치');
    });
});

describe('watch/sources laws-amended', () => {
    const row = (over = {}) => ({
        id: 'a72f14e9b06',
        date: '2026-07-09',
        title: '원자력안전법 시행규칙 제121조(건강진단)',
        kind: '개정',
        cls: 'medical',
        hash: 'bf52e508931f254d',
        ...over,
    });

    it('조문·시행일 위치값을 키로, 전후 본문 지문은 변화 판정에 쓰지 않는다', () => {
        const [it1] = normalizeAmended({ items: [row()] });
        expect(it1.externalId).toBe('a72f14e9b06');
        expect(it1.title).toBe('원자력안전법 시행규칙 제121조(건강진단) — 2026-07-09 시행');
        expect(it1.category).toBe('개정');
        // 미러가 글을 다시 가공해 hash 가 흔들려도 "수정" 알림이 가지 않는다
        expect(normalizeAmended({ items: [row({ hash: 'ffff' })] })[0].fingerprint).toBe(it1.fingerprint);
        expect(() => normalizeAmended({})).toThrow('형식 불일치');
    });

    it('방사선 관련(medical)만 회원에게 알리고, 목록에서 빠지는 것은 삭제로 보지 않는다(window)', () => {
        const [m, o] = normalizeAmended({
            items: [row(), row({ id: 'b1', cls: 'other', title: '약사법 시행령 제3조' })],
        });
        expect(lawsAmendedSource.id).toBe('laws-amended');
        expect(lawsAmendedSource.mode).toBe('window');
        expect(lawsAmendedSource.memberFilter!(m)).toBe(true);
        expect(lawsAmendedSource.memberFilter!(o)).toBe(false);
        expect(lawsAmendedSource.link).toContain('/amended');
    });

    it('fetch 는 챗봇의 최근 개정 목록을 읽는다', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [row()] }) });
        const items = await fetchAmendedItems(fetchMock as unknown as typeof fetch);
        expect(fetchMock.mock.calls[0][0]).toBe(LAWS_AMENDED_URL);
        expect(items).toHaveLength(1);
    });
});
