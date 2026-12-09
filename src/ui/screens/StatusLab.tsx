import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { GAME_H, GAME_W } from '../../game/court';
import { StatusLabScene } from '../../game/scenes/StatusLabScene';
import { reduceMotionOn } from '../reduce-motion';

/** Conceito do momento de status (?lab=status, só dev e prévias): a quadra inteira, como na partida. */
export function StatusLab({ onExit }: { onExit: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!ref.current) return;
        const game = new Phaser.Game({
            type: Phaser.AUTO,
            width: GAME_W,
            height: GAME_H,
            parent: ref.current,
            pixelArt: true,
            backgroundColor: '#5a3820',
            scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
            audio: { noAudio: true },
        });
        game.scene.add('StatusLab', StatusLabScene, true, { reduce: reduceMotionOn() });
        return () => game.destroy(true);
    }, []);
    return (
        <div style={{ position: 'fixed', inset: 0, background: '#0d1024', display: 'flex', flexDirection: 'column' }}>
            <button type="button" className="btn small" onClick={onExit} style={{ alignSelf: 'flex-start', margin: 8 }}>
                Voltar
            </button>
            <div ref={ref} style={{ flex: 1, minHeight: 0 }} />
        </div>
    );
}
