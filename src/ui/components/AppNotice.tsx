import { useState } from 'react';
import { t } from '../../i18n';
import { MomentStage } from '../kit/MomentStage';

/**
 * Jogo aberto numa aba mais nova (save-health.ts): esta aba parou de gravar. "Usar aqui" recarrega, pega o save mais
 * novo e vira a aba que grava (a outra recebe o mesmo aviso). Ditto, o da cópia, entra pulando (ADR 0010).
 */
export function OtherTabNotice() {
    return (
        <MomentStage label={t('common.ui.otherTab.title')} className="app-notice">
            <img className="pixel app-notice-mon" src="assets/cards/132.gif" alt="" width={96} height={96} />
            <h2 className="k-moment-title">{t('common.ui.otherTab.title')}</h2>
            <p className="app-notice-line">{t('common.ui.otherTab.line')}</p>
            <button type="button" className="btn confirm big" onClick={() => window.location.reload()} data-autofocus>
                {t('common.ui.otherTab.use')}
            </button>
        </MomentStage>
    );
}

/** O servidor responde? (sem cache: o navegador sem rede não pode responder com o index.html guardado). */
const online = () =>
    fetch('/', { method: 'HEAD', cache: 'no-store' }).then(
        (r) => r.ok,
        () => false,
    );

/**
 * Sem internet quando um pedaço do jogo ia baixar (a partida, o Time Ultimate, as telas): o `lazy` do React guarda a
 * falha, então "Tentar de novo" recarrega a página quando a rede voltou (a partida em andamento volta de onde parou) e,
 * sem rede, só balança o ícone (recarregar sem rede dava a página de erro do navegador).
 */
export function OfflineNotice() {
    const [nope, setNope] = useState(0);
    const retry = async () => {
        if (await online()) window.location.reload();
        else setNope((n) => n + 1);
    };
    return (
        <MomentStage label={t('common.ui.offline.title')} className="app-notice">
            <svg
                key={nope}
                className={`app-notice-wifi${nope ? ' nope' : ''}`}
                viewBox="0 0 48 48"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                aria-hidden
            >
                <path className="w3" d="M6 19a26 26 0 0 1 36 0" />
                <path className="w2" d="M12 26a17 17 0 0 1 24 0" />
                <path className="w1" d="M18 33a8 8 0 0 1 12 0" />
                <circle cx="24" cy="39" r="2.5" fill="currentColor" stroke="none" />
                <path className="cut" d="M10 8l28 34" />
            </svg>
            <h2 className="k-moment-title">{t('common.ui.offline.title')}</h2>
            <p className="app-notice-line">{t('common.ui.offline.line')}</p>
            <button type="button" className="btn confirm big" onClick={retry} data-autofocus>
                {t('common.ui.offline.retry')}
            </button>
        </MomentStage>
    );
}

/** Falha ao baixar um pedaço do jogo (import dinâmico/lazy), nos textos do Chrome, Firefox, Safari e do Vite. */
export const isChunkError = (e: unknown): boolean =>
    e instanceof Error &&
    (e.name === 'ChunkLoadError' ||
        /dynamically imported module|Importing a module script failed|Unable to preload CSS|Failed to fetch/i.test(
            e.message,
        ));
