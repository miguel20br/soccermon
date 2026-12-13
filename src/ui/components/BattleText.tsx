import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CommentLine } from '../commentary';
import { portraitSrc } from '../portrait';
import { hex } from './MatchHud';

/** Quanto cada frase fica na caixa no mínimo (tempo real): no 8x elas chegam muito mais rápido que isso. */
export const MIN_SHOW_MS = 1000;
/** Fila curta: o que passa disso já é passado (fica na aba Lances). */
const QUEUE_MAX = 2;
/** Saída do rosto (partida-cabine.css, `bt-face-out`). */
const FACE_OUT_MS = 220;

/** No 4x e no 8x só entra o que importa (gol, golpe forte, apito); no 1x e no 2x, tudo menos o miúdo. */
export function battleWorthy(tone: CommentLine['tone'], speed: number | string): boolean {
    if (tone === 'minor') return false;
    const fast = typeof speed !== 'number' || speed >= 4;
    return !fast || tone === 'goal' || tone === 'big' || tone === 'whistle';
}

/**
 * A caixa de texto da batalha (partida nova, ?lab=hud; o conceito C de 18/10): a narração no papel do FireRed, uma
 * frase por vez, cada uma pelo menos `MIN_SHOW_MS`. Em velocidade alta a fila só pega o que importa, então a caixa
 * nunca pisca de frase em frase. Frase curta com autor ganha o rosto dele ao lado (só quando a frase cabe inteira assim).
 */
export function BattleText({
    lines,
    colors,
    speed,
    idle,
}: {
    lines: (CommentLine & { id: number })[];
    colors: [number, number];
    speed: number | string;
    /** A frase antes da primeira (a caixa não fica em branco no apito). */
    idle?: string;
}) {
    const [shown, setShown] = useState<(CommentLine & { id: number }) | null>(null);
    const queue = useRef<(CommentLine & { id: number })[]>([]);
    const seen = useRef(-1);
    const since = useRef(0);
    const speedRef = useRef(speed);
    speedRef.current = speed;
    const lineRef = useRef<HTMLParagraphElement>(null);
    // a frase que não coube com o rosto ao lado (fica sem ele; mede antes de pintar, nada pisca)
    const [noFace, setNoFace] = useState(-1);

    // frases novas (a lista vem da mais nova pra mais velha) entram na fila
    const top = lines[0]?.id ?? -1;
    // biome-ignore lint/correctness/useExhaustiveDependencies: só quando chega frase nova (a lista muda de identidade a cada tick)
    useEffect(() => {
        const fresh = lines.filter((l) => l.id > seen.current).reverse();
        if (fresh.length) seen.current = fresh[fresh.length - 1].id;
        for (const l of fresh) if (battleWorthy(l.tone, speedRef.current)) queue.current.push(l);
        // gol nunca sai da fila; do resto, só as mais novas
        while (queue.current.length > QUEUE_MAX) {
            const i = queue.current.findIndex((l) => l.tone !== 'goal');
            queue.current.splice(i < 0 ? 0 : i, 1);
        }
    }, [top]);

    // troca a frase quando a de agora já ficou o mínimo
    useEffect(() => {
        const id = window.setInterval(() => {
            if (!queue.current.length || performance.now() - since.current < MIN_SHOW_MS) return;
            since.current = performance.now();
            setShown(queue.current.shift() ?? null);
        }, 100);
        return () => clearInterval(id);
    }, []);

    const face = shown?.face !== undefined && noFace !== shown.id ? shown.face : null;
    useLayoutEffect(() => {
        const p = lineRef.current;
        if (shown && face !== null && p && p.scrollHeight > p.clientHeight + 1) setNoFace(shown.id);
    }, [shown, face]);

    const color = {
        '--team-color': shown && shown.team !== null ? hex(colors[shown.team]) : undefined,
    } as CSSProperties;
    const src =
        shown && face !== null
            ? portraitSrc(
                  face,
                  shown.tone === 'goal' ? ['joyous', 'happy'] : shown.tone === 'big' ? ['determined'] : [],
              )
            : null;
    // frase nova sem rosto: o da frase velha sai encolhendo (nada some de uma vez; o teleporte do CI acusava)
    const lastFace = useRef<{ id: number; src: string; style: CSSProperties } | null>(null);
    const [leaving, setLeaving] = useState<{ id: number; src: string; style: CSSProperties } | null>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: a cor vem da mesma frase (objeto novo a cada render)
    useLayoutEffect(() => {
        if (shown && src) lastFace.current = { id: shown.id, src, style: color };
        else if (lastFace.current) {
            setLeaving(lastFace.current);
            lastFace.current = null;
        }
    }, [shown, src]);
    useEffect(() => {
        if (!leaving) return;
        const id = window.setTimeout(() => setLeaving(null), FACE_OUT_MS);
        return () => clearTimeout(id);
    }, [leaving]);
    return (
        <div className="bt-box" aria-hidden>
            {shown && src && (
                <img
                    key={`f${shown.id}`}
                    className="bt-face pixel"
                    src={src}
                    alt=""
                    width="40"
                    height="40"
                    style={color}
                />
            )}
            {leaving && (
                <img
                    key={`f${leaving.id}`}
                    className="bt-face pixel leaving"
                    src={leaving.src}
                    alt=""
                    width="40"
                    height="40"
                    style={leaving.style}
                />
            )}
            {shown && (
                <p key={shown.id} ref={lineRef} className={`bt-line ${shown.tone}`} style={color}>
                    <span className="bt-min">{Math.floor(shown.minute)}'</span> {shown.short ?? shown.text}
                </p>
            )}
            {!shown && idle && <p className="bt-line whistle">{idle}</p>}
            <i className="bt-next" />
        </div>
    );
}
