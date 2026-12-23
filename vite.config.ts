import { readdirSync } from 'node:fs'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'

function files(folder: string, extension: string) {
  return readdirSync(folder, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(extension))
    .map(entry => entry.name)
    .sort((a, b) => b.localeCompare(a, 'ru', { numeric: true }))
}
// Match the Vercel rewrites during development and local previews.
function replayRoutes(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, _res, next) => {
    const path = req.url?.split('?')[0]
    if (path && (path === '/ReMap.html' || /^\/replays(?:\/[^/]+)?\/?$/.test(path))) {
      req.url = req.url?.replace(/^[^?]+/, '/src/replay/index.html')
    }
    next()
  })
}

export default defineConfig({
  build: {
    rolldownOptions: { input: ['index.html', 'src/replay/index.html'] },
  },
  define: {
    __GAMES__: JSON.stringify(files('public/games', '.txt')),
    __ICONS__: JSON.stringify(files('public/icons', '.png')),
  },
  plugins: [
    { name: 'replay-routes', configureServer: replayRoutes, configurePreviewServer: replayRoutes },
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
})
