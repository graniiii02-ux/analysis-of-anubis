# 二游官方内容分析台（Analysis of Anubis）

在线访问：[https://graniiii02-ux.github.io/analysis-of-anubis/](https://graniiii02-ux.github.io/analysis-of-anubis/)

当前监测《异环》2026-11-01 起的官方社媒发布记录（B站官方视频/图文/专栏/动态 + 官方网站公告），提供发布时间线、内容类型分布、重点角色物料 SOP 对标、单条宣发策略分析与飞书兼容 CSV 导出。

## 实时更新机制

- **一键实时更新（Cloudflare Worker）**：点击页面顶部「立即更新」，前端直接请求 `worker/` 部署的 Cloudflare Worker 实时采集 B 站与官网最新动态并返回最新分析结果，全员零配置、无需登录或手动进后台。若 Worker 侧配置了加密的 `GITHUB_TOKEN` Secret，还会同步将最新数据写回本仓库或自动回退触发云端深度采集。
- **定时兜底同步（GitHub Actions）**：[Refresh Official Dataset](https://github.com/graniiii02-ux/analysis-of-anubis/actions/workflows/refresh-data.yml) 每小时自动运行一次采集并更新 `data/dataset.json`。

## 本地运行（Node.js 22+）

- 离线测试：`node --test tests/*.mjs`
- 本地刷新快照：`node scripts/refresh-dataset.mjs yihuan`
- 本地预览：`python -m http.server 8000 --bind 127.0.0.1`，访问 `http://127.0.0.1:8000/`
