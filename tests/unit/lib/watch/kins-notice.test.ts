import { describe, it, expect, vi } from 'vitest';
import {
    normalizeNoticeRows,
    fetchNoticeItems,
    isOperationalNotice,
    kinsNoticeSource,
    KINS_NOTICE_LIST_URL,
    type NoticeRow,
} from '../../../../src/lib/watch/sources/kins-notice';

// 2026-12-03 실측 응답 형태를 축약한 픽스처.
const row = (over: Partial<NoticeRow> = {}): NoticeRow => ({
    nttId: '5086001',
    nttNo: '556',
    nttSj: '방사선작업종사자 건강진단 관련 법령 개정 및 서식 변경 안내(7/9 시행)',
    atchFileId: 'FILE_000000015700001',
    notiYn: '',
    frstRegistPnttm: '2026-07-07',
    useAt: 'Y',
    ...over,
});

describe('watch/sources kins-notice', () => {
    it('게시물 id 를 키로, 제목·첨부만 지문에 넣는다', () => {
        const [it1] = normalizeNoticeRows({ pageInfo: { rowCount: 1 }, notiList: [row()] });
        expect(it1.externalId).toBe('5086001');
        expect(it1.category).toBeNull();
        expect(it1.detail).toEqual({ nttNo: '556', regDt: '2026-07-07' });
        const base = it1.fingerprint;
        const fp = (over: Partial<NoticeRow>) => normalizeNoticeRows({ notiList: [row(over)] })[0].fingerprint;
        expect(fp({ nttSj: '제목 수정' })).not.toBe(base);
        expect(fp({ atchFileId: 'FILE_NEW' })).not.toBe(base);
        // 중요 표시·등록일 표기는 알릴 변화가 아니다
        expect(fp({ notiYn: '중요' })).toBe(base);
        expect(fp({ frstRegistPnttm: '2026-07-08' })).toBe(base);
    });

    it('rowCount 와 건수가 어긋나면 잘린 응답으로 보고 실패한다', () => {
        expect(() => normalizeNoticeRows({ pageInfo: { rowCount: 2 }, notiList: [row()] })).toThrow('응답 불일치');
    });

    it('운영 공지(운영 시간·휴무·중단·장애·이전)는 회원 알림에서 뺀다', () => {
        for (const t of [
            '방사선애로기술지원센터 운영 시간 안내(11/19)',
            '방사선애로기술지원센터 휴무 안내(5/1,5/6)',
            '방사선안전관리통합정보망 점검으로 인한 서비스 일시 중지 안내',
            '장비 유지보수에 따른 RASIS 이용 일시 중단 안내(11/17 20:00~02:00)',
            '허가증/신고필증 출력기능 장애 알림(11/15, 조치완료)',
            '원자력안전위원회 이전 안내',
        ]) {
            expect(isOperationalNotice(t)).toBe(true);
        }
        // "점검"·"중단" 낱말이 들어 있어도 업무 공지는 남긴다
        for (const t of [
            '방사선작업종사자 건강진단 관련 법령 개정 및 서식 변경 안내(7/9 시행)',
            '2025 정기검사(서면) 자체점검 기록부 작성 양식',
            '(개정사항) 신고대상 밀봉선원 누설점검 이행 안내',
            '2026년도 방사선분야 정기검사 실시 안내(1차 착수)',
            '코로나19 확산 예방을 위한 2020년 RASIS 사용자교육 잠정 중단 안내',
        ]) {
            expect(isOperationalNotice(t)).toBe(false);
        }
        const items = normalizeNoticeRows({
            notiList: [row(), row({ nttId: '2', nttSj: '방사선애로기술지원센터 운영 시간 안내(9/30)' })],
        });
        expect(items.filter(kinsNoticeSource.memberFilter!).map((i) => i.externalId)).toEqual(['5086001']);
    });

    it('fetch 는 공지 게시판 id 로 목록 API 에 POST', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ pageInfo: { rowCount: 1 }, notiList: [row()] }),
        });
        await fetchNoticeItems(fetchMock as unknown as typeof fetch);
        expect(fetchMock.mock.calls[0][0]).toBe(KINS_NOTICE_LIST_URL);
        expect(String(fetchMock.mock.calls[0][1].body)).toContain('bbsId=BBSMSTR_000000000010');
        expect(kinsNoticeSource.id).toBe('kins-notice');
        expect(kinsNoticeSource.guide).toContain('포털 → 알림마당 → 공지사항');
    });
});
