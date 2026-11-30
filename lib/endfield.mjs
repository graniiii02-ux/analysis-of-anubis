import {fetchEndfieldFeed, WINDOW} from './endfield-sources.mjs';
import {fetchTapTap} from './taptap.mjs';
import {fetchVerifiedVideos} from './bili-verified.mjs';

const stages = ['上旬','中旬','下旬'].map((badge,i) => ({id:`stage-${i+1}`, badge, name:`十一月${badge} · 官方发布`,
  startDate:`2026-11-${['01','11','21'][i]}`, endDate:`2026-11-${['10','20','30'][i]}`,
  range:['11/01 - 11/10','11/11 - 11/20','11/21 - 11/30'][i]}));
// Read the headline first. A link to download the game or a repeated version
// announcement in a social footer is not evidence of the post's subject.
const rules = [
  ['联动合作','线下&联动',/联动|演出|音乐会|幕后专访|终末回响|售票|汉斯[·・ ]?季默/, '将游戏内容带到合作方或演出场景；与游戏内活动分开观察。'],
  ['创作征集','UGC激励',/征集|创作激励|创作者计划|创作大赛/, '给玩家提供二创题目或投稿入口，面向发布后的社区参与。'],
  ['音乐发行','音乐上架&EP',/EP\b|OST|单曲|音乐上架|音乐专辑|正式上架|铁痕电台/i, '把角色或版本的声音素材作为可独立收听的内容发行，延长影像之外的触达。'],
  ['前瞻节目','前瞻直播',/前瞻|特别节目|直播回顾/, '把分散的版本信息集中到节目节点；预告服务于预约，回顾服务于错过直播的玩家。'],
  ['干员叙事','PV&动画短片',/干员叙事(?!活动)|干员影像|角色短片/, '以角色故事而非数值介绍建立人物印象，可与同一角色的战斗、寻访物料对照。'],
  ['版本影像','PV&动画短片',/版本\s*PV|预告片|特别映像|过场动画|动画短片/i, '通过叙事与画面展示世界观或版本看点，不把影像曝光直接等同于进游。'],
  ['战斗与机制','角色相关',/战斗演示|干员演示|实机演示|技能展示/, '展示干员的动作或使用方式，回答玩家在考虑获取角色时的玩法问题。'],
  ['干员档案','角色相关',/后勤备忘|干员回顾|干员档案|干员情报|观察手册|外勤任务协作指南/, '把人物资料或使用要点拆成便于查阅的短内容，补充视频或寻访公告。'],
  ['外观展示','皮肤展示',/时装|皮肤/, '展示角色外观，区别于角色本体的介绍。'],
  ['装饰上新','运营类',/装饰物品|拍照动作/, '说明可获取的装饰或拍照内容，不把这类更新算作角色皮肤。'],
  ['专题页','H5活动',/专题网页|网页活动|H5活动|专题页面/i, '用可点击入口把社媒注意力引向版本信息或参与步骤。'],
  ['寻访与申领','运营类',/寻访|申领|限时特卖|通行证/, '明确获取角色、武器或权益的窗口；这是获取规则说明，不是实际转化数据。'],
  ['版本服务','运营类',/研发通讯|更新说明|预下载|版本内容说明|版本日历|版本现已开启|游戏工具|维护|优化|修复|公告|招募/, '集中解释版本变动或时间安排，降低更新前后查找规则的成本。'],
  ['活动运营','运营类',/活动|签到|赛季|战况回顾|内容更新|特别答谢|测试作战|补给|礼物/, '给出活动节点、规则或战况反馈，为玩家提供参与或回顾的理由。'],
  ['社交图文','美宣物料',/表情包|漫画|加油吧！终末地|壁纸|贺图|海报/, '将角色或世界观做成易浏览、易分享的社交素材。'],
  ['世界与玩法','常规物料',/塔卫二|地理志|武器档案|区域|玩法|关卡/, '补充地区、装备或玩法知识，与以人物为中心的内容形成互补。'],
];
const defaultRule = ['日常发布','常规物料',null,'该条为官方日常内容；标题和可见摘要不足以支持更具体的活动归因。'];
const fmtTitle = text => String(text || '').replace(/^《明日方舟：终末地》\s*/, '').slice(0,58);
const ranked = values => {
  const m = new Map(); for(const v of values) m.set(v,(m.get(v)||0)+1);
  return [...m].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0],'zh-CN'));
};
const rangeOK = p => typeof p?.date === 'string' && /^2026-11-(0[1-9]|[12]\d|30)$/.test(p.date) && p.title && p.channel;
function keyOf(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    if (!['weibo.com','www.weibo.com','m.weibo.cn','www.bilibili.com','t.bilibili.com','www.taptap.cn','endfield.hypergryph.com'].includes(u.hostname)) return '';
    if (u.pathname.startsWith('/ttarticle/')) return `${u.hostname}${u.pathname}?id=${u.searchParams.get('id')}`;
    if (['m.weibo.cn','weibo.com','www.weibo.com'].includes(u.hostname)) return 'weibo/'+u.pathname.split('/').filter(Boolean).pop();
    return u.hostname+u.pathname.replace(/\/$/,'');
  } catch { return ''; }
}

function analyze(p) {
  const core = (p.body || '').split(/(?:\n\s*)?[—－]{4,}|▼\/\/《云·终末地》|\n前往下载[：:]/)[0].trim();
  const [format,contentType,,meaning] = rules.find(r=>r[2].test(p.title)) || rules.find(r=>r[2].test(core.slice(0,180))) || defaultRule;
  const characters = ['明河','小刻','洁尔佩塔'].filter(c=> `${p.title}\n${core}`.includes(c));
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : '';
  const facts = core.replace(/https?:\/\/\S+/g,'').replace(/#[^#\n]+#/g,'').replace(/\s+/g,' ').trim();
  const topics = [...new Set([p.title,p.body || ''].flatMap(text=>[...text.matchAll(/#([^#\n]{1,30})#/g)].map(m=>`#${m[1].trim()}#`)))];
  const stage = stages.find(s=>p.date<=s.endDate);
  return {id:p.id || `endfield-${keyOf(p.url)}`, title:p.title, body:p.body || '', url:p.url,
    date:p.date,time,dateTime:`${p.date}${time?' '+time:''}`,compactDate:`11${p.date.slice(-2)}`, hour:time?Number(time.slice(0,2)):null,
    stage,channel:p.channel,mediaType:p.mediaType || 'text',metrics:p.metrics || {},characters,topics,format,contentType,
    altUrls:[], canonicalUrl:p.canonicalUrl, verifiedSample:!!p.verifiedSample,
    remark:`${p.channel} · ${format}${facts && facts!==p.title ? `｜${facts.slice(0,84)}${facts.length>84?'…':''}` : ''}`,
    analysis:`${fmtTitle(p.title)}：${meaning}`};
}

export function assembleEndfieldDataset(previous, {verifiedPosts=[],sources=[],now=new Date()}={}) {
  const prior = (previous?.gameId || previous?.meta?.gameId) === 'endfield' ? previous : null;
  const byURL = new Map();
  const aliases = new Map();
  for (const p of [...(prior?.posts || []), ...sources.flatMap(s=>s.posts)]) {
    if (/^https:\/\/www\.bilibili\.com\/video\/av\d+\/?$/.test(p.url) && /^https:\/\/www\.bilibili\.com\/video\/BV\w+\/?$/.test(p.canonicalUrl)) {
      aliases.set(keyOf(p.canonicalUrl),keyOf(p.url));
    }
  }
  const add = p => {
    if (!rangeOK(p)) return;
    const key = aliases.get(keyOf(p.url)) || keyOf(p.url); if (!key) return;
    const old = byURL.get(key);
    byURL.set(key,{...old,...p,url:old?.url || p.url,id:old?.id || p.id,time:p.time || old?.time || '',body:p.body || old?.body || '',metrics:{...old?.metrics,...p.metrics}});
  };
  (prior?.posts || []).forEach(add);
  verifiedPosts.forEach(p=>add({...p,verifiedSample:true}));
  sources.forEach(s=>s.posts.forEach(add));
  const posts = [...byURL.values()].map(analyze).sort((a,b)=>a.dateTime.localeCompare(b.dateTime)||a.url.localeCompare(b.url));
  // Explain each item's place in the campaign using observed posts, not assumed traffic or sales.
  const keyTitle = p=>fmtTitle(p.title).replace(/[\s「」《》【】]/g,'');
  for(const p of posts) {
    const parallel = posts.find(q=>q.channel!==p.channel && q.date===p.date && keyTitle(q)===keyTitle(p));
    const neighbor = p.characters.length && posts.find(q=>q.date>p.date && q.format!==p.format &&
      q.date<=p.date.slice(0,8)+String(Math.min(30,Number(p.date.slice(-2))+5)).padStart(2,'0') && q.characters.some(c=>p.characters.includes(c)));
    if(parallel) p.analysis+=` 当天${parallel.channel}也发布了同题内容，计为两个渠道的发布，而非两套素材。`;
    else if(neighbor) p.analysis+=` 随后 ${neighbor.date.slice(5)} 发布了${neighbor.format}《${fmtTitle(neighbor.title)}》，可对照同一角色的物料顺序。`;
  }
  const ts = new Date(now).toISOString();
  const auto = sources.filter(s=>s.status!=='unavailable');
  const feeds=sources.filter(s=>!s.metricsOnly);
  const coverage = !auto.length?'unavailable':feeds.length && feeds.every(s=>s.status==='complete')?'complete':'partial';
  const sourceStatus = sources.map(({name,url,status,detail,metricsOnly,posts:batch})=>({name,url,status,ok:status!=='unavailable',
    fetched:batch.length,detail:metricsOnly?detail:`${detail}；本轮收录 ${batch.length} 条`}));
  const verifiedCount = new Set(verifiedPosts.filter(rangeOK).map(p=>keyOf(p.url)).filter(Boolean)).size;
  if (verifiedCount) sourceStatus.push({name:'逐条核验的官方原帖',ok:true,status:'verified',fetched:verifiedCount,detail:`${verifiedCount} 条可查样本，非平台全量`});
  const types = ranked(posts.map(p=>p.contentType)), counts = Object.fromEntries(types);
  const videos = posts.filter(p=>p.mediaType==='video');
  const stageSummaries = stages.map(s=>{
    const list=posts.filter(p=>p.stage.id===s.id), top=ranked(list.map(p=>p.contentType)).slice(0,3);
    const days=ranked(list.map(p=>p.date)), formats=new Set(), highlights=[];
    for(const p of list) if(!formats.has(p.format) && ['战斗与机制','音乐发行','寻访与申领','版本服务','前瞻节目','干员叙事','版本影像','创作征集','联动合作','活动运营'].includes(p.format)) {
      formats.add(p.format); highlights.push(`${p.date.slice(5)} · ${fmtTitle(p.title)}（${p.channel}）`);
    }
    return {...s,postCount:list.length,totalViews:list.filter(p=>p.mediaType==='video').reduce((n,p)=>n+(p.metrics.views||0),0),topTypes:top.map(([k,n])=>`${k} ${n} 条`),
      summary:list.length?`本旬收录 ${list.length} 条渠道发布，分布在 ${days.length} 天；以${top.map(([t,n])=>`${t}（${n} 条）`).join('、')}为主。${days[0][0].slice(5)} 发布最集中，收录 ${days[0][1]} 条。`:'当前样本中没有本旬原帖。', highlights:highlights.slice(0,5)};
  });
  const people=ranked(posts.flatMap(p=>p.characters)).map(([name])=>name);
  const sopFormats=['战斗与机制','干员叙事','干员档案','音乐发行','寻访与申领','外观展示'];
  const characterSopMatrix={templateNote:'参照第一张表的角色物料配置，按原帖主内容归类。同一角色同一类仅链接一条代表原文；未命中不代表官方没有制作。',
    targets:people.map(name=>({name})),rows:sopFormats.map((label,i)=>({key:`material-${i}`,label,cells:Object.fromEntries(people.map(c=>{
      const p=posts.find(p=>p.characters.includes(c) && p.format===label);return [c,p?{hit:true,date:p.date.slice(5),title:p.title,url:p.url}:{hit:false}];}))}))};
  const lead=ranked(posts.map(p=>p.date))[0], charDetails=people.map(c=>{
    const ps=posts.filter(p=>p.characters.includes(c));return `${c}：${[...new Set(ps.map(p=>p.format).filter(f=>sopFormats.includes(f)))].join('、') || '其他相关内容'}`;
  });
  const event = posts.find(p=>p.date==='2026-11-25' && /版本现已开启|版本更新说明/.test(p.title));
  const before=posts.find(p=>p.date<event?.date && p.title.includes('版本PV')), after=posts.find(p=>p.date>event?.date && p.title.includes('OST'));
  const pillars=[{title:'角色物料如何配套',detail:charDetails.join('；') || '暂无明确提及干员的样本。'},
    {title:'版本节点前后发了什么',detail:event?`${before?`${before.date.slice(5)} 发布版本 PV；`:''}${event.date.slice(5)} 发布${fmtTitle(event.title)}${after?`；${after.date.slice(5)} 又发布了版本 OST。`:'。'}可在时间线逐条核对预热、更新与后续内容。`:'未在已收录标题中识别到明确的新版本开启节点。'},
    {title:'发布最密集的一天',detail:lead?`${lead[0]} 收录 ${lead[1]} 条。当天主要内容：${ranked(posts.filter(p=>p.date===lead[0]).map(p=>p.format)).slice(0,3).map(([t,n])=>`${t} ${n} 条`).join('、')}。`:'暂无发布数据。'},
    {title:'统计口径',detail:'一条代表一个渠道的原帖；跨平台同素材分别计数，不等于独立物料数。播放仅汇总有指标的视频，不用发布条数推算传播效果。'}];
  return {gameId:'endfield',meta:{gameId:'endfield', game:'《明日方舟：终末地》',startDate:WINDOW.start,endDate:WINDOW.end,
    fetchedAt:auto.length?ts:prior?.meta?.fetchedAt || null,lastAttemptAt:ts,coverage,sourceStatus,totalPosts:posts.length,videoCount:videos.length,
    totalVideoViews:videos.reduce((n,p)=>n+(p.metrics.views||0),0)},
    overview:{headline:`11 月已收录 ${posts.length} 条官方渠道发布${types.length?`，${types[0][0]}最多（${types[0][1]} 条）`:''}`,pillars,
      topTopics:ranked(posts.flatMap(p=>p.topics)).slice(0,10).map(([tag,count])=>({tag,count})),typeCounts:counts},stageSummaries,characterSopMatrix,posts};
}

export async function buildEndfieldDataset(previous,opts={}) {
  const sources=await Promise.all([fetchTapTap(opts),...['site','weibo','bili'].map(k=>fetchEndfieldFeed(k,opts)),
    fetchVerifiedVideos(opts.verifiedPosts,opts).then(s=>({...s,metricsOnly:true}))]);
  return assembleEndfieldDataset(previous,{...opts,sources});
}
