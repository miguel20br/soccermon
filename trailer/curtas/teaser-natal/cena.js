    const { div, ator, anim, quadro, estouro, flash, treme } = C;
    const $ = (id) => document.getElementById(id);
    const tl = gsap.timeline({ paused: true });
    // ===================== a linha do tempo (s): o choque é o 1 do refrão da Trenó; o resto cai nas batidas dela =====================
    const B = 60 / 112; // a batida da Trenó
    const Z = 2.9; // o ZAP: entra a Trenó no 1 do refrão (compasso 18 da faixa)
    const b = (k) => Z + k * B; // a batida k da Trenó
    const T = {
      gorroPk: 1.45, // o gorro cai na cabeça do Pikachu no meio da embaixadinha
      vira: 1.8, // ele vira de costas e olha o cordão apagado
      ideia: 2.15, // o "!"
      carga: 2.45, // junta o choque (a Só o balanço some)
      zap: Z,
      tranco: b(1), // o telão dá um tranco e derruba a neve
      feliz: b(2),
      gorros: [b(4), b(5), b(6), b(8)], // Jigglypuff, Squirtle, Magikarp (engolido), Snorlax (nem acorda)
      ditto: b(9), // o Ditto entra andando
      concentra: b(10.5),
      arvore: b(12), // vira árvore (o "way" longo do refrão)
      olham: b(12.5),
      boing: b(13),
      ciume: b(14), // o Pikachu pula na frente da câmera
      pose: b(15),
      clic: b(16), // a foto (a emenda da Trenó: "one horse open sleigh")
      logo: b(18),
      fim: b(20), // a cartela, na tônica
      fecho: b(24), // o acorde final
    };
    const FIM = 16.8;
    window.TEMPOS = T;

    // ===================== o Estádio: a quadra de madeira, a torcida, o Pallet FC =====================
    C.quadra($('quadra-c'), 'madeira', { K: 76, gy: 380 - 20 * 76 });
    const CAM = $('cam');
    const AT = $('atores');
    const torc = window.TORCIDA.map((id, i) => {
      const linha = i % 2;
      return ator($('arq'), id, { escala: 3.4, z: 2 + linha, sombra: false, x: 40 + ((i + 0.5) * 1000) / 14, y: linha ? 196 : 150 });
    });
    torc.forEach((a, i) => anim(tl, a, 'Idle', 0, 0, FIM, { de: i % SPR[a.id].anims.Idle.rects[0].length }));

    // o gorro do jogo (src/ui/ambientes/gorro-pixel.ts): 1 pixel do gorro = 1 pixel do sprite
    const GCOR = { K: '#1a1020', H: '#f0505a', R: '#d6283c', r: '#8c162c', W: '#f6f6fa', w: '#b8c2d6' };
    const GORROS = {
      longo: ['.........KKK.', '........KWWwK', '......KKKwwK.', '....KKHRrKK..', '...KHRRRrK...', '..KHRRRRRrK..', '.KHRRRRRRRrK.', 'KWWWWWWWWWWWK', 'KwwwwwwwwwwwK', '.KKKKKKKKKKK.'],
      curto: ['......KKK.', '.....KWWwK', '....KKwwK.', '..KKHRrK..', '.KHRRRRrK.', 'KWWWWWWWWK', 'KwwwwwwwwK', '.KKKKKKKK.'],
      grande: ['............KKK.', '...........KWWwK', '.........KKKWwwK', '.......KKHRKwwK.', '......KHRRrrKK..', '.....KHRRRRrK...', '....KHRRRRRRrK..', '...KHRRRRRRRrK..', '..KHRRRRRRRRRrK.', 'KWWWWWWWWWWWWWWK', 'KWWWWWWWWWWWWWwK', 'KwwwwwwwwwwwwwwK', '.KKKKKKKKKKKKKK.'],
    };
    const AX = { longo: 6, curto: 4, grande: 7 };
    const grade = (linhas, cores) => {
      let r = '';
      linhas.forEach((l, y) => [...l].forEach((c, x) => { if (cores[c]) r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${cores[c]}"/>`; }));
      return r;
    };
    const gorroSvg = (linhas) => `<svg viewBox="0 0 ${linhas[0].length} ${linhas.length}" width="100%" height="100%" shape-rendering="crispEdges" style="display:block">${grade(linhas, GCOR)}</svg>`;
    /** Põe o gorro em `a`: o `el` segue a cabeça quadro a quadro (âncoras e deslocamentos do Idle e da Pose da v010,
     *  espelhado por direção como no jogo), o `cai` dentro dele é o que despenca do céu. */
    const chapeu = (a) => {
      const an = window.GORRO_A[a.id];
      const g = GORROS[an.t];
      const s = a.escala;
      const el = div(a.corpo, 'gorro', `position:absolute;left:0;top:0;width:${g[0].length * s}px;height:${g.length * s}px;z-index:3`);
      const cai = div(el, '', 'position:absolute;inset:0;transform-origin:50% 100%;opacity:0');
      cai.innerHTML = `<div style="width:100%;height:100%;transform:scaleX(var(--fx, 1))">${gorroSvg(g)}</div>`;
      a.segue = {
        el,
        pos: (id, nome, dir, i) => {
          const d = nome === 'Pose' && dir !== 4 ? 0 : dir; // a Pose do PMD só tem frente e costas
          const A = SPR[id].anims[nome];
          const Q = window.GORRO_Q[id][nome] ?? window.GORRO_Q[id].Idle;
          const o = Q[d] ?? Q[0];
          const flip = d === 0 ? !!an.f : d === 4 ? !an.f : d < 4;
          const ax = flip ? g[0].length - 1 - AX[an.t] : AX[an.t];
          const [hx, hy] = an.p[d] ?? an.p[0];
          const k = (i % (o.length / 2)) * 2;
          return { x: (-A.w / 2 + hx - ax + o[k]) * s, y: (-A.pe * A.h + hy - (g.length - 1) + o[k + 1]) * s, '--fx': flip ? -1 : 1 };
        },
      };
      a.cai = cai;
    };
    // o elenco (pé em px da tela): o Pikachu no círculo com a bola, a Jigglypuff, o Squirtle, o Magikarp e o Snorlax dormindo
    const ELENCO = [
      { id: 25, x: 540, y: 1180 },
      { id: 39, x: 860, y: 1310 },
      { id: 7, x: 380, y: 1720 },
      { id: 129, x: 865, y: 1660 },
      { id: 143, x: 225, y: 1420 },
    ];
    const [PK, JG, SQ, MG, SN] = ELENCO.map((p) => {
      const a = ator(AT, p.id, { escala: 7.5, z: Math.round(p.y / 10), x: p.x, y: p.y });
      a.x = p.x;
      a.y = p.y;
      if (p.id !== 129) chapeu(a);
      return a;
    });
    // o Snorlax dorme: o quadro 0 parado (no Idle ele abre a boca e parece acordado), só respirando
    quadro(tl, SN, 'Idle', 0, 0, 0);
    tl.fromTo(SN.corpo, { scaleY: 1, scaleX: 1 }, { scaleY: 1.04, scaleX: 0.98, duration: 1.2, ease: 'sine.inOut', yoyo: true, repeat: Math.ceil(FIM / 1.2), immediateRender: false }, 0);
    anim(tl, MG, 'Idle', 6, 0, FIM);
    anim(tl, SQ, 'Idle', 0, 0, T.olham);
    anim(tl, SQ, 'Idle', 3, T.olham, FIM);
    anim(tl, JG, 'Idle', 0, 0, FIM);
    // o Pikachu: de frente na embaixadinha, de costas olhando o cordão, de frente de novo com a neve
    anim(tl, PK, 'Idle', 0, 0, T.vira);
    anim(tl, PK, 'Idle', 4, T.vira, T.feliz);
    anim(tl, PK, 'Idle', 0, T.feliz, T.olham);
    anim(tl, PK, 'Idle', 1, T.olham, T.ciume - 0.12);
    anim(tl, PK, 'Idle', 0, T.ciume - 0.12, T.pose);
    anim(tl, PK, 'Pose', 0, T.pose, FIM, { loop: false });

    // o gorro cai do céu e encaixa (com quique); quem leva achata e pula
    const cabeca = (a) => a.y - SPR[a.id].anims.Idle.h * a.escala * SPR[a.id].anims.Idle.pe;
    const gorroCai = (a, t, k, { pula = true } = {}) => {
      const queda = 0.42;
      tl.set(a.cai, { opacity: 1 }, t - queda);
      tl.fromTo(a.cai, { y: -1500, rotation: k % 2 ? 35 : -35 }, { y: 0, rotation: 0, duration: queda, ease: 'power2.in', immediateRender: false }, t - queda);
      tl.fromTo(a.cai, { scaleY: 0.6, scaleX: 1.3 }, { scaleY: 1, scaleX: 1, duration: 0.4, ease: 'elastic.out(1.2, 0.4)', immediateRender: false }, t);
      tl.fromTo(a.cai, { y: 0 }, { keyframes: { y: [-60, 0, -16, 0] }, duration: 0.42, ease: 'power1.out', immediateRender: false }, t);
      if (!pula) return;
      tl.fromTo(a.el, { scaleX: 1, scaleY: 1 }, { keyframes: { scaleX: [1.18, 0.94, 1], scaleY: [0.8, 1.08, 1] }, duration: 0.32, ease: 'power1.out', immediateRender: false }, t);
      estouro(tl, AT, a.x, cabeca(a) - 10, t, { tam: 150, dur: 0.3 });
    };

    // ===================== 1 · normal: a embaixadinha e o gorro que cai do nada =====================
    const BOLA = C.bola(AT, { d: 70, z: 119, x: 655, y: 1212 });
    for (const t of [0.1, 0.6, 1.1]) {
      tl.to(BOLA.corpo, { keyframes: { y: [-130, 0] }, duration: 0.5, ease: 'sine.inOut' }, t);
      tl.to(BOLA.sh, { keyframes: { scale: [0.6, 1] }, duration: 0.5, ease: 'sine.inOut' }, t);
      tl.to(PK.corpo, { keyframes: { y: [-16, 0] }, duration: 0.2, ease: 'power1.out' }, t);
    }
    // a bola cai sozinha (ele parou) e rola pra longe
    tl.to(BOLA.el, { x: 735, y: 1250, duration: 1.0, ease: 'power2.out' }, 1.6);
    tl.to(BOLA.corpo, { keyframes: { y: [-55, 0, -18, 0] }, duration: 0.7, ease: 'power1.out' }, 1.6);
    tl.to(BOLA.gira, { rotation: 400, duration: 1.0, ease: 'power2.out' }, 1.6);
    gorroCai(PK, T.gorroPk, 0);
    // de costas, olha pro alto: o cordão apagado em cima da arquibancada
    tl.to(PK.corpo, { keyframes: { y: [-10, 0], rotation: [0, 0] }, duration: 0.25, ease: 'power1.out' }, T.vira);
    // o "!" (de pixel, como os balões do PMD)
    const EXC = ['KKK', 'KYK', 'KYK', 'KYK', 'KYK', 'KKK', '...', 'KKK', 'KYK', 'KKK'];
    const exc = div(CAM, '', 'position:absolute;left:0;top:0;width:54px;height:180px;z-index:30;opacity:0;transform-origin:50% 100%');
    exc.innerHTML = `<svg viewBox="0 0 3 10" width="100%" height="100%" shape-rendering="crispEdges" style="display:block;overflow:visible">${grade(EXC, { K: '#0e1430', Y: '#ffcb05' })}</svg>`;
    gsap.set(exc, { x: 610, y: 760 });
    tl.fromTo(exc, { opacity: 1, scale: 0 }, { scale: 1, duration: 0.25, ease: 'back.out(3)', immediateRender: false }, T.ideia);
    tl.set(exc, { opacity: 0 }, T.zap - 0.05);
    // junta o choque: treme, faíscas em volta das bochechas, o brilho amarelo cresce
    const brilho = div(CAM, '', 'position:absolute;left:-200px;top:-200px;width:400px;height:400px;border-radius:50%;z-index:7;opacity:0;background:radial-gradient(circle, rgb(255 230 80 / 85%), rgb(255 203 5 / 0%) 70%)');
    gsap.set(brilho, { x: 540, y: 1040 });
    tl.fromTo(brilho, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1.3, duration: T.zap - T.carga, ease: 'power1.in', immediateRender: false }, T.carga);
    tl.to(brilho, { opacity: 0, scale: 2, duration: 0.4, ease: 'power2.out' }, T.zap);
    tl.to(PK.corpo, { keyframes: { x: [-6, 6, -6, 6, -5, 5, -4, 4, 0] }, duration: T.zap - T.carga, ease: 'none' }, T.carga);
    const RAIO = '0,0 6,10 2,11 9,22';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.4;
      const f = div(CAM, '', 'position:absolute;left:-30px;top:-40px;width:60px;height:80px;z-index:31;opacity:0');
      f.innerHTML = `<svg viewBox="-2 -2 13 26" width="100%" height="100%"><polyline points="${RAIO}" fill="none" stroke="#0e1430" stroke-width="5" stroke-linejoin="round"/><polyline points="${RAIO}" fill="none" stroke="#ffe14a" stroke-width="2.6" stroke-linejoin="round"/></svg>`;
      gsap.set(f, { x: 540 + Math.cos(a) * 150, y: 1040 + Math.sin(a) * 130, rotation: (a * 180) / Math.PI + 90 });
      for (let t = T.carga + (k % 3) * 0.04; t < T.zap; t += 0.13) {
        tl.set(f, { opacity: 1 }, t);
        tl.set(f, { opacity: 0 }, t + 0.066);
      }
    }

    // ===================== 2 · o ZAP: o raio no cordão, as luzes correm, o telão dá o tranco e cai a neve =====================
    const LCOR = ['#e8423f', '#ffcb05', '#58c26b', '#3a7bd5'];
    const LAMPS = [[], []];
    const TODAS = [];
    /** Um cordão em `pai`: fio escuro em barrigas de `w` px (y0 no alto, `sag` de barriga), uma lâmpada a cada 46 px. */
    const cordao = (pai, y0, sag, w, z = 12) => {
      const c = div(pai, 'cordao', `z-index:${z}`);
      const y = (x) => y0 + sag * Math.sin(Math.PI * (((x % w) + w) % w) / w);
      let d = `M -40 ${y(-40)}`;
      for (let x = -40; x <= 1120; x += 10) d += ` L ${x} ${y(x).toFixed(1)}`;
      c.innerHTML = `<svg width="1080" height="10"><path d="${d}" fill="none" stroke="#05081a" stroke-width="7"/><path d="${d}" fill="none" stroke="#2a335e" stroke-width="2" transform="translate(0 -1)"/></svg>`;
      const ls = [];
      for (let k = 0, x = 23; x < 1080; k++, x += 46) {
        const cor = LCOR[k % 4];
        const l = div(c, 'lamp', `left:${x}px;top:${y(x) + 8}px;background:color-mix(in srgb, ${cor} 35%, #0e1430)`);
        const a = div(l, 'acesa', `background:${cor};box-shadow:0 0 18px 6px ${cor}, inset 4px 4px 0 rgb(255 255 255 / 45%)`);
        LAMPS[k % 2].push(a);
        ls.push({ a, x });
      }
      TODAS.push(ls);
      return { c, y };
    };
    const c1 = cordao(CAM, 168, 46, 360);
    const c2 = cordao(CAM, 566, 30, 270, 5);
    // o raio: da cabeça do Pikachu até o cordão de cima da arquibancada (à direita da placa do clube)
    const ALVO = { x: 800, y: c2.y(800) + 22 };
    const zig = (x0, y0, x1, y1, n, amp, sem) => {
      const p = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const lado = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * amp * (0.6 + 0.4 * (((i * 37 + sem * 11) % 7) / 7));
        p.push(`${(x0 + (x1 - x0) * u + lado).toFixed(0)},${(y0 + (y1 - y0) * u).toFixed(0)}`);
      }
      return p.join(' ');
    };
    const raios = [0, 1].map((sem) => {
      const r = div(CAM, '', 'position:absolute;left:0;top:0;width:1080px;height:1920px;z-index:30;opacity:0;pointer-events:none');
      const pts = zig(548, 965, ALVO.x, ALVO.y, 7, 46, sem);
      const galho = zig(650 + sem * 40, 820 - sem * 30, 740 + sem * 60, 760 - sem * 80, 3, 18, sem + 3);
      r.innerHTML = `<svg width="1080" height="1920" style="overflow:visible">${[pts, galho].map((q, k) => `<polyline points="${q}" fill="none" stroke="#0e1430" stroke-width="${k ? 18 : 30}" stroke-linejoin="round"/><polyline points="${q}" fill="none" stroke="#ffcb05" stroke-width="${k ? 10 : 18}" stroke-linejoin="round"/><polyline points="${q}" fill="none" stroke="#fffbe0" stroke-width="${k ? 3 : 6}" stroke-linejoin="round"/>`).join('')}</svg>`;
      return r;
    });
    for (let t = T.zap, k = 0; t < T.zap + 0.42; t += 1 / 15, k++) {
      tl.set(raios[k % 2], { opacity: 1 }, t);
      tl.set(raios[(k + 1) % 2], { opacity: 0 }, t);
    }
    tl.set(raios, { opacity: 0 }, T.zap + 0.42);
    flash(tl, T.zap, 0.75, 0.3);
    estouro(tl, CAM, ALVO.x, ALVO.y, T.zap, { tam: 200, dur: 0.35 }).style.zIndex = 32;
    treme(tl, '#cena', T.zap, 0.7, 0.3);
    tl.to(PK.corpo, { keyframes: { y: [-40, 0], scaleY: [1.12, 1] }, duration: 0.3, ease: 'power1.out' }, T.zap);
    // a corrente corre pelo fio: as luzes acendem a partir do ponto do raio (o de cima um tico depois)
    TODAS.forEach((ls, c) => ls.forEach(({ a, x }) => tl.set(a, { opacity: 1 }, T.zap + (c === 0 ? 0.16 : 0.02) + (Math.abs(x - ALVO.x) / 1080) * 0.45)));
    tl.fromTo('#parede', { filter: 'brightness(1)' }, { filter: 'brightness(1.25)', duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1, immediateRender: false }, T.zap + 0.45);
    for (let t = T.tranco + B, k = 0; t < T.fim; t += B, k++) {
      tl.set(LAMPS[k % 2], { opacity: 1 }, t);
      tl.set(LAMPS[(k + 1) % 2], { opacity: 0.35 }, t);
    }
    torc.forEach((a, i) => tl.to(a.corpo, { keyframes: { y: [-26, 0] }, duration: 0.28, ease: 'power1.inOut' }, T.zap + 0.4 + ((i * 7) % 5) * 0.04));
    // o tranco do telão: a placa sacode, o logo pisca e a neve do teto despenca
    treme(tl, '#placa', T.tranco, 0.9, 0.35);
    tl.fromTo('#logo-c', { filter: 'brightness(1)' }, { keyframes: { filter: ['brightness(2.2)', 'brightness(0.6)', 'brightness(1.8)', 'brightness(1)'] }, duration: 0.3, ease: 'none', immediateRender: false }, T.tranco);
    const NV = $('neve');
    const rr = (k, i) => (((i + 1) * 7919 * k) % 997) / 997;
    for (let k = 0; k < 76; k++) {
      const frente = k % 3 === 0;
      const p = frente ? 8 : 6;
      const f = div(NV, 'floco', `width:${p * 3}px;height:${p * 3}px;opacity:0;background:${k % 4 === 0
        ? `linear-gradient(#fff,#fff) center / ${p}px 100% no-repeat, linear-gradient(#fff,#fff) center / 100% ${p}px no-repeat`
        : `linear-gradient(${frente ? '#fff' : '#d4ebff'},${frente ? '#fff' : '#d4ebff'}) center / ${p * 1.6}px ${p * 1.6}px no-repeat`}`);
      const x = ((k * 61.8 + 7) % 100) / 100 * 1060;
      const vel = frente ? 340 + rr(3, k) * 120 : 230 + rr(3, k) * 80; // px/s
      // metade despenca do telão (aparece de uma vez em cima, mais rápida), a outra metade vem do alto em seguida
      const solta = k % 2 === 0;
      const y0 = solta ? 120 + rr(5, k) * 420 : -30 - rr(5, k) * 900;
      const t0 = T.tranco + (solta ? ((k * 7) % 10) * 0.012 : 0);
      tl.set(f, { x, y: y0, opacity: frente ? 0.95 : 0.75 }, t0);
      let y = y0;
      let t = t0;
      let v = solta ? vel * 1.6 : vel;
      while (t < FIM) {
        const d = (1960 - y) / v;
        tl.fromTo(f, { y }, { y: 1960, duration: d, ease: solta && y === y0 ? 'power1.in' : 'none', immediateRender: false }, t);
        t += d;
        y = -30;
        v = vel;
      }
      const dx = (frente ? 26 : 16) * (rr(11, k) > 0.5 ? 1 : -1);
      const per = 2.4 + rr(7, k) * 1.4;
      tl.fromTo(f, { x }, { x: x + dx, duration: per, ease: 'sine.inOut', yoyo: true, repeat: Math.ceil(FIM / per), immediateRender: false }, t0);
    }
    tl.set('.floco', { opacity: 0 }, 0);
    // o Pikachu vira de frente e pula de alegria com a neve
    tl.to(PK.corpo, { keyframes: { y: [-50, 0, -24, 0] }, duration: 0.6, ease: 'power1.inOut' }, T.feliz);

    // ===================== 3 · a chuva de gorros, um por batida =====================
    const zoom = (s, px, py) => ({ scale: s, x: px * (1 - s), y: py * (1 - s) });
    gsap.set(CAM, { transformOrigin: '0px 0px' });
    tl.fromTo(CAM, zoom(1, 540, 960), { ...zoom(1.03, 540, 960), duration: T.zap, ease: 'sine.out', immediateRender: false }, 0);
    tl.to(CAM, { ...zoom(1.1, 540, 1480), duration: 0.6, ease: 'power2.inOut' }, b(3) - 0.2);
    gorroCai(JG, T.gorros[0], 1);
    // a Jigglypuff fica toda feliz: a pose e uns pulinhos
    anim(tl, JG, 'Pose', 0, T.gorros[0] + 0.22, T.gorros[0] + 0.95, { loop: false });
    anim(tl, JG, 'Idle', 0, T.gorros[0] + 0.95, T.olham);
    anim(tl, JG, 'Idle', 7, T.olham, FIM);
    tl.to(JG.corpo, { keyframes: { y: [-44, 0, -30, 0] }, duration: 0.55, ease: 'power1.inOut' }, T.gorros[0] + 0.2);
    gorroCai(SQ, T.gorros[1], 2);
    // o Magikarp: o gorro GIGANTE engole ele inteiro; só o rabo fica pra fora, pulando
    const MGG = GORROS.grande;
    const gs = MG.escala * 2;
    const mgEl = div(MG.corpo, 'gorro', `position:absolute;left:${-MGG[0].length * gs * 0.66}px;top:${-MGG.length * gs + 2 * MG.escala}px;width:${MGG[0].length * gs}px;height:${MGG.length * gs}px;z-index:3`);
    const mgCai = div(mgEl, '', 'position:absolute;inset:0;transform-origin:50% 100%;opacity:0');
    mgCai.innerHTML = gorroSvg(MGG);
    MG.cai = mgCai;
    gorroCai(MG, T.gorros[2], 3, { pula: false });
    estouro(tl, AT, MG.x - 40, MG.y - 140, T.gorros[2], { tam: 170, dur: 0.3 });
    // o gorro sai pulando (o Magikarp se debatendo lá dentro) e o rabo balança
    for (let t = T.gorros[2] + 0.3, k = 0; t < FIM - 0.3; t += B, k++)
      tl.to(MG.corpo, { keyframes: { y: [-(k < 3 ? 60 : 30), 0], rotation: [k % 2 ? 6 : -6, 0] }, duration: 0.34, ease: 'power1.inOut' }, t);
    gorroCai(SN, T.gorros[3], 4, { pula: false });
    // o Snorlax nem acorda: só afunda um pouco e segue roncando
    tl.fromTo(SN.el, { scaleY: 1 }, { keyframes: { scaleY: [0.9, 1] }, duration: 0.35, ease: 'power1.out', immediateRender: false }, T.gorros[3]);
    const zzz = (t0, t1) => {
      for (let k = 0, t = t0; t < t1; k++, t += 0.6) {
        const z = div(AT, 'zzz', 'z-index:200');
        z.textContent = 'Z';
        tl.fromTo(z, { x: 280 + (k % 2) * 20, y: 1010, opacity: 0, scale: 0.6 }, { x: 340 + (k % 2) * 30, y: 850, opacity: 1, scale: 1.1, duration: 0.9, ease: 'sine.out', immediateRender: false }, t);
        tl.to(z, { opacity: 0, duration: 0.3, ease: 'power1.in' }, t + 0.9);
      }
    };
    zzz(0.2, T.logo);

    // ===================== 4 · a piada: o Ditto vira uma árvore de Natal com a cara dele =====================
    const DT = ator(AT, 132, { escala: 8, z: 157, x: 1180, y: 1560 });
    anim(tl, DT, 'Walk', 6, T.ditto, T.concentra);
    tl.fromTo(DT.el, { x: 1180 }, { x: 640, duration: T.concentra - T.ditto, ease: 'none', immediateRender: false }, T.ditto);
    anim(tl, DT, 'Idle', 0, T.concentra, T.arvore);
    tl.to(CAM, { ...zoom(1.16, 620, 1460), duration: 0.7, ease: 'power2.inOut' }, T.ditto + 0.3);
    // concentra (amassa), acende branco, estica pra cima
    tl.to(DT.corpo, { scaleX: 1.25, scaleY: 0.75, duration: 0.22, ease: 'sine.inOut' }, T.concentra);
    tl.fromTo(DT.spr, { filter: 'brightness(1)' }, { filter: 'brightness(4)', duration: 0.4, ease: 'power1.in', immediateRender: false }, T.concentra + 0.2);
    tl.to(DT.corpo, { scaleX: 0.7, scaleY: 1.9, duration: 0.18, ease: 'power2.in' }, T.arvore - 0.18);
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI * 2;
      const s = div(AT, '', 'position:absolute;left:-14px;top:-14px;width:28px;height:28px;background:#fff;z-index:170;opacity:0;clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)');
      const pos = (a, r) => ({ x: 640 + Math.cos(a) * r, y: 1460 + Math.sin(a) * r * 0.8 });
      const tk = T.concentra + 0.15 + k * 0.05;
      tl.fromTo(s, { ...pos(a0, 220), opacity: 1, scale: 0.5 }, { keyframes: [pos(a0 + 1, 160), pos(a0 + 2, 90), pos(a0 + 2.6, 30)], scale: 1.3, rotation: 180, duration: T.arvore - tk, ease: 'power1.in', immediateRender: false }, tk);
      tl.set(s, { opacity: 0 }, T.arvore);
    }
    tl.set(DT.el, { opacity: 0 }, T.arvore);
    // a árvore em pixel (1 px = 10 px da tela): copa em dente de serra, a estrela, bolinhas que piscam e a cara do Ditto
    // no meio (os olhinhos de ponto e a boca de risco)
    const ARV = (() => {
      const W = 25;
      const g = Array.from({ length: 32 }, () => Array(W).fill('.'));
      const set = (x, y, c) => { if (y >= 0 && y < g.length && x >= 0 && x < W) g[y][x] = c; };
      // estrela (linhas 1–5)
      [[12, 1], [11, 2], [12, 2], [13, 2], [9, 3], [10, 3], [11, 3], [12, 3], [13, 3], [14, 3], [15, 3], [10, 4], [11, 4], [12, 4], [13, 4], [14, 4], [10, 5], [11, 5], [13, 5], [14, 5]].forEach(([x, y]) => set(x, y, 'Y'));
      // copa (linhas 6–25): três andares em dente de serra (a meia largura de cada linha)
      const HW = [1, 2, 3, 4, 3, 4, 5, 6, 7, 6, 7, 8, 9, 9, 8, 9, 10, 11, 11, 11];
      HW.forEach((hw, k) => {
        const y = 6 + k;
        for (let x = 12 - hw; x <= 12 + hw; x++) set(x, y, (x - (12 - hw) < 2 || y % 4 === 1) && x < 12 ? 'L' : x > 12 + hw - 2 ? 'g' : 'G');
      });
      // tronco e vaso
      for (let y = 26; y <= 27; y++) for (let x = 11; x <= 13; x++) set(x, y, 'T');
      for (let y = 28; y <= 30; y++) for (let x = 8 + (y - 28); x <= 16 - (y - 28); x++) set(x, y, y === 28 ? 'p' : 'P');
      // a cara do Ditto: dois pontinhos e a boca de risco, larga
      for (const [x, y] of [[9, 13], [10, 13], [9, 14], [10, 14], [14, 13], [15, 13], [14, 14], [15, 14]]) set(x, y, 'E');
      for (const [x, y] of [[7, 16], [17, 16], [8, 17], [9, 17], [10, 17], [11, 17], [12, 17], [13, 17], [14, 17], [15, 17], [16, 17]]) set(x, y, 'E');
      // bolinhas: grupo 1 (vermelhas e azuis) e grupo 2 (amarelas e brancas), longe da cara
      const b1 = [[12, 8, 'R'], [16, 12, 'B'], [5, 21, 'R'], [16, 22, 'B'], [8, 24, 'R'], [19, 25, 'R'], [8, 12, 'R']];
      const b2 = [[11, 10, 'O'], [6, 19, 'O'], [18, 20, 'O'], [12, 22, 'O'], [3, 24, 'O'], [21, 23, 'O'], [14, 19, 'O']];
      // contorno escuro em volta de tudo (como os sprites)
      const o = g.map((l) => [...l]);
      for (let y = 0; y < g.length; y++) for (let x = 0; x < W; x++) if (g[y][x] === '.' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy]?.[x + dx] && g[y + dy][x + dx] !== '.')) o[y][x] = 'K';
      return { linhas: o.map((l) => l.join('')), b1, b2, W, H: g.length };
    })();
    const ACOR = { K: '#10301c', G: '#3fa34d', g: '#2a7a3a', L: '#6fd06a', T: '#7a4a2a', P: '#e8423f', p: '#ff9a8a', Y: '#ffcb05', E: '#1a1020' };
    const AS = 12;
    const arv = div(AT, 'ator', `z-index:156`);
    gsap.set(arv, { x: 640, y: 1560 + 2 * AS });
    const arvC = div(arv, '', `position:absolute;left:${(-ARV.W * AS) / 2}px;top:${-ARV.H * AS}px;width:${ARV.W * AS}px;height:${ARV.H * AS}px;transform-origin:50% 100%;opacity:0`);
    const bolas = (lista, cores) => lista.map(([x, y, c]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${cores[c]}"/>`).join('');
    arvC.innerHTML = `<div class="sombra" style="width:${ARV.W * AS * 0.9}px;height:${ARV.W * AS * 0.3}px;left:${ARV.W * AS * 0.05}px;top:${ARV.H * AS - ARV.W * AS * 0.2}px"></div>
<svg viewBox="0 0 ${ARV.W} ${ARV.H}" width="100%" height="100%" shape-rendering="crispEdges" style="position:absolute;inset:0">${grade(ARV.linhas, ACOR)}
<g id="arv-b1a">${bolas(ARV.b1, { R: '#e8423f', B: '#3a7bd5' })}</g><g id="arv-b1b" opacity="0">${bolas(ARV.b1, { R: '#ff9a8a', B: '#9ad0ff' })}</g>
<g id="arv-b2a">${bolas(ARV.b2, { O: '#ffcb05' })}</g><g id="arv-b2b" opacity="0">${bolas(ARV.b2, { O: '#fff6c0' })}</g>
<g id="arv-est" opacity="0">${grade(ARV.linhas.map((l) => l.replace(/[^Y]/g, '.')), { Y: '#fff6c0' })}</g></svg>`;
    tl.set(arvC, { opacity: 1 }, T.arvore);
    tl.fromTo(arvC, { scaleX: 0.5, scaleY: 1.6 }, { scaleX: 1, scaleY: 1, duration: 0.6, ease: 'elastic.out(1, 0.35)', immediateRender: false }, T.arvore);
    estouro(tl, AT, 640, 1380, T.arvore, { tam: 300, cor: '#ffcb05' }).style.zIndex = 170;
    flash(tl, T.arvore, 0.6, 0.3);
    // as bolinhas e a estrela piscam na batida
    for (let t = T.arvore + B / 2, k = 0; t < T.fim; t += B / 2, k++) {
      tl.set('#arv-b1b', { opacity: k % 2 ? 0 : 1 }, t);
      tl.set('#arv-b2b', { opacity: k % 2 ? 1 : 0 }, t);
      tl.set('#arv-est', { opacity: k % 2 ? 0 : 1 }, t);
    }
    // todo mundo olha pra ele (um pulinho de susto cada)
    [PK, JG, SQ].forEach((a, i) => tl.to(a.corpo, { keyframes: { y: [-28, 0] }, duration: 0.22, ease: 'power1.out' }, T.olham + i * 0.05));
    // BOING: a árvore balança como gelatina
    tl.fromTo(arvC, { scaleX: 1, scaleY: 1 }, { keyframes: { scaleX: [1.3, 0.85, 1.1, 0.96, 1], scaleY: [0.72, 1.22, 0.92, 1.04, 1] }, duration: 0.7, ease: 'power1.out', immediateRender: false }, T.boing);
    estouro(tl, AT, 640, 1560 - 30 * AS + 20, T.boing, { tam: 160, dur: 0.3 }).style.zIndex = 170;
    // o Pikachu, com ciúme: vira pra câmera, pula pra frente dela e faz pose (a foto)
    tl.to(PK.corpo, { keyframes: { x: [-10, 10, -8, 8, 0] }, duration: 0.25, ease: 'none' }, T.ciume - 0.1);
    tl.to(PK.el, { x: 300, y: 1810, scale: 1.85, duration: 0.5, ease: 'power1.inOut' }, T.ciume + 0.08);
    tl.to(PK.corpo, { keyframes: { y: [-200, 0] }, duration: 0.5, ease: 'power1.inOut' }, T.ciume + 0.08);
    tl.set(PK.el, { zIndex: 190 }, T.ciume + 0.1);
    tl.fromTo(PK.el, { scaleX: 1.85, scaleY: 1.85 }, { keyframes: { scaleX: [2.1, 1.8, 1.85], scaleY: [1.6, 1.92, 1.85] }, duration: 0.3, ease: 'power1.out', immediateRender: false }, T.ciume + 0.58);
    flash(tl, T.clic, 0.95, 0.4);

    // ===================== 5 · o gorrinho no logo e a cartela =====================
    const tLogoCam = T.logo - 0.55;
    tl.to(CAM, { ...zoom(1.15, 540, 360), duration: 0.35, ease: 'power3.inOut' }, tLogoCam);
    const sombra = div(CAM, '', 'position:absolute;left:-200px;top:545px;width:1480px;height:1600px;z-index:200;background:#05081a;opacity:0');
    tl.to(sombra, { opacity: 0.55, duration: 0.35, ease: 'power2.out' }, tLogoCam);
    tl.set('#logo-gorro', { opacity: 1 }, T.logo - 0.4);
    tl.fromTo('#logo-gorro', { y: -900, rotation: -60 }, { y: 0, rotation: -8, duration: 0.4, ease: 'power2.in', immediateRender: false }, T.logo - 0.4);
    tl.fromTo('#logo-gorro', { scaleY: 0.55, scaleX: 1.35 }, { scaleY: 1, scaleX: 1, duration: 0.5, ease: 'elastic.out(1.2, 0.4)', immediateRender: false }, T.logo);
    tl.fromTo('#logo-c', { scale: 1 }, { keyframes: { scale: [1.08, 0.98, 1] }, duration: 0.35, ease: 'power1.out', immediateRender: false }, T.logo);
    estouro(tl, $('placa'), 70 + 824 * 0.165, 82 + 20, T.logo, { tam: 200, dur: 0.35 });
    treme(tl, '#cena', T.logo, 0.6, 0.25);

    flash(tl, T.fim, 0.85, 0.35);
    tl.set('#fim', { autoAlpha: 1 }, T.fim);
    tl.fromTo('#raios-fim', { rotation: 0 }, { rotation: 40, duration: FIM - T.fim, ease: 'none', immediateRender: false }, T.fim);
    cordao($('fim'), 150, 46, 360, 5);
    for (const { a } of TODAS.at(-1)) tl.set(a, { opacity: 1 }, T.fim);
    tl.fromTo('#hoje', { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)', immediateRender: false }, T.fim + 0.1);
    tl.fromTo('#hora', { scale: 2.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.32, ease: 'back.out(2)', immediateRender: false }, T.fim + B);
    treme(tl, '#fim', T.fim + B + 0.28, 0.8, 0.25);
    tl.fromTo('#natal', { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'back.out(1.8)', immediateRender: false }, T.fim + 2 * B);
    tl.fromTo('#site', { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power3.out', immediateRender: false }, T.fim + 3 * B);
    tl.fromTo('#hora', { scale: 1 }, { scale: 1.04, duration: B, ease: 'sine.inOut', yoyo: true, repeat: 1, immediateRender: false }, T.fim + 2 * B);
    // o acorde final: tudo dá um pulo junto e segura
    tl.fromTo(['#hoje', '#hora', '#natal'], { scale: 1 }, { keyframes: { scale: [1.12, 0.97, 1] }, duration: 0.4, ease: 'power1.out', immediateRender: false }, T.fecho);
    flash(tl, T.fecho, 0.4, 0.3);
    treme(tl, '#fim', T.fecho, 0.6, 0.25);
    tl.set(['#hoje', '#hora', '#natal', '#site'], { opacity: 0 }, 0);

    // a câmera nunca para: um balanço leve e contínuo no Estádio (antes da cartela)
    tl.fromTo('#cam', { translate: '0px 0px' }, { keyframes: [{ translate: '6px -4px', duration: 0.8 }, { translate: '-5px 3px', duration: 0.8 }, { translate: '0px 0px', duration: 0.8 }], ease: 'sine.inOut', repeat: 5, immediateRender: false }, 0);

    tl.set({}, {}, FIM);
    window.__timelines = window.__timelines || {};
    window.__timelines.root = tl;
