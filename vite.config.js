import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import dotenv from 'dotenv'
import expressApp from './server/app.js'

// The local API middleware runs inside the Vite process and uses the local
// SQLite file configured by the server environment.
dotenv.config({ path: '.env.local' })
dotenv.config()

function expressApiMiddleware() {
  return {
    name: 'express-api-middleware',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url && (req.url === '/api' || req.url.startsWith('/api/') || req.url.startsWith('/api?'))) {
          return expressApp(req, res, next);
        }
        next();
      });
    }
  };
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // Local Vite dev only: allow the server to surface its randomly generated,
  // server-verified OTP when no SMS adapter is configured. Never activate it
  // for production builds/servers or when production NODE_ENV is set.
  if (command === 'serve' && mode === 'development' && process.env.NODE_ENV !== 'production') {
    process.env.NODE_ENV = 'development'
    process.env.OTP_DEV_MODE = 'true'
    process.env.OTP_TEST_MODE = 'true'
  }

  return {
    plugins: [react(), expressApiMiddleware()],
    server: {
      port: 5173,
      host: true,
      allowedHosts: true
    }
  }
})
