import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import findings from '../../../src/data/kins-findings.json';

// 사본(npm run sync-findings)이 가리키는 수검 준비 항목이 실제로 있어야 화면에 붙는다.
describe('KINS 지적·권고 사례 사본', () => {
    const items = findings.items as Record<
        string,
        { id: string; kind: string; title: string; text: string; source: string }[]
    >;

    it('가리키는 수검 준비 항목 파일이 모두 있다', () => {
        for (const slug of Object.keys(items)) {
            expect(existsSync(`src/content/inspection_prep/${slug}.md`), slug).toBe(true);
        }
    });

    it('사례마다 종류·제목·본문·출처가 있다', () => {
        const all = Object.values(items).flat();
        expect(all.length).toBeGreaterThan(0);
        for (const c of all) {
            expect(['지적', '권고']).toContain(c.kind);
            expect(c.title && c.text && c.source).toBeTruthy();
        }
    });
});
