import { species } from '../../engine/data';
import { createInstance, type PokemonInstance, viewInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { NATAL_EVENT } from '../../engine/specials';
import { FormationBoard } from '../components/FormationBoard';
import { cardSprite } from '../components/PokeCard';
import { PokeCard2 } from '../components/PokeCard2';
import { METAL, metalOf } from '../rarity';

/**
 * Cartas de Natal na galeria (?cards=1): a edição do Evento de Natal do UT (`special.event = NATAL_EVENT`), a opção
 * D-polida que o Miguel escolheu em 25/11/2026, em bronze, prata e ouro, mais Charizard e Magmar (Pokémon vermelhos
 * em cima do papel vermelho).
 */
const SAMPLES = [86, 25, 144, 6, 126].map((id) => {
    const inst: PokemonInstance = {
        ...createInstance(id, new Rng(`natal-${id}`)),
        shiny: false,
        special: { kind: 'evento', type: 'Ice', event: NATAL_EVENT },
    };
    return { inst, label: `${species(id).name} · ${METAL[metalOf(viewInstance(inst).overall)].label}` };
});
/**
 * Gorro na arte da carta (aprovado como ideia em 01/12): corpos diferentes, cada um sem e com o gorro lado a lado. O
 * "sem" é a mesma carta com a arte de sempre (`art`).
 */
const GORRO = [25, 6, 95, 130, 94, 143, 129, 79, 150, 18, 144, 1].map(
    (id): PokemonInstance => ({
        ...createInstance(id, new Rng(`gorro-${id}`)),
        shiny: false,
        special: { kind: 'evento', type: 'Ice', event: NATAL_EVENT },
    }),
);
/** As mesmas cartas na vaga da escalação (a vaga pintava azul-gelo; agora é o papel de presente da carta). */
const BOARD = SAMPLES.map((s) => ({ ...s.inst, uid: `natal-${s.inst.speciesId}` }));
const BOARD_BY = new Map(BOARD.map((p) => [p.uid, p]));

export function NatalCards() {
    return (
        <section className="panel" id="natal">
            <h2>Cartas de Natal</h2>
            <p className="muted">
                Evento de Natal do Time Ultimate (pacotes, Picks e Desafio de Natal). Papel de presente, fita e laço no
                metal da nota, neve, pisca-pisca e uma faixa de luz lenta.
            </p>
            <div className="cg-row">
                {SAMPLES.map(({ inst, label }) => (
                    <figure key={inst.speciesId} className="cg-item">
                        <PokeCard2 inst={inst} variant="metal" tipFocus />
                        <figcaption className="muted">{label}</figcaption>
                    </figure>
                ))}
            </div>
            <h3 className="cb-sub">Gorro na arte: sem e com</h3>
            <div className="cg-row">
                {GORRO.map((inst) => (
                    <div key={inst.speciesId} className="cg-par">
                        <figure className="cg-item">
                            <PokeCard2 inst={inst} variant="metal" art={cardSprite(inst)} />
                            <figcaption className="muted">{species(inst.speciesId).name} · sem</figcaption>
                        </figure>
                        <figure className="cg-item">
                            <PokeCard2 inst={inst} variant="metal" />
                            <figcaption className="muted">{species(inst.speciesId).name} · com gorro</figcaption>
                        </figure>
                    </div>
                ))}
            </div>
            <h3 className="cb-sub">Na vaga da escalação</h3>
            <div style={{ width: 380, maxWidth: '100%' }} className="vt">
                <FormationBoard formation="1-2-1" lineup={BOARD.map((p) => p.uid)} bench={[]} byUid={BOARD_BY} />
            </div>
        </section>
    );
}
