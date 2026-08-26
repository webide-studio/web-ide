import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/pwa-192x192.svg', 'icons/pwa-512x512.svg'],
      manifest: {
        name: 'Orbit Web IDE',
        short_name: 'Orbit IDE',
        description: 'An offline-ready browser sandbox for building and editing projects.',
        theme_color: '#0b0f1c',
        background_color: '#0b0f1c',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        categories: ['developer', 'productivity', 'utilities'],
        icons: [
          { src: 'icons/pwa-192x192.svg', sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' },
          { src: 'icons/pwa-512x512.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        importScripts: ['/push-listener.js'],
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{html,js,css,svg,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/font\.alnk\.cn\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'domestic-font-stylesheets',
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'font-files', expiration: { maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
})
