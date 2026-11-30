import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAllOfficialPosts } from '../lib/fetcher.mjs';
import { analyzeDataset } from '../lib/analyzer.mjs';
import { mergeWithPreviousSnapshot } from '../lib/merge.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.resolve(__dirname, '../data/dataset.json');
const START_DATE_ISO = '2026-11-01T00:00:00+08:00';

function readSnapshot(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (err) { if (err.code === 'ENOENT') return fallback; throw err; }
}

function writeSnapshot(file, data) {
  const temp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    fs.renameSync(temp, file);
  } finally { fs.rmSync(temp, {force: true}); }
}

async function refreshYihuan() {
  const started = Date.now();
  const prev = readSnapshot(DATA_FILE);
  const prevIds = new Set((prev?.posts || []).map((p) => p.id));

  const raw = await fetchAllOfficialPosts({ startDateIso: START_DATE_ISO });
  const merged = mergeWithPreviousSnapshot(raw, prev);

  if (!merged.posts.length) {
    throw new Error('Upstream crawl returned 0 posts and no cached dataset exists');
  }

  const analyzed = analyzeDataset(merged);
  const addedCount = analyzed.posts.filter((p) => !prevIds.has(p.id)).length;

  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  writeSnapshot(DATA_FILE, analyzed);

  console.log(
    JSON.stringify(
      {
        ok: true,
        totalCount: analyzed.posts.length,
        addedCount,
        fetchedAt: analyzed.meta.fetchedAt,
        durationMs: Date.now() - started,
        sourceStatus: analyzed.meta.sourceStatus,
      },
      null,
      2
    )
  );
}

async function main(game) {
  if (game && game !== 'all' && game !== 'yihuan') {
    throw new Error('game 须为 yihuan 或 all');
  }
  await refreshYihuan();
}

main(process.argv[2] ?? 'all').catch((err) => {
  console.error('[refresh] Failed:', err?.stack || err);
  process.exit(1);
});
