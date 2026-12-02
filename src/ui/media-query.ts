/**
 * Uma MediaQueryList por consulta (o `.matches` acompanha a tela). O `useMedia` da Prancheta pedia um `matchMedia` novo
 * a cada render, e a partida redesenha a tela ~8 vezes por segundo.
 */
const lists = new Map<string, MediaQueryList>();

export function mediaQuery(query: string): MediaQueryList {
    let m = lists.get(query);
    if (!m) {
        m = window.matchMedia(query);
        lists.set(query, m);
    }
    return m;
}
