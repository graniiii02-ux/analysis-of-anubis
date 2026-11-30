# 游戏官方社媒分析台：异环 / 明日方舟：终末地

原网址继续默认展示[异环](https://graniiii02-ux.github.io/yihuan-social-analytics/)。使用页首的游戏切换，或直接打开[明日方舟：终末地 · 2026 年 11 月](https://graniiii02-ux.github.io/yihuan-social-analytics/?game=endfield)。两个入口分别读取 `data/dataset.json` 和 `data/endfield.json`，不会混算两个游戏。

## 读数口径

- 终末地按北京时间统计 **2026-11-01 00:00 至 2026-12-01 00:00 之前**发布的原文。刷新只回补该月记录和可获取的数据，不把 12 月内容计入。异环保留原站监测区间与分析。
- 一条记录是一篇**具体渠道上的官方发布**，不是一种独立美术素材。同一原文重复采集只计一次；同一素材分别在官网和社媒发布可计为两条。播放量仅来自返回对应指标的记录，不是全网播放量或独立观众数。
- 终末地查询[国服官网公告](https://endfield.hypergryph.com/news)、[TapTap 官方论坛](https://www.taptap.cn/app/232326/topic?type=official)、[官方微博](https://weibo.com/u/7745672941)及 [B 站官方动态](https://space.bilibili.com/1265652806/dynamic)。页面列出每个来源本次读取结果；自动列表受限时，可保留历史记录及 `data/endfield-verified.json` 中逐条核对的公开原帖。**某渠道没有收录不等于没有发帖**，部分覆盖时的阶段/类型占比只描述现有样本。
- 参照调研表第一张工作表，将发布时间、内容类型、备注、原文、单条分析与阶段总结放在同一时间线上。终末地按上、中、下旬观察节奏，不套用异环卡池阶段。可筛选日期、类型、角色和关键词，查看详情，或导出当前筛选的 CSV。

## 如何更新

- 访客点击「同步最新快照」获取当前游戏已发布的数据；这是读取快照，不是立即访问社媒。页面打开时也会检查是否已有新快照。
- [GitHub Actions](https://github.com/graniiii02-ux/yihuan-social-analytics/actions/workflows/refresh-data.yml) 配置为每小时采集两款游戏。实际运行时间受 GitHub 排队和来源可用性影响。维护者可在 **Run workflow** 指定 `endfield`、`yihuan` 或 `all`。
- 维护者也可在站内「云端更新设置」配置限本仓库、具备 Actions 写权限的凭据，从当前游戏页面派发即时采集。凭据不要写入源码、数据文件或工单；共享设备用毕请清除。页面会区分采集任务和已有快照。

## 本地运行（Node.js 22+）

无需安装依赖：`npm test` 运行离线回归；`node scripts/refresh-dataset.mjs endfield` 从公开来源刷新终末地快照（参数也可为 `yihuan` 或 `all`）。在仓库根目录运行 `python -m http.server 8000 --bind 127.0.0.1`，打开 `http://127.0.0.1:8000/?game=endfield` 预览。
