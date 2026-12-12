import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => ({
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build:
    mode === 'single'
      ? undefined
      : {
          rollupOptions: {
            input: {
              main: resolve(__dirname, 'index.html'),
              balance: resolve(__dirname, 'balance.html'),
            },
          },
        },
  server: {
    port: 5175,
    strictPort: false,
  },
}));
