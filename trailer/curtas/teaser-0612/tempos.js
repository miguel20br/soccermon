// Teaser 06/12 "Amanhã começa o Evento de Natal": a linha do tempo (segundos do vídeo), a mesma pro index.html e pro
// trilha.mjs (mude aqui e rode os dois). Tudo cai na batida da Trenó (112 BPM): o vídeo começa 5 batidas antes do 1 do
// refrão (compasso 18 da faixa), que é o papel rasgando.
(() => {
    const B = 60 / 112;
    const R = 5 * B; // o papel rasga: o 1 do refrão ("jingle bells")
    const b = (k) => R + k * B;
    const T = {
        B,
        R,
        treme: [b(-4), b(-3), b(-2), b(-1)], // o presente treme, cada vez mais
        rasga: R,
        brilho: b(2.5), // a faixa de luz passa na carta
        zoom: b(6), // a câmera chega na cara do Pikachu ("jingle bells" de novo)
        olhos: b(8), // os olhos viram os pontinhos do Ditto: BOING ("jingle all the")
        letreiro: b(12), // AMANHÃ ("way")
        evento: b(13),
        data: b(14),
        site: b(15),
        fecho: b(16), // o acorde final
        fim: 12.0,
    };
    if (typeof window !== 'undefined') window.TEMPOS = T;
    if (typeof module !== 'undefined') module.exports = T;
})();
