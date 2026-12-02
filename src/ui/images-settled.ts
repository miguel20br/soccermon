/**
 * Espera as imagens da tela que ainda estão chegando (no máximo `ms`; imagem `loading="lazy"` fora da tela nunca chega).
 * O prefetch da partida e das telas espera por isso: sem a espera, ele disputava a rede com o logo da Home (o maior
 * desenho dela, o LCP), que chegava 0,3 a 0,7 s depois no 4G lento.
 */
export function imagesSettled(imgs: Iterable<HTMLImageElement> = document.images, ms = 3000): Promise<void> {
    const pending = [...imgs].filter((i) => !i.complete);
    if (!pending.length) return Promise.resolve();
    const each = pending.map(
        (i) =>
            new Promise<void>((done) => {
                i.addEventListener('load', () => done(), { once: true });
                i.addEventListener('error', () => done(), { once: true });
            }),
    );
    return Promise.race([Promise.all(each).then(() => {}), new Promise<void>((done) => setTimeout(done, ms))]);
}

/**
 * A Home (pedaço à parte, chega depois do `load`) desenhou e as imagens dela chegaram: espera aparecer `sel` (no máximo
 * `wait` ms; abriu direto em outra tela, segue sem ela) e depois as imagens.
 */
export function screenSettled(sel = '.amb, .mm-root', wait = 4000): Promise<void> {
    const t0 = Date.now();
    return new Promise<void>((done) => {
        const look = () => (document.querySelector(sel) || Date.now() - t0 > wait ? done() : setTimeout(look, 150));
        look();
    }).then(() => imagesSettled());
}
