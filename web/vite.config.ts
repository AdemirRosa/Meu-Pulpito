import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/Meu-Pulpito/',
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
            urlPattern: /\/data\/(onbv|jfaal|ntbbr|bpm|tb1917)\.json$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'meu-pulpito-biblias-locais-v2',
              expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] }
            }
          },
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