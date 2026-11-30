import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest, resetWorkerCache } from '../worker/src/index.mjs';

const samplePrev = {
  meta: { game: '《异环》', fetchedAt: '2026-11-30T09:00:00Z', totalPosts: 1, sourceStatus: [] },
  overview: { headline: 'prev', pillars: [], topTopics: [], typeCounts: {} },
  stageSummaries: [],
  characterSopMatrix: { rows: [], targets: [] },
  posts: [
    {
      id: 'bili-vid-BV1old',
      date: '2026-11-04',
      time: '11:00',
      dateTime: '2026-11-04 11:00',
      compactDate: '1104',
      hour: 11,
      channel: 'B站官方视频',
      mediaType: 'video',
      title: '《异环》曳尔沐角色PV',
      body: '《异环》曳尔沐角色PV',
      url: 'https://www.bilibili.com/video/BV1old',
      altUrls: [],
      topics: ['#异环#'],
      metrics: { views: 2000000 },
      hasLottery: false,
    },
  ],
};

test('worker health endpoint returns CORS headers for allowed origin and rejects disallowed origin', async () => {
  const okRes = await handleRequest(
    new Request('https://worker.example/api/health', {
      headers: { Origin: 'https://graniiii02-ux.github.io' },
    }),
    {}
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('Access-Control-Allow-Origin'), 'https://graniiii02-ux.github.io');
  const body = await okRes.json();
  assert.equal(body.ok, true);
  assert.equal(body.repo, 'graniiii02-ux/analysis-of-anubis');

  const badRes = await handleRequest(
    new Request('https://worker.example/api/health', {
      headers: { Origin: 'https://evil.example' },
    }),
    {}
  );
  assert.equal(badRes.status, 403);
});

test('worker live refresh merges preserved video posts, returns new post count and respects cooldown', async () => {
  resetWorkerCache();
  let clock = 100000;
  const deps = {
    now: () => clock,
    fetch: async (url) => {
      if (url.includes('raw.githubusercontent.com')) {
        return new Response(JSON.stringify(samplePrev), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    },
    fetchAllOfficialPosts: async () => ({
      fetchedAt: '2026-11-30T11:00:00.000Z',
      startDate: '2026-11-01',
      rawCount: 1,
      count: 1,
      sourceStatus: [{ name: '官网', ok: true, fetched: 1, detail: '公告 1 条' }],
      posts: [
        {
          sourceId: 'yh-site-new1',
          channel: '官方网站公告',
          mediaType: 'announcement',
          timestamp: Date.parse('2026-11-30T12:00:00+08:00'),
          date: '2026-11-30',
          time: '12:00',
          dateTime: '2026-11-30 12:00',
          compactDate: '1130',
          hour: 12,
          title: '《异环》最新维护公告',
          body: '维护公告正文',
          url: 'https://yh.wanmei.com/news/gamebroad/20261130/new1.html',
          topics: ['#异环#'],
          metrics: {},
          hasLottery: false,
          altUrls: [],
        },
      ],
    }),
  };

  const res1 = await handleRequest(
    new Request('https://worker.example/api/refresh', {
      method: 'POST',
      headers: { Origin: 'https://graniiii02-ux.github.io' },
    }),
    { COOLDOWN_MS: '15000' },
    null,
    deps
  );
  assert.equal(res1.status, 200);
  const j1 = await res1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.mode, 'live');
  assert.equal(j1.addedCount, 1);
  assert.equal(j1.totalCount, 2); // 1 preserved video + 1 newly crawled announcement

  clock += 5000;
  const res2 = await handleRequest(
    new Request('https://worker.example/api/refresh', {
      method: 'POST',
      headers: { Origin: 'https://graniiii02-ux.github.io' },
    }),
    { COOLDOWN_MS: '15000' },
    null,
    deps
  );
  const j2 = await res2.json();
  assert.equal(j2.mode, 'cached');
});

test('worker falls back to server-side workflow_dispatch when upstream returns 0 posts and GITHUB_TOKEN is set', async () => {
  resetWorkerCache();
  const dispatched = [];
  const deps = {
    fetch: async (url, opts) => {
      if (url.includes('raw.githubusercontent.com')) {
        return new Response(JSON.stringify(samplePrev), { status: 200 });
      }
      if (url.includes('/dispatches')) {
        dispatched.push({ url, opts });
        return new Response(null, { status: 204 });
      }
      return new Response('not found', { status: 404 });
    },
    fetchAllOfficialPosts: async () => ({
      fetchedAt: '2026-11-30T11:05:00.000Z',
      startDate: '2026-11-01',
      rawCount: 0,
      count: 0,
      sourceStatus: [{ name: 'B站', ok: false, fetched: 0, detail: 'blocked' }],
      posts: [],
    }),
  };

  const res = await handleRequest(
    new Request('https://worker.example/api/refresh', {
      method: 'POST',
      headers: { Origin: 'https://graniiii02-ux.github.io' },
    }),
    { GITHUB_TOKEN: 'ghp_server_secret_test' },
    null,
    deps
  );
  assert.equal(res.status, 202);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.mode, 'workflow_dispatched');
  assert.equal(dispatched.length, 1);
  assert.match(dispatched[0].url, /\/graniiii02-ux\/analysis-of-anubis\/actions\/workflows\/refresh-data\.yml\/dispatches$/);
});
