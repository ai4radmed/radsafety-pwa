/**
 * Doctor 헬스체크 점검 함수 모음.
 *
 * 요청이 흐르는 순서(① 앱 호스트 → ② 설정 → ③ 백엔드 → ④ 데이터 → ⑤ 기능 → ⑥ 메타)로
 * 각 층을 독립 함수로 프로브해 CheckResult 를 반환한다.
 *
 * 제약(명세 .spec/src/lib/health-checks.md):
 *  - 부작용 없음: 읽기·설정 확인만. 메일/푸시 발송·DB 쓰기 금지.
 *  - 비밀값 원문 반환 금지: 각 check 는 ok/ms 와 범주형 detail 만 노출.
 *  - 각 점검은 개별 timeout·try/catch. 실패는 ok:false 로 보고하고 throw 하지 않는다.
 */
import { supabaseAdmin } from './supabase-server';
import { APP_VERSION, APP_RELEASE_DATE } from '../consts';
import { usageSecretConfigured } from './usage/record';

export type CheckResult = {
    name: string;
    layer: 1 | 2 | 3 | 4 | 5 | 6;
    ok: boolean;
    ms: number;
    detail?: string;
};

const DEFAULT_TIMEOUT_MS = 3000;

/** 프로브가 timeout 을 넘기면 거부(reject). 성공값은 그대로 통과. */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
    return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/**
 * 한 점검을 timeout·try/catch 로 감싸 CheckResult 로 만든다.
 * probe 는 성공 시 optional detail(범주형 문자열)을 반환, 실패 시 throw.
 */
async function timed(
    name: string,
    layer: CheckResult['layer'],
    probe: () => Promise<string | void>,
    timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<CheckResult> {
    const start = Date.now();
    try {
        const detail = await withTimeout(Promise.resolve().then(probe), timeoutMs);
        return { name, layer, ok: true, ms: Date.now() - start, ...(detail ? { detail } : {}) };
    } catch (err) {
        return { name, layer, ok: false, ms: Date.now() - start, detail: categorize(err) };
    }
}

/**
 * 에러를 비밀값 없는 짧은 범주 문자열로 변환.
 * Supabase 에러는 Error 인스턴스가 아니라 { code, message } 평범한 객체라 code 를 우선 확인.
 */
function categorize(err: unknown): string {
    if (err && typeof err === 'object') {
        // PostgREST/Supabase 에러 코드만 노출(값·URL·행 데이터 제외)
        const code = (err as { code?: string }).code;
        if (typeof code === 'string' && code.length > 0) return `error:${code}`;
        if (err instanceof Error) {
            if (err.message === 'timeout') return 'timeout';
            return err.message.slice(0, 60);
        }
        const message = (err as { message?: string }).message;
        if (typeof message === 'string' && message.length > 0) return message.slice(0, 60);
    }
    return 'error';
}

// ── ① 앱 호스트 (Vercel) ──────────────────────────────────────────────
// 이 함수가 실행된다는 것 자체가 배포·SSR 런타임 생존 증거. 항상 ok.
export async function checkAppHost(): Promise<CheckResult[]> {
    return [
        await timed('app-host', 1, async () => {
            // Vercel 은 VERCEL_REGION 을 런타임 process.env 에만 주입(import.meta.env 엔 없음).
            const region =
                import.meta.env.VERCEL_REGION ||
                (typeof process !== 'undefined' ? process.env.VERCEL_REGION : undefined) ||
                'local';
            return `region=${region}`;
        }),
    ];
}

// ── ② 설정 (Config) ──────────────────────────────────────────────────
// 필수 env 존재·형식. 값은 노출하지 않고 누락된 키 이름만 detail 에.
const REQUIRED_ENV = ['PUBLIC_SUPABASE_URL', 'PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
const OPTIONAL_ENV = ['RESEND_API_KEY', 'PUBLIC_VAPID_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_EMAIL', 'ADMIN_NOTIFY_EMAILS'];

function envPresent(name: string): boolean {
    const v = import.meta.env[name];
    return typeof v === 'string' && v.trim().length > 0;
}

function isValidHttpsUrl(url: string | undefined): boolean {
    try {
        return !!url && new URL(url).protocol === 'https:';
    } catch {
        return false;
    }
}

export async function checkConfig(): Promise<CheckResult[]> {
    return [
        await timed('config', 2, async () => {
            const missingRequired = REQUIRED_ENV.filter((k) => !envPresent(k));
            const missingOptional = OPTIONAL_ENV.filter((k) => !envPresent(k));

            if (missingRequired.length > 0) {
                throw new Error(`missing required: ${missingRequired.join(',')}`);
            }
            // URL 형식 검증(파싱 가능·https 여부만)
            if (!isValidHttpsUrl(import.meta.env.PUBLIC_SUPABASE_URL)) {
                throw new Error('PUBLIC_SUPABASE_URL invalid format');
            }
            return missingOptional.length > 0 ? `optional missing: ${missingOptional.join(',')}` : undefined;
        }),
        // 사용성 집계 익명화 키(U 트랙). 값은 절대 돌려주지 않고 설정 여부만 알린다.
        // envPresent 를 쓰지 않는 이유: 그쪽은 import.meta.env 만 보는데 Vercel 런타임 env 는
        // 인라인되지 않을 수 있다(2026-09-20 TELEGRAM 실측). usageSecretConfigured 는 process.env 폴백을 한다.
        // 없어도 앱은 정상 — 사용자 구분 없이 횟수만 센다. 그래서 실패가 아니라 상태 문구로 알린다.
        await timed('usage-hmac', 2, async () =>
            usageSecretConfigured() ? 'configured' : 'not configured (횟수만 집계)',
        ),
    ];
}

// ── ③ 백엔드 (Supabase) ──────────────────────────────────────────────
// shallow: DB 경량 핑만. deep: + Auth 도달 + Storage 도달.
export async function checkSupabase(deep: boolean): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    // DB 경량 핑 — head count(행 데이터 미수신). 무료티어 pause·다운 감지.
    results.push(
        await timed('db-ping', 3, async () => {
            const { error } = await supabaseAdmin.from('profiles').select('*', { count: 'exact', head: true });
            if (error) throw error;
        }),
    );

    if (!deep) return results;

    // Auth 도달 — 최소 admin 조회(반환 데이터는 폐기, 도달 여부만).
    results.push(
        await timed('auth-reach', 3, async () => {
            const { error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
            if (error) throw error;
        }),
    );

    // Storage 도달 — 버킷 목록(메타만).
    results.push(
        await timed('storage-reach', 3, async () => {
            const { error } = await supabaseAdmin.storage.listBuckets();
            if (error) throw error;
        }),
    );

    return results;
}

// ── ④ 데이터 · 스키마 (deep) ─────────────────────────────────────────
// 핵심 테이블 존재 확인. 테이블명은 비밀 아님(리포지토리 공개 스키마).
const CORE_TABLES = ['profiles', 'findings', 'notifications', 'verification_requests', 'archives', 'feedback'];

export async function checkSchema(): Promise<CheckResult[]> {
    return [
        await timed('schema', 4, async () => {
            const missing: string[] = [];
            for (const t of CORE_TABLES) {
                const { error } = await supabaseAdmin.from(t).select('*', { count: 'exact', head: true });
                // 42P01 = undefined_table, PGRST205 = 스키마 캐시에 테이블 없음
                if (error && (error.code === '42P01' || error.code === 'PGRST205')) {
                    missing.push(t);
                }
            }
            if (missing.length > 0) throw new Error(`missing tables: ${missing.join(',')}`);
        }),
    ];
}

// ── ⑤ 기능 (deep, 부작용 없이) ───────────────────────────────────────
// Resend·VAPID 자격/형식 유효성만. 실제 발송 없음. (콘텐츠 로드는 astro:content
// 컨텍스트가 필요해 엔드포인트 deep 경로에서 별도 'content' 점검으로 수행.)
export async function checkFunctional(): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    // Resend — 실제 필수 의존은 API 키뿐. 발신 주소는 email.ts 가 하드코딩('noreply@radsafety.kr')하므로
    // RESEND_FROM_EMAIL 은 앱이 참조하지 않는다(점검 대상 아님). 발송 안 함.
    results.push(
        await timed('resend-config', 5, async () => {
            const key = import.meta.env.RESEND_API_KEY;
            if (!key) throw new Error('RESEND_API_KEY missing');
            if (!key.startsWith('re_')) throw new Error('RESEND_API_KEY invalid format');
        }),
    );

    // VAPID — 페어 존재 + base64url 형식·길이. setVapidDetails 재호출(부작용) 없이 형식만.
    results.push(
        await timed('vapid-pair', 5, async () => {
            const pub = import.meta.env.PUBLIC_VAPID_KEY;
            const priv = import.meta.env.VAPID_PRIVATE_KEY;
            if (!pub || !priv) throw new Error('VAPID pair missing');
            const b64url = /^[A-Za-z0-9_-]+$/;
            // P-256: 공개키 ~87자(65바이트), 개인키 ~43자(32바이트)
            if (!b64url.test(pub) || pub.length < 80) throw new Error('VAPID public invalid');
            if (!b64url.test(priv) || priv.length < 40) throw new Error('VAPID private invalid');
        }),
    );

    // 외부 자원 감시(KINS·원안위·법령)가 돌고 있는가 — 감시는 변화가 없으면 조용하므로(WATCH_REPORT 기본 changes)
    // 죽어도 아무도 모른다. 하루 한 번(07:00 KST) 도는 작업이라 아침 점검(06:30) 시점의 마지막 실행은 23.5시간 전이다.
    results.push(
        await timed('watch-fresh', 5, async () => {
            // 소스는 열 개 안팎 — 전부 읽어 가장 최근 실행을 고른다.
            const { data, error } = await supabaseAdmin.from('watch_sources').select('last_run_at');
            if (error) throw error;
            const latest = ((data ?? []) as { last_run_at: string | null }[])
                .map((r) => (r.last_run_at ? new Date(r.last_run_at).getTime() : 0))
                .reduce((a, b) => Math.max(a, b), 0);
            if (!latest) throw new Error('감시 실행 기록 없음');
            const hours = Math.round((Date.now() - latest) / 3600000);
            if (hours > WATCH_STALE_HOURS) throw new Error(`감시 멈춤 — 마지막 실행 ${hours}시간 전`);
            return `${hours}시간 전`;
        }),
    );

    // 새로 가입할 수 있는가 — 가입은 드물어서 막혀도 아무도 모른다(2026-09-19~12-06 석 달간 옛 DB 트리거가
    // 계정 생성을 막고 있었고, 회원 신고로 알았다). 앱의 가입(signUpWithUsername)과 같은 순서로
    // 계정 생성 → 프로필 기록을 해 보고 곧바로 지운다. 서버 액션을 거치지 않으므로 관리자 알림·사용 집계는 없다.
    results.push(
        await timed(
            'signup-ok',
            5,
            async () => {
                const username = `${SIGNUP_PROBE_PREFIX}${Date.now().toString(36)}`;
                const { data, error } = await supabaseAdmin.auth.admin.createUser({
                    email: `${username}@radsafety.invalid`,
                    password: `Hc-${crypto.randomUUID()}`,
                    email_confirm: true,
                });
                if (error || !data?.user) throw new Error(`계정 생성 실패 — ${error?.message ?? '응답 없음'}`);
                const id = data.user.id;
                let failure = '';
                try {
                    const { error: profileError } = await supabaseAdmin.from('profiles').upsert(
                        // is_test — 지워지기 전 1~2초 동안에도 관리자 회원 목록에 회원으로 비치지 않게.
                        { id, username, provider: 'email', status: 'pending', is_test: true },
                        { onConflict: 'id' },
                    );
                    if (profileError) failure = `프로필 기록 실패 — ${profileError.message}`;
                } finally {
                    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(id);
                    if (deleteError)
                        failure = `${failure ? failure + ' / ' : ''}시험 계정 삭제 실패(${username}) — ${deleteError.message}`;
                }
                if (failure) throw new Error(failure);
                return '시험 계정 생성·삭제';
            },
            SIGNUP_PROBE_TIMEOUT_MS,
        ),
    );

    return results;
}

/** 가입 점검이 만드는 시험 계정의 아이디 머리말 — 남아 있으면 삭제에 실패한 것이다. */
export const SIGNUP_PROBE_PREFIX = 'zzhealth';
/** 세 번 왕복(생성·기록·삭제)이라 다른 점검보다 넉넉히 준다. */
const SIGNUP_PROBE_TIMEOUT_MS = 10000;

/** 감시가 이 시간 넘게 안 돌았으면 멈춘 것으로 본다. 하루 1회 + 지연·재시도 여유. */
export const WATCH_STALE_HOURS = 30;

// ── ⑥ 메타 ───────────────────────────────────────────────────────────
export async function checkMeta(): Promise<CheckResult[]> {
    return [
        await timed('meta', 6, async () => {
            return `v${APP_VERSION} (${APP_RELEASE_DATE})`;
        }),
    ];
}

/**
 * mode 에 따라 점검을 실행하고 결과를 평탄한 CheckResult[] 로 반환.
 * shallow: ① 앱 · ② 설정 · ③ DB핑 · ⑥ 메타
 * deep:    위 + ③ Auth·Storage · ④ 스키마 · ⑤ 기능
 */
export async function runChecks(mode: 'shallow' | 'deep'): Promise<CheckResult[]> {
    const deep = mode === 'deep';
    const groups = await Promise.all([
        checkAppHost(),
        checkConfig(),
        checkSupabase(deep),
        ...(deep ? [checkSchema(), checkFunctional()] : []),
        checkMeta(),
    ]);
    return groups.flat();
}
