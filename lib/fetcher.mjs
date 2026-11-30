import crypto from 'node:crypto';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BILI_MID = '3546636978489848';
const DEFAULT_START_ISO = '2026-11-01T00:00:00+08:00';

const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
  61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11,
  36, 20, 34, 44, 52,
];

function encWbi(params, imgKey, subKey) {
  const mixinKey = MIXIN_KEY_ENC_TAB.map((n) => (imgKey + subKey)[n])
    .join('')
    .slice(0, 32);
  const p = { ...params, wts: Math.round(Date.now() / 1000) };
  const q = Object.keys(p)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(p[k]).replace(/[!'()*]/g, ''))}`)
    .join('&');
  const wRid = crypto.createHash('md5').update(q + mixinKey).digest('hex');
  return `${q}&w_rid=${wRid}`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function normalizeTitleKey(str) {
  return String(str || '')
    .replace(/[#【】《》「」\[\]|丨\-—：:\s·.,，。！!？?~～]+/g, '')
    .replace(/互动抽奖/g, '')
    .replace(/异环/g, '')
    .toLowerCase()
    .slice(0, 26);
}

function extractTopics(text) {
  const matches = [...String(text || '').matchAll(/#([^#\n\r]{1,30})#/g)];
  return [...new Set(matches.map((m) => `#${m[1].trim()}#`))];
}

function formatBeijingDate(tsMs) {
  const d = new Date(tsMs + 8 * 3600 * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return {
    date: `${yyyy}-${mm}-${dd}`,
    time: `${hh}:${mi}`,
    dateTime: `${yyyy}-${mm}-${dd} ${hh}:${mi}`,
    compactDate: `${Number(mm)}${dd}`,
    hour: Number(hh),
  };
}

async function initBiliAuth() {
  const spiRes = await fetch('https://api.bilibili.com/x/frontend/finger/spi', {
    headers: { 'User-Agent': UA },
  });
  const spi = await spiRes.json();
  const cookie = `buvid3=${spi.data?.b_3 || ''}; buvid4=${spi.data?.b_4 || ''}`;

  const navRes = await fetch('https://api.bilibili.com/x/web-interface/nav', {
    headers: { 'User-Agent': UA, Cookie: cookie, Referer: 'https://www.bilibili.com/' },
  });
  const nav = await navRes.json();
  const imgUrl = nav.data?.wbi_img?.img_url || '';
  const subUrl = nav.data?.wbi_img?.sub_url || '';
  const imgKey = imgUrl.slice(imgUrl.lastIndexOf('/') + 1, imgUrl.lastIndexOf('.'));
  const subKey = subUrl.slice(subUrl.lastIndexOf('/') + 1, subUrl.lastIndexOf('.'));
  return { cookie, imgKey, subKey };
}

async function fetchBiliVideos(auth, startSec) {
  const videos = [];
  // Primary: recArchivesByKeywords (stable, no WBI -352 risk control)
  try {
    let j = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await fetch(
        `https://api.bilibili.com/x/series/recArchivesByKeywords?mid=${BILI_MID}&keywords=&ps=30`,
        {
          headers: {
            'User-Agent': UA,
            Accept: 'application/json, text/plain, */*',
          },
        }
      );
      if (r.ok) {
        j = await r.json().catch(() => null);
        if (j?.code === 0 && j?.data?.archives?.length) break;
      }
      await sleep(700);
    }
    const list = j?.data?.archives || [];
    for (const v of list) {
      if (v.pubdate >= startSec) {
        const mins = Math.floor((v.duration || 0) / 60);
        const secs = String((v.duration || 0) % 60).padStart(2, '0');
        videos.push({
          sourceId: `bili-vid-${v.bvid}`,
          channel: 'B站官方视频',
          mediaType: 'video',
          timestamp: v.pubdate * 1000,
          title: (v.title || '').trim(),
          body: (v.title || '').trim(),
          url: `https://www.bilibili.com/video/${v.bvid}`,
          topics: extractTopics(v.title),
          metrics: {
            views: Number(v.stat?.view) || 0,
            comments: 0,
            duration: v.duration ? `${mins}:${secs}` : '',
          },
          picCount: 0,
        });
      }
    }
    if (videos.length > 0) return videos;
  } catch {}

  // Fallback: WBI arc/search
  for (let pn = 1; pn <= 3; pn++) {
    let j = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const qs = encWbi({ mid: BILI_MID, ps: 30, pn, order: 'pubdate' }, auth.imgKey, auth.subKey);
      const r = await fetch(`https://api.bilibili.com/x/space/wbi/arc/search?${qs}`, {
        headers: {
          'User-Agent': UA,
          Cookie: auth.cookie,
          Referer: `https://space.bilibili.com/${BILI_MID}/video`,
        },
      });
      j = await r.json().catch(() => null);
      if (j?.code === 0 && j?.data?.list?.vlist?.length) break;
      await sleep(450);
    }
    const vlist = j?.data?.list?.vlist || [];
    if (!vlist.length) break;
    let hitOlder = false;
    for (const v of vlist) {
      if (v.created >= startSec) {
        videos.push({
          sourceId: `bili-vid-${v.bvid}`,
          channel: 'B站官方视频',
          mediaType: 'video',
          timestamp: v.created * 1000,
          title: (v.title || '').trim(),
          body: (v.description || '').trim(),
          url: `https://www.bilibili.com/video/${v.bvid}`,
          topics: extractTopics(`${v.title} ${v.description}`),
          metrics: {
            views: Number(v.play) || 0,
            comments: Number(v.comment) || 0,
            duration: v.length || '',
          },
          picCount: 0,
        });
      } else {
        hitOlder = true;
      }
    }
    if (hitOlder) break;
    await sleep(150);
  }
  return videos;
}

async function fetchBiliArticles(auth, startSec) {
  const articles = [];
  const qs = encWbi({ mid: BILI_MID, ps: 30, pn: 1, sort: 'publish_time' }, auth.imgKey, auth.subKey);
  const r = await fetch(`https://api.bilibili.com/x/space/article?${qs}`, {
    headers: {
      'User-Agent': UA,
      Cookie: auth.cookie,
      Referer: `https://space.bilibili.com/${BILI_MID}/article`,
    },
  });
  const j = await r.json().catch(() => null);
  for (const a of j?.data?.articles || []) {
    if (a.publish_time >= startSec) {
      articles.push({
        sourceId: `bili-art-${a.id}`,
        channel: 'B站官方专栏',
        mediaType: 'article',
        timestamp: a.publish_time * 1000,
        title: (a.title || '').trim(),
        body: (a.summary || '').trim(),
        url: `https://www.bilibili.com/read/cv${a.id}`,
        topics: extractTopics(`${a.title} ${a.summary}`),
        metrics: {
          views: Number(a.stats?.view) || 0,
          likes: Number(a.stats?.like) || 0,
          comments: Number(a.stats?.reply) || 0,
        },
        picCount: Array.isArray(a.image_urls) ? a.image_urls.length : 0,
      });
    }
  }
  return articles;
}

async function fetchBiliOpusIndex(auth) {
  // Build map from normalized title -> opus_id so link_draw posts get direct clickable /opus/<id> URLs
  const map = new Map();
  let offset = '';
  for (let page = 1; page <= 5; page++) {
    const qs = encWbi({ host_mid: BILI_MID, page, type: 'all', offset }, auth.imgKey, auth.subKey);
    const r = await fetch(`https://api.bilibili.com/x/polymer/web-dynamic/v1/opus/feed/space?${qs}`, {
      headers: {
        'User-Agent': UA,
        Cookie: auth.cookie,
        Referer: `https://space.bilibili.com/${BILI_MID}/article`,
      },
    });
    const j = await r.json().catch(() => null);
    const items = j?.data?.items || [];
    for (const it of items) {
      const key = normalizeTitleKey(it.content);
      if (key && !map.has(key)) {
        map.set(key, String(it.opus_id));
      }
    }
    offset = j?.data?.offset || '';
    if (!j?.data?.has_more || !offset) break;
    await sleep(150);
  }
  return map;
}

async function fetchBiliDraws(auth, startSec, opusMap) {
  const draws = [];
  for (let p = 0; p <= 4; p++) {
    const r = await fetch(
      `https://api.vc.bilibili.com/link_draw/v1/doc/doc_list?uid=${BILI_MID}&page_num=${p}&page_size=30&biz=all`,
      {
        headers: {
          'User-Agent': UA,
          Cookie: auth.cookie,
          Referer: `https://space.bilibili.com/${BILI_MID}/album`,
        },
      }
    );
    const j = await r.json().catch(() => null);
    const items = j?.data?.items || [];
    if (!items.length) break;
    let novCount = 0;
    for (const it of items) {
      if (it.ctime >= startSec) {
        novCount++;
        const rawText = (it.title || it.description || '').trim();
        const lines = rawText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const firstLine = lines.find((l) => !/^#[^#]+#$/.test(l)) || lines[0] || rawText.slice(0, 60);
        const cleanTitle = firstLine
          .replace(/#[^#\s]+#/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 72);

        const key = normalizeTitleKey(rawText);
        const opusId = opusMap.get(key) || opusMap.get(normalizeTitleKey(cleanTitle)) || '';
        const url = opusId
          ? `https://www.bilibili.com/opus/${opusId}`
          : `https://h.bilibili.com/${it.doc_id}`;

        draws.push({
          sourceId: `bili-draw-${it.doc_id}`,
          channel: 'B站官方图文',
          mediaType: 'image',
          timestamp: it.ctime * 1000,
          title: cleanTitle || rawText.slice(0, 60),
          body: (it.description || it.title || '').trim(),
          url,
          topics: extractTopics(`${it.title || ''} ${it.description || ''}`),
          metrics: {
            views: Number(it.view) || 0,
            likes: Number(it.vote) || 0,
            comments: 0,
          },
          picCount: Number(it.count) || (Array.isArray(it.pictures) ? it.pictures.length : 0),
        });
      }
    }
    if (novCount === 0) break;
    await sleep(150);
  }
  return draws;
}

async function fetchBiliLatestDynamics(auth, startSec) {
  // Catches latest text/forward posts (e.g. 同人绘画展示) that may not appear in link_draw
  const dynamics = [];
  try {
    const homeRes = await fetch('https://www.bilibili.com', { headers: { 'User-Agent': UA } });
    const homeCookie = (homeRes.headers.getSetCookie ? homeRes.headers.getSetCookie() : [])
      .map((c) => c.split(';')[0])
      .join('; ');
    const cookieHeader = [homeCookie, auth.cookie].filter(Boolean).join('; ');
    const r = await fetch(
      `https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=${BILI_MID}&features=itemOpusStyle,listOnlyfans`,
      {
        headers: {
          'User-Agent': UA,
          Cookie: cookieHeader,
          Referer: `https://space.bilibili.com/${BILI_MID}/dynamic`,
          Origin: 'https://space.bilibili.com',
        },
      }
    );
    const j = await r.json().catch(() => null);
    for (const it of j?.data?.items || []) {
      const pubTs = Number(it.modules?.module_author?.pub_ts || 0);
      if (pubTs < startSec) continue;
      const major = it.modules?.module_dynamic?.major;
      const desc = it.modules?.module_dynamic?.desc?.text || major?.opus?.summary?.text || '';
      const origDesc = it.orig?.modules?.module_dynamic?.desc?.text || it.orig?.modules?.module_dynamic?.major?.opus?.summary?.text || '';
      const origTitle = it.orig?.modules?.module_dynamic?.major?.opus?.title || '';
      const fullBody = [desc, origTitle, origDesc].filter(Boolean).join('\n').trim();
      let title =
        major?.archive?.title ||
        major?.opus?.title ||
        major?.article?.title ||
        origTitle ||
        '';
      if (!title) {
        const lines = fullBody
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        title =
          lines.find((l) => !/^(#[^#]+#\s*)+$/.test(l)) ||
          lines[0] ||
          '官方动态';
      }
      const stat = it.modules?.module_stat || {};
      dynamics.push({
        sourceId: `bili-dyn-${it.id_str}`,
        channel: 'B站官方动态',
        mediaType: it.type === 'DYNAMIC_TYPE_AV' ? 'video' : it.type === 'DYNAMIC_TYPE_FORWARD' ? 'forward' : 'image',
        timestamp: pubTs * 1000,
        title: title.replace(/#[^#\s]+#/g, '').trim().slice(0, 72) || title.slice(0, 72),
        body: fullBody,
        url: `https://t.bilibili.com/${it.id_str}`,
        topics: extractTopics(fullBody),
        metrics: {
          likes: Number(stat.like?.count) || 0,
          comments: Number(stat.comment?.count) || 0,
          shares: Number(stat.forward?.count) || 0,
        },
        picCount: major?.opus?.pics?.length || 0,
      });
    }
  } catch {}
  return dynamics;
}

async function fetchOfficialSiteNews(startDateStr = '2026-11-01') {
  const items = [];
  for (const page of ['index.html', 'index1.html', 'index2.html']) {
    try {
      const r = await fetch(`https://yh.wanmei.com/news/gamebroad/${page}`, {
        headers: { 'User-Agent': UA },
      });
      if (!r.ok) continue;
      const html = await r.text();
      const matches = [...html.matchAll(/<a[^>]+href="(\/news\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      for (const m of matches) {
        const href = `https://yh.wanmei.com${m[1]}`;
        const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const dm = text.match(/(2026-\d{2}-\d{2})/) || href.match(/\/(2026)(\d{2})(\d{2})\//);
        if (!dm) continue;
        const dateStr = dm[1].includes('-') ? dm[1] : `${dm[1]}-${dm[2]}-${dm[3]}`;
        if (dateStr < startDateStr) continue;
        const titleMatch = text.match(/^(《异环》[^\s]+(?:\s+[^\s]+)?|[^\s]+)\s+/);
        const cleanText = text.replace(/\s*2026-\d{2}-\d{2}\s*(公告|新闻|活动)?\s*$/, '').trim();
        // Extract concise title before body sentence
        const splitIdx = cleanText.search(/(?:亲爱的|为了给|服务器预计|《异环》有幸|《异环》计划|《异环》1\.5版本「致电，空想迷数」PC端)/);
        const title = (splitIdx > 4 ? cleanText.slice(0, splitIdx) : (titleMatch?.[1] || cleanText.slice(0, 42))).trim();
        items.push({
          sourceId: `yh-site-${href.split('/').pop().replace('.html', '')}`,
          channel: '官方网站公告',
          mediaType: 'announcement',
          timestamp: Date.parse(`${dateStr}T12:00:00+08:00`),
          title,
          body: cleanText,
          url: href,
          topics: ['#异环#'],
          metrics: {},
          picCount: 0,
        });
      }
    } catch {}
  }
  return items;
}

function deduplicateAndMerge(allItems) {
  // Priority: video > article > image (link_draw) > forward/dynamic > official site
  const priority = {
    'B站官方视频': 5,
    'B站官方专栏': 4,
    'B站官方图文': 3,
    'B站官方动态': 2,
    '官方网站公告': 1,
  };

  // Sort by priority desc, then timestamp asc
  const sorted = [...allItems].sort((a, b) => {
    const pDiff = (priority[b.channel] || 0) - (priority[a.channel] || 0);
    if (pDiff !== 0) return pDiff;
    return a.timestamp - b.timestamp;
  });

  const kept = [];
  for (const item of sorted) {
    const itemDate = formatBeijingDate(item.timestamp).date;
    const itemKey = normalizeTitleKey(item.title);

    // Check if an existing kept item is the same event within ±1 day with matching title key
    const existing = kept.find((k) => {
      const kDate = formatBeijingDate(k.timestamp).date;
      const dayDiff = Math.abs(item.timestamp - k.timestamp) / (24 * 3600 * 1000);
      if (dayDiff > 1.5) return false;
      const kKey = normalizeTitleKey(k.title);
      if (!itemKey || !kKey) return false;
      if (itemKey === kKey) return true;
      if (itemKey.length >= 6 && kKey.length >= 6 && (itemKey.includes(kKey) || kKey.includes(itemKey))) {
        return true;
      }
      // Same date & both are maintenance announcements
      if (itemDate === kDate && /维护公告/.test(item.title) && /维护公告/.test(k.title)) {
        return true;
      }
      return false;
    });

    if (existing) {
      // Merge complementary fields (topics, metrics, alternate URLs, lottery note)
      existing.topics = [...new Set([...(existing.topics || []), ...(item.topics || [])])];
      if (item.body && item.body.length > (existing.body || '').length) {
        existing.body = item.body;
      }
      if (/互动抽奖/.test(item.title + item.body) && !existing.hasLottery) {
        existing.hasLottery = true;
      }
      existing.altUrls = existing.altUrls || [];
      if (item.url && item.url !== existing.url && !existing.altUrls.some((x) => x.url === item.url)) {
        existing.altUrls.push({ channel: item.channel, url: item.url });
      }
      if (item.metrics) {
        existing.metrics = {
          ...item.metrics,
          ...existing.metrics,
          views: Math.max(existing.metrics?.views || 0, item.metrics?.views || 0),
          likes: Math.max(existing.metrics?.likes || 0, item.metrics?.likes || 0),
          comments: Math.max(existing.metrics?.comments || 0, item.metrics?.comments || 0),
          shares: Math.max(existing.metrics?.shares || 0, item.metrics?.shares || 0),
        };
      }
    } else {
      kept.push({
        ...item,
        hasLottery: /互动抽奖|抽奖/.test(item.title + item.body),
        altUrls: [],
      });
    }
  }

  kept.sort((a, b) => a.timestamp - b.timestamp);
  return kept;
}

export async function fetchAllOfficialPosts({ startDateIso = DEFAULT_START_ISO } = {}) {
  const startMs = Date.parse(startDateIso);
  const startSec = Math.floor(startMs / 1000);
  const startDateStr = startDateIso.slice(0, 10);

  const sourceStatus = [];
  let allRaw = [];

  try {
    const auth = await initBiliAuth();
    const videos = await fetchBiliVideos(auth, startSec);
    await sleep(220);
    const articles = await fetchBiliArticles(auth, startSec);
    await sleep(220);
    const opusMap = await fetchBiliOpusIndex(auth);
    await sleep(220);
    const latestDyn = await fetchBiliLatestDynamics(auth, startSec);
    await sleep(220);
    const draws = await fetchBiliDraws(auth, startSec, opusMap);

    allRaw.push(...videos, ...articles, ...draws, ...latestDyn);
    sourceStatus.push({
      name: 'B站《异环》官方账号 (UID 3546636978489848)',
      ok: true,
      fetched: videos.length + articles.length + draws.length + latestDyn.length,
      detail: `视频 ${videos.length} / 图文 ${draws.length} / 专栏 ${articles.length} / 实时动态 ${latestDyn.length}`,
    });
  } catch (err) {
    sourceStatus.push({
      name: 'B站《异环》官方账号',
      ok: false,
      fetched: 0,
      detail: err.message,
    });
  }

  try {
    const siteNews = await fetchOfficialSiteNews(startDateStr);
    allRaw.push(...siteNews);
    sourceStatus.push({
      name: '《异环》官方网站公告 (yh.wanmei.com)',
      ok: true,
      fetched: siteNews.length,
      detail: `公告 ${siteNews.length} 条`,
    });
  } catch (err) {
    sourceStatus.push({
      name: '《异环》官方网站公告',
      ok: false,
      fetched: 0,
      detail: err.message,
    });
  }

  const merged = deduplicateAndMerge(allRaw).map((item) => {
    const dt = formatBeijingDate(item.timestamp);
    return {
      ...item,
      ...dt,
    };
  });

  return {
    fetchedAt: new Date().toISOString(),
    startDate: startDateStr,
    rawCount: allRaw.length,
    count: merged.length,
    sourceStatus,
    posts: merged,
  };
}
