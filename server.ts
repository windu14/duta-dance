import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUDIO_EXTENSIONS = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.flac', '.aac']);

function formatTrackTitle(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  return base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const musicDir = path.resolve(__dirname, 'public/music');

  if (!fs.existsSync(musicDir)) {
    fs.mkdirSync(musicDir, { recursive: true });
  }

  // API to list audio files inside /public/music
  app.get('/api/music', (_req, res) => {
    try {
      const entries = fs.readdirSync(musicDir, { withFileTypes: true });
      const files = entries
        .filter((entry) => {
          if (!entry.isFile()) return false;
          const ext = path.extname(entry.name).toLowerCase();
          return AUDIO_EXTENSIONS.has(ext);
        })
        .map((entry) => {
          const fullPath = path.join(musicDir, entry.name);
          const stat = fs.statSync(fullPath);
          const ext = path.extname(entry.name).toLowerCase().replace('.', '');
          return {
            id: `folder:${entry.name}`,
            filename: entry.name,
            title: formatTrackTitle(entry.name),
            url: `/music/${encodeURIComponent(entry.name)}`,
            ext: ext.toUpperCase(),
            sizeBytes: stat.size,
          };
        })
        .sort((a, b) => a.title.localeCompare(b.title));

      res.json({ folderPath: 'public/music', files });
    } catch (error) {
      console.error('Failed to scan public/music:', error);
      res.status(500).json({ error: 'Gagal membaca folder public/music', files: [] });
    }
  });

  // Always serve /music directly from public/music so newly dropped files work immediately
  app.use('/music', express.static(musicDir));

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Duta Dance server listening on http://localhost:${port}`);
  });
}

startServer();
