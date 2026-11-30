import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchTapTap, parseTapPage } from '../lib/taptap.mjs';

// Build a small Nuxt reference array rather than checking in third-party pages.
function html(records, page, next = true) {
  const pool = [];
  function put(v) {
    const entry = v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).map(([k,x]) => [k,put(x)])) : v;
    return pool.push(entry)-1;
  }
  for (const [id, instant, uid = 446565650] of records) put({
    id_str: id, publish_time: Date.parse(instant)/1000, is_official: true,
    group:{app_id:232326,id:323017}, author:{user:{id:uid}}, topic:{title:'测试物料',summary:'测试摘要'},
    stat:{pv_total:18,image_count:1}, sharing:{url:`https://www.taptap.cn/moment/${id}`}
  });
  return `<script id="__NUXT_DATA__" type="application/json">${JSON.stringify(pool)}</script>`+
    (next ? `<a href="/app/232326/topic?type=official&amp;page=${page+1}"></a>` : '');
}

test('TapTap: actor isolation, month boundaries in Asia/Shanghai and source permalink', () => {
  const batch = parseTapPage(html([['1','2026-10-31T15:59:59Z'],['2','2026-10-31T16:00:00Z'],
    ['3','2026-11-30T15:59:59Z'],['4','2026-11-30T16:00:00Z'],['5','2026-11-15T01:00:00Z',99]], 1), 1);
  assert.deepEqual(batch.posts.map(({date,time,url})=>[date,time,url]), [
    ['2026-11-01','00:00','https://www.taptap.cn/moment/2'],['2026-11-30','23:59','https://www.taptap.cn/moment/3']]);
  assert.equal(batch.next,true);
});

test('TapTap: pinned old post does not truncate history; cap/window coverage is explicit', async () => {
  const pages = [html([['1','2026-10-20T05:00Z'],['3','2026-11-24T05:00Z']],1),
    html([['2','2026-11-03T05:00Z']],2), html([['1','2026-10-20T05:00Z']],3)];
  const result = await fetchTapTap({fetchImpl:async () => new Response(pages.shift())});
  assert.equal(result.posts.length,2); assert.equal(result.status,'complete'); assert.equal(pages.length,0);
});

test('TapTap: retain first page on upstream failure and do not interpret schema drift as zero posts', async () => {
  let i = 0;
  const partial = await fetchTapTap({fetchImpl:async () => i++
    ? new Response('',{status:503}) : new Response(html([['1','2026-11-24T05:00Z']],1))});
  assert.equal(partial.posts.length,1); assert.equal(partial.status,'partial');
  const unavailable = await fetchTapTap({fetchImpl:async () => new Response('<html></html>')});
  assert.equal(unavailable.status,'unavailable');
});
