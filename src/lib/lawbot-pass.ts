/**
 * 법령 챗봇 회원 입장권 — 명세: .spec/src/lib/lawbot-pass.md
 *
 * 앱이 승인된 회원에게 짧은 입장권을 서명해 주고, 챗봇(radsafety-lawbot)이 같은 비밀값
 * (LAWBOT_PASS_SECRET)으로 확인한다. 두 프로젝트는 DB 를 공유하지 않는다.
 *   형식: <만료초>.<회원표지>.<서명>   — 챗봇 src/lib/pass.ts 와 글자 단위로 같아야 한다.
 * 회원표지는 회원 번호를 비밀값으로 섞은 해시 앞 16자다. 아이디·소속은 넘기지 않는다 —
 * 챗봇은 "같은 회원인지"만 알면 되고(하루 질문 횟수), 누구인지는 알 필요가 없다.
 */
import { createHmac } from 'node:crypto';

/** 입장권 수명(초). 카드 누름 → 챗봇 도착 사이만 버티면 된다. */
export const PASS_TTL_SEC = 120;

const hmac = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex');

/** 회원 번호 → 챗봇에 넘기는 회원표지(되돌릴 수 없음). */
export const memberTag = (secret: string, userId: string) => hmac(secret, `member:${userId}`).slice(0, 16);

/** 입장권을 만든다. nowSec 는 시험용 주입. */
export function makePass(secret: string, userId: string, nowSec = Math.floor(Date.now() / 1000)): string {
    const body = `${nowSec + PASS_TTL_SEC}.${memberTag(secret, userId)}`;
    return `${body}.${hmac(secret, `pass:${body}`)}`;
}
