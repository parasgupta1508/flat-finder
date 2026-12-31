import { defineConfig } from 'vite';

// Relative paths, so one build works at a domain root and under /flat-finder/ on GitHub Pages.
// index.html is the property finder; classic.html is the older society map (Gurugram, bedroom sizes, ratings).
export default defineConfig({ base: './', build: { rollupOptions: { input: { index: 'index.html', classic: 'classic.html' } } } });
