import { fetchAllOfficialPosts } from '../../lib/fetcher.mjs';
import { analyzeDataset } from '../../lib/analyzer.mjs';
import { mergeWithPreviousSnapshot } from '../../lib/merge.mjs';

const DEFAULT_OWNER = 'graniiii02-ux';
const DEFAULT_REPO = 'analysis-of-anubis';
const DEFAULT_BRANCH = 'main';
const DEFAULT_WORKFLOW = 'refresh-data.yml';
const DEFAULT_START_ISO = '2026-11-01T00:00:00+08:00';
const DEFAULT_COOLDOWN_MS = 15000;

let lastLiveCache = null;

function isAllowedOrigin(origin, env) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    if (u.origin === 'https://graniiii02-ux.github.io') return true;
    if (env?.ALLOWED_ORIGIN && u.origin === env.ALLOWED_ORIGIN) return true;
    if (
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
      (u.protocol === 'http:' || u.protocol === 'https:')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function corsHeaders(origin, env) {
  const allow = origin && isAllowedOrigin(origin, env) ? origin : 'https://graniiii02-ux.github.io';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(payload, status, origin, env) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin, env),
    },
  });
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function fetchPublishedSnapshot(env, fetchImpl) {
  const owner = env?.GH_OWNER || DEFAULT_OWNER;
  const repo = env?.GH_REPO || DEFAULT_REPO;
  const branch = env?.GH_BRANCH || DEFAULT_BRANCH;
  const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/data/dataset.json?t=${Date.now()}`;
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'AnalysisOfAnubis-Worker/1.0' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.meta && Array.isArray(data?.posts)) return data;
    return null;
  } catch {
    return null;
  }
}

async function persistDatasetToGitHub(dataset, env, fetchImpl) {
  const token = String(env?.GITHUB_TOKEN || '').trim();
  if (!token) return false;
  const owner = env?.GH_OWNER || DEFAULT_OWNER;
  const repo = env?.GH_REPO || DEFAULT_REPO;
  const branch = env?.GH_BRANCH || DEFAULT_BRANCH;
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/data/dataset.json`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'AnalysisOfAnubis-Worker/1.0',
    'Content-Type': 'application/json',
  };

  try {
    const getRes = await fetchImpl(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
    if (!getRes.ok) return false;
    const meta = await getRes.json();
    const sha = meta?.sha;
    if (!sha) return false;

    const content = utf8ToBase64(JSON.stringify(dataset, null, 2) + '\n');
    const putRes = await fetchImpl(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: `chore: live refresh dataset (${dataset.meta?.fetchedAt || new Date().toISOString()})`,
        content,
        sha,
        branch,
      }),
    });
    return putRes.ok;
  } catch {
    return false;
  }
}

async function dispatchWorkflow(requestId, env, fetchImpl) {
  const token = String(env?.GITHUB_TOKEN || '').trim();
  if (!token) return false;
  const owner = env?.GH_OWNER || DEFAULT_OWNER;
  const repo = env?.GH_REPO || DEFAULT_REPO;
  const branch = env?.GH_BRANCH || DEFAULT_BRANCH;
  const workflow = env?.GH_WORKFLOW_FILE || DEFAULT_WORKFLOW;
  const url = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflow}/dispatches`;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'AnalysisOfAnubis-Worker/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: branch,
        inputs: { game: 'yihuan', request_id: requestId },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function resetWorkerCache() {
  lastLiveCache = null;
}

export async function handleRequest(request, env = {}, ctx = null, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch.bind(globalThis);
  const crawlImpl = deps.fetchAllOfficialPosts || fetchAllOfficialPosts;
  const analyzeImpl = deps.analyzeDataset || analyzeDataset;
  const now = deps.now || (() => Date.now());

  const url = new URL(request.url);
  const origin = request.headers.get('Origin') || '';

  if (request.method === 'OPTIONS') {
    if (!isAllowedOrigin(origin, env)) {
      return new Response('Forbidden Origin', { status: 403 });
    }
    return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
  }

  if (origin && !isAllowedOrigin(origin, env)) {
    return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, origin, env);
  }

  const owner = env?.GH_OWNER || DEFAULT_OWNER;
  const repo = env?.GH_REPO || DEFAULT_REPO;
  const workflow = env?.GH_WORKFLOW_FILE || DEFAULT_WORKFLOW;

  if (url.pathname === '/api/health' || url.pathname === '/') {
    return jsonResponse(
      {
        ok: true,
        service: 'analysis-of-anubis-api',
        repo: `${owner}/${repo}`,
        hasGitHubSync: Boolean(String(env?.GITHUB_TOKEN || '').trim()),
        now: new Date(now()).toISOString(),
      },
      200,
      origin,
      env
    );
  }

  if (url.pathname === '/api/runs' && request.method === 'GET') {
    const token = String(env?.GITHUB_TOKEN || '').trim();
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'AnalysisOfAnubis-Worker/1.0',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      const res = await fetchImpl(
        `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflow}/runs?per_page=5`,
        { headers }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return jsonResponse({ ok: false, status: res.status, workflow_runs: [] }, res.status, origin, env);
      }
      return jsonResponse({ ok: true, workflow_runs: data?.workflow_runs || [] }, 200, origin, env);
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || 'GitHub API unreachable' }, 502, origin, env);
    }
  }

  if (url.pathname === '/api/refresh' && (request.method === 'POST' || request.method === 'GET')) {
    const cooldownMs = Number(env?.COOLDOWN_MS) || DEFAULT_COOLDOWN_MS;
    const force = url.searchParams.get('force') === '1';
    const started = now();

    if (!force && lastLiveCache && started - lastLiveCache.at < cooldownMs) {
      return jsonResponse(
        {
          ok: true,
          mode: 'cached',
          cachedAgeMs: started - lastLiveCache.at,
          addedCount: 0,
          totalCount: lastLiveCache.dataset.posts.length,
          durationMs: now() - started,
          syncedToRepo: lastLiveCache.syncedToRepo,
          dataset: lastLiveCache.dataset,
        },
        200,
        origin,
        env
      );
    }

    const prev = await fetchPublishedSnapshot(env, fetchImpl);
    const prevIds = new Set((prev?.posts || []).map((p) => p.id));
    const startDateIso = env?.START_DATE_ISO || DEFAULT_START_ISO;

    let raw;
    try {
      raw = await crawlImpl({ startDateIso });
    } catch (err) {
      raw = {
        fetchedAt: new Date(now()).toISOString(),
        startDate: startDateIso.slice(0, 10),
        rawCount: 0,
        count: 0,
        sourceStatus: [{ name: '云端实时采集', ok: false, fetched: 0, detail: err?.message || '抓取异常' }],
        posts: [],
      };
    }

    const liveFetchedCount = raw?.posts?.length || 0;

    // If Cloudflare Edge couldn't reach any upstream source, try server-side GitHub Actions fallback
    if (liveFetchedCount === 0) {
      const requestId = crypto.randomUUID();
      const dispatched = await dispatchWorkflow(requestId, env, fetchImpl);
      if (dispatched) {
        return jsonResponse(
          {
            ok: true,
            mode: 'workflow_dispatched',
            requestId,
            durationMs: now() - started,
            dataset: prev,
          },
          202,
          origin,
          env
        );
      }
      if (prev?.posts?.length) {
        return jsonResponse(
          {
            ok: false,
            mode: 'upstream_blocked',
            error: '上游社媒源暂时限流，未能拉取新数据，已保留当前快照',
            durationMs: now() - started,
            sourceStatus: raw?.sourceStatus || [],
            dataset: prev,
          },
          502,
          origin,
          env
        );
      }
      return jsonResponse(
        { ok: false, error: '实时采集失败且无可用缓存快照', sourceStatus: raw?.sourceStatus || [] },
        502,
        origin,
        env
      );
    }

    const merged = mergeWithPreviousSnapshot(raw, prev);
    const analyzed = analyzeImpl(merged);
    const addedCount = analyzed.posts.filter((p) => !prevIds.has(p.id)).length;
    const hasToken = Boolean(String(env?.GITHUB_TOKEN || '').trim());

    if (hasToken) {
      const syncJob = persistDatasetToGitHub(analyzed, env, fetchImpl);
      if (ctx?.waitUntil) ctx.waitUntil(syncJob);
      else await syncJob;
    }

    lastLiveCache = {
      at: now(),
      dataset: analyzed,
      syncedToRepo: hasToken,
    };

    return jsonResponse(
      {
        ok: true,
        mode: 'live',
        addedCount,
        totalCount: analyzed.posts.length,
        liveFetchedCount,
        durationMs: now() - started,
        syncedToRepo: hasToken,
        dataset: analyzed,
      },
      200,
      origin,
      env
    );
  }

  return jsonResponse({ ok: false, error: 'Not Found' }, 404, origin, env);
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};
