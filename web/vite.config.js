import { defineConfig } from 'vite';

// Relative paths, so one build works at a domain root and under /flat-finder/ on GitHub Pages.
export default defineConfig({ base: './' });
