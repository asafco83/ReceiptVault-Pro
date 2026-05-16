import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { cpSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const useSSL = process.env.VITE_SSL !== '0';
const appVersion = Date.now();

/** Generate version.json to force PWA updates on release */
function generateVersionPlugin() {
  return {
    name: 'generate-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: appVersion }),
      });
    },
    configureServer(server) {
      server.middlewares.use('/version.json', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ version: appVersion }));
      });
    },
  };
}

/** Copy backend directories (api/, data/) into dist/ after build */
function copyBackendPlugin() {
  return {
    name: 'copy-backend',
    closeBundle() {
      const dirs = ['api', 'data'];
      for (const dir of dirs) {
        const src = resolve(__dirname, dir);
        const dest = resolve(__dirname, 'dist', dir);
        if (existsSync(src)) {
          cpSync(src, dest, { recursive: true });
          console.log(`✓ Copied ${dir}/ → dist/${dir}/`);
        }
      }
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: appVersion,
  },
  plugins: [react(), useSSL && basicSsl(), copyBackendPlugin(), generateVersionPlugin()].filter(Boolean),
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
});
