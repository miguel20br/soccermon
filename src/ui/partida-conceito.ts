/**
 * Conceito da partida no celular (frente 4 do plano de experiência, 13/12/2026): `?partida=a` arruma a tela de hoje,
 * `?partida=b` reorganiza (quadra colada no placar, narração e reação do rival numa cabine só, intervalo por baixo).
 * Só no dev e nas prévias (`__SMOKE__`), pro Miguel escolher; sem o parâmetro nada muda. `?partida=off` desliga.
 */
export type PartidaConceito = 'a' | 'b' | null;

const KEY = 'soccermon-partida-conceito';

export function conceitoOf(search: string, stored: string | null): PartidaConceito {
    const q = new URLSearchParams(search).get('partida');
    if (q === 'a' || q === 'b') return q;
    if (q === 'off') return null;
    return stored === 'a' || stored === 'b' ? stored : null;
}

/** Lê e guarda (entrar na copa troca a URL; a partida tem que lembrar, como o `readHud`). */
export function readConceito(): PartidaConceito {
    if (!(import.meta.env.DEV || __SMOKE__)) return null;
    let stored: string | null = null;
    try {
        stored = sessionStorage.getItem(KEY);
    } catch {
        // aba anônima sem storage: vale só a URL
    }
    const c = conceitoOf(window.location.search, stored);
    try {
        if (c) sessionStorage.setItem(KEY, c);
        else sessionStorage.removeItem(KEY);
    } catch {
        // nada
    }
    return c;
}
