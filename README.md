# 《异环》官方内容分析台（GitHub Pages + GitHub Actions 自动与实时更新版）

公网永久访问地址：<https://graniiii02-ux.github.io/yihuan-social-analytics/>

- **全量筛选与导出**：支持时间区间、快捷周期、内容类型、角色、关键词搜索、排序、分组/表格视图切换、详情抽屉及纯前端 CSV 导出。
- **自动实时更新**：通过 `.github/workflows/refresh-data.yml` 每小时自动运行 `node scripts/refresh-dataset.mjs` 采集 B站官方账号与官方网站公告并自动同步至线上页面。
- **手动/站内一键即时更新**：页面顶栏点击「实时更新」可绕过缓存直拉最新云端数据；点击右侧设置按钮（⚙️）可查看最近抓取任务、直达 GitHub Actions 手动触发，或配置本地浏览器 GitHub Token 开启站内一键触发即时云端爬取。
