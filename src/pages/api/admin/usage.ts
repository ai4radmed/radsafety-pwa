import type { APIRoute } from 'astro';
import { createSupabaseServerClient, supabaseAdmin } from '../../../lib/supabase-server';
import { kstDayKey, kstMonthKey, kstWeekKey } from '../../../lib/usage/record';
import { runUsageRollup } from '../../../lib/usage/rollup';
import { LAWBOT_URL } from '../../../consts';

export const prerender = false;

const WINDOW_DAYS = 30;

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
}

/**
 * GET /api/admin/usage — 관리자 사용 현황 데이터. 명세: .spec/src/pages/api/admin/usage.md
 *
 * 집계 표는 서비스 롤 전용(RLS 정책 없음)이라 브라우저가 직접 읽을 수 없다. 그래서 관리자
 * 확인을 거친 이 엔드포인트가 대신 읽어 준다 — 다른 관리자 화면과 같은 방식(화면은 fetch).
 *
 * **원시 이벤트는 내주지 않는다.** 집계본만이다. 화면에 필요한 것은 합계뿐이고, 원시를
 * 브라우저로 흘리면 시각·경로가 한자리에 모여 추정 가능성이 올라간다.
 */
export const GET: APIRoute = async ({ request, cookies }) => {
    const supabase = createSupabaseServerClient(request, cookies);
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return json({ error: '인증이 필요합니다.' }, 401);
    const { data: profile } = await supabase.from('profiles').select('is_admin').eq('id', user.id).maybeSingle();
    if (!profile?.is_admin) return json({ error: '관리자 권한이 필요합니다.' }, 403);

    if (!supabaseAdmin) return json({ error: '서버 설정 오류' }, 500);

    const now = new Date();

    // 화면을 열 때마다 집계를 한 번 다시 돌린다. 야간 작업만 믿으면 "오늘"이 낮 내내 0 으로 보여
    // 기록이 안 되는 것으로 읽힌다(2026-12-05 Dr. Ben). 집계는 몇 번을 돌려도 같은 결과이고
    // 던지지 않는다 — 실패하면 야간 집계분을 그대로 보여 주고 사유만 errors 에 싣는다.
    const refresh = await runUsageRollup({ now });

    const sinceDay = kstDayKey(new Date(now.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000));

    const [dailyRes, pageRes, activeRes] = await Promise.all([
        supabaseAdmin.from('usage_daily').select('day, event, who, count, unique_actors').gte('day', sinceDay),
        supabaseAdmin
            .from('usage_page_daily')
            .select('day, page, event, who, count, unique_actors')
            .gte('day', sinceDay),
        supabaseAdmin.from('usage_active').select('period, period_key, unique_actors'),
    ]);

    // 집계가 시작된 날 — 화면이 "언제부터의 숫자인가"를 밝히는 데 쓴다.
    const firstRes = await supabaseAdmin.from('usage_daily').select('day').order('day', { ascending: true }).limit(1);
    const firstDay = (firstRes.data?.[0] as { day?: string } | undefined)?.day ?? null;

    // 법령 챗봇 안의 이용 횟수 — 챗봇은 다른 사이트라 앱의 표에 없다. 챗봇이 센 합계를 서버끼리 읽어 온다.
    // 실패해도 앱 집계는 그대로 내준다(챗봇이 잠깐 안 되거나 표가 아직 없을 수 있다).
    let lawbot: { day: string; event: string; who: string; count: number }[] | null = null;
    let lawbotError: string | undefined;
    try {
        const secret =
            import.meta.env.LAWBOT_PASS_SECRET ||
            (typeof process !== 'undefined' ? process.env.LAWBOT_PASS_SECRET : undefined);
        if (!secret) throw new Error('연결 비밀값 미설정');
        const res = await fetch(`${LAWBOT_URL}/api/usage.json?days=${WINDOW_DAYS}`, {
            headers: { Authorization: `Bearer ${secret}`, 'user-agent': 'RadSafety-admin/1.0' },
            signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        lawbot = ((await res.json()) as { rows?: typeof lawbot }).rows ?? [];
    } catch (e) {
        lawbotError = `법령 챗봇 집계를 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`;
    }

    const active = activeRes.data ?? [];
    const pick = (period: string, key: string) =>
        active.find((a: { period: string; period_key: string }) => a.period === period && a.period_key === key)
            ?.unique_actors ?? 0;

    return json({
        windowDays: WINDOW_DAYS,
        since: sinceDay,
        today: { key: kstDayKey(now), actors: pick('day', kstDayKey(now)) },
        week: { key: kstWeekKey(now), actors: pick('week', kstWeekKey(now)) },
        month: { key: kstMonthKey(now), actors: pick('month', kstMonthKey(now)) },
        daily: dailyRes.data ?? [],
        pages: pageRes.data ?? [],
        firstDay,
        lawbot,
        refreshedAt: refresh.error ? null : now.toISOString(),
        errors: [
            refresh.error ? `방금 집계 실패(야간 집계분 표시): ${refresh.error}` : undefined,
            lawbotError,
            dailyRes.error?.message,
            pageRes.error?.message,
            activeRes.error?.message,
        ].filter(Boolean),
    });
};
