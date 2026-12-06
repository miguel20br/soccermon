import { type CSSProperties, lazy, Suspense, useState } from 'react';
import { trackNav } from '../../analytics/track';
import { useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import { backTarget } from '../back-nav';
import { HudIcon, type HudIconKind } from '../components/MatchHud';
import { MenuHead } from '../components/MenuHead';
import { DOOR_TABS, type DoorTab, initialTab } from '../doors';
import { DexTab } from '../profile/DexTab';
import { NewDot, newsCount, useNews } from '../profile/news';
import { SynergyLog } from '../profile/SynergyLog';

const MoveLab = lazy(() => import('./MoveLab').then((m) => ({ default: m.MoveLab })));

type Tab = DoorTab<'collection'>;
const TAB_ICON: Record<Tab, HudIconKind> = { dex: 'dex', album: 'cards', sinergias: 'sparkle', golpedex: 'max' };

/** Coleção = o que eu coleciono (docs/planos/menus-e-sala.md): Pokédex, Álbum de figurinhas, Sinergias e Golpedex. */
export function Collection() {
    const go = useGame((s) => s.go);
    const [tab, setTab] = useState<Tab>(() => initialTab('collection'));
    const { t, d } = useT();
    const news = useNews();
    return (
        <div className="menu-screen pf">
            <MenuHead
                title={t('profile.collection')}
                icon="dex"
                onBack={() => go(backTarget('collection') ?? 'home')}
            />
            <div
                className="pf-tabs k-tabs"
                role="tablist"
                aria-label={t('profile.collection')}
                style={{ '--n': DOOR_TABS.collection.length } as CSSProperties}
            >
                {DOOR_TABS.collection.map((id) => (
                    <button
                        type="button"
                        role="tab"
                        key={id}
                        id={`col-tab-${id}`}
                        aria-selected={tab === id}
                        aria-controls={`col-panel-${id}`}
                        className={`pf-tab${tab === id ? ' active' : ''}`}
                        onClick={() => {
                            trackNav('sub', `collection.${id}`, `collection.${tab}`);
                            setTab(id);
                        }}
                    >
                        <HudIcon kind={TAB_ICON[id]} />
                        <span>{d.profile.tabs[id]}</span>
                        <NewDot on={(id === 'dex' || id === 'album') && newsCount(news, id) > 0} />
                    </button>
                ))}
            </div>
            <div role="tabpanel" id={`col-panel-${tab}`} aria-labelledby={`col-tab-${tab}`}>
                {tab === 'golpedex' ? (
                    <Suspense
                        fallback={
                            <p className="muted" aria-busy="true">
                                {t('common.ui.loading')}
                            </p>
                        }
                    >
                        <MoveLab bare onExit={() => go(backTarget('collection') ?? 'home')} />
                    </Suspense>
                ) : tab === 'sinergias' ? (
                    <SynergyLog />
                ) : (
                    <DexTab view={tab} onView={setTab} />
                )}
            </div>
        </div>
    );
}
