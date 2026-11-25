# 追风 · Wind Chaser 与 Skyfire 上架记录

2026-11-25 14:19:20（北京时间）发布两款站内可玩游戏。核对了目录中包含草稿的 1,290 条记录。新增公开 2 款，新增草稿、重复、跳过和失败均为 0。

| 游戏 | 分类 | 封面 | 最新更新 |
| --- | --- | --- | --- |
| [追风 · Wind Chaser](https://playbloo.net/game/wind-chaser) | Simulation、Sports | 图 1，640 × 508 WebP，19,556 字节 | Wind and Sound Update |
| [Skyfire](https://playbloo.net/game/sky-fire) | Action、Arcade | 图 2，640 × 508 WebP，23,758 字节 | Flight Handling Update |

- 两款游戏均使用用户指定的 PlayBloo CDN HTML 入口，保留用户提供的英文详情和 11 月 25 日更新日志。作者、发行商、原作发行日及开发状态缺少可靠依据，留空。[追风游戏入口](https://cdn.playbloo.net/games/wind-chaser/index.html) · [Skyfire 游戏入口](https://cdn.playbloo.net/games/sky-fire/index.html)
- 两个正式详情页均返回 200。已验证图像、各详情栏目、更新日志与 canonical 地址。渲染后的标题均为 51 字符，meta description 分别为 149 和 143 字符。两款游戏已出现在最新游戏列表。[最新游戏](https://playbloo.net/new-games)
- 在正式页面实际启动了两个 iframe。追风进入跳伞流程，Skyfire 从 Start mission 进入游戏。
- 本地生产构建重试通过，生成的 sitemap 已收录两款游戏，lastmod 均为 `2026-11-25T06:19:20.277Z`。与上线前线上 XML 比对，171 个旧游戏条目的 lastmod 均一致。数据库中 1,290 条原有游戏的更新时间也均一致。复查时线上 sitemap 仍命中旧缓存，尚未展示新条目。[正式 sitemap](https://playbloo.net/sitemap.xml)
- 构建提示 Next.js 16.4.2 存在安全公告。数据库缺少 `home_picks` 表时，首页精选使用现有静态回退。
- 已核对 `public/llms.txt` 的游戏详情与站内嵌入说明，并按当前工作区实现修正首页说明。该文本修订随本地提交保存。
