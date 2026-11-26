import fs from 'fs';
import path from 'path';

const AUDIO_EXTENSIONS = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.flac', '.aac']);

function formatTrackTitle(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  return base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface VercelResponse {
  status: (code: number) => { json: (body: unknown) => void };
  setHeader?: (name: string, value: string) => void;
}

export default function handler(_req: unknown, res: VercelResponse) {
  try {
    const musicDir = path.resolve(process.cwd(), 'public/music');
    if (!fs.existsSync(musicDir)) {
      res.status(200).json({ folderPath: 'public/music', files: [] });
      return;
    }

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

    res.setHeader?.('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json({ folderPath: 'public/music', files });
  } catch {
    res.status(500).json({ error: 'Gagal membaca folder public/music', files: [] });
  }
}
