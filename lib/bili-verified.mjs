// Refresh metrics only for previously verified public videos; this is NOT a timeline feed.
import { BILI_UID, beijingParts } from './endfield-sources.mjs';

const videoLink = /^https:\/\/www\.bilibili\.com\/video\/(BV[0-9A-Za-z]{10}|av[1-9]\d*)\/?$/;
const tidy = s => String(s ?? '').normalize('NFKC').replace(/\s+/gu, '').trim();

function readVideo(html) {
  const marker = /<script\b[^>]*>\s*window\.__INITIAL_STATE__\s*=\s*/i.exec(html);
  if (!marker) throw new Error('未公开视频详情');
  const start = marker.index + marker[0].length, end = html.indexOf('</script>', start);
  if (end < 0) throw new Error('视频详情结构异常');
  // JSON only: never execute the trailing script that removes the SSR script tag.
  const raw = html.slice(start,end).trim().match(/^(\{[\s\S]*\})\s*(?:;\s*(?:\(function\b[\s\S]*)?)?$/)?.[1];
  if (!raw) throw new Error('缺少公开结构化数据');
  return JSON.parse(raw).videoData;
}

export async function fetchVerifiedVideos(verifiedPosts, {fetchImpl = fetch} = {}) {
  const posts = [], reasons = new Set(), seen = new Set();
  const candidates = (verifiedPosts || []).filter(p => p.mediaType === 'video' && p.channel === 'B站官方视频' && videoLink.test(p.url));
  for (const [index,p] of candidates.entries()) {
    if (index && fetchImpl === fetch) await new Promise(r => setTimeout(r,350));
    const requested = videoLink.exec(p.url)[1];
    try {
      const res = await fetchImpl(p.url,{redirect:'error',signal:AbortSignal.timeout(10000)});
      if (!res.ok) {
        reasons.add(`HTTP ${res.status}`);
        if ([401,403,412,429].includes(res.status)) break;
        continue;
      }
      const v = readVideo(await res.text());
      const { date, time } = beijingParts(Number(v?.pubdate)*1000);
      if (!/^BV[0-9A-Za-z]{10}$/.test(v?.bvid) || (requested !== v.bvid && requested !== `av${v.aid}`) ||
        String(v?.owner?.mid) !== BILI_UID || !p.title || tidy(v.title) !== tidy(p.title) ||
        date !== p.date || time !== p.time) throw new Error('稿件、作者、标题或发布时间不匹配');
      if (!Number.isSafeInteger(v.stat?.view) || v.stat.view < 0) throw new Error('没有精确播放数');
      if (seen.has(v.bvid)) continue;
      seen.add(v.bvid);
      // Stable original URL/ID merges back onto the verified row; canonicalUrl identifies AV/BV aliases.
      posts.push({...p, canonicalUrl:`https://www.bilibili.com/video/${v.bvid}/`, metrics:{...p.metrics, views:v.stat.view}});
    } catch (err) { reasons.add(err instanceof SyntaxError ? '公开数据结构异常' : err.message); }
  }
  const detail = `已核对 ${posts.length}/${candidates.length} 个已知视频的播放数；仅限已登记稿件，不代表账号全量` + (reasons.size ? `；未取得：${[...reasons].join('、')}` : '');
  return {name:'B站已核验稿件播放量',url:`https://space.bilibili.com/${BILI_UID}`,status:posts.length ? 'partial' : 'unavailable',detail,posts};
}
