import { createRoot } from 'react-dom/client';
import '../../src/ui/base.css';
import '../../src/ui/kit/topbar.css';
import '../../src/ui/components/match-reveal.css';
import { LevelStar } from '../../src/ui/components/LevelStar';

// um por título (Novato, Ás, Líder, Elite, Campeão, Mestre)
const LEVELS = [5, 10, 20, 30, 40, 50];
document.body.style.background = 'transparent';
createRoot(document.getElementById('root')!).render(
    <div style={{ display: 'flex', gap: 40, padding: 40 }}>
        {LEVELS.map((l) => (
            <div key={l} id={`lv${l}`} style={{ padding: 24 }}>
                <LevelStar level={l} className="mc-star" />
            </div>
        ))}
    </div>,
);
