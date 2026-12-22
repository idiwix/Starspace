import './styles/main.css';
import { Engine } from './core/Engine';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;
const touchRoot = document.getElementById('touch-root') as HTMLElement;
const menuRoot = document.getElementById('menu-root') as HTMLElement;

const engine = new Engine(canvas, hudRoot, touchRoot, menuRoot);
engine.start();

(window as unknown as { __STARSPACE__?: Engine }).__STARSPACE__ = engine;
