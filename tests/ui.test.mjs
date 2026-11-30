import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const data = (day = 25) => ({
  meta: { game: '《异环》', versionFocus: '1.5版本「致电，空想迷数」', fetchedAt: `2026-11-${day}T12:00:00Z` },
  posts: [],
  overview: {},
});
const json = value => new Response(JSON.stringify(value));

// Evaluate the real page entry point with local DOM/network doubles. No actual network traffic.
async function page(search, response, { token = '', workerUrl = '' } = {}) {
  const calls = [], nodes = new Map();
  const store = new Map();
  if (token) store.set('yihuan_analytics_gh_token', token);
  if (workerUrl) store.set('anubis_live_worker_url', workerUrl);
  const sess = new Map();
  function node() {
    return {disabled:false, hidden:false, children:[], handlers:{}, style:{},
      classList:{add(){},remove(){},toggle(){}}, querySelectorAll:()=>[],
      addEventListener(k,f){this.handlers[k] = f;}, setAttribute(k,v){this[k] = v;},
      appendChild(n){this.children.push(n);}};
  }
  const get = id => { if (!nodes.has(id)) nodes.set(id,node()); return nodes.get(id); };
  const ctx = {location:{search}, URL, URLSearchParams, AbortController,
    document:{getElementById:get, querySelector:get, querySelectorAll:()=>[], addEventListener(){},createElement:node},
    localStorage:{getItem:k=>store.get(k) || '', setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k)},
    sessionStorage:{getItem:k=>sess.get(k) || '', setItem:(k,v)=>sess.set(k,v), removeItem:k=>sess.delete(k)},
    crypto:{randomUUID:()=> 'test-id'},
    setTimeout(f,ms){if (ms === 3500 || ms === 2500) queueMicrotask(f);}, clearTimeout(){}, setInterval(){},
    async fetch(url,opts){calls.push({url,opts}); return response(url,opts);}};
  runInNewContext(source,ctx,{filename:'app.js'});
  await tick();
  return {get,calls,run:expr=>runInNewContext(expr,ctx),clickRefresh:()=>get('refreshBtn').handlers.click()};
}

test('page uses updated site title and removes all Endfield entries', async () => {
  assert.match(html, /<title>二游官方内容分析台<\/title>/);
  assert.doesNotMatch(html, /endfield|终末地/i);
  assert.doesNotMatch(source, /endfield|终末地/i);
  const p = await page('?game=endfield', () => json(data()));
  assert.equal(p.run('gameId'), 'yihuan');
  assert.equal(p.get('gameHeading').textContent, '二游官方内容分析台');
  assert.equal(p.run('document.title'), '二游官方内容分析台');
  assert.ok(p.calls.some(c => c.url.includes('/graniiii02-ux/analysis-of-anubis/main/data/dataset.json')));
});

test('one-click live refresh calls Cloudflare Worker API without requiring GitHub token', async () => {
  const fresh = data(30);
  fresh.posts.push({
    id: 'yh-new',
    date: '2026-11-30',
    time: '12:00',
    dateTime: '2026-11-30 12:00',
    channel: '官方网站公告',
    contentType: '运营类',
    title: '最新公告',
    remark: '12:00发布',
    analysis: '测试分析',
    body: '测试正文',
    url: 'https://yh.wanmei.com/news/1.html',
    metrics: {},
  });
  const p = await page(
    '',
    (url) => {
      if (url.startsWith('https://live.example/api/refresh')) {
        return json({ ok: true, mode: 'live', addedCount: 1, totalCount: 1, dataset: fresh });
      }
      return json(data(25));
    },
    { workerUrl: 'https://live.example' }
  );
  assert.equal(p.get('refreshBtnText').textContent, '立即更新');
  await p.clickRefresh();
  const liveCall = p.calls.find((c) => c.url.startsWith('https://live.example/api/refresh'));
  assert.ok(liveCall && liveCall.opts.method === 'POST');
  assert.equal(p.run('state.dataset.posts.length'), 1);
  assert.match(p.get('toastContainer').children.at(-1).textContent, /新增 1 条/);
});

test('when workers.dev is unreachable, refresh automatically falls back to latest cloud snapshot without crashing', async () => {
  let freshSnapshot = false;
  const p = await page('', (url) => {
    if (url.includes('workers.dev/api/refresh')) {
      return Promise.reject(new TypeError('Failed to fetch'));
    }
    return json(data(freshSnapshot ? 29 : 26));
  });
  assert.equal(p.run('state.dataset.meta.fetchedAt'), '2026-11-26T12:00:00Z');
  freshSnapshot = true;
  await p.clickRefresh();
  assert.equal(p.run('state.dataset.meta.fetchedAt'), '2026-11-29T12:00:00Z');
  assert.match(p.get('toastContainer').children.at(-1).textContent, /已自动同步最新云端快照/);
});

test('when workers.dev is unreachable and user has fallback GitHub token, refresh dispatches Actions automatically', async () => {
  const p = await page(
    '',
    (url) => {
      if (url.includes('workers.dev/api/refresh')) {
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      if (url.endsWith('/dispatches')) return new Response(null, { status: 204 });
      if (url.includes('/runs?')) {
        return json({
          workflow_runs: [
            { display_title: 'Refresh yihuan test-id', event: 'workflow_dispatch', status: 'completed', conclusion: 'success' },
          ],
        });
      }
      return json(data(url.includes('raw.githubusercontent.com') ? 28 : 25));
    },
    { token: 'ghp_fallback_test' }
  );
  await p.clickRefresh();
  const dispatchCall = p.calls.find((c) => c.url.endsWith('/dispatches'));
  assert.ok(dispatchCall && dispatchCall.opts.method === 'POST');
  assert.equal(p.get('refreshBtn').disabled, false);
});
