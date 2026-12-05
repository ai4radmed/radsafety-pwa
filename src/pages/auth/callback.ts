import { isAdminDevice } from '../../lib/usage/optout';
import type { APIRoute } from 'astro';
import { createSupabaseServerClient, supabaseAdmin } from '../../lib/supabase-server';
import { createLogger } from '../../lib/logger';
import { recordUsage } from '../../lib/usage/record';

export const prerender = false;

const logger = createLogger('auth-callback');

/**
 * 카카오로 처음 가입한 직후에는 `auth.users.email` 에 카카오가 넘겨준 실제 이메일이 들어 있다.
 * 첫 접속 게이트(claimUsername)가 `<아이디>@radsafety.invalid` 로 바꾸지만, 아이디를 정하지 않고
 * 나가면 실제 이메일이 그대로 남는다. 그 틈을 닫는다 — 로그인 직후 곧바로 임시 가짜 주소로 바꾼다.
 * 이미 가짜 주소(`@radsafety.invalid`)거나 시험 계정(`@radsafety.kr`)이면 건드리지 않는다.
 * 실패해도 로그인은 계속된다(다음 로그인 때 다시 시도). 이름 등 부가 정보는 DB 트리거가 지운다
 * (sql_query/migrate_strip_auth_personal.sql).
 */
export function placeholderEmail(userId: string): string {
    return `u_${userId.slice(0, 8)}@radsafety.invalid`;
}
export function needsEmailScrub(email: string | null | undefined): boolean {
    return !!email && !email.endsWith('@radsafety.invalid') && !email.endsWith('@radsafety.kr');
}

export const GET: APIRoute = async ({ request, cookies, redirect }) => {
    const url = new URL(request.url);
    const code = url.searchParams.get('code');
    const next = url.searchParams.get('next') ?? '/mypage';

    if (code) {
        const supabase = createSupabaseServerClient(request, cookies);
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);

        if (!error) {
            // 카카오 로그인 성공은 서버가 본다 — 클라이언트보다 정확하다(U-3).
            // 비밀번호 로그인은 브라우저에서 끝나므로 그쪽은 /api/track 으로 온다.
            await recordUsage({
                event: 'login',
                props: { method: 'kakao' },
                userId: data?.user?.id ?? null,
                adminDevice: isAdminDevice(request),
            });
            const u = data?.user;
            if (u && needsEmailScrub(u.email) && supabaseAdmin) {
                try {
                    const { error: scrubError } = await supabaseAdmin.auth.admin.updateUserById(u.id, {
                        email: placeholderEmail(u.id),
                        email_confirm: true,
                    });
                    if (scrubError) logger.warn('가입 직후 이메일 교체 실패', { error: scrubError.message });
                } catch (e) {
                    logger.warn('가입 직후 이메일 교체 실패', { error: (e as Error).message });
                }
            }
            return redirect(next);
        }
    }

    return redirect('/login');
};
