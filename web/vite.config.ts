import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const webRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(webRoot, 'index.html'),
        projector: resolve(webRoot, 'projetor/index.html')
      }
    }
  },
  // GitHub Pages publica em /Meu-Pulpito/; Vercel serve a prévia na raiz do domínio.
  base: process.env.VERCEL ? '/' : '/Meu-Pulpito/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Meu Púlpito',
        short_name: 'Meu Púlpito',
        description: 'Seu espaço pessoal para preparar e apresentar mensagens.',
        lang: 'pt-BR',
        theme_color: '#080A0F',
        background_color: '#080A0F',
        display: 'standalone',
        orientation: 'any',
        start_url: '/Meu-Pulpito/',
        scope: '/Meu-Pulpito/',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
        ]
      },
      workbox: {
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{js,css,html,svg,ico,png,webmanifest}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/api\.midvash\.com\/v1\//,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'meu-pulpito-bible-content',
              expiration: {
                maxEntries: 250,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: { statuses: [200] }
            }
          }
        ]
      }
    })
  ]
});