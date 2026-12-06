import { EVERSTONE } from '../engine/items';

/**
 * Bandeira da Pedra Eterna (ADR 0005; o Miguel decide os números antes de ligar): desligada em produção. No dev e nas
 * prévias (`__SMOKE__`), `?pedra=1` liga na aba até fechar e `?pedra=0` desliga. Com ela desligada a pedra não entra em
 * sorteio nenhum, então nenhuma partida muda.
 */
const KEY = 'soccermon-lab-pedra';

export function pedraOn(smoke: boolean, search: string, stored: string | null): boolean {
    if (!smoke) return false;
    const q = new URLSearchParams(search).get('pedra');
    if (q === '1') return true;
    if (q === '0') return false;
    return stored === '1';
}

export function startPedra() {
    let stored: string | null = null;
    try {
        stored = sessionStorage.getItem(KEY);
    } catch {
        // aba anônima sem storage: vale só a URL
    }
    EVERSTONE.live = pedraOn(__SMOKE__, window.location.search, stored);
    try {
        sessionStorage.setItem(KEY, EVERSTONE.live ? '1' : '0');
    } catch {
        // nada
    }
}
