import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const project = new URL('.', import.meta.url);
let revision = 'local';
try {
  revision = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
    cwd: project,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  }).trim();
} catch {
  // A source archive can be built without Git metadata.
}

export default defineConfig({
  base: './',
  plugins: [{
    name: 'terrarium-build-version',
    transformIndexHtml: html => html.replace('__TERRARIUM_BUILD_VERSION__', `v${version} · ${revision}`)
  }],
  build: {
    target: 'safari15',
    rollupOptions: { output: { manualChunks: { three: ['three'] } } }
  }
});
