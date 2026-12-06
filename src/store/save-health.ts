import { create } from 'zustand';

/**
 * Disco cheio: a gravação do save no IndexedDB falha com `QuotaExceededError` e antes ninguém ficava sabendo (jogador
 * com 13 copas perdeu o save). `full` liga na falha por cota e desliga na gravação seguinte que der certo.
 */
export const useSaveHealth = create<{ full: boolean; blocked: boolean; elsewhere: boolean }>(() => ({
    full: false,
    blocked: false,
    elsewhere: false,
}));

/** O jogo abriu numa aba mais nova: esta só lê (nem IndexedDB nem nuvem) até o jogador tocar em "Usar aqui". */
export const savesElsewhere = () => useSaveHealth.getState().elsewhere;

/** "Abri agora": cada aba avisa as outras do mesmo navegador quando o jogo abre (`at` = hora da abertura). */
export interface TabOpened {
    t: 'open';
    id: string;
    at: number;
}

/** A aba que abriu depois (ou no mesmo instante) é a que grava; esta, mais velha, vira só leitura. */
export const yieldsTo = (me: TabOpened, msg: unknown): boolean => {
    const m = msg as Partial<TabOpened> | null;
    return m?.t === 'open' && typeof m.at === 'number' && m.id !== me.id && m.at >= me.at;
};

/**
 * Duas abas com o jogo gravavam por cima uma da outra: a última que gravava vencia e o QA viu o Time Ultimate voltar
 * pra 0 cartas (06/12/2026). Ao abrir, a aba avisa pelo BroadcastChannel e as mais velhas param de gravar; "Usar aqui"
 * recarrega a página, que pega o save mais novo e avisa as outras. Sem BroadcastChannel nada muda.
 */
export function startTabLock(
    Channel: typeof BroadcastChannel | undefined = globalThis.BroadcastChannel,
    me: TabOpened = { t: 'open', id: Math.random().toString(36).slice(2), at: Date.now() },
): () => void {
    if (!Channel) return () => {};
    const bc = new Channel('soccermon-save');
    bc.onmessage = (e: MessageEvent) => {
        if (yieldsTo(me, e.data)) useSaveHealth.setState({ elsewhere: true });
    };
    bc.postMessage(me);
    return () => bc.close();
}

export const isQuotaError = (e: unknown) =>
    (e instanceof Error || (typeof DOMException !== 'undefined' && e instanceof DOMException)) &&
    e.name === 'QuotaExceededError';

/**
 * Navegador que bloqueia o armazenamento do site (Opera GX e cia. com os cookies do site bloqueados, 12/11/2026): o
 * `indexedDB.open` lança na hora, o `set` do idb-keyval estourava dentro do `set` do Zustand e o JOGAR não fazia nada.
 * Este armazenamento nunca lança: sem IndexedDB, o save fica na memória (o jogo roda, `blocked` avisa que some ao
 * fechar a aba).
 */
export function safeStorage(idb: {
    get: (k: string) => Promise<string | undefined>;
    set: (k: string, v: string) => Promise<void>;
    del: (k: string) => Promise<void>;
}) {
    const mem = new Map<string, string>();
    let ok = true;
    const off = () => {
        ok = false;
        useSaveHealth.setState({ blocked: true });
    };
    // o lançamento na hora (sem IndexedDB) desliga; a falha assíncrona (cota, transação) segue pra quem chamou, como antes
    const quiet = (run: () => Promise<void>) => {
        if (!ok) return;
        try {
            return run();
        } catch {
            off();
        }
    };
    return {
        getItem: async (name: string): Promise<string | null> => {
            if (ok)
                try {
                    return (await idb.get(name)) ?? mem.get(name) ?? null;
                } catch {
                    off();
                }
            return mem.get(name) ?? null;
        },
        setItem: (name: string, value: string) => {
            if (savesElsewhere()) return;
            mem.set(name, value);
            return quiet(() => watchSave(idb.set(name, value)));
        },
        removeItem: (name: string) => {
            if (savesElsewhere()) return;
            mem.delete(name);
            return quiet(() => idb.del(name));
        },
    };
}

/** Acompanha uma gravação: liga/desliga o aviso e devolve a mesma promessa (o erro segue pra quem chamou). */
export async function watchSave(write: Promise<void>): Promise<void> {
    try {
        await write;
        if (useSaveHealth.getState().full) useSaveHealth.setState({ full: false });
    } catch (e) {
        if (isQuotaError(e)) useSaveHealth.setState({ full: true });
        throw e;
    }
}

/**
 * Safari (e o navegador sem o jogo "instalado") pode apagar o IndexedDB de um site que ficou dias sem visita (achado
 * U-12). Pede armazenamento persistente quando o save já tem algo a perder; o Firefox pergunta ao jogador, os outros
 * decidem sozinhos. Devolve se o save ficou persistente.
 */
export async function keepSave(storage: Partial<StorageManager> | undefined = globalThis.navigator?.storage) {
    if (!storage?.persist || !storage.persisted) return false;
    try {
        return (await storage.persisted()) || (await storage.persist());
    } catch {
        return false;
    }
}
