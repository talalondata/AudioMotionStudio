import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const headers = Object.fromEntries(
  readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n/)
    .filter(line => /^\s+[^:]+:/.test(line))
    .map(line => {
      const separator = line.indexOf(':');
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    }),
);

export default defineConfig({ plugins: [react()], preview: { headers }, worker: { format: 'es' } });
