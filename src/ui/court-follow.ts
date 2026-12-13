import { type RefObject, useEffect, useRef } from 'react';
import { EventBus } from '../game/EventBus';

/** O que a quadra seguindo a bola precisa da cena (a mesma interface do clipe 9:16, sem importar o Phaser). */
interface FollowScene {
    ballOnScreen(): { x: number; y: number };
    camSubject(): {
        carrier: { x: number; y: number } | null;
        attack: number;
        /** Golpe máximo no ar: o trecho (px na tela) que não pode sair da janela, o gol atacado inteiro. */
        keep?: { x0: number; x1: number } | null;
    };
    focusOnScreen(): { x: number; y: number };
    setZoomDamp(k: number): void;
    cameras: { main: { zoom: number } };
    setClipView(x: number, w: number): void;
    scale: { width: number; updateBounds(): void; refresh(): void };
}

type ReadyScene = FollowScene & {
    sys?: { isActive(): boolean; events?: { once(ev: string, fn: () => void): unknown } };
};

/**
 * As cenas prontas, na ordem. O `current-scene-ready` sai uma vez só (no create), e girar o celular desliga e religa a
 * quadra grande no meio da partida: sem guardar aqui, o efeito novo ficava esperando um evento que não vem mais. Solta a
 * cena quando ela acaba: guardada aqui, a partida inteira (Game e cena, ~12 MB) não saía da memória.
 */
const ready: ReadyScene[] = [];
EventBus.on('current-scene-ready', (sc: ReadyScene) => {
    ready.push(sc);
    const drop = () => {
        const i = ready.indexOf(sc);
        if (i >= 0) ready.splice(i, 1);
    };
    sc.sys?.events?.once('shutdown', drop);
    sc.sys?.events?.once('destroy', drop);
});
/**
 * A cena da partida que está rodando agora (a de uma partida que já acabou não vale). A mais antiga: o replay do gol
 * (GoalReplay) abre uma segunda cena por cima; sendo a última, ela levava a quadra grande e, quando acabava, a quadra
 * da partida parava de seguir a bola.
 */
export const readyScene = (): FollowScene | null => ready.find((sc) => sc.sys?.isActive()) ?? null;

/**
 * Câmera da quadra grande em pé (1x e 2x), em frações da janela pra valer em qualquer celular. Calibrar aqui.
 * Deitado e no PC a quadra já aparece inteira (sem seguir): não há zoom mais aberto que esse.
 */
export const CAM = {
    /** Quanto da quadra cabe na janela em pé (antes ~0,46: o canvas na altura toda da caixa, só uns 18 m). */
    viewShare: 0.6,
    /** Quem conduz fica atrás do meio: este tanto da janela de espaço à frente, pro gol que ele ataca (0,17 ⇒ 0,26 em 02/11: "mais descentralizada"). */
    attackLead: 0.26,
    /** Segundos de bola à frente: no passe e no chute o alvo fica entre a bola e onde ela vai. */
    ballAhead: 0.4,
    /** ...até este tanto da janela (bola de saída de gol "teleporta": sem teto, a câmera disparava). */
    ballAheadMax: 0.24,
    /** Quanto da bola à frente vale com alguém conduzindo (a direção do ataque já manda). */
    carrierAhead: 0.5,
    /** Tempo da mola criticamente amortecida (s): maior = mais solta, menor = mais grudada (antes ~0,13). */
    smooth: 0.6,
    /** Zona morta: o alvo mexendo menos que isto (fração da janela) não move a câmera (sem tremida). */
    dead: 0.025,
    /** Quem tem a bola nunca chega mais perto que isto da borda da janela, nem num contra-ataque em 2x. */
    edge: 0.12,
    /** ...e pra manter isso a câmera corre no máximo este tanto de janela por segundo. */
    catchUp: 1.6,
    /** Golpe máximo no ar: folga (fração da janela) em volta do gol atacado e a mola rápida pra chegar nele na carga. */
    keepMargin: 0.03,
    keepSmooth: 0.07,
};

/**
 * Golpe máximo no ar (do chute à chegada): o alvo da janela andado o mínimo pra o trecho `keep` (o gol atacado, px)
 * ficar inteiro nela, com `CAM.keepMargin` de folga. Sem `keep`, o alvo de sempre.
 */
export function keepTarget(target: number, keep: { x0: number; x1: number } | null | undefined, view: number): number {
    if (!keep) return target;
    const m = CAM.keepMargin * view;
    const lo = keep.x1 + m - view / 2;
    const hi = keep.x0 - m + view / 2;
    return lo > hi ? (keep.x0 + keep.x1) / 2 : clamp(target, lo, hi);
}

/** Deslocamento (px, ≤ 0) que centra o ponto na janela, sem passar das bordas da quadra. */
export function followOffset(ballX: number, view: number, full: number): number {
    return Math.min(0, Math.max(view - full, view / 2 - ballX));
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Pra onde o meio da janela quer ir (px da quadra na tela): com dono, ele mais o espaço pro gol que ataca e um pouco
 * da bola andando; bola solta (passe, chute, dividida), entre a bola e onde ela vai.
 */
export function camTarget(ball: number, carrier: number | null, attack: number, ballVel: number, view: number) {
    const ahead = clamp(ballVel * CAM.ballAhead, -CAM.ballAheadMax * view, CAM.ballAheadMax * view);
    if (carrier === null) return ball + ahead;
    return carrier + attack * CAM.attackLead * view + ahead * CAM.carrierAhead;
}

export interface CamState {
    /** Meio da janela (px da quadra na tela). */
    x: number;
    /** Velocidade dele (px/s). */
    v: number;
}

/**
 * Um passo da câmera: mola criticamente amortecida (o SmoothDamp dos motores de jogo, estável com qualquer dt: troca de
 * dono vira curva, nunca salto), zona morta, quem tem a bola longe da borda e a janela dentro da quadra.
 * `subject` = quem tem a bola (ou a bola), px na tela; null nos lances com zoom (a câmera do jogo manda).
 */
export function camStep(
    s: CamState,
    target: number,
    subject: number | null,
    dt: number,
    view: number,
    full: number,
    smooth = CAM.smooth,
): CamState {
    const lo = view / 2;
    const hi = Math.max(lo, full - view / 2);
    const d = target - s.x;
    const dead = CAM.dead * view;
    const goal = clamp(Math.abs(d) <= dead ? s.x : target - Math.sign(d) * dead, lo, hi);
    const w = 2 / smooth;
    const k = w * dt;
    const decay = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
    const change = s.x - goal;
    const temp = (s.v + w * change) * dt;
    let v = (s.v - w * temp) * decay;
    let x = goal + (change + temp) * decay;
    if (subject !== null) {
        const room = view / 2 - CAM.edge * view;
        const held = clamp(x, subject - room, subject + room);
        if (held !== x) {
            // encostou na margem: anda junto com quem tem a bola, no máximo `catchUp` (a bola que troca de dono longe
            // ou volta pro meio depois do gol vira panorâmica rápida, não corte); sem a velocidade de antes, que puxava
            const max = CAM.catchUp * view * dt;
            x = clamp(held, s.x - max, s.x + max);
            v = dt > 0 ? (x - s.x) / dt : 0;
        }
    }
    const inside = clamp(x, lo, hi);
    if (inside !== x) v = 0;
    return { x: inside, v };
}

/**
 * Quanto dos zooms dos lances (Transformar 1.5, golpe N3 1.35, escanteio 1.18...) vale com a quadra grande: ela já
 * mostra ~metade da quadra; o zoom inteiro por cima fechava em 2 ou 3 Pokémon e no gol (Transformar 1.5 vira 1.2).
 */
export const HUD_ZOOM_DAMP = 0.4;

/** Altura própria do canvas (px; null = enche a caixa, como na quadra inteira), centrado na caixa. */
function sizeCourt(el: HTMLElement, h: number | null) {
    el.style.height = h === null ? '' : `${h}px`;
    el.style.flex = h === null ? '' : '0 0 auto';
    el.style.marginBlock = h === null ? '' : 'auto';
    // a altura da quadra pra quem desenha em volta dela (a cabine e a reação do rival, partida-cabine.css)
    el.parentElement?.style.setProperty('--court-h', h === null ? '' : `${h}px`);
}

/** Quanto a troca entre seguir a bola e a quadra inteira fica apagada (o Phaser reencaixa o canvas no meio). */
const SWAP_MS = 180;

/**
 * Quadra grande no celular (?lab=hud): o canvas fica mais largo que a janela (`CAM.viewShare` da quadra à vista, no
 * máximo a altura da caixa; a sobra fica escura em cima e embaixo) e anda de lado seguindo o lance com mola (`camStep`). `follow` desligado (4x e 8x: seguir a bola correndo dá enjoo e a
 * gente perde o lance) mostra a quadra inteira: a caixa volta à largura da tela (`.hud-full`) e o próprio Phaser
 * (FIT) encaixa a quadra no meio. A troca passa por um fade curto (nada salta). Encolher com `scale` não serve: o
 * Phaser mede a caixa já encolhida e encolhe o canvas de novo. Os textos presos à tela vão pra faixa visível
 * (`setClipView`) e o toque no Pokémon continua certo (`updateBounds` no toque).
 */
export function useCourtFollow(on: boolean, wrap: RefObject<HTMLElement | null>, follow = true) {
    const followRef = useRef(follow);
    followRef.current = follow;
    useEffect(() => (on ? followCourt(wrap, followRef) : undefined), [on, wrap]);
}

/**
 * O laço da quadra grande (o corpo do `useCourtFollow`; devolve a limpeza). A cena sai sempre de `readyScene()`, nunca
 * guardada: quando o jogo é destruído com a partida aberta (o "Recarregar" da quadra troca a `key` do PhaserGame), a
 * câmera e o canvas somem, e o laço seguia chamando a cena morta a cada quadro ("reading 'zoom'", "reading 'style'",
 * "reading 'getBoundingClientRect'": 0.9.24 a 0.9.43, só no celular).
 */
export function followCourt(wrap: RefObject<HTMLElement | null>, followRef: { readonly current: boolean }) {
    let cam: CamState | null = null;
    let x: number | null = null;
    let mode: boolean | null = null;
    // velocidade da bola na tela (px/s, suavizada): a câmera vai um pouco à frente, pro lado do ataque
    let lastBall: number | null = null;
    let lastT = 0;
    let vel = 0;
    // tamanho da caixa em que o canvas foi medido (girar, teclado, barra do navegador: mede de novo)
    let sizedFor = '';
    let swapping = false;
    let raf = 0;
    let inner: HTMLElement | null = null;
    // largura da janela e do canvas: lidas de novo só quando a caixa ou o canvas mudam de tamanho (ler em todo quadro,
    // depois do transform do quadro anterior, forçava um layout por quadro: ~10% da thread com CPU 4x)
    let measured: { view: number; full: number } | null = null;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => (measured = null));
    // a quadra anda com transform; o Phaser só precisa da posição nova do canvas na hora do toque (medir em todo
    // quadro forçava um layout por quadro)
    const onDown = () => readyScene()?.scale.updateBounds();
    const host = wrap.current;
    host?.addEventListener('pointerdown', onDown, true);
    // o Phaser lê o toque no touchstart: no Safari ele pode vir antes do pointerdown
    host?.addEventListener('touchstart', onDown, { capture: true, passive: true });
    // cena nova (a quadra recarregou): mede e encaixa de novo
    const onReady = () => {
        mode = null;
    };
    EventBus.on('current-scene-ready', onReady);
    const measure = (box: HTMLElement, el: HTMLElement, scene: NonNullable<ReturnType<typeof readyScene>>) => {
        const view = box.clientWidth;
        const size = `${view}x${box.clientHeight}`;
        if (size !== sizedFor) {
            sizedFor = size;
            // a altura que a caixa dá (o canvas sem tamanho próprio enche ela) e a largura pra mostrar viewShare
            sizeCourt(el, null);
            const aspect = el.offsetWidth / (el.offsetHeight || 1);
            sizeCourt(el, Math.min(el.offsetHeight, view / CAM.viewShare / aspect));
            scene.scale.refresh();
            cam = null;
        }
        return { view, full: el.offsetWidth };
    };
    const tick = () => {
        raf = requestAnimationFrame(tick);
        const scene = readyScene();
        const box = wrap.current;
        if (!inner?.isConnected) {
            inner = box?.querySelector<HTMLElement>('.phaser-container') ?? null;
            sizedFor = '';
            measured = null;
            if (box) ro?.observe(box);
            if (inner) ro?.observe(inner);
        }
        if (!scene || !box || !inner || swapping) return;
        const want = followRef.current;
        if (mode !== want) {
            const first = mode === null;
            mode = want;
            const el = inner;
            const apply = () => {
                // depois do fade a cena pode já ter acabado
                const sc = readyScene();
                box.classList.toggle('hud-full', !want);
                sc?.setZoomDamp(want ? HUD_ZOOM_DAMP : 1);
                el.style.transform = '';
                sizeCourt(el, null);
                sizedFor = '';
                measured = null;
                cam = null;
                x = null;
                if (!want) sc?.setClipView(0, sc.scale.width);
            };
            if (first) apply();
            else {
                swapping = true;
                el.style.opacity = '0';
                window.setTimeout(() => {
                    apply();
                    window.setTimeout(() => {
                        el.style.opacity = '';
                        swapping = false;
                    }, 60);
                }, SWAP_MS);
            }
            return;
        }
        if (!want) return;
        if (!measured || !ro) measured = measure(box, inner, scene);
        const { view, full } = measured;
        if (!full || full <= view) return;
        const k = full / (scene.scale.width || full);
        const now = performance.now();
        const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
        const ball = scene.ballOnScreen().x * k;
        if (lastBall !== null && dt > 0) vel += ((ball - lastBall) / dt - vel) * (1 - Math.exp(-dt / 0.12));
        lastBall = ball;
        lastT = now;
        // lance especial (o jogo deu zoom: gol, golpe, defesa, pênalti): vai pra onde a câmera do jogo aponta
        // (presa na quadra, nem sempre é o meio do canvas); fora disso, quem tem a bola com espaço pro ataque
        const zoomed = scene.cameras.main.zoom > 1.02;
        const sub = scene.camSubject();
        const carrier = sub.carrier ? sub.carrier.x * k : null;
        // golpe máximo no ar: o gol atacado não sai da janela, e a mola rápida chega nele durante a carga do chute
        const keep = sub.keep ? { x0: sub.keep.x0 * k, x1: sub.keep.x1 * k } : null;
        const target = keepTarget(
            zoomed ? scene.focusOnScreen().x * k : camTarget(ball, carrier, sub.attack, vel, view),
            keep,
            view,
        );
        const smooth = keep ? CAM.keepSmooth : CAM.smooth;
        cam = cam
            ? camStep(cam, target, zoomed || keep ? null : (carrier ?? ball), dt, view, full, smooth)
            : camStep({ x: target, v: 0 }, target, null, 0, view, full);
        // no pixel inteiro da tela: com fração o navegador reamostra o canvas inteiro e o pixel duro do sprite borra
        const dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
        const next = Math.round(followOffset(cam.x, view, full) * dpr) / dpr;
        if (x !== null && Math.abs(next - x) < 0.1) return;
        x = next;
        inner.style.transform = `translateX(${x}px)`;
        scene.setClipView(-x / k, view / k);
    };
    raf = requestAnimationFrame(tick);
    return () => {
        cancelAnimationFrame(raf);
        ro?.disconnect();
        EventBus.off('current-scene-ready', onReady);
        host?.removeEventListener('pointerdown', onDown, true);
        host?.removeEventListener('touchstart', onDown, true);
        // girou pra deitado no meio do jogo: a quadra volta inteira, no lugar e com o zoom normal
        if (inner) {
            inner.style.transform = '';
            sizeCourt(inner, null);
        }
        wrap.current?.classList.remove('hud-full');
        const sc = readyScene();
        sc?.setZoomDamp(1);
        sc?.setClipView(0, sc.scale.width);
    };
}
