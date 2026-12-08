# Kingdom Of Marionettes 上架记录

2026-12-09 00:55（北京时间）发布 [Kingdom Of Marionettes](https://playbloo.net/game/kingdom-of-marionettes)，分类 Horror 和 Adventure，开发状态 Demo。发布前已按 slug、标题（marionette）检查现有记录，无重复。新增公开游戏 1 款。

## 上架方式

- 本作是 Ren'Py 视觉小说，资源托管在开发者自己的门户站 `static.kingdomofmarionettes.org`，用户指定「直接用该地址」。采用**外链 iframe 直嵌**：`iframe_url` 指向 `https://static.kingdomofmarionettes.org/games/kingdom-of-marionettes-2/index.html`，不复制游戏文件到 `cdn.playbloo.net`。与既有同域案例 `i-can-smell-you-from-here`（同一门户站）及其它外链直嵌游戏（bloxd-io、farflung、azgames.io 等）模式一致。
- 游戏源头无 `X-Frame-Options` / CSP `frame-ancestors` 限制，可被 playbloo.net 跨域 iframe 嵌入；为单线程 Ren'Py 构建（运行时无 `SharedArrayBuffer` / `crossOriginIsolated` 引用），不需要跨源隔离，普通 iframe 即可跑通。

## 详情文案

- 依据[官方门户页](https://kingdomofmarionettes.org/)与构建内 `game.zip` 的 `.rpy` 脚本整理：落魄主角应聘废弃木偶剧院夜班保安，三项职责含「确认没有木偶失踪并在走动」；小丑木偶 Jestyn 逐步试探玩家，含角色命名/人称选择、分岔路线与隐藏「Cursed」路线。保留游戏开屏内容分级（轻度脏话、震屏、操控/偏执行为、有毒关系、jumpscare、轻度 BDSM、暗示内容）。
- 开发者署名为空（门户站未公开本作单一作者，未杜撰）。来源字段指向非 itch 官方门户 `https://kingdomofmarionettes.org/`，满足 `games_verified_content_has_source` 约束（`content_verified=true`）。
- 标题渲染后 55 字符（`Kingdom Of Marionettes - Horror Visual Novel` + ` | PlayBloo`），描述 153 字符，均在限制内。

## 封面

- 取官方封面 `games/kingdom-of-marionettes/k-1.webp`（1366×683 → 640×320 WebP，11,828 字节），直传 R2 `covers/2026-12-09/kingdom-of-marionettes.webp`，`thumbnail_url` 存 CDN 直链。带 cache-buster 回读校验 200 + `image/webp` + 字节一致。

## 验证

- 线上 `/game/kingdom-of-marionettes` 渲染 200，标题、描述、封面、iframe 地址正确；iframe 可见（aspect-video，含 fullscreen/gamepad 等 allow）。
- 本地同源直开游戏实测：Ren'Py 引擎启动，WebGL 上下文正常、presplash 消失、无 JS 错误，`game.zip` / `renpy.wasm` / `renpy.js` 均从游戏源域加载成功。
- 说明：外链直嵌方式下，游戏自带的 `pageview.app` 统计脚本随原站一起运行（非本站自托管剥离），会在其源域记录访问；如需去除需改为自托管。

## Sitemap

- 本作 `is_published=true`，`src/app/sitemap.ts` 收录全部已发布游戏，下一次 sitemap 缓存刷新（1h TTL）后自动收录 `/game/kingdom-of-marionettes`，`lastmod` 取本作 `updated_at`（2026-12-08T16:55:13Z，即实际首次上线时刻）。未改动任何老游戏记录，老游戏 `updated_at`/`lastmod` 保持不变。
