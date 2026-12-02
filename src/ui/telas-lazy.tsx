import { type ComponentType, use } from 'react';
import { reloadForNewVersion } from '../chunk-reload';

type Telas = typeof import('./telas');

let mod: Telas | undefined;
let pending: Promise<Telas> | undefined;

/**
 * Baixa e roda o pedaço das telas (src/ui/telas.ts) uma vez. Falhou (sem rede): a próxima chamada tenta de novo; pedaço
 * que sumiu (versão nova no ar com a aba aberta) recarrega a página, como a partida (PhaserGame.tsx).
 */
export function loadTelas(): Promise<Telas> {
    pending ??= import('./telas').then(
        (m) => (mod = m),
        async (e) => {
            pending = undefined;
            if (await reloadForNewVersion()) return new Promise<never>(() => {});
            throw e;
        },
    );
    return pending;
}

/**
 * Tela do pedaço: com ele já baixado (o normal, que a Home baixa ociosa), desenha na hora, sem passar pelo Suspense
 * (o `lazy` do React mostrava o fallback por um quadro mesmo com o pedaço pronto); senão, suspende até chegar.
 */
export function tela<K extends keyof Telas, P extends object = Record<string, never>>(name: K) {
    function Tela(props: P) {
        const m = mod ?? use(loadTelas());
        const C = m[name] as unknown as ComponentType<P>;
        return <C {...props} />;
    }
    Tela.displayName = `Tela(${name})`;
    return Tela;
}

/** Já baixado (teste). */
export const telasReady = () => mod !== undefined;
