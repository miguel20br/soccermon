import { beforeEach, describe, expect, it } from 'vitest';
import { keepSave, safeStorage, startTabLock, type TabOpened, useSaveHealth, watchSave, yieldsTo } from './save-health';

const quota = () => Object.assign(new Error('full'), { name: 'QuotaExceededError' });

describe('aviso de disco cheio', () => {
    beforeEach(() => useSaveHealth.setState({ full: false }));

    it('liga quando a gravação falha por cota e desliga na gravação seguinte que der certo', async () => {
        await expect(watchSave(Promise.reject(quota()))).rejects.toThrow();
        expect(useSaveHealth.getState().full).toBe(true);
        await watchSave(Promise.resolve());
        expect(useSaveHealth.getState().full).toBe(false);
    });

    it('outro erro de gravação não liga o aviso', async () => {
        await expect(watchSave(Promise.reject(new Error('x')))).rejects.toThrow();
        expect(useSaveHealth.getState().full).toBe(false);
    });
});

describe('safeStorage (navegador que bloqueia o IndexedDB)', () => {
    const blockedIdb = {
        get: () => Promise.reject(new DOMException('blocked', 'SecurityError')),
        set: () => {
            throw new DOMException('blocked', 'SecurityError');
        },
        del: () => {
            throw new DOMException('blocked', 'SecurityError');
        },
    };
    it('não lança: o save fica na memória e o aviso liga (antes o JOGAR não fazia nada no Opera GX)', async () => {
        useSaveHealth.setState({ blocked: false });
        const s = safeStorage(blockedIdb);
        expect(await s.getItem('save')).toBeNull();
        expect(() => s.setItem('save', '{"a":1}')).not.toThrow();
        expect(await s.getItem('save')).toBe('{"a":1}');
        expect(() => s.removeItem('save')).not.toThrow();
        expect(useSaveHealth.getState().blocked).toBe(true);
    });
    it('com IndexedDB, grava nele e não avisa nada', async () => {
        useSaveHealth.setState({ blocked: false });
        const db = new Map<string, string>();
        const s = safeStorage({
            get: async (k) => db.get(k),
            set: async (k, v) => void db.set(k, v),
            del: async (k) => void db.delete(k),
        });
        await s.setItem('save', 'x');
        expect(db.get('save')).toBe('x');
        expect(useSaveHealth.getState().blocked).toBe(false);
    });
});

describe('armazenamento persistente (achado U-12: o Safari apaga o save de quem some por dias)', () => {
    it('pede uma vez quando ainda não é persistente; já persistente ou sem a API, não pede', async () => {
        const calls: string[] = [];
        const fake = (already: boolean, grant = true) => ({
            persisted: async () => {
                calls.push('persisted');
                return already;
            },
            persist: async () => {
                calls.push('persist');
                return grant;
            },
        });
        expect(await keepSave(fake(false))).toBe(true);
        expect(calls).toEqual(['persisted', 'persist']);
        calls.length = 0;
        expect(await keepSave(fake(true))).toBe(true);
        expect(calls).toEqual(['persisted']);
        expect(await keepSave(fake(false, false))).toBe(false);
        expect(await keepSave({})).toBe(false);
        expect(
            await keepSave({ persisted: async () => Promise.reject(new Error('x')), persist: async () => true }),
        ).toBe(false);
    });
});

describe('duas abas: a mais nova grava, a velha só lê (QA 06/12: o Time Ultimate voltou pra 0 cartas)', () => {
    /** BroadcastChannel de mentira: entrega pras outras instâncias do mesmo nome, como o do navegador. */
    class Bus {
        static all: Bus[] = [];
        onmessage: ((e: MessageEvent) => void) | null = null;
        constructor(readonly name: string) {
            Bus.all.push(this);
        }
        postMessage(data: unknown) {
            for (const b of Bus.all) if (b !== this && b.name === this.name) b.onmessage?.({ data } as MessageEvent);
        }
        close() {
            Bus.all = Bus.all.filter((b) => b !== this);
        }
    }
    const Channel = Bus as unknown as typeof BroadcastChannel;
    const tab = (id: string, at: number): TabOpened => ({ t: 'open', id, at });
    beforeEach(() => {
        Bus.all = [];
        useSaveHealth.setState({ elsewhere: false });
    });

    it('a aba aberta antes vira só leitura quando o jogo abre em outra', () => {
        const stop = startTabLock(Channel, tab('velha', 1000));
        expect(useSaveHealth.getState().elsewhere).toBe(false);
        new Bus('soccermon-save').postMessage(tab('nova', 2000));
        expect(useSaveHealth.getState().elsewhere).toBe(true);
        stop();
    });

    it('a aba nova não cede pra velha, nem pra ela mesma', () => {
        expect(yieldsTo(tab('nova', 2000), tab('velha', 1000))).toBe(false);
        expect(yieldsTo(tab('a', 2000), tab('a', 3000))).toBe(false);
        expect(yieldsTo(tab('a', 2000), { t: 'outro', id: 'b', at: 3000 })).toBe(false);
        expect(yieldsTo(tab('a', 2000), null)).toBe(false);
    });

    it('"Usar aqui" (a aba recarrega e avisa de novo) devolve a gravação e a outra passa a só ler', () => {
        // A abre, B abre depois: A só lê. A recarrega (abertura nova, mais nova que B): B só lê
        const a = new Bus('soccermon-save');
        let aReadOnly = false;
        a.onmessage = (e) => {
            aReadOnly ||= yieldsTo(tab('A', 1000), e.data);
        };
        const stopB = startTabLock(Channel, tab('B', 2000));
        expect(aReadOnly).toBe(true);
        expect(useSaveHealth.getState().elsewhere).toBe(false);
        a.postMessage(tab('A', 3000));
        expect(useSaveHealth.getState().elsewhere).toBe(true);
        stopB();
    });

    it('só leitura: nada vai pro IndexedDB', () => {
        const writes: string[] = [];
        const s = safeStorage({
            get: async () => undefined,
            set: async (k) => void writes.push(`set ${k}`),
            del: async (k) => void writes.push(`del ${k}`),
        });
        s.setItem('save', '{"ut":5}');
        expect(writes).toEqual(['set save']);
        useSaveHealth.setState({ elsewhere: true });
        s.setItem('save', '{"ut":0}');
        s.removeItem('save');
        expect(writes).toEqual(['set save']);
    });

    it('sem BroadcastChannel nada muda', () => {
        const stop = startTabLock(undefined);
        stop();
        expect(useSaveHealth.getState().elsewhere).toBe(false);
    });
});
