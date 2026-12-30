import { defineConfig } from 'vite';
// GitHub Pages serves the game under /demi-diese/ — build with: BASE=/demi-diese/ npm run build
export default defineConfig({ base: process.env.BASE || '/', worker: { format: 'es' } });
