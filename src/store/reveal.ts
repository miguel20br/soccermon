import { create } from 'zustand';
import type { DesafioItem } from './desafio-natal';

/**
 * A fila da tela de prêmio (RewardReveal, src/ui/components/RewardReveal.tsx): cada prêmio grande no centro, um por vez.
 * Fica na memória (não no save): o prêmio já está na conta quando entra aqui, a tela só conta o que chegou.
 */
export type RevealSource =
    /** Degrau do Desafio de Natal: `degrau` (1 a 8), a soma da comunidade e os seus gols. */
    | { kind: 'desafio'; degrau: number; total: number; meus: number }
    /** Presente de Natal do dia 25 (Time Ultimate). */
    | { kind: 'gift' }
    /** Copa de Natal ganha (24 ou 25/12). */
    | { kind: 'natalCup' };

export interface Reveal {
    item: DesafioItem;
    source: RevealSource;
}

export const useReveal = create<{ queue: Reveal[] }>(() => ({ queue: [] }));

export const pushReveals = (items: Reveal[]) => {
    if (items.length) useReveal.setState((s) => ({ queue: [...s.queue, ...items] }));
};
export const shiftReveal = () => useReveal.setState((s) => ({ queue: s.queue.slice(1) }));

/** Onde o prêmio fica: pacote e Pick em Meus pacotes (aba Loja), Fichas no contador, título e enfeite no Perfil. */
export type RevealDest = 'shop' | 'fichas' | 'profile';
export const revealDest = (item: DesafioItem): RevealDest =>
    item.kind === 'pack' || item.kind === 'pick' ? 'shop' : item.kind === 'fichas' ? 'fichas' : 'profile';

/**
 * O que a fila ainda não entregou na tela: o contador de Fichas e o número da Loja mostram o valor de antes até o
 * prêmio voar até eles (o save já tem tudo; aqui é só o número que pula uma vez, na chegada).
 */
export const heldFichas = (queue: readonly Reveal[]) =>
    queue.reduce((n, r) => n + (r.item.kind === 'fichas' ? r.item.n : 0), 0);
export const heldPacks = (queue: readonly Reveal[]) =>
    queue.reduce((n, r) => n + (r.item.kind === 'pack' ? r.item.n : r.item.kind === 'pick' ? 1 : 0), 0);
