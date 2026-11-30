import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAllOfficialPosts } from '../lib/fetcher.mjs';
import { analyzeDataset } from '../lib/analyzer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.resolve(__dirname, '../data/dataset.json');
const START_DATE_ISO = '2026-11-01T00:00:00+08:00';

function toRawPost(pv) {
  return {
    sourceId: pv.id,
    channel: pv.channel,
    mediaType: pv.mediaType,
    timestamp: Date.parse(`${pv.date}T${pv.time || '12:00'}:00+08:00`),
    date: pv.date,
    time: pv.time,
    dateTime: pv.dateTime,
    compactDate: pv.compactDate,
    hour: pv.hour,
    title: pv.title,
    body: pv.body,
    url: pv.url,
    altUrls: pv.altUrls || [],
    topics: pv.topics || [],
    metrics: pv.metrics || {},
    hasLottery: Boolean(pv.hasLottery),
  };
}

function isSamePost(a, b) {
  if (a.sourceId && b.sourceId && a.sourceId === b.sourceId) return true;
  if (a.url && b.url && a.url === b.url) return true;
  if (a.date && b.date && a.date === b.date) {
    const ta = String(a.title || '');
    const tb = String(b.title || '');
    if (ta === tb) return true;
    if (ta.length >= 8 && tb.length >= 8 && (ta.includes(tb.slice(0, 8)) || tb.includes(ta.slice(0, 8)))) {
      return true;
    }
  }
  return false;
}

async function main() {
  const started = Date.now();
  let prev = null;
  if (fs.existsSync(DATA_FILE)) {
    try {
      prev = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch (err) {
      console.warn('[refresh] Failed to read existing dataset.json:', err?.message || err);
    }
  }
  const prevIds = new Set((prev?.posts || []).map((p) => p.id));

  const raw = await fetchAllOfficialPosts({ startDateIso: START_DATE_ISO });

  // Preserve previously captured posts when an upstream source transiently rate-limits or returns empty
  if (prev?.posts?.length) {
    const newByChannel = new Map();
    for (const p of raw.posts) {
      newByChannel.set(p.channel, (newByChannel.get(p.channel) || 0) + 1);
    }
    const hasNewVideos = raw.posts.some((p) => p.mediaType === 'video');

    for (const pv of prev.posts) {
      const shouldPreserve =
        (pv.mediaType === 'video' && !hasNewVideos) ||
        !newByChannel.get(pv.channel);
      if (!shouldPreserve) continue;

      const restored = toRawPost(pv);
      const idx = raw.posts.findIndex((x) => isSamePost(x, restored));
      if (idx >= 0) {
        if (pv.mediaType === 'video' && !hasNewVideos) {
          raw.posts[idx] = restored;
        }
      } else {
        raw.posts.push(restored);
      }
    }

    raw.posts.sort((a, b) => a.timestamp - b.timestamp);
    raw.count = raw.posts.length;
  }

  if (!raw.posts.length) {
    throw new Error('Upstream crawl returned 0 posts and no cached dataset exists');
  }

  const analyzed = analyzeDataset(raw);
  const addedCount = analyzed.posts.filter((p) => !prevIds.has(p.id)).length;

  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(analyzed, null, 2) + '\n', 'utf8');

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

main().catch((err) => {
  console.error('[refresh] Failed:', err?.stack || err);
  process.exit(1);
});
