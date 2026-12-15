// Builds the Ask the library Worker for `cf`. The plugin reads `cloudflare.config.ts`; nothing
// else is configured here.
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare()],
});
