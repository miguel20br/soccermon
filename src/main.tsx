import { inject } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { startAnalytics } from './analytics/track';
import { startChunkReload } from './chunk-reload';
import { startCloudSync } from './cloud/cloud';
import { startDesafio } from './cloud/desafio';
import { importFromOldDomain, moveToNewDomain } from './cloud/domain-move';
import { startFriendsLive } from './friends/api';
import { installTexIdFix } from './game/texid-fix';
import { langReady, loadLang } from './i18n';
import { detectLang } from './i18n/lang';
import { startLeagueSync } from './league/sync';
import { useGame } from './store/game-store';
import { startTabLock } from './store/save-health';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import { startExitMotion } from './ui/exit-motion';
import { startTapFeedback } from './ui/feedback';
import { startInstall } from './ui/install';
import { startMusicSync } from './ui/music-sync';
import { startPedra } from './ui/pedra-flag';
import { startReduceMotionFade } from './ui/reduce-motion-fade';
import { startSettingsSync } from './ui/settings-sync';
import { startTabSlide } from './ui/tab-slide';
import { startTema } from './ui/tema';
import { startThumbbarSpace } from './ui/thumbbar-space';
import { startScreenTransitions } from './ui/view-transition';
// o CSS da primeira pintura numa folha só, numa ordem fixa (ui/base.css)
import './ui/base.css';

// erros fora do React (eventos, timers, promessas): só registra no console com prefixo claro, sem esconder nada
window.addEventListener('error', (e) => {
    // aviso benigno do navegador (um ResizeObserver mexeu no layout e a medida nova fica pro quadro seguinte, como no
    // useFitZoom/useTwoCols do palco): não é erro do jogo, e como console.error derrubava a fumaça no PC
    if (!e.error && /^ResizeObserver loop/.test(e.message)) return;
    console.error('[Soccermon] erro não tratado:', e.error ?? e.message, `${e.filename}:${e.lineno}:${e.colno}`);
});
window.addEventListener('unhandledrejection', (e) => {
    console.error('[Soccermon] promessa rejeitada sem tratamento:', e.reason);
});

// versão nova no ar com a aba aberta: pedaço com hash que sumiu recarrega a página uma vez
startChunkReload();
// antes de qualquer jogo Phaser: sprite sem faixa sumida no WebGL por software (game/texid-fix.ts)
installTexIdFix();

// endereço antigo (soccermon.vercel.app) leva o jogador e o save para o soccermon.com
void moveToNewDomain();
void importFromOldDomain();

// Pedra Eterna (atrás de bandeira): `?pedra=1` só no dev e nas prévias
startPedra();
startScreenTransitions();
// Semana Fora da Lei (16 a 22/11, ui/tema.ts): o tema do <html> antes da 1ª tela
startTema();
startTabSlide();
startThumbbarSpace();
startExitMotion();
startReduceMotionFade();
startTapFeedback();
startInstall();

// jogo aberto numa aba nova: as abas mais velhas param de gravar (o convidado da sala local de duas abas fica de fora)
const q = new URLSearchParams(window.location.search);
if (!(q.has('duelo') && q.get('local') === '1')) startTabLock();
// contas e save na nuvem (só liga se o Supabase estiver configurado)
startCloudSync();
// Copa do Dia: cada partida vai pro ranking do dia (só com conta Google)
startLeagueSync();
// Desafio de Natal (07/12 a 05/01): os gols de cada partida somam na meta de todo mundo (só com conta Google)
startDesafio();
// amigos: online e avisos na hora (só com conta Google e alguém na lista)
startFriendsLive();
// volume por canal e "reduzir movimento" (Configurações)
startSettingsSync();
// música de cada tela (baixa só a faixa da tela atual; toca depois do primeiro toque)
startMusicSync();
// visitas e velocidade (Vercel, sem cookie) e estatísticas anônimas do jogo (Supabase)
if (import.meta.env.PROD) {
    inject();
    injectSpeedInsights();
}
startAnalytics();

const render = () =>
    ReactDOM.createRoot(document.getElementById('root')!).render(
        <React.StrictMode>
            <ErrorBoundary>
                <App />
            </ErrorBoundary>
        </React.StrictMode>,
    );
// quem joga em inglês: o 1º desenho espera o dicionário (pedaço à parte); sem rede, abre em português
const lang = useGame.getState().settings.lang ?? detectLang();
if (langReady(lang)) render();
else loadLang(lang).then(render, render);
