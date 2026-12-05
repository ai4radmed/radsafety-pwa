export const prerender = false;

/**
 * GET /api/lawbot-pass — 승인된 회원을 법령 챗봇으로 들여보낸다. 명세: .spec/src/pages/api/lawbot-pass.md
 *
 * 첫 화면 「법령 챗봇」 카드가 여기를 가리킨다. 로그인 + 가입 승인(profiles.status = 'active')을
 * 서버에서 확인한 뒤, 입장권을 붙여 챗봇으로 돌려보낸다. 챗봇은 회원별 하루 질문 횟수를 센다.
 */

import type { APIRoute } from 'astro';
import { createSupabaseServerClient, supabaseAdmin } from '../../lib/supabase-server';
import { createLogger } from '../../lib/logger';
import { LAWBOT_URL } from '../../consts';
import { makePass } from '../../lib/lawbot-pass';
import { recordUsage } from '../../lib/usage/record';
import { isAdminDevice } from '../../lib/usage/optout';

const logger = createLogger('api-lawbot-pass');

// Vercel 은 런타임 env 를 import.meta.env 에 인라인하지 않을 수 있어 process.env 로 폴백(health.ts 와 동일).
const PASS_SECRET =
    import.meta.env.LAWBOT_PASS_SECRET || (typeof process !== 'undefined' ? process.env.LAWBOT_PASS_SECRET : undefined);

function page(status: number, message: string): Response {
    const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>법령 챗봇</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.6"><h1 style="font-size:1.2rem">법령 챗봇</h1><p>${message}</p><p><a href="/">RadSafety 첫 화면으로</a></p></body></html>`;
    return new Response(html, {
        status,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
}

export const GET: APIRoute = async ({ request, cookies, redirect }) => {
    const supabase = createSupabaseServerClient(request, cookies);
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return redirect('/login', 302);

    const { data: profile, error } = await supabaseAdmin
        .from('profiles')
        .select('status')
        .eq('id', user.id)
        .maybeSingle();
    if (error) {
        logger.error('회원 상태 조회 실패', { error, userId: user.id });
        return page(503, '지금은 회원 상태를 확인할 수 없습니다. 잠시 뒤 다시 시도해 주십시오.');
    }
    if (profile?.status !== 'active') {
        return page(403, '법령 챗봇은 가입이 승인된 회원이 이용할 수 있습니다. 승인 후 다시 눌러 주십시오.');
    }
    if (!PASS_SECRET || PASS_SECRET.length < 16) {
        logger.error('LAWBOT_PASS_SECRET 미설정 — 입장권을 만들 수 없다');
        return page(503, '법령 챗봇 연결이 아직 설정되지 않았습니다. 관리자에게 알려 주십시오.');
    }

    // 챗봇은 다른 사이트라 앱의 화면 조회에 안 잡힌다 — 입장 횟수는 여기서 센다(던지지 않는다).
    const adminDevice = isAdminDevice(request);
    await recordUsage({ event: 'lawbot_enter', userId: user.id, adminDevice });

    return new Response(null, {
        status: 302,
        headers: {
            // a=1 — 관리자 기기에서 온 입장. 챗봇이 그 브라우저의 이용을 '관리자'로 따로 센다(집계용, 권한과 무관).
            Location: `${LAWBOT_URL}/enter?pass=${makePass(PASS_SECRET, user.id)}${adminDevice ? '&a=1' : ''}`,
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
        },
    });
};
