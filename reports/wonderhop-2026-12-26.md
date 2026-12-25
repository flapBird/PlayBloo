# 2026-12-26 Wonderhop 直嵌

新增并发布 1 款，重复、保留草稿、跳过和失败均为 0。来源、核验时间、英文内容和记录 ID 见[入库清单](wonderhop-2026-12-26.json)。采用原站 iframe，未下载托管游戏。封面为 1280×800 首页实拍缩至 640×400。详情页另配 7 张宽 1280 像素的实机截图，均以 WebP 直传 R2。归入 Trivia、Casual 和 Puzzle，五个详情栏目齐全。

| 站内页 | 核验依据 |
| --- | --- |
| [Wonderhop](https://playbloo.net/game/wonderhop) | 官方站 wonderhop.io 即游戏本体。发行方 SepiaLab（蒙特利尔），2026-10-13 公开上线。每天 4 局各 7 题：Sky 猜最大众答案、Abyss 猜最冷门、Past 和 Future 猜最老与最新。 |

## 来源与依据

- 发行方取自条款页 `/conditions/`（SepiaLab，NEQ 2281850307）；上线日期、题量、时限、语言数、Hop Pass 价格取自 press kit `/press`；规则与计分取自 `/how-to-play/en`；技巧改写自官方三篇 tips 页；无限模式与 30 天档案取自 `/unlimited`。
- 条款写明游戏、文字和画作归 SepiaLab，可以分享截图、链接和成绩，不得复制去做另一个游戏或站点；没有禁止嵌入的条款，也未设技术防盗嵌。press kit 注明 Logo 与分享图可用于介绍 Wonderhop 的文章。站方未被告知本次嵌入。

## 嵌入判定

- 响应头无 `X-Frame-Options`、无 CSP `frame-ancestors`（S3 + CloudFront 静态站）。主脚本及渲染分块无 `window.top`、`window.parent`、`frameElement`、`ancestorOrigins` 判断，无 Service Worker。
- 构建为 React + Vite 单页应用，自研 2D canvas 渲染（单个 canvas、`getContext('2d')`，未引用第三方游戏引擎）。后端为 AWS Lambda Function URL，承担判题、排行榜和一方统计。
- 运行时请求共 92 条、零失败：78 条 wonderhop.io、8 条自家 Lambda、6 条 `js.stripe.com`（Hop Pass 购买）。Google 登录脚本按需加载，账号为可选项。一方统计上报 IP、城市和来访站点，隐私页第 4 节已覆盖。
- 第三方 iframe 内的本地存储按顶层站点分区：访客在 PlayBloo 上的昵称与每日进度独立于 wonderhop.io 顶层。

## 实测

- 本地跨域 iframe 中，724×420 与 360×420 下标题和四个模式卡片均首屏可见，排行榜与联赛入口需在框内滚动。
- 724×420 内点击 SKY 进入第 1 题，输入 cardboard box 提交，判题返回 EXCELLENT +70、#2 答案、13.5% 玩家给出，并列出其他答案占比。
- 1280×800 顶层通玩 SKY 一局得 440/700：结算页含当日排行榜名次（28984th of 89,562）、分数分布图和前十名。Abyss 答 colophon 得 EXCELLENT（0.26% 给出）；Past 答 Denmark 得 PERFECT（1625 年）；Future 答 smartwatch 得 WEAK（1994 年）。
- 当天已完成的模式在首页变为成绩加 Review 与 Share，不能重打。
- 首次冷加载较慢：iframe 内 14 秒时仍是黑屏，之后再查看已出画面（其间未精确计时）；缓存后的两次加载均在 10 秒内出画面。播放器的 15 秒恢复提示在冷加载时有可能出现。
- 线上页面在 1280×800 视口下播放器内四个模式卡片首屏可见，点击 SKY 可进入第 1 题。

## 入库与线上核验

- 含草稿在内查重 355 条，无冲突。写入 games、game_categories、game_updates 各 1 条后，服务密钥回读全部字段与分类通过，匿名回读可见。
- 刷新线上缓存后，首页、三个分类页和新游戏页均含该链接，详情页 HTTP 200。渲染标题 56 字符，描述 149 字符，iframe 地址、canonical、og:image 和 7 张配图地址正确，正文内嵌前 5 张、第 5 张带 +2 角标可翻看全部。
- 线上 sitemap 共 506 条。新增 `https://playbloo.net/game/wonderhop`，lastmod 为 2026-12-25T18:36:45.672Z，与首次发布一致。Casual、Trivia、Puzzle 三个分类页的 lastmod 同步为该时刻。抽样核对老游戏时间未变（三款脆皮捏捏仍为 2026-12-24T08:15:28.550Z）。无下架或删除。未改动代码、依赖或部署。
- CDN 回读 8 个对象均为 200、`image/webp`、`public, max-age=86400`，字节与本地一致。

## 详情页相册

共 7 张：首页；SKY 题目页；SKY 判题结果（EXCELLENT +80，其他答案占比）；SKY 结算页（440/700、排行榜名次、分数分布）；Abyss 判题结果（五档答案对照）；Past 判题结果（按年份排序）；Future 判题结果（按年份排序）。
