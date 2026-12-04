import { useCallback, useEffect, useRef, useState } from 'react';
import type { LeaderId } from '../../engine/rival-coach';
import type { MatchResult } from '../../engine/runners/batch-runner';
import type { MatchEvent, Phase } from '../../engine/state';
import { EventBus } from '../../game/EventBus';
import { useT } from '../../i18n/react';
import { type GoalReplayOffer, REPLAY_OFFER_MS } from '../goal-replay';
import type { Moment } from '../moments';
import { HudIcon } from './MatchHud';
import { Moments } from './Moments';

/**
 * Replay do gol na partida (Copa, Rota, Time Ultimate; o Duelo não monta: as duas telas teriam que parar juntas).
 * Acabou a comemoração, um botão redondo fica 3 s na quadra com o anel esvaziando. Tocou: a quadra para, o lance toca
 * nos Melhores momentos (os snapshots da própria partida) e a partida volta do mesmo tick (`GoalReplayOffer`).
 */
export function GoalReplay({
    offers,
    match,
    names,
    colors,
    banners,
    court,
}: {
    offers: GoalReplayOffer;
    match: MatchResult;
    names: [string, string];
    colors: [number, number];
    banners?: [string | null, string | null];
    court?: LeaderId;
}) {
    const { t } = useT();
    const [offer, setOffer] = useState<{ clip: Moment; key: number } | null>(null);
    const [clip, setClip] = useState<Moment | null>(null);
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

    const close = useCallback(() => {
        offers.close();
        setClip(null);
    }, [offers]);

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
                    onClick={() => {
                        setOffer(null);
                        setClip(offers.open(performance.now()));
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
            {clip && (
                <Moments
                    result={latest.current}
                    clips={[clip]}
                    names={names}
                    colors={colors}
                    banners={banners}
                    court={court}
                    live
                    onClose={close}
                />
            )}
        </>
    );
}
