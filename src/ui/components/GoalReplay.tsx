import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FUTSAL_5 } from '../../engine/config';
import type { MatchResult } from '../../engine/runners/batch-runner';
import type { MatchEvent, Phase } from '../../engine/state';
import { GAME_H, GAME_W } from '../../game/court';
import { EventBus } from '../../game/EventBus';
import type { MatchSceneData } from '../../game/scenes/MatchScene';
import { useT } from '../../i18n/react';
import { PhaserGame } from '../../PhaserGame';
import { type GoalReplayOffer, REPLAY_OFFER_MS, type TvAction, type TvState, tvStart, tvStep } from '../goal-replay';
import type { Moment } from '../moments';
import { hexCss } from '../profile/club';
import { reduceMotionOn } from '../reduce-motion';
import { uiZoom } from '../ui-zoom';
import { Logo } from './LogoHits';
import { HudIcon } from './MatchHud';

/** Faixas de cinema: quanto da altura da quadra cada uma tampa (além da sobra escura, no celular em pé). */
const BAR_SHARE = 0.07;
/** O replay é o lance: 2 s antes do chute e 1,5 s depois da rede (os Melhores momentos mostram a jogada inteira). */
const LEAD = 2 * FUTSAL_5.tickRate;
const TAIL = Math.round(1.5 * FUTSAL_5.tickRate);

/**
 * Replay do gol na partida (Copa, Rota, Time Ultimate; o Duelo não monta: as duas telas teriam que parar juntas).
 * Acabou a comemoração, um botão redondo fica 3 s na quadra com o anel esvaziando. Tocou: a quadra para e o lance
 * (os snapshots da própria partida) toca no lugar dela, como replay de TV (`ReplayTv`); a partida volta do mesmo tick
 * (`GoalReplayOffer`).
 */
export function GoalReplay({
    offers,
    match,
    scene,
}: {
    offers: GoalReplayOffer;
    match: MatchResult;
    /** Os dados da quadra ao vivo: o replay sai igual (quadra do ginásio, faixa da torcida, placas). */
    scene: MatchSceneData;
}) {
    const { t } = useT();
    const [offer, setOffer] = useState<{ clip: Moment; key: number } | null>(null);
    const [tv, setTv] = useState<{ data: MatchSceneData; color: string; wide: boolean } | null>(null);
    const latest = useRef(match);
    latest.current = match;

    useEffect(() => {
        const onEvent = (e: MatchEvent) => offers.goal(e, performance.now());
        const onTick = (c: { tick: number; phase: Phase }) => {
            const now = performance.now();
            const was = offers.shown(now);
            offers.tick(latest.current, c, now);
            const next = offers.shown(now);
            if (next && next !== was) setOffer({ clip: next, key: c.tick });
        };
        EventBus.on('match:event', onEvent);
        EventBus.on('match:tick', onTick);
        return () => {
            EventBus.off('match:event', onEvent);
            EventBus.off('match:tick', onTick);
        };
    }, [offers]);

    useEffect(() => {
        if (!offer) return;
        const timer = window.setTimeout(() => setOffer(null), REPLAY_OFFER_MS);
        return () => clearTimeout(timer);
    }, [offer]);

    const back = useCallback(() => offers.close(), [offers]);
    const gone = useCallback(() => setTv(null), []);

    return (
        <>
            {offer && (
                <button
                    key={offer.key}
                    type="button"
                    className="goal-replay"
                    data-exit
                    aria-label={t('moments.replayHint')}
                    title={t('moments.replayHint')}
                    onClick={(e) => {
                        setOffer(null);
                        const clip = offers.open(performance.now());
                        if (!clip) return;
                        const reduce = reduceMotionOn();
                        // quadra grande do celular em pé (1x e 2x): o replay também, com o canvas mais largo que a tela
                        const wrap = e.currentTarget.closest('.pitch-wrap');
                        // (com Reduzir movimento a câmera fica parada: a quadra inteira, senão os gols ficavam de fora)
                        const wide =
                            !reduce && !!wrap?.classList.contains('hud-follow') && !wrap.classList.contains('hud-full');
                        setTv({
                            color: hexCss(scene.colors[clip.team]),
                            wide,
                            data: {
                                ...scene,
                                result: latest.current,
                                speed: 1,
                                chanceSpeed: 1,
                                cinematic: !reduce,
                                reduceMotion: reduce,
                                startPaused: undefined,
                                startTick: undefined,
                                ceremony: undefined,
                                agency: undefined,
                                extraSpecies: undefined,
                                replay: {
                                    clips: [
                                        {
                                            ...clip,
                                            from: Math.max(clip.from, clip.slowFrom - LEAD),
                                            to: Math.min(clip.to, clip.tick + TAIL),
                                            goalTeam: clip.team,
                                        },
                                    ],
                                },
                            },
                        });
                    }}
                >
                    <span className="goal-replay-dot">
                        <svg className="goal-replay-ring" viewBox="0 0 48 48" aria-hidden>
                            <circle cx="24" cy="24" r="21" pathLength={100} />
                        </svg>
                        <HudIcon kind="replay" />
                    </span>
                    <small>{t('moments.replay')}</small>
                </button>
            )}
            {tv && <ReplayTv {...tv} onBack={back} onGone={gone} />}
        </>
    );
}

/**
 * O replay no lugar da quadra ao vivo (mesma posição e tamanho do canvas que aparece): faixa do clube que marcou entra
 * e sai (corte de transmissão), faixas de cinema, selo REPLAY piscando e o resto da tela escurecido. Sem texto nem
 * botão: tocar em qualquer lugar pula; no fim volta sozinho. Reduzir movimento: corte seco, selo parado. Quem enquadra
 * é a câmera de transmissão da cena (`replayCamera`, MatchScene: quem chutou, a bola e o gol sempre no quadro); no
 * celular em pé o canvas fica parado e centrado, do tamanho da quadra grande, e ela enquadra no meio que aparece (a
 * quadra que anda de lado, court-follow, não garantia o gol no quadro).
 */
function ReplayTv({
    data,
    color,
    wide,
    onBack,
    onGone,
}: {
    data: MatchSceneData;
    color: string;
    wide: boolean;
    onBack: () => void;
    onGone: () => void;
}) {
    const { t } = useT();
    const box = useRef<HTMLDivElement>(null);
    const reduce = !!data.reduceMotion;
    const [s, setS] = useState<TvState>(() => tvStart(reduce));
    const state = useRef<TvState | null>(s);
    const dim = useRef<Animation[]>([]);

    const step = useCallback(
        (a: TvAction) => {
            const prev = state.current;
            if (!prev) return;
            const next = tvStep(prev, a);
            if (next === prev) return;
            state.current = next;
            if (!next || next.phase === 'back') {
                onBack();
                for (const an of dim.current) an.reverse();
            }
            if (next) setS(next);
            else onGone();
        },
        [onBack, onGone],
    );

    // em cima da parte da quadra ao vivo que aparece (no celular em pé ela é mais larga que a tela e anda de lado)
    useLayoutEffect(() => {
        const place = () => {
            const el = box.current;
            const wrap = el?.parentElement;
            const live = wrap?.querySelector('.phaser-container');
            if (!el || !wrap || !live) return;
            const z = uiZoom(wrap);
            const w = wrap.getBoundingClientRect();
            const c = live.getBoundingClientRect();
            const left = Math.max(c.left, w.left);
            const top = Math.max(c.top, w.top);
            const width = (Math.min(c.right, w.right) - left) / z;
            const height = (Math.min(c.bottom, w.bottom) - top) / z;
            el.style.left = `${(left - w.left) / z}px`;
            el.style.top = `${(top - w.top) / z}px`;
            el.style.width = `${width}px`;
            el.style.height = `${height}px`;
            // a quadra (FIT) no meio da caixa; deitado com sobra escura em volta, as faixas de cinema passam dela pra quadra
            const court = wide ? height : Math.min(height, (width * GAME_H) / GAME_W);
            el.style.setProperty('--bar', `${Math.round((height - court) / 2 + court * BAR_SHARE)}px`);
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [wide]);

    // placar, narração e painel escurecidos por baixo (WAAPI: não briga com as transições e animações deles)
    useEffect(() => {
        const wrap = box.current?.parentElement;
        const bc = wrap?.closest('.bc');
        if (!wrap || !bc || typeof wrap.animate !== 'function') return;
        const els = [
            ...[...bc.children].filter((el) => !el.classList.contains('bc-stage')),
            ...[...wrap.children].filter((el) => !el.matches('.goal-tv, .phaser-container, .bc-stands')),
        ];
        dim.current = els.map((el) =>
            el.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(0.4)' }], {
                duration: reduce ? 0 : 250,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                fill: 'forwards',
            }),
        );
        return () => {
            for (const an of dim.current) an.cancel();
        };
    }, [reduce]);

    // a cena do replay pronta (a faixa pode sair) e o fim do lance
    useEffect(() => {
        const onReady = (sc: { setClipView(x: number, w: number): void }) => {
            // quadra grande: o canvas centrado, mais largo que a caixa; a câmera de transmissão enquadra no meio que aparece
            const shown = box.current?.getBoundingClientRect().width ?? 0;
            const canvas = box.current?.querySelector('.phaser-container')?.getBoundingClientRect().width ?? 0;
            if (wide && shown && canvas > shown)
                sc.setClipView(((1 - shown / canvas) * GAME_W) / 2, (shown / canvas) * GAME_W);
            step('ready');
        };
        const onDone = () => step('skip');
        EventBus.on('current-scene-ready', onReady);
        EventBus.on('replay:done', onDone);
        return () => {
            EventBus.off('current-scene-ready', onReady);
            EventBus.off('replay:done', onDone);
        };
    }, [step, wide]);

    // toque em qualquer lugar (ou Esc) pula; o toque não chega no que está escurecido por baixo
    useEffect(() => {
        const onClick = (e: MouseEvent) => {
            const phase = state.current?.phase;
            if (phase === 'in' || phase === 'play' || phase === 'leave') {
                e.stopPropagation();
                e.preventDefault();
                step('skip');
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') step('skip');
        };
        window.addEventListener('click', onClick, true);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('click', onClick, true);
            window.removeEventListener('keydown', onKey);
        };
    }, [step]);

    const cover = s.phase === 'in' || s.phase === 'leave';
    return (
        <div
            ref={box}
            className={`goal-tv is-${s.phase}${wide ? ' is-wide' : ''}${reduce ? ' is-cut' : ''}`}
            style={{ '--team': color } as CSSProperties}
        >
            {s.phase !== 'back' && <PhaserGame data={data} />}
            {(s.phase === 'play' || s.phase === 'leave') && (
                <>
                    <i className="goal-tv-bar" aria-hidden />
                    <i className="goal-tv-bar is-low" aria-hidden />
                    <span className="goal-tv-tag" aria-hidden>
                        <i />
                        {t('moments.replay')}
                    </span>
                </>
            )}
            {s.phase !== 'back' && (
                <button type="button" className="goal-tv-skip" aria-label={t('moments.replaySkip')} />
            )}
            {!reduce && (
                <span
                    key={cover ? 'cover' : 'uncover'}
                    className={`goal-tv-wipe ${cover ? 'is-cover' : 'is-uncover'}`}
                    aria-hidden
                    onAnimationEnd={(e) => {
                        if (e.target === e.currentTarget) step(cover ? 'covered' : 'uncovered');
                    }}
                >
                    <Logo className="goal-tv-logo" />
                </span>
            )}
        </div>
    );
}
