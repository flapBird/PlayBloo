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

## sitemap 影响

无。被删 184 款全为外链游戏且 `view_count ≤ 2 < 3`，本就不满足外链收录线（view_count≥3 或 GSC 名单），不在 `/sitemap.xml` 内；保留项中仅 Sprunki-Pre-Pyramixed（vc=4）在收录线内且已保留。故无需改动 sitemap。
