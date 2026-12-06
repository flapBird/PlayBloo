# 删除低流量游戏审计记录（view_count ≤ 2）

生成时间：2026-12-06 · 数据源：Supabase `games` 表 · 操作人：用户确认（先备份后删）

## 背景

站内 `view_count ≤ 2` 的低流量游戏过多。用户指定仅保留 3 款，其余删除。

- 保留项：**Ball Bounce**、**Dating Killmulator 2**、**Sprunki-Pre-Pyramixed (BIG UPDATE)**
- 说明：执行时 Sprunki-Pre-Pyramixed 的 `view_count` 已涨到 4，本就不在 ≤2 范围内；实际落在待删区并被保留的是 Ball Bounce（vc=2）与 Dating Killmulator 2（vc=2）。
- 口径：`view_count` 仅在游戏详情页被真人浏览时累加（可见停留 5 秒、每浏览器会话一次），爬虫不计。此批全部为外链游戏（`iframe_url` 空），站内只有详情页。

## 结果

| 项目 | 数值 |
| --- | --- |
| 删除前全站游戏 | 503 |
| 待删（≤2 且排除 3 保留项） | 184 |
| 删除后全站游戏 | 319 |
| 删除后 ≤2 剩余 | 2（Ball Bounce、Dating Killmulator 2） |
| 级联删除 game_categories | 400 |
| 级联删除 game_updates | 129 |
| 级联删除 game_aliases | 184 |
| home_featured_slots / home_picks 命中 | 0 / 0 |

## 备份与可恢复

完整备份位于 `reports/deleted-games-backup-2026-12-06/`：
- `games.json`：184 款游戏的完整主记录（含全部字段）
- `relations.json`：级联数据 game_categories / game_updates / game_aliases / home_featured_slots / home_picks

所有指向 `games` 的外键均为 `ON DELETE CASCADE`（submissions 的 duplicate_game_id / approved_game_id 为 SET NULL），删除主表即自动清理关联数据，无孤儿行。

## 封面图资源清理

DB 行删除后封面文件成为孤儿，用户要求一并删除。此批 184 款中 183 款有封面（1 款 Galaxy Miner 无封面），全部走「旧 Supabase URL」轨道：

- **Supabase Storage `game-media/covers/`**：183 个源文件（.png 88 / .webp 76 / .jpg 16 / .gif 2 / .jpeg 1），已批量删除，公开 URL HEAD 复核 183/183 返回 400/404。
- **R2 `cdn-assets` 桶 `covers/`**：183 个镜像（渲染层 `cdnCoverUrl` 归一化 `.png/.jpg/.jpeg → .webp`），经 Cloudflare R2 对象 API DELETE，GET 复核 183/183 返回 404「key does not exist」，确认从源删除。
- 安全检查：删除前比对全部 319 款存活游戏的 `thumbnail_url`/`cover_url`，与待删 183 个 key 零冲突，不会造成线上裂图。
- 说明：`cdn.playbloo.net` 为 Cloudflare 自定义域，封面 `cache-control: max-age=86400`，边缘缓存内最多仍会响应 200 至 TTL 到期；但 DB 行已删、无页面再引用，属无害残留（OAuth token 仅 zone read，无 cache purge 权限）。
- 可恢复备份：183 张原始封面（11MB，字节透传）已下载到 `reports/deleted-games-backup-2026-12-06/covers/`，删除清单见同目录 `delete-manifest.json`。

### 未处理：截图（待用户决定）

184 款中 177 款带截图共 529 项：413 项为 itch.zone 外链（非本站资源），**116 项为本站 Supabase `game-media/screenshots/` 文件**，现同样成为孤儿，本轮未删（用户仅要求删封面），是否需要一并清理待确认。

## sitemap 影响

无。被删 184 款全为外链游戏且 `view_count ≤ 2 < 3`，本就不满足外链收录线（view_count≥3 或 GSC 名单），不在 `/sitemap.xml` 内；保留项中仅 Sprunki-Pre-Pyramixed（vc=4）在收录线内且已保留。故无需改动 sitemap。
