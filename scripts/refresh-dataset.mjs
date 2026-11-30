import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAllOfficialPosts } from '../lib/fetcher.mjs';
import { analyzeDataset } from '../lib/analyzer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.resolve(__dirname, '../data/dataset.json');
const ENDFIELD_FILE = path.resolve(__dirname, '../data/endfield.json');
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

async function refreshYihuan() {
  const started = Date.now();
  const prev = readSnapshot(DATA_FILE);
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

async function refreshEndfield() {
  const {buildEndfieldDataset} = await import('../lib/endfield.mjs');
  const previous = readSnapshot(ENDFIELD_FILE);
  const verifiedPosts = readSnapshot(path.resolve(__dirname, '../data/endfield-verified.json'), []);
  const snapshot = await buildEndfieldDataset(previous, {verifiedPosts});
  if (snapshot.gameId !== 'endfield' || !Array.isArray(snapshot.posts) || !snapshot.meta?.coverage ||
      snapshot.posts.some(p => !p.id || !p.title || !p.url?.startsWith('https://') || !p.analysis ||
        !p.contentType || !p.remark || !/^2026-11-(0[1-9]|[12]\d|30)$/.test(p.date))) {
    throw new Error('终末地快照字段或日期校验失败，保留旧文件');
  }
  writeSnapshot(ENDFIELD_FILE, snapshot);
  console.log(JSON.stringify({game: snapshot.gameId, count: snapshot.posts.length, coverage: snapshot.meta.coverage,
    sourceStatus: snapshot.meta.sourceStatus}, null, 2));
  if (snapshot.meta.coverage === 'unavailable') throw new Error('终末地所有自动采集源不可用，未将历史数据标作新抓取');
}

async function main(game) {
  const jobs = {yihuan:refreshYihuan, endfield:refreshEndfield};
  const ids = game === 'all' ? Object.keys(jobs) : [game];
  if (!ids.every(id => Object.hasOwn(jobs, id))) throw new Error('game 须为 yihuan、endfield 或 all');
  const results = await Promise.allSettled(ids.map(id => jobs[id]()));
  const errors = results.flatMap((r,i) => r.status === 'rejected' ? [`${ids[i]}: ${r.reason?.message || r.reason}`] : []);
  if (errors.length) throw new Error(errors.join('; '));
}

main(process.argv[2] ?? 'all').catch((err) => {
  console.error('[refresh] Failed:', err?.stack || err);
  process.exit(1);
});
