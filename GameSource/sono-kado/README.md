# その角、曲がれます。 (sono-kado) — 源文件

- 来源：https://nkworks-games.com/sono-kado/
- 抓取日期：2026-12-01
- 作者/版权：© N.K. Works（页面标注）
- 文件：`index.html`（约 1.0 MB，单文件自包含）

## 结构

- 游戏引擎 Three.js 0.170.0，通过 importmap 从 `cdn.jsdelivr.net` 加载
  `three.module.js` 与 addons（RGBELoader / GLTFLoader / BufferGeometryUtils / RoundedBoxGeometry）。
- 全部游戏资源（HDR 环境贴图 `env`、GLB 模型 `lamp` / `plant`、沥青/砖/铺装/草/金属等 PBR 贴图）
  以 base64 data URI 内嵌在文件末尾的 `<script id="assets" type="application/json">` 中，无外链资源文件。
- 字体走 Google Fonts（DotGothic16、Zen Maru Gothic）。
- 无盗链/反嵌入脚本；`nkwIsPortal()` 仅在 iframe 内自动隐藏「主页」按钮。
- 无 AdSense / 统计脚本（只有 meta 里的 adsense 账号声明）。
- 本地存档使用 localStorage：`nkw_sono_kado_v1`、`nkw_lang`、`nkw_sono_kado_swap`、`nkw_sono_kado_guide`。

## 本地验证（2026-12-01）

- `python3 -m http.server` 起服务，桌面浏览器加载：标题页正常、路线可选、点「开始运营」后进入
  引导层，关闭后 HUD / 方向盘 / 下一站信息正常，WebGL canvas 1920×1080 无报错。

## 待办（自托管上架时）

- 需把 Three.js CDN 依赖本地化（或允许外链），再按 R2 `games/sono-kado/index.html` 规则上传。
