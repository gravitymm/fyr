import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // Режим «посмотреть»: настоящие снимки живого сайта, только чтение.
  // vite --mode live
  const live = mode === 'live';
  const env = loadEnv(mode, process.cwd(), 'FYR_');
  const target = live ? env.FYR_LIVE_URL || 'https://fyr.vtp.sh' : 'http://127.0.0.1:3001';

  const route: ProxyOptions = {
    target,
    changeOrigin: true,
    ...(live
      ? {
          // Наружу уходят только запросы на чтение и без cookie.
          bypass(req, res) {
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              res!.statusCode = 405;
              res!.setHeader('Content-Type', 'application/json; charset=utf-8');
              res!.end(JSON.stringify({ error: 'Это просмотр: изменения отключены' }));
              return req.url;
            }
            delete req.headers.cookie;
            delete req.headers.authorization;
            return undefined;
          },
        }
      : {}),
  };
  const proxy = { '/api': route, '/auth': route };

  return {
    plugins: [react(), tailwindcss()],
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
    build: {
      outDir: 'dist/client',
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/leaflet')) {
              return 'vendor-leaflet';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
          },
        },
      },
    },
  };
});
