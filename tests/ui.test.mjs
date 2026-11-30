import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const data = (gameId, day = 25) => ({gameId, meta:{fetchedAt:`2026-11-${day}T12:00:00Z`}, posts:[], overview:{}});
const json = value => new Response(JSON.stringify(value));

// Evaluate the real page entry point with local DOM/network doubles. No actual GitHub dispatch.
async function page(search, response, token = '') {
  const calls = [], nodes = new Map();
  function node() {
    return {disabled:false, hidden:false, children:[], handlers:{}, style:{},
      classList:{add(){},remove(){},toggle(){}}, querySelectorAll:()=>[],
      addEventListener(k,f){this.handlers[k] = f;}, setAttribute(k,v){this[k] = v;},
      appendChild(n){this.children.push(n);}};
  }
  const get = id => { if (!nodes.has(id)) nodes.set(id,node()); return nodes.get(id); };
  const ctx = {location:{search}, URL, URLSearchParams, AbortController,
    document:{getElementById:get, querySelector:get, querySelectorAll:()=>[], addEventListener(){},createElement:node},
    localStorage:{getItem:()=>token}, crypto:{randomUUID:()=> 'test-id'},
    setTimeout(f,ms){if (ms === 3500 || ms === 2500) queueMicrotask(f);}, clearTimeout(){}, setInterval(){},
    async fetch(url,opts){calls.push({url,opts}); return response(url,opts);}};
  runInNewContext(source,ctx,{filename:'app.js'});
  await tick();
  return {get,calls,run:expr=>runInNewContext(expr,ctx),clickRefresh:()=>get('refreshBtn').handlers.click()};
}

test('game links preserve the old default and use a separate November archive for Endfield', async () => {
  assert.match(html,/href="\?game=endfield"/); assert.match(html,/href="\?game=yihuan"/);
  for (const [query, id, file] of [['','yihuan','dataset'], ['?game=endfield','endfield','endfield']]) {
    const p = await page(query, () => json(data(id)));
    assert.equal(p.run('gameId'),id);
    assert.equal(p.get(`[data-game="${id}"]`)['aria-current'],'page');
    assert.ok(p.calls.length >= 2 && p.calls.every(c => c.url.includes(`/data/${file}.json?`)));
    assert.equal(p.get('startDate').value,'2026-11-01');
    assert.equal(p.get('endDate').max,id === 'endfield' ? '2026-11-30' : '');
  }
});

test('wrong-game and out-of-period replies cannot be rendered as an empty valid snapshot', async () => {
  const wrongDate = data('endfield'); wrongDate.posts.push({date:'2026-12-01'});
  const p = await page('?game=endfield', url => json(url.startsWith('.') ? data('yihuan') : wrongDate));
  assert.equal(p.run('state.dataset'),null);
  assert.equal(p.get('exportCsvBtn').disabled,true);
  assert.match(p.get('coverageNotice').textContent,/未能读取.*终末地/);
});

test('time precision, source link, remarks and analysis are preserved without inventing metrics or quotations', async () => {
  const snap = data('endfield');
  snap.posts.push({id:'example',date:'2026-11-21',time:'',dateTime:'2026-11-21',title:'物料示例',
    channel:'官方微博',contentType:'美宣物料',remark:'备注示例',analysis:'分析示例',body:'核验笔记',
    url:'https://weibo.com/example',metrics:{comments:0}});
  const p = await page('?game=endfield', () => json(snap));
  const row = p.get('contentArea').innerHTML;
  for (const text of ['仅披露日期','物料示例','备注示例','分析示例','https://weibo.com/example']) assert.ok(row.includes(text),text);
  p.run('openDrawer(state.dataset.posts[0])');
  assert.match(p.get('drawerBody').innerHTML,/原文摘录或核验摘要/);
  assert.match(p.get('drawerBody').innerHTML,/评论：0/);
  assert.doesNotMatch(p.get('drawerBody').innerHTML,/播放\/阅读：0/);
});

test('snapshot sync rejects stale data and guests only perform snapshot reads', async () => {
  let older = false;
  const p = await page('?game=endfield', url=>json(data('endfield', older ? 23 : url.startsWith('.') ? 25 : 26)));
  assert.equal(p.run('state.dataset.meta.fetchedAt'),'2026-11-26T12:00:00Z');
  older = true;
  await p.clickRefresh();
  assert.equal(p.run('state.dataset.meta.fetchedAt'),'2026-11-26T12:00:00Z');
  assert.ok(p.calls.every(({opts})=>!opts.method || opts.method === 'GET'));
  assert.match(p.get('toastContainer').children.at(-1).textContent,/较旧/);
});

test('authenticated refresh sends selected game and matches its own run, not an unrelated successful run', async () => {
  const p = await page('?game=endfield', url => {
    if (url.endsWith('/dispatches')) return new Response(null,{status:204});
    if (url.includes('/runs?')) return json({workflow_runs:[
      {display_title:'Refresh yihuan test-id',event:'workflow_dispatch',status:'completed',conclusion:'success'},
      {display_title:'Refresh endfield test-id',event:'workflow_dispatch',status:'completed',conclusion:'failure'}]});
    return json(data('endfield'));
  },'test-only');
  await p.clickRefresh();
  const dispatches = p.calls.filter(c=>c.opts.method === 'POST');
  assert.equal(dispatches.length,1);
  assert.deepEqual(JSON.parse(dispatches[0].opts.body),{ref:'main',inputs:{game:'endfield',request_id:'test-id'}});
  assert.match(p.get('toastContainer').children.at(-1).textContent,/失败.*failure/);
  assert.equal(p.get('refreshBtn').disabled,false);
  assert.ok(p.calls.filter(c=>c.opts.headers?.Authorization).every(c=>c.url.startsWith('https://api.github.com/')));
});
