import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleEndfieldDataset } from '../lib/endfield.mjs';
import { fetchEndfieldFeed, WEIBO_UID } from '../lib/endfield-sources.mjs';

const now = new Date('2026-11-30T10:00:00Z');
const post = (n, date, overrides = {}) => ({
  date, time: '11:30', title: `测试公告 ${n}`, body: '本测试记录为确定性夹具。',
  url: `https://endfield.hypergryph.com/news/${n}`, channel: '国服官网公告', mediaType: 'article', ...overrides,
});
const site = (posts, status = 'complete') => ({ name: '终末地国服官网公告', url: 'https://endfield.hypergryph.com/news',
  status, detail: status === 'complete' ? '已到列表末尾' : 'HTTP 503', posts });
const run = (previous, sources, verifiedPosts = []) => assembleEndfieldDataset(previous, { now, sources, verifiedPosts });

test('北京时间月初和月末当天计入，月份之外不计；同一原文只计一次', async () => {
  const november = post(102, '2026-11-01', {time:'00:00'});
  const result = await run(null, [site([post(101, '2026-10-31'), november, november,
    post(103, '2026-11-30', {time:'23:59'}), post(104, '2026-12-01')])]);
  assert.equal(result.gameId, 'endfield');
  assert.deepEqual(result.posts.map(p => [p.date, p.time]), [['2026-11-01','00:00'], ['2026-11-30','23:59']]);
  for (const p of result.posts) for (const key of ['id','remark','contentType','analysis','url']) assert.ok(p[key], key);
  assert.equal(result.stageSummaries.reduce((n, s) => n + s.postCount, 0), result.posts.length);
});

test('来源全部失败保留上次终末地原帖及成功采集时间，不将失败视作新增', async () => {
  const previous = await run(null,[site([post(105, '2026-11-16')])]);
  const result = await assembleEndfieldDataset(previous, {
    sources: [site([], 'unavailable')], now: new Date('2026-12-01T03:00:00Z'), verifiedPosts: [],
  });
  assert.deepEqual(result.posts.map(p => p.url), previous.posts.map(p => p.url));
  assert.equal(result.meta.coverage, 'unavailable');
  assert.equal(result.meta.fetchedAt, previous.meta.fetchedAt);
  assert.notEqual(result.meta.lastAttemptAt, previous.meta.lastAttemptAt);
});

test('失败时不能从异环快照回填终末地', async () => {
  const wrong = {gameId:'yihuan',meta:{game:'《异环》',gameId:'yihuan',fetchedAt:now.toISOString()},
    posts:[post(106,'2026-11-12',{title:'异环测试数据'})]};
  const result = await run(wrong,[site([], 'unavailable')]);
  assert.equal(result.posts.length,0);
  assert.equal(result.meta.coverage,'unavailable');
});

test('原文标题中的 EP 归入音乐类，通用推广尾注不改变分类；各平台的发布独立计数', async () => {
  const original = post(107,'2026-11-25',{title:'《明日方舟：终末地》小刻EP - JUST THE START',
    body:'小刻角色单曲。\n————————\n▼//「穿越甚大蘑境与你相逢」版本现已开启！', mediaType:'video'});
  const sample = {...original, id:'endfield-bili-BV1yGyaz8EXM', url:'https://www.bilibili.com/video/BV1yGyaz8EXM/', channel:'B站官方视频'};
  const result = await run(null,[site([original])],[sample]);
  assert.equal(result.posts.length,2);
  assert.ok(result.posts.every(p=>/音乐|EP/.test(p.contentType)));
});

test('微博分页校验官号、换算北京时间；遇到旧置顶仍翻页', async () => {
  const item = (id, instant, options = {}) => ({user:{idstr:WEIBO_UID}, mblogid:id, text_raw:'测试微博', created_at:instant, ...options});
  const pages = [[item('pin','2026-10-11T07:15Z',{isTop:1}), item('new','2026-11-30T15:59Z'),
    item('other','2026-11-24T02:00Z',{user:{idstr:'123'}})],
    [item('old','2026-10-31T16:00Z'),item('boundary','2026-10-31T15:59Z')]];
  const result = await fetchEndfieldFeed('weibo',{fetchImpl:async () => Response.json({ok:1, data:{list:pages.shift()}})});
  assert.equal(pages.length,0);
  assert.deepEqual(result.posts.map(p=>[p.date,p.time,p.url.split('/').pop()]), [
    ['2026-11-30','23:59','new'], ['2026-11-01','00:00','old'],
  ]);
});

test('登录墙或限流不等价于官方当月发布零条', async () => {
  const denied = await fetchEndfieldFeed('bili',{fetchImpl:async () => new Response('',{status:412})});
  const redirectPage = await fetchEndfieldFeed('weibo',{fetchImpl:async () => new Response('<html>登录</html>')});
  for (const source of [denied,redirectPage]) {
    assert.equal(source.status,'unavailable'); assert.equal(source.posts.length,0); assert.ok(source.detail);
  }
});
