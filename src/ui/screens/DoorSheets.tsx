import { type CSSProperties, lazy, Suspense, useEffect } from 'react';
import { useT } from '../../i18n/react';
import { lookOfProfile } from '../../store/club-kit';
import { useGame } from '../../store/game-store';
import { clubColorHex } from '../../store/profile';
import { openSheet, useDoorSheet } from '../doors';
import { Sheet } from '../kit/Sheet';
import { CardEditor } from '../profile/CardEditor';
import { clubVars, hexCss } from '../profile/club';
import { FriendsTab } from '../profile/FriendsTab';

// fora do Profile.tsx: o App monta as folhas em toda tela, e o Perfil vem num pedaço à parte (src/ui/telas.ts)
const MetasSheet = lazy(() => import('../ambientes/MetasSheet'));

/** As cores do clube nas folhas (o varal, o escudo, os botões). */
export function useClubVars(): CSSProperties {
    const profile = useGame((s) => s.profile);
    const look = lookOfProfile(profile);
    return { ...clubVars(clubColorHex(profile.clubColor)), '--club2': hexCss(look.color2) } as CSSProperties;
}

/**
 * Amigos, Metas (`openSheet`, doors.ts) e o Editar cartão (`openCardEditor`): folhas por cima da tela em que a pessoa está, no App. Fechar fica
 * nela; trocar de tela fecha a folha (o "Desafiar" dos Amigos vai pro Duelo).
 */
export function DoorSheets() {
    const open = useDoorSheet((s) => s.open);
    const { d } = useT();
    const vars = useClubVars();
    const close = () => openSheet(null);
    useEffect(() => useGame.subscribe((s, p) => s.screen !== p.screen && openSheet(null)), []);
    return (
        <>
            <Sheet
                open={open === 'amigos'}
                onClose={close}
                title={d.profile.tabs.amigos}
                className="pf pf-sheet"
                style={vars}
            >
                <FriendsTab />
            </Sheet>
            {open === 'metas' && (
                <Suspense fallback={null}>
                    <MetasSheet onClose={close} style={vars} />
                </Suspense>
            )}
            <CardEditor style={vars} />
        </>
    );
}
