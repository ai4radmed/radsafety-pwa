/**
 * 이번 로그인에 쓴 수단 — 명세: .spec/src/lib/login-method.md
 *
 * `app_metadata.provider` 는 계정을 처음 만든 수단이라, 아이디(email)로 만든 뒤 카카오를 연결한 계정은
 * 카카오로 들어와도 'email' 이다. 이번 세션의 수단은 접근 토큰의 `amr`(인증 방법 기록)에 있다 —
 * 가장 최근 항목이 'oauth' 면 카카오(이 앱의 OAuth 는 카카오뿐), 'password' 면 아이디.
 * 토큰을 못 읽으면 null — 부르는 쪽이 종전 기준(provider)으로 돌아간다.
 */
export type LoginMethod = 'kakao' | 'id';

export function loginMethodFromToken(accessToken: string | null | undefined): LoginMethod | null {
    try {
        const part = (accessToken ?? '').split('.')[1];
        if (!part) return null;
        const json = atob(
            part
                .replace(/-/g, '+')
                .replace(/_/g, '/')
                .padEnd(Math.ceil(part.length / 4) * 4, '='),
        );
        const amr = (JSON.parse(json) as { amr?: { method?: string; timestamp?: number }[] }).amr;
        if (!Array.isArray(amr) || amr.length === 0) return null;
        const latest = [...amr].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))[0]?.method;
        if (latest === 'oauth') return 'kakao';
        if (latest === 'password') return 'id';
        return null;
    } catch {
        return null;
    }
}
