const TYPE_STYLE = {
  '角色相关': { bg: '#e6f2f4', fg: '#0f5c6e', dot: '#0f5c6e' },
  'PV&动画短片': { bg: '#fceded', fg: '#b83e1f', dot: '#d9532f' },
  '皮肤展示': { bg: '#f8edf5', fg: '#8e2d6e', dot: '#b13c8a' },
  '运营类': { bg: '#eef2f7', fg: '#334e68', dot: '#486581' },
  '音乐上架&EP': { bg: '#eeeafc', fg: '#53389e', dot: '#6941c6' },
  '线下&联动': { bg: '#fef3e6', fg: '#9a520c', dot: '#d97706' },
  'UGC激励': { bg: '#e7f5ee', fg: '#1f7a4d', dot: '#16a34a' },
  '美宣物料': { bg: '#fdf2e9', fg: '#9c4221', dot: '#dd6b20' },
  '常规物料': { bg: '#f1ede6', fg: '#57534e', dot: '#78716c' },
};

const STAGE_COLORS = {
  'stage-1': '#0f5c6e',
  'stage-2': '#d97706',
  'stage-3': '#c8522d',
  'stage-4': '#1f7a4d',
};

const state = {
  dataset: null,
  startDate: '2026-11-01',
  endDate: '',
  quickRange: 'all',
  selectedTypes: new Set(),
  character: '',
  query: '',
  sort: 'asc',
  viewMode: 'grouped',
};

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNum(n) {
  const num = Number(n || 0);
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  return num.toLocaleString('zh-CN');
}

function formatBeijingIso(iso) {
  if (!iso) return '--';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms + 8 * 3600 * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

function showToast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('toastContainer').appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 200ms ease';
    setTimeout(() => el.remove(), 220);
  }, 3600);
}

function getFilteredPosts() {
  const posts = state.dataset?.posts || [];
  const q = state.query.trim().toLowerCase();
  const filtered = posts.filter((p) => {
    if (state.startDate && p.date < state.startDate) return false;
    if (state.endDate && p.date > state.endDate) return false;
    if (state.selectedTypes.size > 0 && !state.selectedTypes.has(p.contentType)) return false;
    if (state.character && !(p.characters || []).includes(state.character)) return false;
    if (q) {
      const hay = `${p.title} ${p.remark} ${p.analysis} ${p.body} ${(p.topics || []).join(' ')} ${p.contentType} ${p.stage?.name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sort === 'desc') {
    filtered.sort((a, b) => (b.dateTime > a.dateTime ? 1 : -1));
  } else if (state.sort === 'views') {
    filtered.sort((a, b) => (b.metrics?.views || 0) - (a.metrics?.views || 0));
  } else {
    filtered.sort((a, b) => (a.dateTime > b.dateTime ? 1 : -1));
  }
  return filtered;
}

function renderTypePill(type) {
  const st = TYPE_STYLE[type] || TYPE_STYLE['常规物料'];
  return `<span class="type-pill" style="background:${st.bg};color:${st.fg}"><span class="type-dot" style="background:${st.dot}"></span>${esc(type)}</span>`;
}

function renderTopMeta() {
  const meta = state.dataset?.meta;
  if (!meta) return;
  $('lastUpdatedText').textContent = `上次更新：${formatBeijingIso(meta.fetchedAt)}`;
  const badgesHtml = (meta.sourceStatus || [])
    .map((s) => `<span class="source-badge ${s.ok ? 'ok' : ''}" title="${esc(s.detail)}">${esc(s.name.split(' ')[0])} · ${s.ok ? s.detail : '异常'}</span>`)
    .join('');
  $('sourceBadges').innerHTML = badgesHtml;
}

function renderKpis(filtered) {
  const posts = state.dataset?.posts || [];
  const meta = state.dataset?.meta || {};
  $('kpiTotal').textContent = String(posts.length);
  $('kpiTotalFoot').textContent = `当前筛选显示 ${filtered.length} 条（占 ${posts.length ? Math.round((filtered.length / posts.length) * 100) : 0}%）`;

  const videoViews = filtered.reduce((acc, p) => acc + (p.mediaType === 'video' ? p.metrics?.views || 0 : 0), 0);
  const videoCount = filtered.filter((p) => p.mediaType === 'video').length;
  $('kpiViews').textContent = formatNum(videoViews || meta.totalVideoViews || 0);
  $('kpiViewsFoot').textContent = `当前筛选含 ${videoCount} 支官方视频（PV/EP/实机/短片）`;

  const counts = {};
  for (const p of filtered) counts[p.contentType] = (counts[p.contentType] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  if (top) {
    $('kpiTopType').textContent = top[0];
    $('kpiTopTypeFoot').textContent = `共 ${top[1]} 条，占当前筛选 ${Math.round((top[1] / Math.max(1, filtered.length)) * 100)}%`;
  } else {
    $('kpiTopType').textContent = '--';
    $('kpiTopTypeFoot').textContent = '暂无匹配数据';
  }

  const firstDate = filtered[0]?.date || posts[0]?.date || '2026-11-01';
  const lastDate = filtered[filtered.length - 1]?.date || posts[posts.length - 1]?.date || '';
  const minD = firstDate <= lastDate ? firstDate : lastDate;
  const maxD = firstDate <= lastDate ? lastDate : firstDate;
  $('kpiDateSpan').textContent = minD && maxD ? `${minD.slice(5)} ~ ${maxD.slice(5)}` : '2026-11-01 起';
}

function renderOverview() {
  const ov = state.dataset?.overview;
  if (!ov) return;
  $('strategyHeadline').textContent = ov.headline;
  $('pillarsGrid').innerHTML = (ov.pillars || [])
    .map(
      (p) => `
      <div class="pillar-card">
        <h4>${esc(p.title)}</h4>
        <p>${esc(p.detail)}</p>
      </div>`
    )
    .join('');

  $('topicsList').innerHTML = (ov.topTopics || [])
    .map(
      (t) =>
        `<button type="button" class="topic-chip" data-topic="${esc(t.tag)}">${esc(t.tag)} <span class="chip-count">${t.count}</span></button>`
    )
    .join('');

  $('topicsList').querySelectorAll('.topic-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.topic;
      state.query = state.query === tag ? '' : tag;
      $('searchInput').value = state.query;
      renderAllDynamic();
    });
  });
}

function renderCharts(filtered) {
  // 1. Daily bar chart (SVG)
  const posts = state.dataset?.posts || [];
  const dayMap = new Map();
  for (const p of posts) {
    if (!dayMap.has(p.date)) {
      dayMap.set(p.date, { date: p.date, count: 0, stageId: p.stage?.id || 'stage-1', titles: [] });
    }
    const d = dayMap.get(p.date);
    d.count++;
    d.titles.push(p.title);
  }
  const days = [...dayMap.values()].sort((a, b) => (a.date > b.date ? 1 : -1));
  const maxCount = Math.max(1, ...days.map((d) => d.count));
  const W = 680;
  const H = 190;
  const padL = 28;
  const padR = 12;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const step = plotW / Math.max(1, days.length);
  const barW = Math.min(26, Math.max(8, step * 0.62));

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="每日官方社媒发布数量柱状图">`;
  // Grid lines
  for (let g = 0; g <= 3; g++) {
    const val = Math.round((maxCount / 3) * g);
    const y = padT + plotH - (val / maxCount) * plotH;
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e5dfd5" stroke-dasharray="3,3" />`;
    svg += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#78716c">${val}</text>`;
  }

  days.forEach((d, idx) => {
    const x = padL + idx * step + (step - barW) / 2;
    const bh = (d.count / maxCount) * plotH;
    const y = padT + plotH - bh;
    const color = STAGE_COLORS[d.stageId] || '#0f5c6e';
    const isSelected = state.startDate === d.date && state.endDate === d.date;
    const opacity = isSelected ? 1 : 0.86;
    const tip = `${d.date}（${d.count}条）&#10;${d.titles.slice(0, 4).join(' / ')}`;
    svg += `<g class="day-bar" data-date="${d.date}" style="cursor:pointer">
      <title>${esc(tip)}</title>
      <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(3, bh)}" rx="3" fill="${color}" opacity="${opacity}" />
      <text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" font-size="10" font-weight="600" fill="#1c1917">${d.count}</text>
      <text x="${x + barW / 2}" y="${H - 12}" text-anchor="middle" font-size="10" fill="#57534e">${d.date.slice(5)}</text>
    </g>`;
  });
  svg += `</svg>`;
  $('dailyChart').innerHTML = svg;

  $('dailyChart').querySelectorAll('.day-bar').forEach((g) => {
    g.addEventListener('click', () => {
      const dt = g.dataset.date;
      if (state.startDate === dt && state.endDate === dt) {
        setQuickRange('all');
      } else {
        state.startDate = dt;
        state.endDate = dt;
        state.quickRange = 'custom';
        $('startDate').value = dt;
        $('endDate').value = dt;
        updateQuickRangeChips();
        renderAllDynamic();
      }
    });
  });

  // 2. Type distribution bars
  const counts = {};
  for (const p of filtered) counts[p.contentType] = (counts[p.contentType] || 0) + 1;
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const maxType = Math.max(1, ...entries.map((e) => e[1]));

  $('typeDistribution').innerHTML = entries
    .map(([type, count]) => {
      const st = TYPE_STYLE[type] || TYPE_STYLE['常规物料'];
      const pct = Math.round((count / maxType) * 100);
      return `
      <div class="type-bar-row" data-type="${esc(type)}">
        <span class="type-bar-label">${esc(type)}</span>
        <div class="type-bar-track">
          <div class="type-bar-fill" style="width:${pct}%;background:${st.dot}"></div>
        </div>
        <span class="type-bar-val">${count} 条</span>
      </div>`;
    })
    .join('') || '<div class="sop-miss">当前筛选无数据</div>';

  $('typeDistribution').querySelectorAll('.type-bar-row').forEach((row) => {
    row.addEventListener('click', () => {
      const t = row.dataset.type;
      if (state.selectedTypes.has(t)) state.selectedTypes.delete(t);
      else state.selectedTypes.add(t);
      renderTypeChips();
      renderAllDynamic();
    });
  });
}

function renderSopMatrix() {
  const sop = state.dataset?.characterSopMatrix;
  if (!sop) return;
  $('sopNote').textContent = sop.templateNote;
  const targets = sop.targets || [];
  let html = `<thead><tr><th>五星角色物料 SOP 项</th>`;
  for (const t of targets) {
    html += `<th>${esc(t.name)} <span style="font-weight:400;color:#78716c">(${esc(t.period)})</span></th>`;
  }
  html += `</tr></thead><tbody>`;
  for (const row of sop.rows || []) {
    html += `<tr><td style="font-weight:600">${esc(row.label)}</td>`;
    for (const t of targets) {
      const cell = row.cells[t.name];
      if (cell?.hit) {
        html += `<td><a class="sop-hit" href="${esc(cell.url)}" target="_blank" rel="noopener noreferrer">✓ ${esc(cell.date)} · ${esc(cell.title.slice(0, 22))}</a></td>`;
      } else {
        html += `<td><span class="sop-miss">— 11月内未命中${t.name === '曳尔沐' && row.key === 'archive2d' ? '（10/30已发）' : ''}</span></td>`;
      }
    }
    html += `</tr>`;
  }
  html += `</tbody>`;
  $('sopTable').innerHTML = html;
}

function renderTypeChips() {
  const typeCounts = state.dataset?.overview?.typeCounts || {};
  const types = Object.keys(typeCounts).filter((k) => typeCounts[k] > 0);
  const allActive = state.selectedTypes.size === 0;
  let html = `<button type="button" class="chip ${allActive ? 'active' : ''}" data-type="__ALL__">全部类型 <span class="chip-count">${state.dataset?.posts?.length || 0}</span></button>`;
  for (const t of types) {
    const active = state.selectedTypes.has(t);
    const dotColor = active ? '#ffffff' : (TYPE_STYLE[t]?.dot || '#78716c');
    html += `<button type="button" class="chip ${active ? 'active' : ''}" data-type="${esc(t)}"><span class="type-dot" style="background:${dotColor}"></span>${esc(t)} <span class="chip-count">${typeCounts[t]}</span></button>`;
  }
  $('typeChips').innerHTML = html;

  $('typeChips').querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.type;
      if (t === '__ALL__') {
        state.selectedTypes.clear();
      } else if (state.selectedTypes.has(t)) {
        state.selectedTypes.delete(t);
      } else {
        state.selectedTypes.add(t);
      }
      renderTypeChips();
      renderAllDynamic();
    });
  });
}

function renderPostRow(p) {
  const tagsHtml = (p.topics || [])
    .slice(0, 3)
    .map((t) => `<span class="mini-tag">${esc(t)}</span>`)
    .join('');
  return `
    <tr data-post-id="${esc(p.id)}">
      <td class="col-time">
        <div class="time-date">${esc(p.date)}</div>
        <div class="time-clock">${esc(p.time)}</div>
        ${state.viewMode === 'flat' ? `<span class="time-stage-tag">${esc(p.stage?.badge || '')}</span>` : ''}
      </td>
      <td class="col-type">${renderTypePill(p.contentType)}</td>
      <td class="col-content">
        <div class="post-title">${esc(p.title)}</div>
        <div class="post-remark">${esc(p.remark || '—')}</div>
        ${tagsHtml ? `<div class="post-tags">${tagsHtml}</div>` : ''}
      </td>
      <td class="col-analysis">
        <div class="post-analysis">${esc(p.analysis)}</div>
      </td>
      <td class="col-link">
        <a class="link-btn" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">查看原文 ↗</a>
        <div class="channel-label">${esc(p.channel)}</div>
      </td>
    </tr>`;
}

function renderContent(filtered) {
  const total = state.dataset?.posts?.length || 0;
  $('filterResultCount').textContent = `显示 ${filtered.length} / ${total} 条`;

  const container = $('contentArea');
  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>没有符合当前筛选条件的社媒记录</h3>
        <p>可放宽时间段、清空关键词或点击右上角「实时更新」同步官方最新动态。</p>
      </div>`;
    return;
  }

  const tableHead = `
    <thead>
      <tr>
        <th class="col-time">发布时间</th>
        <th class="col-type">内容类型</th>
        <th class="col-content">发布内容 &amp; 备注</th>
        <th class="col-analysis">对应宣发分析</th>
        <th class="col-link">原文链接</th>
      </tr>
    </thead>`;

  if (state.viewMode === 'flat') {
    container.innerHTML = `
      <article class="stage-block">
        <div class="table-wrap">
          <table class="data-table">
            ${tableHead}
            <tbody>${filtered.map(renderPostRow).join('')}</tbody>
          </table>
        </div>
      </article>`;
  } else {
    // Group by stage, preserving stageSummaries info
    const summaryMap = new Map((state.dataset?.stageSummaries || []).map((s) => [s.id, s]));
    const groups = new Map();
    for (const p of filtered) {
      const sid = p.stage?.id || 'other';
      if (!groups.has(sid)) groups.set(sid, []);
      groups.get(sid).push(p);
    }
    const stageOrder = state.sort === 'desc' ? [...groups.keys()].reverse() : [...groups.keys()];

    container.innerHTML = stageOrder
      .map((sid) => {
        const list = groups.get(sid);
        const sum = summaryMap.get(sid) || list[0].stage;
        const hlHtml = (sum.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('');
        return `
        <article class="stage-block">
          <div class="stage-header">
            <div class="stage-title-row">
              <div class="stage-title-left">
                <span class="stage-badge">${esc(sum.badge || '阶段')}</span>
                <h2>${esc(sum.name)}</h2>
                <span class="stage-range">${esc(sum.range || '')}</span>
              </div>
              <div class="stage-stats">本阶段筛选命中 <strong>${list.length}</strong> 条${sum.totalViews ? ` · 累计视频播放 ${formatNum(sum.totalViews)}` : ''}</div>
            </div>
            ${sum.summary ? `<p class="stage-summary-text">${esc(sum.summary)}</p>` : ''}
            ${hlHtml ? `<ul class="stage-highlights">${hlHtml}</ul>` : ''}
          </div>
          <div class="table-wrap">
            <table class="data-table">
              ${tableHead}
              <tbody>${list.map(renderPostRow).join('')}</tbody>
            </table>
          </div>
        </article>`;
      })
      .join('');
  }

  container.querySelectorAll('tr[data-post-id]').forEach((tr) => {
    tr.addEventListener('click', () => {
      const id = tr.dataset.postId;
      const post = (state.dataset?.posts || []).find((x) => x.id === id);
      if (post) openDrawer(post);
    });
  });
}

function openDrawer(post) {
  $('drawerMeta').innerHTML = `
    ${renderTypePill(post.contentType)}
    <span class="time-stage-tag">${esc(post.stage?.name || '')}</span>
    <span style="font-size:12px;color:#78716c;font-variant-numeric:tabular-nums">${esc(post.dateTime)}</span>`;

  const metricsParts = [];
  if (post.metrics?.views) metricsParts.push(`播放/阅读：${formatNum(post.metrics.views)}`);
  if (post.metrics?.comments) metricsParts.push(`评论：${formatNum(post.metrics.comments)}`);
  if (post.metrics?.likes) metricsParts.push(`点赞：${formatNum(post.metrics.likes)}`);
  if (post.metrics?.duration) metricsParts.push(`时长：${post.metrics.duration}`);

  const altLinks = (post.altUrls || [])
    .map((a) => `<a class="link-btn" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.channel)} ↗</a>`)
    .join('');

  $('drawerBody').innerHTML = `
    <h3 class="drawer-title">${esc(post.title)}</h3>
    <div class="drawer-section">
      <h4>对应宣发分析</h4>
      <p>${esc(post.analysis)}</p>
    </div>
    <div class="drawer-section">
      <h4>备注与数据表现</h4>
      <p>${esc(post.remark || '—')}${metricsParts.length ? '\n' + metricsParts.join(' · ') : ''}</p>
    </div>
    <div class="drawer-section">
      <h4>官方原文摘录</h4>
      <p>${esc(post.body || post.title)}</p>
    </div>
    ${
      post.topics?.length
        ? `<div class="drawer-section"><h4>关联话题</h4><div class="post-tags">${post.topics.map((t) => `<span class="mini-tag">${esc(t)}</span>`).join('')}</div></div>`
        : ''
    }
    <div class="drawer-links">
      <a class="btn btn-primary" href="${esc(post.url)}" target="_blank" rel="noopener noreferrer">前往原文（${esc(post.channel)}）↗</a>
      ${altLinks}
    </div>`;

  $('drawerBackdrop').hidden = false;
  $('detailDrawer').classList.add('open');
  $('detailDrawer').setAttribute('aria-hidden', 'false');
}

function closeDrawer() {
  $('detailDrawer').classList.remove('open');
  $('detailDrawer').setAttribute('aria-hidden', 'true');
  $('drawerBackdrop').hidden = true;
}

function updateQuickRangeChips() {
  $('quickRanges').querySelectorAll('.chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.range === state.quickRange);
  });
}

function setQuickRange(key) {
  state.quickRange = key;
  const posts = state.dataset?.posts || [];
  const maxDate = posts[posts.length - 1]?.date || new Date().toISOString().slice(0, 10);

  if (key === 'all') {
    state.startDate = '2026-11-01';
    state.endDate = '';
  } else if (key === 'stage-1') {
    state.startDate = '2026-11-01';
    state.endDate = '2026-11-11';
  } else if (key === 'stage-2') {
    state.startDate = '2026-11-12';
    state.endDate = '2026-11-19';
  } else if (key === 'stage-3') {
    state.startDate = '2026-11-20';
    state.endDate = '2026-11-30';
  } else if (key === '7d') {
    const endMs = Date.parse(`${maxDate}T00:00:00+08:00`);
    const startMs = endMs - 6 * 24 * 3600 * 1000;
    const startStr = new Date(startMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
    state.startDate = startStr < '2026-11-01' ? '2026-11-01' : startStr;
    state.endDate = maxDate;
  }
  $('startDate').value = state.startDate;
  $('endDate').value = state.endDate;
  updateQuickRangeChips();
  renderAllDynamic();
}

function renderAllDynamic() {
  const filtered = getFilteredPosts();
  renderKpis(filtered);
  renderCharts(filtered);
  renderContent(filtered);
}

function hydrateDataset(data) {
  state.dataset = data;
  renderTopMeta();
  renderOverview();
  renderSopMatrix();
  renderTypeChips();
  renderAllDynamic();
}

const GH_OWNER = 'graniiii02-ux';
const GH_REPO = 'yihuan-social-analytics';
const GH_BRANCH = 'main';
const GH_WORKFLOW_FILE = 'refresh-data.yml';
const GH_TOKEN_STORAGE_KEY = 'yihuan_analytics_gh_token';
const RAW_DATASET_URL = `https://raw.githubusercontent.com/${GH_OWNER}/${GH_REPO}/${GH_BRANCH}/data/dataset.json`;
const WORKFLOW_RUNS_API = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/workflows/${GH_WORKFLOW_FILE}/runs?per_page=5`;
const WORKFLOW_DISPATCH_API = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/workflows/${GH_WORKFLOW_FILE}/dispatches`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getSavedGhToken() {
  try {
    return (localStorage.getItem(GH_TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

function setSavedGhToken(token) {
  try {
    const clean = String(token || '').trim();
    if (clean) localStorage.setItem(GH_TOKEN_STORAGE_KEY, clean);
    else localStorage.removeItem(GH_TOKEN_STORAGE_KEY);
  } catch {}
  updateSyncModeIndicators();
}

function updateSyncModeIndicators() {
  const hasToken = Boolean(getSavedGhToken());
  const cfgBtn = $('syncConfigBtn');
  const badge = $('syncModeBadge');
  if (cfgBtn) cfgBtn.classList.toggle('token-active', hasToken);
  if (badge) {
    badge.textContent = hasToken ? '站内一键即时抓取（已启用）' : '云端每小时自动同步';
    badge.classList.toggle('active', hasToken);
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

function isValidDataset(data) {
  return Boolean(data && Array.isArray(data.posts));
}

function getFetchedTimeMs(data) {
  const ms = Date.parse(data?.meta?.fetchedAt || '');
  return Number.isFinite(ms) ? ms : 0;
}

async function fetchLatestCloudDataset() {
  const ts = Date.now();
  const [pagesRes, rawRes] = await Promise.allSettled([
    fetchJsonWithTimeout(`./data/dataset.json?t=${ts}`, { cache: 'no-store' }, 8000),
    fetchJsonWithTimeout(`${RAW_DATASET_URL}?t=${ts}`, { cache: 'no-store' }, 9000),
  ]);

  const candidates = [];
  if (pagesRes.status === 'fulfilled' && pagesRes.value.ok && isValidDataset(pagesRes.value.json)) {
    candidates.push({ data: pagesRes.value.json, source: 'pages' });
  }
  if (rawRes.status === 'fulfilled' && rawRes.value.ok && isValidDataset(rawRes.value.json)) {
    candidates.push({ data: rawRes.value.json, source: 'raw' });
  }
  if (!candidates.length) {
    throw new Error('无法拉取云端数据集，请检查网络连接');
  }
  candidates.sort((a, b) => getFetchedTimeMs(b.data) - getFetchedTimeMs(a.data));
  return candidates[0];
}

async function fetchLatestWorkflowRun(token = '') {
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetchJsonWithTimeout(`${WORKFLOW_RUNS_API}&t=${Date.now()}`, { headers, cache: 'no-store' }, 8000);
  if (!res.ok || !res.json?.workflow_runs?.length) return null;
  return res.json.workflow_runs[0];
}

function formatRunStatusLabel(run) {
  if (!run) return '暂无云端记录';
  if (run.status === 'queued') return '排队中…';
  if (run.status === 'in_progress') return '正在云端抓取…';
  if (run.status === 'completed') {
    const time = formatBeijingIso(run.updated_at || run.created_at);
    if (run.conclusion === 'success') return `成功（${time}）`;
    return `异常：${run.conclusion || 'failed'}（${time}）`;
  }
  return `${run.status}`;
}

async function refreshCloudRunStatusDisplay() {
  const el = $('cloudRunStatusText');
  if (!el) return;
  el.textContent = '查询中…';
  try {
    const run = await fetchLatestWorkflowRun(getSavedGhToken());
    if (!run) {
      el.textContent = '尚未运行过定时任务';
      return;
    }
    el.innerHTML = `<a href="${esc(run.html_url)}" target="_blank" rel="noopener noreferrer">${esc(formatRunStatusLabel(run))}</a>`;
  } catch {
    el.textContent = '无法连接 GitHub API（不影响本地筛选与导出）';
  }
}

function openSyncModal() {
  $('ghTokenInput').value = getSavedGhToken();
  updateSyncModeIndicators();
  $('syncModalBackdrop').hidden = false;
  $('syncModal').hidden = false;
  refreshCloudRunStatusDisplay();
}

function closeSyncModal() {
  $('syncModalBackdrop').hidden = true;
  $('syncModal').hidden = true;
}

async function loadInitialData() {
  updateSyncModeIndicators();
  try {
    const res = await fetchJsonWithTimeout(`./data/dataset.json?t=${Date.now()}`, { cache: 'no-store' }, 8000);
    if (!res.ok || !isValidDataset(res.json)) throw new Error(`HTTP ${res.status}`);
    hydrateDataset(res.json);

    // Quietly check raw.githubusercontent.com for any newer committed data
    fetchJsonWithTimeout(`${RAW_DATASET_URL}?t=${Date.now()}`, { cache: 'no-store' }, 6000)
      .then((rawRes) => {
        if (rawRes.ok && isValidDataset(rawRes.json) && getFetchedTimeMs(rawRes.json) > getFetchedTimeMs(state.dataset)) {
          hydrateDataset(rawRes.json);
        }
      })
      .catch(() => {});
  } catch (err) {
    $('lastUpdatedText').textContent = '数据加载失败';
    showToast(`数据加载失败：${err.message}`, 'error');
  }
}

async function triggerRealtimeRefresh() {
  const btn = $('refreshBtn');
  const dot = $('statusDot');
  btn.disabled = true;
  btn.classList.add('loading');
  dot.classList.add('syncing');
  const started = Date.now();
  const prevIds = new Set((state.dataset?.posts || []).map((p) => p.id));
  const prevFetchedMs = getFetchedTimeMs(state.dataset);
  const token = getSavedGhToken();

  try {
    if (token) {
      $('refreshBtnText').textContent = '触发云端抓取…';
      const dispatchStartedMs = Date.now();
      const dispatchRes = await fetchJsonWithTimeout(
        WORKFLOW_DISPATCH_API,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ref: GH_BRANCH }),
        },
        12000
      );

      if (!dispatchRes.ok) {
        if (dispatchRes.status === 401 || dispatchRes.status === 403) {
          openSyncModal();
          throw new Error('GitHub Token 无效或缺少 Actions 写入权限，请重新检查设置');
        }
        throw new Error(`触发云端任务失败（HTTP ${dispatchRes.status}）`);
      }

      showToast('已向 GitHub 云端派发实时抓取任务，正在等待完成…', 'info');

      let matchedRun = null;
      for (let attempt = 0; attempt < 42; attempt++) {
        await sleep(3500);
        const runsRes = await fetchJsonWithTimeout(
          `${WORKFLOW_RUNS_API}&t=${Date.now()}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/vnd.github+json',
            },
            cache: 'no-store',
          },
          10000
        );
        const runs = runsRes.json?.workflow_runs || [];
        matchedRun =
          runs.find((r) => Date.parse(r.created_at) >= dispatchStartedMs - 15000) ||
          matchedRun;

        if (!matchedRun) {
          $('refreshBtnText').textContent = '等待云端启动…';
          continue;
        }
        if (matchedRun.status === 'queued') {
          $('refreshBtnText').textContent = '云端排队中…';
        } else if (matchedRun.status === 'in_progress') {
          $('refreshBtnText').textContent = '云端抓取中…';
        } else if (matchedRun.status === 'completed') {
          if (matchedRun.conclusion !== 'success') {
            throw new Error(`云端抓取执行异常（${matchedRun.conclusion}），请在 GitHub Actions 查看日志`);
          }
          break;
        }
      }

      if (!matchedRun || matchedRun.status !== 'completed') {
        throw new Error('等待云端任务超时，任务仍在后台运行，请稍后再点击「实时更新」拉取结果');
      }

      $('refreshBtnText').textContent = '拉取最新数据…';
      let latest = null;
      for (let i = 0; i < 4; i++) {
        const res = await fetchLatestCloudDataset();
        latest = res.data;
        if (getFetchedTimeMs(latest) > prevFetchedMs) break;
        await sleep(2500);
      }
      if (latest) {
        hydrateDataset(latest);
        const addedCount = latest.posts.filter((p) => !prevIds.has(p.id)).length;
        showToast(
          `云端实时抓取完成：共 ${latest.posts.length} 条（新增 ${addedCount} 条），耗时 ${((Date.now() - started) / 1000).toFixed(1)}s`,
          'success'
        );
      }
    } else {
      $('refreshBtnText').textContent = '实时同步中…';
      const [cloudResult, runInfo] = await Promise.all([
        fetchLatestCloudDataset(),
        fetchLatestWorkflowRun().catch(() => null),
      ]);
      const latest = cloudResult.data;
      hydrateDataset(latest);
      const addedCount = latest.posts.filter((p) => !prevIds.has(p.id)).length;
      const newestMs = getFetchedTimeMs(latest);

      if (addedCount > 0 || newestMs > prevFetchedMs) {
        showToast(
          `已同步云端最新数据：共 ${latest.posts.length} 条（新增 ${addedCount} 条，更新于 ${formatBeijingIso(latest.meta?.fetchedAt)}）`,
          'success'
        );
      } else if (runInfo && (runInfo.status === 'queued' || runInfo.status === 'in_progress')) {
        showToast('GitHub 云端正在采集最新官方动态，约 30 秒后再点一次即可加载最新结果。', 'info');
      } else {
        showToast(
          `已是云端最新数据（共 ${latest.posts.length} 条，采集于 ${formatBeijingIso(latest.meta?.fetchedAt)}）；点右侧 ⚙️ 可一键触发即时爬取。`,
          'info'
        );
      }
    }
  } catch (err) {
    showToast(`实时更新失败：${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.classList.remove('loading');
    dot.classList.remove('syncing');
    $('refreshBtnText').textContent = '实时更新';
  }
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function exportCurrentCsv() {
  if (!state.dataset) {
    showToast('数据尚未加载完成', 'error');
    return;
  }
  const filtered = getFilteredPosts();
  const header = ['阶段', '发布时间', '内容类型', '发布内容', '备注', '原文链接', '对应分析', '数据来源'];
  const rows = filtered.map((p) => [
    p.stage?.name || '',
    p.dateTime || '',
    p.contentType || '',
    p.title || '',
    p.remark || '',
    p.url || '',
    p.analysis || '',
    p.channel || '',
  ]);
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `yihuan-social-analysis-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`已导出当前筛选结果（共 ${filtered.length} 条）`, 'success');
}

function bindEvents() {
  $('refreshBtn').addEventListener('click', triggerRealtimeRefresh);
  $('exportCsvBtn').addEventListener('click', exportCurrentCsv);
  $('syncConfigBtn').addEventListener('click', openSyncModal);
  $('syncModalCloseBtn').addEventListener('click', closeSyncModal);
  $('syncModalBackdrop').addEventListener('click', closeSyncModal);
  $('saveTokenBtn').addEventListener('click', () => {
    const val = $('ghTokenInput').value.trim();
    if (!val) {
      showToast('请先输入 GitHub Fine-grained Token，或点击「清除 Token」切换回自动同步模式', 'error');
      return;
    }
    setSavedGhToken(val);
    closeSyncModal();
    showToast('已保存本地 Token！现在点击「实时更新」将直接触发 GitHub 云端实时抓取。', 'success');
  });
  $('clearTokenBtn').addEventListener('click', () => {
    setSavedGhToken('');
    $('ghTokenInput').value = '';
    showToast('已清除本地 Token，切换为云端每小时自动同步模式。', 'info');
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        const active = b.dataset.tab === tab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.tab-pane').forEach((p) => {
        p.classList.toggle('active', p.id === `tab-${tab}`);
      });
    });
  });

  // Date inputs
  $('startDate').addEventListener('change', (e) => {
    state.startDate = e.target.value;
    state.quickRange = 'custom';
    updateQuickRangeChips();
    renderAllDynamic();
  });
  $('endDate').addEventListener('change', (e) => {
    state.endDate = e.target.value;
    state.quickRange = 'custom';
    updateQuickRangeChips();
    renderAllDynamic();
  });

  // Quick ranges
  $('quickRanges').querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => setQuickRange(btn.dataset.range));
  });

  // Search
  $('searchInput').addEventListener('input', (e) => {
    state.query = e.target.value;
    renderAllDynamic();
  });

  // Character & Sort
  $('characterSelect').addEventListener('change', (e) => {
    state.character = e.target.value;
    renderAllDynamic();
  });
  $('sortSelect').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderAllDynamic();
  });

  // View toggle
  document.querySelectorAll('.toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.viewMode = btn.dataset.view;
      document.querySelectorAll('.toggle-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderAllDynamic();
    });
  });

  // Reset filters
  $('resetFiltersBtn').addEventListener('click', () => {
    state.selectedTypes.clear();
    state.character = '';
    state.query = '';
    state.sort = 'asc';
    $('searchInput').value = '';
    $('characterSelect').value = '';
    $('sortSelect').value = 'asc';
    setQuickRange('all');
    renderTypeChips();
    renderAllDynamic();
  });

  // Drawer
  $('drawerCloseBtn').addEventListener('click', closeDrawer);
  $('drawerBackdrop').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawer();
      closeSyncModal();
    }
  });
}

bindEvents();
loadInitialData();
