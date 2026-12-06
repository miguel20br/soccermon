import type { ReactNode } from 'react';
import { create } from 'zustand';
import type { Position } from '../engine/attributes';
import type { PokemonInstance } from '../engine/instance';
import type { Translator } from '../i18n/react';
import type { HudIconKind } from './components/MatchHud';

export interface CardAction {
    label: string;
    primary?: boolean;
    /** Não dá agora: o botão fica, apagado, com o motivo no próprio texto. */
    disabled?: boolean;
    /** O ícone no anel de ações da carta (Elenco do Time Ultimate). */
    icon?: HudIconKind;
    onClick: () => void;
}

interface CardModalState {
    inst: PokemonInstance | null;
    position?: Position;
    captain?: boolean;
    note?: string;
    /** Abre já rolada até essa parte (ex.: tocar num golpe no painel da partida). */
    section?: 'moves' | 'pick';
    actions: CardAction[];
    /** Embaixo das ações (o Álbum põe "Suas versões"). */
    extra?: ReactNode;
    open(
        inst: PokemonInstance,
        opts?: {
            position?: Position;
            captain?: boolean;
            note?: string;
            actions?: CardAction[];
            section?: 'moves' | 'pick';
            extra?: ReactNode;
        },
    ): void;
    close(): void;
}

/** Carta completa (modal) aberta a partir de qualquer tela. */
export const useCardModal = create<CardModalState>((set) => ({
    inst: null,
    actions: [],
    open: (inst, opts = {}) =>
        set({
            inst,
            actions: opts.actions ?? [],
            position: opts.position,
            captain: opts.captain,
            note: opts.note,
            section: opts.section,
            extra: opts.extra,
        }),
    close: () => set({ inst: null, actions: [], note: undefined, section: undefined, extra: undefined }),
}));

/** Dá pra escolher os golpes da carta: na escalação, antes de travar o time, e não na ficha de espécie (peek). */
export const canPickMoves = (run: { status: string; lockedTeam?: unknown } | null | undefined, peek?: boolean) =>
    !peek && run?.status === 'lineup' && !run.lockedTeam;

/**
 * A barra "Evolução x%" da ficha (enche jogando, evolui quando a bola parar) é da Copa. Carta do Time Ultimate não
 * evolui no meio da partida (lá é o Evoluir do Clube), e o time dele em campo vem com `evo` negativo (NO_MID_EVO).
 */
export const showsMidEvo = (
    inst: Pick<PokemonInstance, 'uid' | 'evo'>,
    utCards: readonly { uid: string }[],
    /** Na tela do Time Ultimate toda carta é dele, até a que ainda não entrou no Clube (as 5 do Pick). */
    onUt = false,
) => !onUt && (inst.evo ?? 0) >= 0 && !utCards.some((c) => c.uid === inst.uid);

/** "Capitão" na ficha de um titular, o mesmo botão na Copa e no Time Ultimate: a braçadeira passa pra ele. */
export const captainAction = (t: Translator['t'], on: boolean, give: () => void, locked = false): CardAction => ({
    label: on ? t('team.card.isCaptain') : t('team.card.makeCaptain'),
    disabled: on || locked,
    icon: 'armband',
    onClick: give,
});
