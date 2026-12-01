// Vestiário do Pallet FC, ep. 3 "Amigo secreto": a linha do tempo (segundos do vídeo), a mesma pro index.html e pro
// trilha.mjs (mude aqui e rode os dois). TH = talking head: a trilha para e fica o zumbido da sala.
(() => {
    const T = {
        // abertura: a cartela da série por cima do vestiário de Natal; o Psyduck passa a meia com os papeizinhos
        cartSai: 2.5,
        meia: 2.8,
        th1: [5.0, 9.0], // Psyduck: "Esse ano não vai ter confusão nenhuma." / "CERTEZA ABSOLUTA!"
        th1b: 7.35,
        // o sorteio: punch-in no Ditto, abre o papel, sorrisão, abraça
        sorteio: 9.0,
        abre: 9.3,
        sorri: 9.95,
        abraca: 10.45,
        thD: [12.0, 15.0], // Ditto: "Tirei o melhor do time."
        revela: 15.0, // a cartela A REVELAÇÃO
        // Pikachu: a dica; a roda pensa; o Magikarp: pulinho, a ficha cai, levanta orgulhoso, 2ª medalha
        pk: 17.0,
        pkFala: [17.3, 20.0],
        pensa: 20.1,
        mkClose: 20.85,
        mkPulo: 21.0,
        mkFicha: 21.5,
        mkOrgulho: 21.85,
        medalha: 22.2,
        thMk: [23.0, 27.0], // Magikarp: "Agora são duas." / "Uma de cada lado."
        thMkb: 24.85,
        // Magikarp: a dica; todo mundo olha pro Psyduck (mãos na cabeça); a prancheta nova
        mk: 27.0,
        mkFala: [27.2, 29.6],
        olhamPs: 29.7,
        psClose: 29.95,
        prancheta: 30.65,
        th2: [31.6, 36.6], // Psyduck: a lágrima desce, aperta o bico, funga, a lágrima SOBE; "…caiu um cisco."
        lagrima: 32.0,
        bico: 32.95,
        funga: 33.5,
        firme: 34.25,
        cisco: [34.5, 36.4],
        // Snorlax: a dica, dorme em pé; a roda vira pro Slowpoke; grilo; o presente rola até o pé dele
        sn: 36.6,
        snFala1: 36.9,
        snFala2: 38.2,
        snFalaFim: 39.9,
        snDorme: 39.75,
        viram: 40.2,
        slClose: 40.6,
        grilo: 40.8,
        rolaPlano: 42.0,
        rola: 42.15,
        rolaChega: 42.95,
        // a vez do Ditto: o rufar, as três dicas, a volta na roda, se entrega o presente, a roda de boca aberta, a caixa
        dt: 44.0,
        d1: [44.3, 45.5],
        pkPose: 45.55,
        d2: [46.8, 47.7],
        mkPeito: 47.85,
        d3: [49.2, 51.4],
        volta: 51.5,
        passa: [51.75, 52.25, 52.75], // na frente do Psyduck, do Snorlax e do Slowpoke
        senta: 53.55,
        oferece: 53.85,
        seEntrega: 54.35,
        boca: 55.1,
        caixa: 56.2,
        etiqueta: 56.95,
        th3: [59.2, 63.2], // Psyduck: a prancheta pega fogo; o caos desfocado atrás; "Pelo menos ninguém brigou, não é mesmo?"
        fogo: 59.35,
        th3Fala: [59.8, 63.0],
        thCaixa: [63.2, 66.2], // a caixa-Ditto: "Melhor presente do ano." (só o laço mexe)
        vazia: 66.2, // a roda vazia, as luzes apagadas, o Slowpoke com o presente no colo
        slFala: [68.0, 71.3], // "Tô começando a achar que esse presente é pra mim."
        final: 71.7, // tela final: a caixa-Ditto pula do lado da árvore
        fim: 75.5,
    };
    T.TH = [T.th1, T.thD, T.thMk, T.th2, T.th3, T.thCaixa];
    if (typeof window !== 'undefined') window.TEMPOS = T;
    if (typeof module !== 'undefined') module.exports = T;
})();
