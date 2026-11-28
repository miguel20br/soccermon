import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * QA da 0.10.0, rodada 2 (28/11/2026): consertos de tela que são só CSS ou JSX. O teste lê o código e cobra a regra
 * do conserto (sem ele, falha). Os prints de antes e depois ficaram em `qa-0010/rodada2`.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('QA da 0.10.0, rodada 2', () => {
    it('Evoluções em 320: as duas cartas encolhem (a regra ganha do `.fut-wrap.sm` de 140px)', () => {
        // mesma especificidade perdia pro styles.css, que vem depois no bundle
        expect(src('./ultimate.css')).toMatch(/\n\.ut-evo-cards \.fut-wrap\.sm \{\s+--fut-w: min\(130px/);
    });
});
