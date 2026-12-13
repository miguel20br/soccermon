/**
 * Quem entra no funil do stats: sem maratona (> MAX_COPAS copas na sessão) e sem versão antiga (lançada antes dos
 * últimos DIAS_RECENTES dias, fora a que estava no ar quando a janela começou). Conta por data de lançamento, não
 * por número de versões: três hotfixes no mesmo dia não podem esvaziar o funil.
 */
export const MAX_COPAS = 20;
export const DIAS_RECENTES = 7;

/** Dia (AAAA-MM-DD) em Brasília; sem horário de verão desde 2019, é sempre -03:00. */
const diaSP = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);

/**
 * Versões que ficam: as lançadas nos últimos `DIAS_RECENTES` dias até `fim` e a última lançada antes disso (ainda no
 * ar no começo da janela). `lancamentos` vem do PATCH_NOTES (`date` = dia do lançamento, AAAA-MM-DD).
 */
export function versoesRecentes(lancamentos: { version: string; date: string }[], fim: Date): Set<string> {
    const corte = diaSP(new Date(fim.getTime() - DIAS_RECENTES * 86_400_000));
    const hoje = diaSP(fim);
    const ate = lancamentos.filter((l) => l.date <= hoje);
    const recentes = ate.filter((l) => l.date >= corte);
    const antes = ate.filter((l) => l.date < corte);
    // a mais nova antes do corte; empate no dia: a última da lista (hotfix sai depois, o PATCH_NOTES vem do mais novo)
    const noAr = antes.reduce<(typeof antes)[number] | undefined>((m, l) => (!m || l.date > m.date ? l : m), undefined);
    return new Set([...recentes, ...(noAr ? [noAr] : [])].map((l) => l.version));
}

export const ehMaratona = (copas: number) => copas > MAX_COPAS;
export const ehVersaoAntiga = (versao: string | undefined, recentes: Set<string>) => !!versao && !recentes.has(versao);
