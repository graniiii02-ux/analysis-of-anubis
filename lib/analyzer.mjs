export const CONTENT_TYPES = [
  '角色相关',
  'PV&动画短片',
  '皮肤展示',
  '运营类',
  '音乐上架&EP',
  '线下&联动',
  'UGC激励',
  '美宣物料',
  '常规物料',
];

const CHARACTER_PATTERNS = [
  { name: '曳尔沐', re: /曳尔沐|电子人之梦|千年虫之谜|Here we are again|我们重归于好|10KB世界/i },
  { name: 'Exe', re: /\bExe\b|离线的算式|不逝于雨|追杀计数|Blue light|密钥特刊|Hello World/i },
  { name: '卡厄斯', re: /卡厄斯|无归路|沉雾礼遇/i },
  { name: '真红', re: /真红/i },
  { name: '绘莉', re: /绘莉/i },
  { name: '妮夏', re: /妮夏/i },
];

function formatNum(n) {
  const num = Number(n || 0);
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  if (num >= 1000) return num.toLocaleString('zh-CN');
  return String(num);
}

function detectCharacters(text) {
  const found = [];
  for (const c of CHARACTER_PATTERNS) {
    if (c.re.test(text)) found.push(c.name);
  }
  return found;
}

export function classifyPost(post) {
  const t = `${post.title || ''} ${post.body || ''}`;
  const title = post.title || '';

  // 1. 音乐上架&EP
  if (/EP[丨|\s]|上架音乐平台|音乐上架|Blue light|Here we are again/i.test(title) || /现已上架音乐平台/.test(t)) {
    return '音乐上架&EP';
  }
  // 2. PV&动画短片
  if (/角色PV|剧情短片|版本PV|动画短片|角色短片/i.test(title)) {
    return 'PV&动画短片';
  }
  // 3. 皮肤展示
  if (/时装|海特洛衣橱|皮肤展示|不逝于雨|千年虫之谜/i.test(title)) {
    return '皮肤展示';
  }
  // 4. UGC激励
  if (/创作激励|同人绘画|同人约稿|Hello World/i.test(title) || /同人绘画展示/.test(t)) {
    return 'UGC激励';
  }
  // 5. 线下&联动
  if (/联动|联名|盲盒|雷蛇|北通|快闪|大屏|周边/.test(title)) {
    return '线下&联动';
  }
  // 6. 角色相关
  if (/海特洛档案|角色档案介绍|实机战斗|闲趣时光|海特洛特别资讯|战斗机制/.test(title)) {
    return '角色相关';
  }
  // 7. 美宣物料
  if (/表情包|TGA|提名答谢|贺图|海特洛影像|倒计时/.test(title)) {
    return '美宣物料';
  }
  // 8. 运营类
  if (
    /限定棋盘|弧盘研募|研募计划|礼遇|返场|特惠礼包|活动日历|预下载|更新公告|维护公告|轨外之境|补偿公告|制作组通讯/.test(
      title
    )
  ) {
    return '运营类';
  }
  return '常规物料';
}

export function detectStage(dateStr) {
  if (dateStr <= '2026-11-11') {
    return {
      id: 'stage-1',
      name: '1.5版本上线 & 曳尔沐卡池期',
      range: '11/01 - 11/11',
      badge: '1.5 上半',
    };
  }
  if (dateStr <= '2026-11-19') {
    return {
      id: 'stage-2',
      name: '版本中段维稳 & TGA破圈期',
      range: '11/12 - 11/19',
      badge: '中段破圈',
    };
  }
  if (dateStr <= '2026-11-30') {
    return {
      id: 'stage-3',
      name: '1.5下半程 & Exe卡池爆发期',
      range: '11/20 - 11/30',
      badge: '1.5 下半',
    };
  }
  return {
    id: 'stage-4',
    name: '12月及后续版本动态期',
    range: '12/01 起',
    badge: '最新动态',
  };
}

function buildRemark(post, contentType, characters) {
  const parts = [];
  const title = post.title || '';
  const body = post.body || '';

  // Release time slot note (matching reference sheet habit: "10点发布", "13点发布")
  if (post.time && post.channel !== '官方网站公告') {
    parts.push(`${post.time}发布`);
  }

  // Asset format / sub-category
  if (/海特洛档案/.test(title)) parts.push('2D立绘平面档案');
  else if (/角色档案介绍/.test(title)) parts.push('3D模型/战斗机制动图');
  else if (/实机战斗/.test(title)) parts.push('实机战斗演示视频');
  else if (/闲趣时光/.test(title)) parts.push('Q版趣味图文');
  else if (/海特洛特别资讯/.test(title)) parts.push('新角色卫星/档案前瞻');
  else if (/海特洛衣橱/.test(title)) parts.push('时装衣橱截图&GIF展示');
  else if (/时装/.test(title)) parts.push('角色时装美宣KV');
  else if (/角色PV/.test(title)) parts.push('重点角色剧情PV');
  else if (/剧情短片/.test(title)) parts.push('版本特别剧情动画短片');
  else if (/EP[丨|\s]/.test(title)) parts.push('角色专属单曲MV');
  else if (/音乐平台/.test(title)) parts.push('全平台流媒体音源上架');
  else if (/限定棋盘/.test(title)) parts.push(characters.length ? `限定角色卡池(${characters[0]})` : '限定角色卡池');
  else if (/弧盘研募/.test(title)) parts.push('限定武器/弧盘池');
  else if (/礼遇/.test(title)) parts.push('累计掷骰装扮/时装礼遇');
  else if (/返场/.test(title)) parts.push(characters.length ? `人气S级角色复刻(${characters[0]})` : '人气角色复刻');
  else if (/特惠礼包/.test(title)) parts.push('版本商业化直购礼包');
  else if (/活动日历/.test(title)) parts.push('版本全周期活动排期长图');
  else if (/预下载/.test(title)) parts.push('版本更新前资源预载');
  else if (/停服维护/.test(title)) parts.push('版本/卡池切换停服维护');
  else if (/不停服更新/.test(title)) parts.push('热更新/线上修复');
  else if (/轨外之境/.test(title)) parts.push('周期挑战活动路线');
  else if (/TGA/.test(title)) parts.push('TGA 2026「年度最佳移动游戏」提名');
  else if (/表情包/.test(title)) parts.push('社交传播二创表情包');
  else if (/雷蛇/.test(title)) parts.push('外设硬件联名礼盒');
  else if (/北通/.test(title)) parts.push('手柄硬件联名第二弹');
  else if (/盲盒/.test(title)) parts.push('官方实体周边盲盒');
  else if (/创作激励/.test(title)) parts.push('B站官方二创激励征集');
  else if (/同人绘画|Hello World/.test(title + body)) parts.push('官方精选同人二创合集');

  if (post.hasLottery) parts.push('含互动抽奖');
  if (post.metrics?.views > 0) {
    parts.push(`播放/阅读 ${formatNum(post.metrics.views)}`);
  }
  if (post.metrics?.comments > 0) {
    parts.push(`评论 ${formatNum(post.metrics.comments)}`);
  }
  if (post.metrics?.duration) {
    parts.push(`时长 ${post.metrics.duration}`);
  }
  if (!parts.length && post.picCount > 0) {
    parts.push(`${post.picCount}张图文`);
  }

  return parts.join(' · ');
}

function buildAnalysis(post, contentType, characters) {
  const title = post.title || '';
  const body = post.body || '';
  const charLabel = characters.length ? `「${characters.join(' / ')}」` : '版本核心角色';
  const views = post.metrics?.views || 0;

  if (/角色PV/.test(title)) {
    return `【角色声量主引擎】安排在卡池开启前 1 天 11:00 黄金窗口发布，通过叙事张力拉高${charLabel}情感共鸣；${
      views ? `当前B站播放量达 ${formatNum(views)}，` : ''
    }是单卡池周期内播放与讨论峰值最高的转化抓手，与次日卡池开放无缝衔接。`;
  }
  if (/剧情短片/.test(title)) {
    return `【版本情绪破圈点】在 1.5 版本上线次日推出独立动画短片${
      views ? `（播放 ${formatNum(views)}、评论 ${formatNum(post.metrics?.comments || 0)}）` : ''
    }，强化“都市超自然×数字空间”叙事记忆点，并搭配互动抽奖放大首周自然裂变。`;
  }
  if (/EP[丨|\s]/.test(title)) {
    return `【音乐深度结合策略延续】延续公测期“重点五星角色标配专属单曲”策略，在卡池开启当日 11:00 发布${charLabel}角色 EP${
      views ? `（播放 ${formatNum(views)}）` : ''
    }，用听觉记忆巩固角色人设并承接抽卡热度。`;
  }
  if (/音乐平台/.test(title)) {
    return `【长尾音频扩散】卡池上线约 6 天后将${charLabel}角色单曲同步上架各大音乐流媒体，延长角色话题半衰期并触达站外泛二次元听众。`;
  }
  if (/海特洛档案/.test(title)) {
    return `【卡池预热起点】沿用参考表“浔”卡池跑通的 2D 立绘平面模板，在卡池前 6 天率先释出${charLabel}视觉主形象，作为 10 类重点角色物料 SOP 的第一枪。`;
  }
  if (/实机战斗/.test(title)) {
    return `【强度与手感定心丸】在卡池开启前 4 天释放${charLabel}实机战斗演示${
      views ? `（播放 ${formatNum(views)}）` : ''
    }，精准承接强度党与动作手感关注度，为后续卡池与武器池付费做决策铺垫。`;
  }
  if (/角色档案介绍/.test(title)) {
    return `【机制细节收口】与角色 PV 同日 12:00 接力发布，以多张动图拆解${charLabel}技能循环与战斗机制，承接 PV 带来的瞬时搜索流量，完成“情绪种草→机制理解”闭环。`;
  }
  if (/闲趣时光/.test(title)) {
    return `【人设反差软化】固定在 14:00 午后时段发布 Q 版轻松日常素材，平衡高密度商业化公告带来的信息疲劳，强化${charLabel}生活化反差萌与社群二创素材供给。`;
  }
  if (/海特洛特别资讯/.test(title)) {
    return `【版本中段卫星蓄水】在上下半卡池交替空窗期提前放出${charLabel}世界观/角色资讯，用“新卫星”维持核心玩家讨论度与长期留存预期。`;
  }
  if (/海特洛衣橱/.test(title)) {
    return `【皮肤转化临门一脚】通过局内多角度截图与动态展示呈现${charLabel}时装细节，与此前发布的皮肤美宣 KV 形成“概念种草→实机验货”的双段商业化转化。`;
  }
  if (/时装/.test(title)) {
    return `【角色皮肤商业化前置】紧跟角色档案释出${charLabel}主题时装美宣 KV，延续公测后新增的“角色+皮肤打包宣发”打法，提前锁定外观党预算。`;
  }
  if (/限定棋盘/.test(title)) {
    return `【核心流水节点】在维护前 2 天集中官宣${charLabel}限定卡池规则与时间，与弧盘池、礼遇池同日连发，形成清晰的高效宣发告知矩阵。`;
  }
  if (/弧盘研募/.test(title)) {
    return `【专武配套变现】与角色限定棋盘同日 14:00 联动官宣限定 S 级弧盘概率提升，引导中高付费用户规划“角色+专武”整体抽卡预算。`;
  }
  if (/礼遇/.test(title)) {
    return `【累抽阶梯刺激】采用 50/120/200 抽阶梯赠送涂装与时装的“礼遇”机制，显著提升玩家补抽动力，兼顾商业化深度与“抽满有保底外观”的获得感。`;
  }
  if (/返场/.test(title)) {
    return `【双卡池流水互补】同步开启人气 S 级角色${charLabel}复刻与专武返场，覆盖错过早期版本的新/回流玩家，提升单周期卡池总流水天花板。`;
  }
  if (/特惠礼包/.test(title)) {
    return `【付费性价比锚点】在卡池官宣前夕放出版本特惠直购礼包，配合新角色与时装上线降低中轻度玩家首充门槛。`;
  }
  if (/活动日历/.test(title)) {
    return `【版本节奏总览】一图流汇总 1.5 版本全周期福利与活动节点，降低玩家理解成本，强化版本内容充实感。`;
  }
  if (/预下载/.test(title)) {
    return `【开服留存保障】提前 48 小时开放 PC 端资源预载，削峰填谷降低更新日下载流失，确保版本首日活跃顺利冲高。`;
  }
  if (/更新公告|维护公告/.test(title)) {
    return `【版本切换节点公告】明确停服维护窗口、玩法临时关闭说明与更新内容清单，属于标准运营保障动作，评论区也是收集玩家版本舆情的核心入口。`;
  }
  if (/轨外之境/.test(title)) {
    return `【双周常驻玩法轮换】每两周轮换一期特色主题路线（霜寒环线→云集环线），提供稳定中段活跃目标与资源产出，防止版本中后期长草。`;
  }
  if (/TGA/.test(title)) {
    return `【高含金量破圈背书】借势 TGA 2026「年度最佳移动游戏」提名发布官方答谢，是 11 月最具行业影响力的公关节点，既提振存量玩家自豪感，又为海外/泛游戏圈带来强信任背书。`;
  }
  if (/雷蛇|北通|盲盒|联动|联名/.test(title)) {
    return `【跨界硬件/实体周边破圈】精准切入电竞外设（雷蛇/北通）与潮玩盲盒消费场景，借助合作品牌渠道实现圈外曝光，同时验证《异环》IP 的实体衍生变现能力。`;
  }
  if (/表情包/.test(title)) {
    return `【低成本高频社交渗透】版本中段连续推出第六、七期「你好，海特洛」表情包，借微信/QQ/社区聊天场景实现玩家自发高频传播。`;
  }
  if (/创作激励/.test(title)) {
    return `【UGC 生态冷启动】卡池开服当日同步上线 B 站版本创作激励计划，用现金与流量扶持撬动攻略、剧情解析、MAD 与手书二创，放大版本首月长尾声量。`;
  }
  if (/同人绘画|Hello World/.test(title + body)) {
    return `【卡池长尾二创收口】在${charLabel}卡池开启后第 2 天由官方精选发布授权同人合集，延续参考表“五星角色配套同人约稿合集”SOP，用优质二创反哺社区讨论热度。`;
  }

  return `【${contentType}常规宣发】配合 1.5 版本「致电，空想迷数」节奏发布，承担信息触达与社区活跃维稳作用。`;
}

function buildCharacterSopMatrix(analyzedPosts) {
  // Reference sheet Row 4 template: 五星重点角色物料配置（以浔为例）10项 + 皮肤配置
  const sopItems = [
    { key: 'archive2d', label: '海特洛档案（2D立绘平面）', test: (p) => /海特洛档案/.test(p.title) },
    { key: 'skinKv', label: '角色时装KV（皮肤美宣图）', test: (p) => /时装/.test(p.title) && !/衣橱|展示/.test(p.title) },
    { key: 'combat', label: '角色实机战斗视频', test: (p) => /实机战斗/.test(p.title) },
    { key: 'wardrobe', label: '海特洛衣橱（时装展示&GIF）', test: (p) => /海特洛衣橱|时装展示/.test(p.title) },
    { key: 'pv', label: '角色PV', test: (p) => /角色PV/.test(p.title) },
    { key: 'archive3d', label: '角色档案介绍（3D模型/机制）', test: (p) => /角色档案介绍/.test(p.title) },
    { key: 'chibi', label: '闲趣时光（Q版趣味）', test: (p) => /闲趣时光/.test(p.title) },
    { key: 'ep', label: '角色EP（专属单曲MV）', test: (p) => /EP[丨|\s]/.test(p.title) },
    { key: 'music', label: 'EP音乐平台上架', test: (p) => /音乐平台/.test(p.title) },
    { key: 'ugc', label: '同人绘画/约稿合集', test: (p) => /同人绘画|同人约稿|Hello World/.test(p.title + p.body) },
  ];

  const targets = [
    { name: '曳尔沐', period: '1.5上半（11/05开池）', note: '海特洛档案发布于10/30（11月前）' },
    { name: 'Exe', period: '1.5下半（11/26开池）', note: '11月内完整走完预热至上线全流程' },
  ];

  return {
    templateNote: '对标飞书参考表第 4 行「五星重点角色物料配置（以浔为例）」与「皮肤物料配置」SOP',
    rows: sopItems.map((item) => {
      const cells = {};
      for (const target of targets) {
        const matched = analyzedPosts.find(
          (p) => p.characters.includes(target.name) && item.test(p)
        );
        cells[target.name] = matched
          ? { hit: true, date: matched.date.slice(5), title: matched.title, url: matched.url }
          : { hit: false };
      }
      return { key: item.key, label: item.label, cells };
    }),
    targets,
  };
}

function buildStageSummaries(analyzedPosts) {
  const stageMap = new Map();
  for (const p of analyzedPosts) {
    if (!stageMap.has(p.stage.id)) {
      stageMap.set(p.stage.id, {
        ...p.stage,
        posts: [],
        typeCounts: {},
      });
    }
    const bucket = stageMap.get(p.stage.id);
    bucket.posts.push(p);
    bucket.typeCounts[p.contentType] = (bucket.typeCounts[p.contentType] || 0) + 1;
  }

  const presetInsights = {
    'stage-1': {
      summary:
        '以 1.5 版本「致电，空想迷数」上线与新 S 级限定角色「曳尔沐」卡池为核心，同步复刻「真红」。前半程（11/02–11/04）高频释放卡池四连公告、预下载、角色PV、档案与时装衣橱；上线当日及次日（11/05–11/06）以角色EP、B站创作激励、特别剧情短片《X+Y=10KB世界》（189万播放）和雷蛇联动引爆声量。',
      highlights: [
        '卡池开服前 1 天（11/04）单日密集投放 6+ 条核心物料，形成强提醒脉冲',
        '视频爆款突出：曳尔沐角色PV（223万+播放）与特别剧情短片（189万+播放）构成双峰',
        '商业化组合拳：限定棋盘「电子人之梦」+ 拨号礼遇 + 千年虫之谜时装 + 真红复刻同步拉收',
      ],
    },
    'stage-2': {
      summary:
        '进入版本中段长线维稳期，发布频率明显放缓（日均 1 条左右），重心转向三件事：① 表情包第六/七期与「轨外之境·霜寒环线」维持日常活跃；② 放出「妮夏」「绘莉」两期《海特洛特别资讯》做未来角色卫星蓄水；③ 11/18 借「TGA 2026 年度最佳移动游戏提名」官宣答谢，完成月度最高规格破圈公关。',
      highlights: [
        '11/18 TGA 2026 提名答谢成为版本中段最大口碑与行业背书事件',
        '「北通联动第二弹现货发售」承接外设硬件跨界热度',
        '利用空窗期释放新角色卫星（妮夏、绘莉），保持核心玩家期待感',
      ],
    },
    'stage-3': {
      summary:
        '11/20 起提前 6 天启动 1.5 下半限定角色「Exe」全套预热，完整复刻参考表“浔”的五星角色 10 类物料 SOP（2D立绘→皮肤KV→实机战斗→特惠礼包→衣橱展示→卡池四连→角色PV→3D机制档案→闲趣时光→角色EP→同人绘画展示），并搭配人气角色「卡厄斯」返场与「云集环线」活动，商业化与内容节奏高度工业化。',
      highlights: [
        '工业化 SOP 精准复刻：Exe 预热周期（11/20–11/28）覆盖立绘/皮肤/实机/PV/机制/Q版/EP/同人 8+ 环节',
        '发稿时间高度纪律化：PV/EP 固定 11:00，机制/公告固定 12:00，闲趣时光固定 14:00',
        '「离线的算式」读数礼遇继续采用 50/120/200 抽阶梯送涂装与时装「蓝雪」',
      ],
    },
  };

  return [...stageMap.values()].map((s) => {
    const preset = presetInsights[s.id];
    const topTypes = Object.entries(s.typeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `${k}(${v})`);
    const totalViews = s.posts
      .filter((p) => p.mediaType === 'video')
      .reduce((acc, p) => acc + (p.metrics?.views || 0), 0);

    return {
      id: s.id,
      name: s.name,
      range: s.range,
      badge: s.badge,
      postCount: s.posts.length,
      totalViews,
      topTypes,
      summary:
        preset?.summary ||
        `本阶段共监测到 ${s.posts.length} 条官方社媒动态，核心内容集中在 ${topTypes.join('、')}，延续《异环》“角色核心+音乐结合+皮肤商业化”的宣发打法。`,
      highlights: preset?.highlights || [
        `阶段主力类型：${topTypes.join(' / ')}`,
        `最新动态日期：${s.posts[s.posts.length - 1]?.date || '-'}`,
      ],
    };
  });
}

export function analyzeDataset(rawDataset) {
  const posts = (rawDataset.posts || []).map((post) => {
    const contentType = classifyPost(post);
    const stage = detectStage(post.date);
    const characters = detectCharacters(`${post.title} ${post.body}`);
    const remark = buildRemark(post, contentType, characters);
    const analysis = buildAnalysis(post, contentType, characters);

    return {
      id: post.sourceId,
      date: post.date,
      time: post.time,
      dateTime: post.dateTime,
      compactDate: post.compactDate,
      hour: post.hour,
      stage,
      contentType,
      title: post.title,
      body: post.body,
      remark,
      analysis,
      url: post.url,
      altUrls: post.altUrls || [],
      channel: post.channel,
      mediaType: post.mediaType,
      topics: post.topics || [],
      characters,
      metrics: post.metrics || {},
      hasLottery: Boolean(post.hasLottery),
    };
  });

  // Aggregate official hashtags
  const topicCounts = new Map();
  for (const p of posts) {
    for (const tag of p.topics) {
      topicCounts.set(tag, (topicCounts.get(tag) || 0) + 1);
    }
  }
  const topTopics = [...topicCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }));

  // Type distribution
  const typeCounts = {};
  for (const t of CONTENT_TYPES) typeCounts[t] = 0;
  for (const p of posts) {
    typeCounts[p.contentType] = (typeCounts[p.contentType] || 0) + 1;
  }

  const totalVideoViews = posts
    .filter((p) => p.mediaType === 'video')
    .reduce((acc, p) => acc + (p.metrics?.views || 0), 0);

  const stageSummaries = buildStageSummaries(posts);
  const characterSopMatrix = buildCharacterSopMatrix(posts);

  return {
    meta: {
      game: '《异环》',
      versionFocus: '1.5版本「致电，空想迷数」',
      startDate: rawDataset.startDate || '2026-11-01',
      fetchedAt: rawDataset.fetchedAt,
      totalPosts: posts.length,
      rawCount: rawDataset.rawCount || posts.length,
      videoCount: posts.filter((p) => p.mediaType === 'video').length,
      totalVideoViews,
      sourceStatus: rawDataset.sourceStatus || [],
    },
    overview: {
      headline: '以 1.5 版本双限定卡池（曳尔沐 / Exe）为双核脉冲，叠加 TGA 2026 提名破圈与硬件跨界联动',
      pillars: [
        {
          title: '角色核心 SOP 高度标准化',
          detail:
            '全面延续飞书参考表“浔”卡池跑通的 10 类五星角色物料体系（2D立绘→皮肤KV→实机→衣橱→PV→3D机制→Q版闲趣→EP→同人合集），预热周期稳定在卡池前 6 天启动。',
        },
        {
          title: '音乐与高规格短片拉升峰值',
          detail:
            '重点角色标配专属 EP（《Here we are again》《Blue light》）并同步上架音乐平台，辅以特别剧情短片《X+Y=10KB世界》（189万播放），视频内容贡献主要破圈播放量。',
        },
        {
          title: '皮肤与复刻双轨商业化',
          detail:
            '延续“角色+时装美宣KV+海特洛衣橱+累抽礼遇（50/120/200抽）”打包模式，并在上下半卡池分别配套「真红」「卡厄斯」复刻，放大单版本流水弹性。',
        },
        {
          title: '发稿时点纪律清晰',
          detail:
            '重磅视频（PV/EP/实机/短片）锁定 11:00，机制与维护公告锁定 12:00，闲趣时光与卡池/活动公告集中在 14:00–16:00，形成稳定玩家触达预期。',
        },
      ],
      topTopics,
      typeCounts,
    },
    stageSummaries,
    characterSopMatrix,
    posts,
  };
}
