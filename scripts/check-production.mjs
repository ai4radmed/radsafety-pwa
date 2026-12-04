#!/usr/bin/env node
/**
 * 운영 서버 헬스체크 스크립트
 *
 * 사용법: npm run check:production
 * 또는:   node scripts/check-production.mjs [URL] [--strict]
 *
 * 모드(자동 모니터용):
 *   --strict / HEALTH_STRICT=1  → degraded 도 실패(exit 1)로 처리해 알림이 가게 함.
 *   HEALTH_CHECK_TOKEN=<토큰>    → Doctor 를 ?deep=1(머신 인증)로 실행 → 스키마·Auth·Storage·기능까지.
 *
 * 배포 후 수동 체크리스트 3-1, 3-6, 3-7의 자동화 가능한 항목을 검증합니다.
 * 브라우저 없이 순수 HTTP 요청으로 확인하므로 빠르고 신뢰도가 높습니다.
 *
 * 검증 항목:
 * - HTTPS 인증서 유효성 및 만료 임박(≤7일 실패 / ≤21일 경고)
 * - www → apex 리다이렉트 (301/302/308 허용 — Vercel은 308을 기본값으로 사용)
 * - 주요 페이지 HTTP 200 응답
 * - /auth/confirm SSR 동작 (308 CDN 캐시 버그 감지)
 * - /auth/callback SSR 동작
 * - /manifest.webmanifest PWA 응답
 * - API 엔드포인트 응답 코드
 */

import { writeFileSync } from 'node:fs';
import { connect as tlsConnect } from 'node:tls';

const BASE_URL = process.argv[2] || 'https://radsafety.kr';
const WWW_URL = BASE_URL.replace('https://', 'https://www.');

// --summary=<path>: 결과를 기계가 읽을 JSON 으로 남긴다(아침 보고 발송용).
// 콘솔 출력은 사람용이라 파싱 대상이 아니므로, 보고 채널은 이 파일만 읽는다.
const SUMMARY_PATH = (process.argv.find((a) => a.startsWith('--summary=')) || '').split('=')[1] || '';

// 자동 모니터(GitHub Actions) 모드 —
// --strict (또는 HEALTH_STRICT=1): degraded 도 실패(exit 1)로 처리해 알림이 가게 한다.
//   (사람이 배포 전 로컬 실행할 땐 플래그 없이 → degraded 는 경고로만.)
// HEALTH_CHECK_TOKEN: 있으면 Doctor 를 ?deep=1 로 머신 인증 실행 → 스키마·Auth·Storage·기능까지 점검.
const STRICT = process.argv.includes('--strict') || process.env.HEALTH_STRICT === '1';
const HEALTH_CHECK_TOKEN = process.env.HEALTH_CHECK_TOKEN || '';

// ANSI 색상
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

let passed = 0;
let failed = 0;
let warned = 0;

// 보고 문안이 "무엇이" 깨졌는지 말할 수 있도록 라벨을 보존한다(집계 숫자만으론 부족).
const failures = [];
const warnings = [];
// Doctor 응답에서 얻는 메타(보고 머리말용) — 점검 실패 시엔 비어 있을 수 있다.
const doctorMeta = { version: null, mode: null };

// 섹션(점검 영역)별 집계 — 보고 문안이 "무엇을 점검했는지"를 영역별로 말할 수 있게 한다.
// key 는 보고 스크립트(health-report.mjs)와의 계약이므로 함부로 바꾸지 말 것.
let currentSectionKey = '';
const sectionStats = {}; // key → { name, ok, warn, fail }

// 정상일 때도 보고에 실을 구체 수치(인증서 잔여일·홈 응답속도 등).
const highlights = {};

function record(status, label, detail) {
    const s = sectionStats[currentSectionKey];
    if (!s) return;
    s[status === 'ok' ? 'ok' : status === 'warn' ? 'warn' : 'fail']++;
    // 세부 항목 라벨도 보존 — 보고가 "총 N건"을 넘어 항목명까지 나열할 수 있게.
    s.items.push({ status, label, detail });
}

function ok(label, detail = '') {
    console.log(`  ${GREEN}✓${RESET} ${label}${detail ? ` ${YELLOW}(${detail})${RESET}` : ''}`);
    passed++;
    record('ok', label, detail);
}

function fail(label, detail = '') {
    console.log(`  ${RED}✗ ${label}${detail ? ` — ${detail}` : ''}${RESET}`);
    failed++;
    failures.push({ label, detail });
    record('fail', label, detail);
}

function warn(label, detail = '') {
    console.log(`  ${YELLOW}⚠ ${label}${detail ? ` — ${detail}` : ''}${RESET}`);
    warned++;
    warnings.push({ label, detail });
    record('warn', label, detail);
}

function section(key, title) {
    console.log(`\n${BOLD}${CYAN}▶ ${title}${RESET}`);
    currentSectionKey = key;
    sectionStats[key] = { name: title, ok: 0, warn: 0, fail: 0, items: [] };
}

/**
 * HTTP 요청 (리다이렉트 미추적)
 */
async function fetchNoRedirect(url, options = {}) {
    const start = Date.now();
    try {
        const res = await fetch(url, {
            redirect: 'manual',
            signal: AbortSignal.timeout(10000),
            ...options,
        });
        const elapsed = Date.now() - start;
        return { status: res.status, headers: Object.fromEntries(res.headers), elapsed, ok: true };
    } catch (err) {
        const elapsed = Date.now() - start;
        return { status: 0, headers: {}, elapsed, ok: false, error: err.message };
    }
}

/**
 * HTTP 요청 (리다이렉트 추적)
 */
async function fetchFollow(url) {
    const start = Date.now();
    try {
        const res = await fetch(url, {
            redirect: 'follow',
            // 사용성 집계에서 빠지기 위해 스스로 무인 점검임을 밝힌다(src/lib/usage/monitor.ts).
            headers: { 'x-radsafety-monitor': 'check-production' },
            signal: AbortSignal.timeout(15000),
        });
        const elapsed = Date.now() - start;
        return { status: res.status, url: res.url, headers: Object.fromEntries(res.headers), elapsed, ok: true };
    } catch (err) {
        const elapsed = Date.now() - start;
        return { status: 0, url: '', headers: {}, elapsed, ok: false, error: err.message };
    }
}

// ──────────────────────────────────────────────────────────────
// 검증 섹션들
// ──────────────────────────────────────────────────────────────

async function checkHttps() {
    section('https', 'HTTPS 및 도메인');

    const res = await fetchFollow(BASE_URL);
    if (!res.ok) {
        fail('HTTPS 접속 실패', res.error);
        return;
    }
    if (res.status === 200) {
        ok(`${BASE_URL} → 200 OK`, `${res.elapsed}ms`);
    } else {
        fail(`${BASE_URL} → ${res.status}`, `${res.elapsed}ms`);
    }

    // HSTS 헤더 확인
    if (res.headers['strict-transport-security']) {
        ok('HSTS 헤더 존재');
    } else {
        warn('HSTS 헤더 없음 (보안 권고)');
    }
}

async function checkCertExpiry() {
    section('cert', 'TLS 인증서 만료');

    // fetch 는 인증서 상세를 노출하지 않으므로 tls 소켓으로 직접 조회한다.
    // Vercel 이 인증서를 자동 갱신하지만, 갱신 실패는 만료 당일까지 겉으로 드러나지 않는다 —
    // 그때는 앱 전체가 한꺼번에 죽으므로, 임박 단계에서 미리 알린다.
    const { hostname } = new URL(BASE_URL);
    let cert;
    try {
        cert = await new Promise((resolve, reject) => {
            const socket = tlsConnect({ host: hostname, port: 443, servername: hostname }, () => {
                const peer = socket.getPeerCertificate();
                socket.end();
                resolve(peer);
            });
            socket.setTimeout(10000, () => {
                socket.destroy();
                reject(new Error('TLS 연결 timeout (10s)'));
            });
            socket.on('error', reject);
        });
    } catch (err) {
        fail('TLS 인증서 조회 실패', err.message);
        return;
    }

    if (!cert || !cert.valid_to) {
        fail('인증서 정보 없음', 'getPeerCertificate 빈 응답');
        return;
    }

    const expiresAt = new Date(cert.valid_to);
    const daysLeft = Math.floor((expiresAt.getTime() - Date.now()) / 86_400_000);
    const expiryStr = expiresAt.toISOString().slice(0, 10);

    // 정상이어도 보고에 실을 수치 — "인증서 55일 남음"이 "통과 1건"보다 많은 것을 말해준다.
    highlights.certDaysLeft = daysLeft;
    highlights.certExpiry = expiryStr;

    if (daysLeft < 0) {
        fail(`인증서 만료됨 (${expiryStr})`, `${-daysLeft}일 경과`);
    } else if (daysLeft <= 7) {
        fail(`인증서 만료 임박 — ${daysLeft}일 남음 (${expiryStr})`, 'Vercel 자동 갱신 실패 여부 확인 필요');
    } else if (daysLeft <= 21) {
        warn(`인증서 만료 ${daysLeft}일 전 (${expiryStr})`, '자동 갱신이 보통 만료 전 처리 — 추이 관찰');
    } else {
        ok(`인증서 유효 — ${daysLeft}일 남음`, `만료일 ${expiryStr}`);
    }
}

async function checkWwwRedirect() {
    section('www', 'www → apex 리다이렉트');

    const res = await fetchNoRedirect(WWW_URL);
    if (!res.ok) {
        fail(`${WWW_URL} 접속 실패`, res.error);
        return;
    }

    const location = res.headers['location'] || '';

    if ([301, 302, 303, 307, 308].includes(res.status)) {
        if (location.includes('radsafety.kr') && !location.includes('www.')) {
            // Vercel은 도메인 리다이렉트에 308을 기본값으로 사용 — 정상으로 허용
            ok(`www → ${location}`, `${res.status} ${res.elapsed}ms`);
        } else {
            warn(`www 리다이렉트 목적지 확인 필요`, `${res.status} → ${location}`);
        }
    } else {
        warn(`www 응답 코드 예외`, `${res.status}, location: ${location}`);
    }
}

async function checkPublicPages() {
    section('public', '공개 페이지 HTTP 200 응답');

    const pages = [
        { path: '/', name: '홈페이지' },
        { path: '/login', name: '로그인 페이지' },
        { path: '/manifest.webmanifest', name: 'PWA Manifest' },
    ];

    for (const { path, name } of pages) {
        const res = await fetchFollow(`${BASE_URL}${path}`);
        if (!res.ok) {
            fail(`${name} (${path})`, res.error);
        } else if (res.status === 200) {
            ok(`${name} (${path})`, `${res.elapsed}ms`);
        } else {
            fail(`${name} (${path}) → ${res.status}`, `${res.elapsed}ms`);
        }
    }
}

async function checkProtectedPages() {
    section('protected', '보호 페이지 → 로그인 리다이렉트 (비로그인 HTTP)');

    // 서버사이드 리다이렉트는 SSR 페이지만 가능
    // 클라이언트 가드 페이지는 서버에서 200을 응답 후 JS로 리다이렉트하므로
    // HTTP 레벨에서는 200이 정상
    const pages = [
        { path: '/mypage', name: '마이페이지', expectRedirect: false },
        { path: '/notifications', name: '알림', expectRedirect: true }, // SSR에서 서버사이드 리다이렉트
    ];

    for (const { path, name, expectRedirect } of pages) {
        const res = await fetchNoRedirect(`${BASE_URL}${path}`);
        if (!res.ok) {
            fail(`${name} (${path})`, res.error);
            continue;
        }

        if (expectRedirect) {
            // SSR 서버사이드 리다이렉트: 302/303 예상
            const location = res.headers['location'] || '';
            if ([302, 303, 307].includes(res.status) && location.includes('/login')) {
                ok(`${name} → /login 서버사이드 리다이렉트`, `${res.status}`);
            } else {
                warn(`${name} 리다이렉트 응답 확인 필요`, `${res.status}, location: ${location}`);
            }
        } else {
            // 클라이언트 가드: 서버에서 200 응답 후 JS로 처리
            if (res.status === 200) {
                ok(`${name} → 200 (클라이언트 가드 정상)`, `${res.elapsed}ms`);
            } else {
                warn(`${name} 응답 코드 확인`, `${res.status}`);
            }
        }
    }
}

async function checkAuthEndpoints() {
    section('auth', '/auth 엔드포인트 SSR 동작 확인 (CDN 캐시 버그 감지)');

    // /auth/confirm 은 Stage C(이메일 OTP 로그인 제거, privacy_redesign_plan.md 1단계)로
    // 삭제됨 — 아래 /auth/callback 이 같은 CDN 308 캐시 패턴을 계속 감지한다.

    // /auth/callback — 파라미터 없으면 /login 리다이렉트
    {
        const res = await fetchNoRedirect(`${BASE_URL}/auth/callback`);
        if (!res.ok) {
            fail('/auth/callback 접속 실패', res.error);
        } else if (res.status === 308) {
            fail('/auth/callback → 308 영구 리다이렉트!', `CDN 캐시 장애 가능성`);
        } else if ([302, 303, 307, 200].includes(res.status)) {
            ok(`/auth/callback → ${res.status} SSR 정상`, `${res.elapsed}ms`);
        } else {
            warn(`/auth/callback → ${res.status}`, `${res.elapsed}ms`);
        }

        const ct = res.headers['content-type'] || '';
        if (ct.includes('application/json')) {
            fail('/auth/callback Content-Type이 JSON — prerender 문제 가능성');
        }
    }
}

async function checkApiEndpoints() {
    section('api', 'API 엔드포인트 응답 확인');

    // /api/archives/[id] — 존재하지 않는 ID로 404 예상 (500이면 서버 에러)
    {
        const res = await fetchFollow(`${BASE_URL}/api/archives/nonexistent-id-000`);
        if (!res.ok) {
            fail('/api/archives/[id] 접속 실패', res.error);
        } else if (res.status === 404) {
            ok('/api/archives/[id] → 404 (정상 — 존재하지 않는 ID)', `${res.elapsed}ms`);
        } else if (res.status === 500) {
            fail('/api/archives/[id] → 500 서버 에러', `${res.elapsed}ms`);
        } else {
            warn(`/api/archives/[id] → ${res.status}`, `${res.elapsed}ms`);
        }
    }
}

async function checkDoctorHealth() {
    section('doctor', 'Doctor 헬스체크 (/api/health)');

    // 토큰이 있으면 deep(?deep=1) 머신 인증으로 — 스키마·Auth·Storage·기능까지. 없으면 shallow.
    const deep = HEALTH_CHECK_TOKEN.length > 0;
    const healthUrl = `${BASE_URL}/api/health${deep ? '?deep=1' : ''}`;
    const headers = deep ? { 'x-health-token': HEALTH_CHECK_TOKEN } : {};

    const start = Date.now();
    let res;
    let body;
    try {
        res = await fetch(healthUrl, { headers, signal: AbortSignal.timeout(10000) });
        body = await res.json();
    } catch (err) {
        fail('/api/health 요청/파싱 실패', err.message);
        return;
    }
    const elapsed = Date.now() - start;

    // deep 인데 401/403 → 토큰 불일치/미설정(모니터 설정 오류). 조용히 넘기지 말고 실패로.
    if (deep && (res.status === 401 || res.status === 403)) {
        fail('deep 인증 실패 — HEALTH_CHECK_TOKEN 불일치(Vercel/CI secret 확인)', `HTTP ${res.status}`);
        return;
    }

    // 응답 헤더 — 동적 SSR 이 캐시되지 않아야 함
    const cacheControl = res.headers.get('cache-control') || '';
    if (cacheControl.includes('no-store')) {
        ok('Cache-Control: no-store');
    } else {
        warn('Cache-Control no-store 아님 — 캐시 착시 위험', cacheControl || '(없음)');
    }

    doctorMeta.version = body.version ?? null;
    doctorMeta.mode = body.mode ?? null;

    // 전체 상태
    if (body.status === 'ok') {
        ok(`전체 status=ok`, `${body.mode} · v${body.version} · ${elapsed}ms`);
    } else if (body.status === 'degraded') {
        const detail = `HTTP ${res.status} · ${elapsed}ms`;
        // strict(자동 모니터)에선 degraded 도 알림 대상 → 실패로 승격. 아니면 경고만.
        if (STRICT) {
            fail(`전체 status=degraded (부가 기능 이상 · strict)`, detail);
        } else {
            warn(`전체 status=degraded (핵심 정상, 부가 기능 이상)`, detail);
        }
    } else {
        fail(`전체 status=${body.status}`, `HTTP ${res.status} · ${elapsed}ms`);
    }

    // 개별 점검(app-host·config·db-ping·meta …)
    for (const c of body.checks || []) {
        if (c.ok) {
            ok(`[${c.layer}] ${c.name}`, `${c.ms}ms`);
        } else {
            fail(`[${c.layer}] ${c.name}`, c.detail || '');
        }
    }

    // ts 신선도 — 매 호출 계산 여부(정적 200·캐시 구별)
    if (body.ts) {
        const drift = Math.abs(Date.now() - new Date(body.ts).getTime());
        if (drift < 60_000) {
            ok('ts 신선 (요청 시각 근처)', `${drift}ms drift`);
        } else {
            warn('ts 오래됨 — 캐시 의심', `${Math.round(drift / 1000)}s drift`);
        }
    }

    // 비밀값 미노출 회귀 방지 — 실제 비밀 '값'(JWT 형태 eyJ...)만 검사.
    // env 변수 '이름'(SUPABASE_SERVICE_ROLE_KEY)은 값이 아니라 공개 변수명이므로 제외.
    const raw = JSON.stringify(body);
    if (/eyJ[A-Za-z0-9_-]{20,}/.test(raw)) {
        fail('응답 본문에 비밀값(JWT) 노출 의심');
    } else {
        ok('비밀값 미노출');
    }
}

async function checkResponseTimes() {
    section('speed', '주요 페이지 응답시간 (체감 성능)');

    const targets = [
        { path: '/', name: '홈페이지', warnMs: 1000, failMs: 3000 },
        { path: '/login', name: '로그인', warnMs: 1000, failMs: 3000 },
    ];

    for (const { path, name, warnMs, failMs } of targets) {
        const res = await fetchFollow(`${BASE_URL}${path}`);
        if (!res.ok) {
            fail(`${name} 응답시간 측정 실패`, res.error);
            continue;
        }
        if (path === '/') highlights.homeMs = res.elapsed; // 보고 문안용 체감 속도
        if (res.elapsed > failMs) {
            fail(`${name} 응답시간 ${res.elapsed}ms (${failMs}ms 초과)`, '서울 리전 확인 필요');
        } else if (res.elapsed > warnMs) {
            warn(`${name} 응답시간 ${res.elapsed}ms (${warnMs}ms 초과 — 느림)`, `목표: ${warnMs}ms 이하`);
        } else {
            ok(`${name} 응답시간 ${res.elapsed}ms`);
        }
    }
}

// ──────────────────────────────────────────────────────────────
// 법령 일일 수집(radsafety-laws) 실행 표지
// ──────────────────────────────────────────────────────────────
//
// 법령 챗봇의 자료는 고정 IP 서버 한 대가 매일 아침 모은다(radsafety-laws scripts/daily_effective.sh).
// 그 서버가 멈춰도 앱·챗봇은 멀쩡히 열리므로 아무도 모른 채 자료만 낡는다 → 여기서 함께 본다.
// 수집기는 끝날 때마다 data/collect-status.json 에 시각·실패 항목을 적어 푸시한다(공개 저장소, 인증 불필요).
// 점검(06:30)이 수집(07:10)보다 먼저 돌므로 정상이면 표지는 약 23시간 전 것이다 → 30시간을 넘으면 하루를 건너뛴 것.
const LAWS_STATUS_URL =
    'https://raw.githubusercontent.com/RadiationSafetyNM/radsafety-laws/main/data/collect-status.json';
const LAWS_STALE_HOURS = 30;

async function checkLawsCollect() {
    section('laws', '법령 일일 수집 (radsafety-laws)');
    let st;
    try {
        const res = await fetch(LAWS_STATUS_URL, { signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        st = await res.json();
    } catch (err) {
        fail('법령 수집 실행 표지 조회', err.message);
        return;
    }
    const hours = (Date.now() - new Date(st.at).getTime()) / 3600000;
    if (!Number.isFinite(hours)) {
        fail('법령 수집 실행 표지 조회', '시각을 읽을 수 없음');
    } else if (hours > LAWS_STALE_HOURS) {
        fail(`법령 수집 멈춤 — 마지막 실행 ${Math.round(hours)}시간 전`, `서버 ${st.host || '?'} 확인 필요`);
    } else {
        ok(`법령 수집 실행 — ${Math.round(hours)}시간 전`);
    }
    const w = Array.isArray(st.warnings) ? st.warnings : [];
    if (w.length) warn(`법령 수집 일부 실패 ${w.length}건`, w.join(' / '));
    else if (Number.isFinite(hours)) ok('법령 수집 항목 전부 성공');
}

// ──────────────────────────────────────────────────────────────
// 법령 챗봇(radsafety-lawbot)
// ──────────────────────────────────────────────────────────────
//
// 별개 프로젝트·별개 주소지만 회원에게는 같은 앱의 한 기능이다(홈 카드·법령 소식 알림이 가리킨다).
// 챗봇에는 자체 감시가 없어 멈춰도 알림이 없었다 → 같은 아침 점검에서 본다. 부작용 없는 조회만.
// LAWBOT_ACCESS_CODE(secret)가 있으면 실제 질문 1건까지 던진다 — 화면은 열리는데 답만 못 하는 장애
// (키 만료·월 지출 한도 소진)는 이것으로만 잡힌다. 없으면 그 항목은 건너뛴다.
const LAWBOT_URL = (process.env.LAWBOT_URL || 'https://radsafety-lawbot.vercel.app').replace(/\/$/, '');
const LAWBOT_ACCESS_CODE = process.env.LAWBOT_ACCESS_CODE || '';

async function checkLawbot() {
    section('lawbot', '법령 챗봇 (radsafety-lawbot)');
    const get = (path, init = {}) =>
        fetch(`${LAWBOT_URL}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...init });
    const attempt = async (label, fn) => {
        try {
            await fn();
        } catch (err) {
            fail(label, err.message);
        }
    };

    await attempt('챗봇 자가진단 (/api/health)', async () => {
        const res = await get('/api/health');
        const body = await res.json();
        if (body.ok === true) ok('챗봇 자가진단 (/api/health)');
        else fail('챗봇 자가진단 (/api/health)', `DB ${body.db} · Gemini ${body.gemini}`);
    });

    await attempt('챗봇 접근 코드 화면 (/enter)', async () => {
        const res = await get('/enter');
        if (res.status === 200) ok('챗봇 접근 코드 화면 (/enter)');
        else fail('챗봇 접근 코드 화면 (/enter)', `HTTP ${res.status}`);
    });

    // 문지기 — 코드 없이 질문 화면·질문 API 에 닿으면 비용이 드는 호출이 무방비로 열린 것이다.
    await attempt('챗봇 코드 없는 질문 차단', async () => {
        const page = await get('/');
        const api = await get('/api/ask', {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: LAWBOT_URL },
            body: JSON.stringify({ question: '점검' }),
        });
        if (page.status === 302 && api.status === 401) ok('챗봇 코드 없는 질문 차단');
        else fail('챗봇 코드 없는 질문 차단', `화면 HTTP ${page.status} · API HTTP ${api.status}`);
    });

    await attempt('챗봇 개정 예정 화면 (/upcoming)', async () => {
        const res = await get('/upcoming');
        if (res.status === 200) ok('챗봇 개정 예정 화면 (/upcoming)');
        else fail('챗봇 개정 예정 화면 (/upcoming)', `HTTP ${res.status}`);
    });

    // 회원 알림(watch laws-upcoming)이 읽는 목록. 비어 있으면 DB 인입이 끊겼거나 판본 연쇄가 깨진 것.
    await attempt('챗봇 개정 예정 목록 (/api/upcoming.json)', async () => {
        const res = await get('/api/upcoming.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const n = ((await res.json()).items || []).length;
        if (n > 0) ok(`챗봇 개정 예정 목록 ${n}건`);
        else fail('챗봇 개정 예정 목록 0건', '목록이 비어 있음');
    });

    if (!LAWBOT_ACCESS_CODE) {
        // 경고로 세면 secret 을 넣기 전까지 매일 "이상"이 된다 — 항목에서 빼고 콘솔에만 남긴다.
        console.log(`  ${YELLOW}- 챗봇 실제 질문 생략 (LAWBOT_ACCESS_CODE 미설정)${RESET}`);
        return;
    }
    await attempt('챗봇 실제 질문 1건', async () => {
        const enter = await get('/enter', {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded', origin: LAWBOT_URL },
            body: new URLSearchParams({ code: LAWBOT_ACCESS_CODE }),
        });
        const cookie = (enter.headers.get('set-cookie') || '').split(';')[0];
        if (enter.status !== 302 || !cookie) throw new Error(`접근 코드 통과 실패 (HTTP ${enter.status})`);
        const started = Date.now();
        const res = await get('/api/ask', {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: LAWBOT_URL, cookie },
            body: JSON.stringify({ question: '방사선작업종사자의 유효선량한도는?' }),
            signal: AbortSignal.timeout(60000),
        });
        const body = await res.json().catch(() => ({}));
        const sec = ((Date.now() - started) / 1000).toFixed(1);
        if (res.status === 429) {
            warn('챗봇 실제 질문 — 하루 한도에 막힘', body.error || '');
        } else if (res.ok && body.answer && (body.sources || []).length > 0) {
            ok(`챗봇 실제 질문 응답 ${sec}초`);
        } else {
            fail('챗봇 실제 질문 1건', `HTTP ${res.status} ${body.error || '답 또는 근거 조문 없음'}`);
        }
    });
}

// ──────────────────────────────────────────────────────────────
// 결과 요약 파일 (아침 보고 발송용)
// ──────────────────────────────────────────────────────────────

function writeSummary() {
    if (!SUMMARY_PATH) return;
    const summary = {
        ok: failed === 0,
        baseUrl: BASE_URL,
        checkedAt: new Date().toISOString(),
        strict: STRICT,
        deep: HEALTH_CHECK_TOKEN.length > 0,
        passed,
        warned,
        failed,
        failures,
        warnings,
        // 영역별 집계 + 구체 수치 — 보고 문안이 "N건 통과"를 넘어 영역별로 말할 수 있게.
        sections: Object.entries(sectionStats).map(([key, s]) => ({ key, ...s })),
        highlights,
        version: doctorMeta.version,
        mode: doctorMeta.mode,
    };
    try {
        writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2));
    } catch (err) {
        // 요약 저장 실패가 점검 결과(exit code)를 뒤집어선 안 된다 — 경고만 남기고 진행.
        console.error(`${YELLOW}요약 파일 저장 실패: ${err.message}${RESET}`);
    }
}

// ──────────────────────────────────────────────────────────────
// 메인 실행
// ──────────────────────────────────────────────────────────────

async function main() {
    console.log(`\n${BOLD}RadSafety 운영 서버 헬스체크${RESET}`);
    console.log(`대상: ${CYAN}${BASE_URL}${RESET}`);
    console.log(`시각: ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
    console.log('─'.repeat(50));

    await checkHttps();
    await checkCertExpiry();
    await checkWwwRedirect();
    await checkPublicPages();
    await checkProtectedPages();
    await checkAuthEndpoints();
    await checkApiEndpoints();
    await checkDoctorHealth();
    await checkResponseTimes();
    await checkLawsCollect();
    await checkLawbot();

    // 결과 요약
    console.log('\n' + '─'.repeat(50));
    console.log(`${BOLD}결과 요약${RESET}`);
    console.log(`  ${GREEN}통과: ${passed}건${RESET}`);
    if (warned > 0) console.log(`  ${YELLOW}경고: ${warned}건${RESET}`);
    if (failed > 0) console.log(`  ${RED}실패: ${failed}건${RESET}`);

    writeSummary();

    if (failed > 0) {
        console.log(`\n${RED}${BOLD}⚠ 실패 항목이 있습니다. 배포 전 확인이 필요합니다.${RESET}`);
        process.exit(1);
    } else if (warned > 0) {
        console.log(`\n${YELLOW}경고 항목을 확인하세요.${RESET}`);
        process.exit(0);
    } else {
        console.log(`\n${GREEN}${BOLD}✓ 모든 항목 통과${RESET}`);
        process.exit(0);
    }
}

main().catch((err) => {
    console.error(`${RED}헬스체크 실행 실패:${RESET}`, err);
    process.exit(1);
});
