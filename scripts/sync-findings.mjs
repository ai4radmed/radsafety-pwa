// KINS 방사선안전공지의 정기검사 지적·권고 사례 사본을 만든다.
// 원본 = radsafety-laws(공개 저장소) data/guides/findings/*.json — 챗봇의 「관련 수검 준비 항목」 카드와 같은 자료.
// 여기서는 수검 준비 항목(파일 이름)별로 묶어 src/data/kins-findings.json 에 둔다. 손으로 고치지 않는다.
// 사용: npm run sync-findings
import { writeFileSync } from 'node:fs';

const REPO = 'RadiationSafetyNM/radsafety-laws';
const DIR = 'data/guides/findings';
const UA = { 'user-agent': 'radsafety-pwa-sync/1.0' };

const list = await (
    await fetch(`https://api.github.com/repos/${REPO}/contents/${DIR}?ref=main`, { headers: UA })
).json();
if (!Array.isArray(list)) throw new Error('지적 사례 목록을 읽지 못함');
const byItem = {};
const names = list
    .map((x) => x.name)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .reverse(); // 최근 공지가 앞
for (const name of names) {
    const src = await (
        await fetch(`https://raw.githubusercontent.com/${REPO}/main/${DIR}/${name}`, { headers: UA })
    ).json();
    for (const c of src.cases) {
        const one = {
            id: c.id,
            kind: c.kind,
            year: c.year ?? src.inspection_year,
            title: c.title,
            text: c.text,
            basis: c.basis ?? '',
            lesson: c.lesson ?? '',
            source: src.short,
            published: src.published,
        };
        for (const slug of c.items) (byItem[slug] ??= []).push(one);
    }
}
const out = {
    _doc: 'scripts/sync-findings.mjs 가 만든 사본 — 원본은 radsafety-laws data/guides/findings',
    items: byItem,
};
writeFileSync(new URL('../src/data/kins-findings.json', import.meta.url), JSON.stringify(out, null, 4) + '\n');
console.log(
    `지적·권고 사례: 항목 ${Object.keys(byItem).length}개 · 사례 ${
        new Set(
            Object.values(byItem)
                .flat()
                .map((c) => c.id),
        ).size
    }건`,
);
