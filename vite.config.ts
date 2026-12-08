/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

/** The photo reader's files, served from our own site (no outside downloads). Copied into dist/ocr at build. */
const OCR_FILES: [string, string][] = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz', 'spa.traineddata.gz'],
];

function ocrAssets(): Plugin {
  return {
    name: 'ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url || '').split('?')[0].replace(/^\/ocr\//, '');
        const hit = req.url?.startsWith('/ocr/') ? OCR_FILES.find(([, n]) => n === name) : undefined;
        if (!hit) return next();
        res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/gzip');
        res.end(readFileSync(hit[0]));
      });
    },
    closeBundle() {
      if (!existsSync('dist')) return;
      mkdirSync('dist/ocr', { recursive: true });
      for (const [from, to] of OCR_FILES) copyFileSync(from, join('dist/ocr', to));
    },
  };
}

/** Fill the service worker's precache list with every built file. */
function precache(): Plugin {
  return {
    name: 'precache',
    apply: 'build',
    closeBundle() {
      const dist = 'dist';
      const walk = (d: string): string[] =>
        readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
      const files = walk(dist).map((f) => relative(dist, f).split('\\').join('/')).filter((f) => f !== 'sw.js' && !f.startsWith('ocr/') && !f.startsWith('catalog/'));
      const hash = createHash('sha256');
      for (const f of files.sort()) hash.update(f).update(readFileSync(join(dist, f)));
      const sw = readFileSync(join(dist, 'sw.js'), 'utf8')
        .replace("['./', './index.html'] /*__PRECACHE__*/", JSON.stringify(['./', ...files.map((f) => './' + f)]))
        .replace('__VERSION__', hash.digest('hex').slice(0, 12));
      writeFileSync(join(dist, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), ocrAssets(), precache()],
  test: { environment: 'node' },
});
