// Follow the pagination exposed on the public official forum; no login or private API.
const forum = 'https://www.taptap.cn/app/232326/topic?type=official';
const firstDay = '2026-11-01', lastDay = '2026-11-30';
const name = 'TapTap 官方账号（明日方舟：终末地）';

export function parseTapPage(html, page) {
  const embedded = html.match(/<script\b[^>]*\bid="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!embedded) throw new Error('公开页未返回列表数据');
  const pool = JSON.parse(embedded[1]);
  if (!Array.isArray(pool)) throw new Error('公开列表结构已变更');
  // Nuxt's serialized JSON is an array of references. Read only named fields,
  // never evaluate scripts, and exclude other moderators and user comments.
  const field = (obj, key) => pool[obj?.[key]];
  const posts = [], days = [];
  let skipped = 0;
  for (const moment of pool) {
    if (!moment || !Object.hasOwn(moment, 'publish_time') || !Object.hasOwn(moment, 'is_official')) continue;
    const group = field(moment, 'group');
    if (field(group, 'app_id') !== 232326 || field(group, 'id') !== 323017) continue;
    const seconds = field(moment, 'publish_time');
    if (!Number.isSafeInteger(seconds) || seconds <= 0) { skipped++; continue; }
    const local = new Date(seconds * 1000 + 8 * 3600_000).toISOString();
    const date = local.slice(0, 10), time = local.slice(11, 16);
    days.push(date);
    const author = field(field(moment, 'author'), 'user');
    if (!field(moment, 'is_official') || String(field(author, 'id')) !== '446565650') continue;
    if (date < firstDay || date > lastDay) continue;
    const id = field(moment, 'id_str'), topic = field(moment, 'topic'), stat = field(moment, 'stat');
    const url = field(field(moment, 'sharing'), 'url');
    const title = field(topic, 'title'), body = field(topic, 'summary') || '';
    if (!/^\d+$/.test(id) || url !== `https://www.taptap.cn/moment/${id}` || !title) { skipped++; continue; }
    const isVideo = Boolean(field(topic, 'pin_video'));
    const metrics = {};
    for (const [key, source] of [['views', isVideo ? 'play_total' : 'pv_total'], ['comments', 'comments'], ['likes', 'ups']]) {
      const value = field(stat, source);
      if (Number.isFinite(value) && value >= 0) metrics[key] = value;
    }
    posts.push({ id: `endfield-taptap-${id}`, date, time, title, body, url, channel: 'TapTap 官方',
      mediaType: isVideo ? 'video' : field(stat, 'image_count') ? 'image' : 'article', metrics });
  }
  if (!days.length) throw new Error('未识别到带官方论坛标识的发布时间，无法确认分页覆盖');
  const next = [...html.matchAll(/href="([^"#]+)"/g)].some(m => {
    const href = m[1].replaceAll('&amp;', '&');
    return href === `${forum}&page=${page + 1}` || href === `/app/232326/topic?type=official&page=${page + 1}`;
  });
  return { posts, days, skipped, next };
}

export async function fetchTapTap({fetchImpl = fetch} = {}) {
  const posts = new Map(), seenPages = new Set();
  let pages = 0, skipped = 0, status = 'partial', detail = '达到分页上限，不能保证整月覆盖';
  try {
    for (let page = 1; page <= 60; page++) {
      const res = await fetchImpl(page === 1 ? forum : `${forum}&page=${page}`, {signal: AbortSignal.timeout(12_000)});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const batch = parseTapPage(await res.text(), page);
      const signature = [...batch.days, ...batch.posts.map(p => p.id)].join(',');
      if (seenPages.has(signature) && batch.posts.length) throw new Error('分页重复');
      seenPages.add(signature);
      pages++; skipped += batch.skipped;
      batch.posts.forEach(post => posts.set(post.id, post));
      // Do not let a single pinned older entry terminate a scan.
      if (batch.days.every(day => day < firstDay)) {
        status = skipped ? 'partial' : 'complete';
        detail = `已回溯到 11 月前；${pages} 页；仅收录官方账号原帖`;
        break;
      }
      if (!batch.next) { detail = `已读 ${pages} 页，未找到下一页，未能证实已回溯至月初`; break; }
      if (fetchImpl === fetch) await new Promise(resolve => setTimeout(resolve, 200));
    }
  } catch (err) {
    detail = `第 ${pages + 1} 页：${err.message}`;
    status = pages ? 'partial' : 'unavailable';
  }
  if (skipped) detail += `；${skipped} 条字段不全未收录`;
  return {name, url: forum, status, detail, posts: [...posts.values()]};
}
