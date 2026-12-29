import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { offline } from './offline.ts';

export default defineConfig({
  // Relative paths, so the built site works from any folder (GitHub Pages included).
  base: './',
  plugins: [react(), tailwindcss(), offline()],
  build: {
    // Three.js and MapLibre are large on their own; this only quiets the size notice.
    chunkSizeWarningLimit: 2000,
  },
});
