// Anonymous, public feeds. A challenge, login redirect or unexpected payload is a
// source failure, not a successful empty month. No cookies or challenge retries.
export const WINDOW = { start: '2026-11-01', end: '2026-11-30' };
export const WEIBO_UID = '7745672941';
export const BILI_UID = '1265652806';

export function beijingParts(ts) {
  if (!Number.isFinite(ts) || ts <= 0) return {};
  const iso = new Date(ts + 8 * 3600000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export function plain(s) {
  return String(s ?? '').replace(/<br\s*\/?\s*>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim();
}

function firstLine(s) {
  return s.split('\n').map(x => x.replace(/#[^#\n]+#/g, '').trim()).find(Boolean)?.slice(0, 105) || s.slice(0, 95);
}

async function readJson(fetchImpl, url) {
  const r = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  try { return await r.json(); } catch { throw new Error('未返回公开 JSON 列表'); }
}

const feeds = {
  site: {
    name: '终末地国服官网公告', url: 'https://endfield.hypergryph.com/news',
    async page(fetchImpl, page) {
      const j = await readJson(fetchImpl, `https://web-news.hypergryph.com/api/bulletin?lang=zh-cn&code=endfield_web&page=${page}&pageSize=9`);
      if (j.code !== 0 || !Array.isArray(j.data?.list) || !Number.isFinite(j.data?.total)) throw new Error('官网公告列表格式异常');
      return { entries: j.data.list.map(x => {
        if (!/^\d+$/.test(x.cid) || !x.title || !Number(x.displayTime)) return null;
        return { ...beijingParts(Number(x.displayTime) * 1000), title: plain(x.title), body: plain(x.brief), pinned: !!x.sticky,
          url: `https://endfield.hypergryph.com/news/${x.cid}`, channel: '国服官网公告', mediaType: 'article' };
      }), more: page * 9 < j.data.total };
    },
  },
  weibo: {
    name: '终末地官方微博', url: `https://weibo.com/u/${WEIBO_UID}`,
    async page(fetchImpl, page) {
      const j = await readJson(fetchImpl, `https://weibo.com/ajax/statuses/mymblog?uid=${WEIBO_UID}&page=${page}`);
      if (j.ok !== 1 || !Array.isArray(j.data?.list)) throw new Error('微博列表未开放或需要登录');
      return { entries: j.data.list.map(x => {
        if (String(x.user?.idstr ?? x.user?.id) !== WEIBO_UID || !/^[a-zA-Z0-9]+$/.test(x.mblogid || '') || !x.created_at) return null;
        const body = plain(x.text_raw || x.text);
        return { ...beijingParts(Date.parse(x.created_at)), title: firstLine(body), body, url: `https://weibo.com/${WEIBO_UID}/${x.mblogid}`,
          pinned: Number(x.isTop) === 1 || Number(x.is_top) === 1, channel: '官方微博', mediaType: x.page_info?.type === 'video' ? 'video' : x.pic_num ? 'image' : 'text',
          metrics: { likes: x.attitudes_count, comments: x.comments_count, shares: x.reposts_count } };
      }), more: j.data.list.length > 0 };
    },
  },
  bili: {
    name: '终末地B站官方动态', url: `https://space.bilibili.com/${BILI_UID}/dynamic`,
    async page(fetchImpl, page, cursor) {
      const u = new URL('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space');
      u.searchParams.set('host_mid', BILI_UID); u.searchParams.set('features', 'itemOpusStyle');
      if (cursor) u.searchParams.set('offset', cursor);
      const j = await readJson(fetchImpl, u.href);
      if (j.code !== 0 || !Array.isArray(j.data?.items)) throw new Error(`B站未返回公开动态列表（${j.code ?? '未知'}）`);
      if (j.data.has_more && (!j.data.offset || j.data.offset === cursor)) throw new Error('B站分页游标异常');
      return { entries: j.data.items.map(x => {
        const a = x.modules?.module_author, d = x.modules?.module_dynamic, major = d?.major, st = x.modules?.module_stat;
        if (String(a?.mid) !== BILI_UID || !/^\d+$/.test(x.id_str || '') || !Number(a.pub_ts)) return null;
        const body = plain(d?.desc?.text || major?.opus?.summary?.text || major?.archive?.desc);
        const av = major?.archive, isVideo = /^BV[a-zA-Z0-9]+$/.test(av?.bvid || '');
        return { ...beijingParts(Number(a.pub_ts) * 1000), body, title: plain(av?.title || major?.opus?.title || firstLine(body)),
          url: isVideo ? `https://www.bilibili.com/video/${av.bvid}` : `https://t.bilibili.com/${x.id_str}`,
          pinned: x.modules?.module_tag?.text === '置顶', channel: isVideo ? 'B站官方视频' : 'B站官方动态',
          mediaType: isVideo ? 'video' : major?.opus?.pics?.length ? 'image' : 'text',
          metrics: { likes: st?.like?.count, comments: st?.comment?.count, shares: st?.forward?.count } };
      }), more: j.data.has_more === true, cursor: j.data.offset };
    },
  },
};

export async function fetchEndfieldFeed(key, { fetchImpl = fetch, pageLimit = 80 } = {}) {
  const cfg = feeds[key];
  const seen = new Set(), posts = [];
  let cursor, skipped = 0, count = 0;
  const result = (status, detail) => ({ name: cfg.name, url: cfg.url, status, detail, posts });
  try {
    for (let page = 1; page <= pageLimit; page++) {
      const batch = await cfg.page(fetchImpl, page, cursor);
      let older = false, newIds = 0;
      for (const p of batch.entries) {
        if (!p || !p.date || !p.title) { skipped++; continue; }
        count++;
        if (!p.pinned && p.date < WINDOW.start) older = true;
        if (seen.has(p.url)) continue;
        seen.add(p.url); newIds++;
        if (p.date >= WINDOW.start && p.date <= WINDOW.end) posts.push(p);
      }
      if (older || !batch.more) return result(skipped ? 'partial' : 'complete', `已读取 ${page} 页，${older ? '到达 11 月前记录' : '已到列表末尾'}${skipped ? `；跳过 ${skipped} 条未确认条目` : ''}`);
      if (!newIds && page > 1) throw new Error('列表未翻页，未确认月初边界');
      cursor = batch.cursor;
    }
    throw new Error('达到分页上限，未确认月初边界');
  } catch (e) {
    return result(count ? 'partial' : 'unavailable', `${e.message}；${count ? '保留已取得记录' : '未取得本次列表'}，未确认全月覆盖`);
  }
}
