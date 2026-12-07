import { ZZFX } from 'zzfx';
import type { CryStyle } from '../store/game-store';
import { CRY_FADE_AT, CRY_MAX_MS, cryGain, cryPlayMs } from './cry-level';
import { MAX_EXTRA, MAX_MOVE, MAX_TAP, type MaxSound } from './max-sfx';

/**
 * Áudio da partida: gritos dos Pokémon (arquivos .ogg do PokeAPI/cries) + efeitos procedurais (ZzFX).
 * Os efeitos não precisam de arquivo — são gerados na hora.
 */
export const SFX = {
    // parâmetros gerados no editor do ZzFX (killedbyapixel.github.io/ZzFX)
    kick: [0.9, 0.05, 140, 0, 0.01, 0.06, 4, 2.2, -8, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.6, 0.02],
    shot: [1.2, 0.05, 90, 0, 0.02, 0.12, 4, 2.6, -6, 0, 0, 0, 0, 0.6, 0, 0.1, 0, 0.5, 0.04],
    whistle: [0.6, 0, 2400, 0.02, 0.25, 0.2, 0, 1.3, 0, 0, 0, 0, 0.05, 0, 9, 0, 0, 0.9, 0.05],
    post: [1.1, 0, 520, 0, 0.02, 0.35, 1, 0.4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0.03],
    save: [0.9, 0.05, 220, 0, 0.02, 0.1, 4, 1.6, 0, 0, 0, 0, 0, 0.8, 0, 0.2, 0, 0.5, 0.02],
    goal: [1.4, 0, 523, 0.03, 0.35, 0.5, 1, 1.8, 0, 0, 262, 0.08, 0.12, 0, 0, 0, 0.05, 0.8, 0.1],
    move: [0.7, 0.05, 330, 0.02, 0.06, 0.18, 0, 1.5, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0.05],
    status: [0.6, 0.1, 160, 0.03, 0.1, 0.3, 3, 1.2, 0, 0, 0, 0, 0, 0.5, 0, 0.3, 0.1, 0.6, 0.1],
    select: [0.5, 0, 880, 0, 0.02, 0.05, 1, 1.5, 0, 0, 440, 0.03, 0, 0, 0, 0, 0, 0.6, 0],
    // retorno de toque (src/ui/feedback.ts): voltar desce, sair/perder é um "uó-uó" triste, destrutivo é seco
    back: [0.45, 0, 660, 0, 0.02, 0.07, 1, 1.5, -24, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0],
    sad: [0.7, 0, 392, 0.02, 0.16, 0.32, 2, 1.4, -5, 0, -70, 0.14, 0, 0, 0, 0, 0, 0.6, 0.08],
    // drible com nome: o vento da bola passando (ruído que desce)
    whoosh: [0.5, 0.05, 320, 0.04, 0.06, 0.16, 4, 1, -3, 0, 0, 0, 0, 1.2, 0, 0, 0, 0.6, 0.05],
    thud: [0.9, 0, 110, 0, 0.04, 0.22, 3, 1.8, -4, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.6, 0.05],
    // contagem final (src/ui/components/FinalCountdown.tsx): a batida de coração de cada segundo e a buzina no 0
    beat: [1, 0, 130, 0, 0.03, 0.16, 0, 1.6, -5, 0, 0, 0, 0, 0.15, 0, 0, 0.06, 0.7, 0.02],
    buzzer: [0.9, 0, 196, 0.01, 0.55, 0.25, 2, 1.1, 0, 0, 0, 0, 0, 0.05, 2, 0, 0, 0.85, 0.08],
} as const;

export type SfxName = keyof typeof SFX;

/**
 * Ganho base de cada canal (antes de `geral × canal` das Configurações). Medidos com `npx tsx scripts/niveis-audio.ts`;
 * alvos na skill soccermon-musica (§6): o grito é tempero, fica atrás da música (era 0,55: ~12 dB acima dela).
 */
export const GAIN = { cry: 0.13, sfx: 0.35, sample: 0.7 };

/** Volume geral e de cada canal (0..1). Gritos e efeitos tocam com `geral × canal`. */
const vol = { master: 0.6, cries: 1, sfx: 1, crowd: 1 };
/** Grito de gol do capitão ligado (Configurações). */
let goalCryOn = true;

const applyZzfx = () => {
    ZZFX.volume = GAIN.sfx * vol.master * vol.sfx;
};

/** Volume geral (compatível com as chamadas antigas). */
export function setVolume(v: number) {
    vol.master = v;
    applyZzfx();
}

/** Volume geral e dos canais (gritos, efeitos) de uma vez. */
export function setVolumes(v: { master?: number; cries?: number; sfx?: number; crowd?: number }) {
    Object.assign(vol, Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'number')));
    applyZzfx();
}

export function setGoalCry(on: boolean) {
    goalCryOn = on;
}

/** Versões guardadas de cada efeito (nome + tom), tocadas em rodízio: o ZzFX sorteia um pouco o tom a cada síntese. */
export const SFX_VARIANTS = 4;
const sfxCache = new Map<string, { samples: Float32Array[]; next: number }>();
/**
 * Amostras do efeito: sintetiza as SFX_VARIANTS primeiras vezes e depois reusa (sintetizar a cada lance custava CPU na
 * partida). ponytail: o mapa zera passando de 64 entradas (os tons do gol sobem com o placar); LRU se precisar.
 */
function sfxSamples(name: SfxName, pitch: number, gain = 1): Float32Array {
    const key = `${name}:${pitch}:${gain}`;
    let e = sfxCache.get(key);
    if (!e) {
        if (sfxCache.size >= 64) sfxCache.clear();
        e = { samples: [], next: 0 };
        sfxCache.set(key, e);
    }
    if (e.samples.length < SFX_VARIANTS) {
        const p = [...SFX[name]] as number[];
        p[2] *= pitch;
        p[0] *= gain;
        const s = Float32Array.from(ZZFX.buildSamples(...p));
        e.samples.push(s);
        return s;
    }
    e.next = (e.next + 1) % SFX_VARIANTS;
    return e.samples[e.next];
}

/**
 * `pitch` multiplica a frequência (1 = normal; 2^(1/12) ≈ 1,06 = um semitom acima). `at` = hora do AudioContext em
 * que o som sai (no tempo da música: `heardAt` em `music.ts`); sem ela, já. `gain` multiplica o volume do efeito.
 * Devolve a fonte (pra calar antes).
 */
export function playSfx(name: SfxName, pitch = 1, at?: number, gain = 1): AudioBufferSourceNode | undefined {
    if (vol.master * vol.sfx <= 0) return;
    try {
        const s = sfxSamples(name, pitch, gain);
        // o mesmo caminho do zzfx() (panner e ganho do ZZFX), só sem sintetizar de novo
        if (at === undefined) return ZZFX.playSamples([s]);
        const c = ZZFX.audioContext;
        const b = c.createBuffer(1, s.length, ZZFX.sampleRate);
        b.getChannelData(0).set(s);
        const src = c.createBufferSource();
        src.buffer = b;
        const g = c.createGain();
        g.gain.value = ZZFX.volume;
        src.connect(g).connect(c.destination);
        src.start(Math.max(at, c.currentTime));
        return src;
    } catch {
        // contexto de áudio ainda bloqueado pelo navegador (antes da primeira interação)
    }
}

/** Sons do golpe máximo (`public/sfx/max-<som>.mp3`), baixados juntos na primeira vez que o anel acende. */
type MaxBuf = { buf: AudioBuffer; skip: number };
let maxP: Promise<Map<MaxSound, MaxBuf> | null> | null = null;
/**
 * Silêncio do começo (s): o WebKit não corta o atraso do codificador do mp3 (~25 ms, `MP3_DELAY_S` no `music.ts`);
 * pulando até o golpe, o perfeito cai na batida em todo navegador.
 */
export function leadIn(ch: ArrayLike<number>, sampleRate: number): number {
    let i = 0;
    while (i < ch.length && Math.abs(ch[i]) < 0.01) i++;
    return Math.min(i / sampleRate, 0.05);
}
export const loadMaxSfx = () =>
    (maxP ??= Promise.all(
        [...Object.values(MAX_TAP), ...Object.values(MAX_MOVE), ...MAX_EXTRA].map(async (name) => {
            // um arquivo que falha fica mudo sozinho (os outros tocam); se algum falhou, a próxima chamada tenta de novo
            try {
                const r = await fetch(`sfx/max-${name}.mp3`);
                if (!r.ok) return null;
                const buf = await ZZFX.audioContext.decodeAudioData(await r.arrayBuffer());
                return [name, { buf, skip: leadIn(buf.getChannelData(0), buf.sampleRate) }] as const;
            } catch {
                return null;
            }
        }),
    ).then((e) => {
        const ok = e.filter((x) => x !== null);
        if (ok.length < e.length) maxP = null;
        return ok.length ? new Map(ok) : null;
    }));

/** Som do golpe máximo (`MAX_TAP`/`MAX_MOVE` em `max-sfx.ts`) no canal de efeitos; `at` como no `playSfx`. */
export function playMax(name: MaxSound, at?: number) {
    if (vol.master * vol.sfx <= 0) return;
    void loadMaxSfx().then((m) => {
        const s = m?.get(name);
        if (!s) return;
        try {
            const c = ZZFX.audioContext;
            const src = c.createBufferSource();
            src.buffer = s.buf;
            const g = c.createGain();
            g.gain.value = ZZFX.volume;
            src.connect(g).connect(c.destination);
            src.start(Math.max(at ?? 0, c.currentTime), s.skip);
        } catch {
            // sem áudio
        }
    });
}

/** Sons gravados (apito do trailer, torcida): `public/assets/sfx/{nome}.mp3`. */
type SampleName = 'apito' | 'apito-curto' | 'insignia' | 'centro' | `torcida-${CrowdCall}-${number}`;
/** O que a torcida (que torce por você) faz: gol seu, gol do rival, quase. */
export type CrowdCall = 'gol' | 'vaia' | 'uuh';
const CROWD_VARIANTS: Record<CrowdCall, number> = { gol: 3, vaia: 2, uuh: 2 };
const buffers = new Map<SampleName, Promise<AudioBuffer | null>>();

function sample(name: SampleName) {
    let b = buffers.get(name);
    if (!b) {
        b = fetch(`assets/sfx/${name}.mp3`)
            .then((r) => r.arrayBuffer())
            .then((data) => ZZFX.audioContext.decodeAudioData(data))
            .catch(() => null);
        buffers.set(name, b);
    }
    return b;
}

function play(name: SampleName, level: number) {
    if (level <= 0) return;
    void sample(name).then((buf) => {
        const ctx = ZZFX.audioContext;
        if (!buf || ctx.state !== 'running') return;
        const g = ctx.createGain();
        g.gain.value = GAIN.sample * level;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(g).connect(ctx.destination);
        src.start();
    });
}

/** Jingle da insígnia batendo (2 s, scripts/musica/pecas/insignia.mjs), no canal de efeitos. */
export function playBadgeJingle() {
    play('insignia', vol.master * vol.sfx);
}

/** Jingle do Centro Pokémon (2 s, scripts/musica/pecas/centro.mjs), no canal de efeitos. */
export function playHealJingle() {
    play('centro', vol.master * vol.sfx);
}

/** Apito (canal de efeitos). */
export function playSample(name: 'apito' | 'apito-curto', gain = 1) {
    play(name, vol.master * vol.sfx * gain);
}

const lastCrowd: Partial<Record<CrowdCall, number>> = {};

/** Torcida (canal próprio): sorteia uma das gravações, nunca a mesma duas vezes seguidas. */
export function playCrowd(call: CrowdCall, gain = 1) {
    const n = CROWD_VARIANTS[call];
    let i = 1 + Math.floor(Math.random() * n);
    if (n > 1 && i === lastCrowd[call]) i = (i % n) + 1;
    lastCrowd[call] = i;
    play(`torcida-${call}-${i}`, vol.master * vol.crowd * gain);
}

const cryCache = new Map<string, HTMLAudioElement>();

/** Até quando (performance.now) o último grito ainda soa: o grito de gol do capitão espera ele acabar. */
let cryBusyUntil = 0;

export function cryUrl(speciesId: number, style: CryStyle) {
    return `assets/cries/${style}/${speciesId}.ogg`;
}

/** `rate` muda o tom (e a duração): emote feliz sai mais agudo, triste mais grave. */
export function playCry(speciesId: number, style: CryStyle, gain = 1, rate = 1) {
    cry(speciesId, style, vol.master * vol.cries * gain, rate);
}

/**
 * Grito de gol: o cry do capitão junto com a torcida, no volume de efeitos (desliga em Configurações). Não toca por
 * cima de um grito que ainda está soando (o de quem marcou): espera ele acabar.
 */
export function playGoalCry(speciesId: number, style: CryStyle) {
    if (!goalCryOn) return;
    const wait = Math.max(0, cryBusyUntil - performance.now());
    window.setTimeout(() => cry(speciesId, style, vol.master * vol.sfx), wait);
}

function cry(speciesId: number, style: CryStyle, volume: number, rate = 1) {
    if (volume <= 0) return;
    const url = cryUrl(speciesId, style);
    let audio = cryCache.get(url);
    if (!audio) {
        audio = new Audio(url);
        cryCache.set(url, audio);
    }
    const node = audio.cloneNode(true) as HTMLAudioElement;
    const level = Math.min(1, GAIN.cry * volume * cryGain(speciesId, style));
    node.volume = level;
    if (rate !== 1) {
        node.preservesPitch = false;
        node.playbackRate = rate;
    }
    const ms = cryPlayMs(speciesId, style, rate);
    cryBusyUntil = Math.max(cryBusyUntil, performance.now() + ms);
    node.play().catch(() => {});
    // longo: some aos poucos de CRY_FADE_AT até CRY_MAX_MS e para
    if (ms >= CRY_MAX_MS) {
        const start = performance.now() + CRY_FADE_AT;
        const id = window.setInterval(() => {
            const k = (performance.now() - start) / (CRY_MAX_MS - CRY_FADE_AT);
            if (k < 0) return;
            if (k >= 1) {
                node.pause();
                clearInterval(id);
            } else node.volume = level * (1 - k);
        }, 50);
    }
}
