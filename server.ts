import {registerBlompUploads} from './src/lib/histoviva-blomp.server';
import {registerUhd} from './src/lib/histoviva-uhd.server';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import {registerSpeechPilot} from './src/lib/histoviva-speech.server';
import {registerHistovivaLocalDiagnostic} from './src/lib/histoviva-local-diagnostic.server';
import {createFreeOnly} from './src/lib/v11/free-only.server';
import {mockRoute} from './src/lib/v11/mock-gateway.server';
import {SqliteQuota} from './src/lib/v11/sqlite-quota.server';
import {registerV11ConnectionApi} from './src/lib/v11/connection-api.server';
import http from 'http';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import {homedir} from 'node:os';
import {mkdirSync} from 'node:fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = 3000;

  const privateDir=path.join(homedir(),'.story-nexus-v11');
  mkdirSync(privateDir,{recursive:true,mode:0o700});
  const quota = new SqliteQuota(process.env.NEXUS_QUOTA_DB || path.join(privateDir, 'nexus-quota.sqlite'),[mockRoute]);
  app.use(createFreeOnly(()=>quota.recordBlocked()));
  httpServer.on('close',()=>quota.close());
  if(process.env.NEXUS_LOCAL_DIAGNOSTIC_RENDERER)registerHistovivaLocalDiagnostic(app,__dirname,process.env.NEXUS_LOCAL_DIAGNOSTIC_RENDERER);
  registerSpeechPilot(app);
  registerUhd(app,__dirname,privateDir);
  registerBlompUploads(app,privateDir);
  app.use(express.json({ limit: '15mb' }));
  registerV11ConnectionApi(app,quota);

  // VITE MIDDLEWARE / STATIC SERVING
  // ==========================================================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: false
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '127.0.0.1', () => {
    console.log(`AetherCombine Studio Server running on http://127.0.0.1:${PORT}`);
  });
}

startServer();
