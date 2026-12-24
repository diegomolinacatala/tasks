import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { checkPath } from './scripts/brand.mjs'

/** La versión que se publica (`MARKETING_VERSION` del proyecto de Xcode): la portada de novedades la dice. */
const APP_VERSION = (() => {
  try {
    return /MARKETING_VERSION = ([\d.]+);/.exec(readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8'))?.[1] ?? ''
  } catch {
    return ''
  }
})()

// El repo se publica en https://<user>.github.io/tasks/ -> base obligatoria.
const BASE = '/tasks/'

/** La señal del #boot sale del mismo trazo que el icono y la pantalla de carga nativa. */
const bootMark = (): Plugin => ({
  name: 'tasks-boot-mark',
  transformIndexHtml: (html) => html.replace('%TASKS_MARK%', checkPath()),
})

// `--mode native`: la web que empaqueta Capacitor. Se sirve desde capacitor://localhost,
// así que va con rutas relativas y sin service worker (WKWebView no lo usa).
export default defineConfig(({ mode }) => ({
  base: mode === 'native' ? './' : BASE,
  // La PWA no tiene número de versión: Ajustes enseña el día en que se construyó.
  define: { __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)), __APP_VERSION__: JSON.stringify(APP_VERSION) },
  plugins: [
    react(),
    bootMark(),
    VitePWA({
      disable: mode === 'native',
      // SW propio: además de precachear, recibe los push y abre la tarea al tocar el aviso.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: BASE,
        name: 'Tasks',
        short_name: 'Tasks',
        description: 'Tareas del día. Local, offline, sin cuentas.',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f4efe6',
        theme_color: '#f4efe6',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
      },
    }),
  ],
  build: {
    target: 'es2022',
    // En la app nativa los sourcemaps solo engordan el paquete que se sube a Apple.
    sourcemap: mode !== 'native',
    outDir: mode === 'native' ? 'dist-native' : 'dist',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Las que cifran o recorren miles de líneas tardan menos de un segundo; en un ordenador ahogado, bastante más.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/lib/**', 'src/state/**'],
      // Pegamento de navegador/React: se valida en el propio dispositivo, no en Node.
      exclude: [
        'src/state/actions.ts',
        'src/state/StoreProvider.tsx',
        'src/lib/persistence.ts',
        'src/lib/transition.ts',
        'src/lib/flip.ts',
        'src/lib/boot.ts',
        'src/lib/theme.ts',
        'src/lib/push/client.ts',
        'src/lib/push/keystore.ts',
        'src/lib/voice/capture.ts',
        'src/lib/voice/speech.ts',
        'src/lib/stats/collector.ts',
        // Adaptadores de Capacitor: solo existen en el iPhone.
        'src/lib/platform/**',
      ],
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
}))
