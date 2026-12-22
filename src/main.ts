import './styles/main.css';
import { Engine } from './core/Engine';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;
const touchRoot = document.getElementById('touch-root') as HTMLElement;

const engine = new Engine(canvas, hudRoot, touchRoot);
engine.start();

// Expose read-only diagnostics handle for browser verification
(window as unknown as { __STARSPACE__?: Engine }).__STARSPACE__ = engine;
