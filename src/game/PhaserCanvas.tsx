import { useEffect, useRef } from 'react';
import { portraitSrc } from '../ui/portrait';
import { atlasUrls, extraUrls } from './animation-manager';
import startGame from './main';
import { FX_TEXTURES, fxUrl } from './move-fx';
import type { MatchSceneData } from './scenes/MatchScene';
import { skinOf } from './skin';

const warmed = new Set<string>();
/**
 * Na Escalação, baixa pro cache do navegador os sprites dos dois times (quadra, fim de jogo e retrato) e os efeitos dos golpes: o loader da cena acha
 * tudo ali e o VS não fica em "Carregando a quadra" esperando ~100 arquivos (sonda de 11/12: 2,7 a 7 s no 4G).
 */
export function warmMatch(mons: readonly { speciesId: number; shiny?: boolean }[]) {
    const urls = [
        ...mons.flatMap((p) => {
            const skin = skinOf(p.speciesId, !!p.shiny);
            // o Sit do fim de jogo e o retrato das faixas (capitão, drible com nome, combo) vêm na mesma leva
            return [...atlasUrls(skin), ...extraUrls(skin), portraitSrc(p.speciesId, ['determined'])];
        }),
        ...FX_TEXTURES.map(fxUrl),
    ];
    for (const url of urls) {
        if (warmed.has(url)) continue;
        warmed.add(url);
        // sem rede agora: a cena baixa de novo na hora
        fetch(url).catch(() => warmed.delete(url));
    }
}

/** Monta o canvas Phaser da partida e o destrói ao sair da tela. */
export default function PhaserCanvas({ data }: { data: MatchSceneData }) {
    const container = useRef<HTMLDivElement>(null);
    // os dados só são lidos na criação; trocar de partida remonta o componente (key)
    const initial = useRef(data);

    useEffect(() => {
        let game: ReturnType<typeof startGame> | null = null;
        // cria no próximo ciclo: no StrictMode (dev) a montagem dupla cancela o timer em vez de
        // criar e destruir um jogo que ainda nem iniciou (isso podia deixar a cena travada)
        const timer = window.setTimeout(() => {
            if (container.current) game = startGame(container.current, initial.current);
        }, 0);
        return () => {
            clearTimeout(timer);
            game?.destroy(true);
        };
    }, []);

    return <div ref={container} className="phaser-container" />;
}
