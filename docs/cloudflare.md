# Cloudflare Workers 部署

PlayBloo 使用 `@opennextjs/cloudflare` 将 Next.js 构建产物部署到 Cloudflare Workers，数据库、身份认证和图片存储继续使用现有 Supabase 项目。本说明对应仓库配置；完成本地构建不代表已经发布或通过真实 Cloudflare 环境验证。

## 运行环境与命令

要求 Node.js 24 或更高版本，推荐使用 `.node-version` 指定的 Node.js 24。当前固定版本为 Next.js 16.4.2、OpenNext Cloudflare 1.20.12、Wrangler 4.162（`package.json` 为 `^4.162.0`）；安装时使用 lockfile：

```sh
npm ci
cp .env.example .env.local
```

已有 `.env.local` 时保留原文件，不要用示例覆盖。在 `.env.local` 中填写实际配置，不要提交该文件：

| 变量 | 用途 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 项目 URL，构建时注入客户端，也供服务端使用 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase 公共 anon key，构建时注入客户端 |
| `SUPABASE_SERVICE_ROLE_KEY` | 仅服务端使用的 Supabase service role key |
| `SUBMISSION_FINGERPRINT_SECRET` | 投稿指纹密钥；可选，未设置时使用 service role key |

需要明确本地 Workers 预览模式时，可执行 `cp .dev.vars.example .dev.vars`。示例设置 `NEXTJS_ENV=production`，与预览所用的生产构建一致；应用变量仍从 `.env.local` 加载。

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 常规 Next.js 本地开发 |
| `npm run build` | 标准 Next.js 生产构建 |
| `npm run build:cloudflare` | 生成 `.open-next/worker.js` 和 Workers 静态资源 |
| `npm run preview` | 构建并在本地 Workers 运行时预览，初始化本地缓存 |
| `npm run deploy` | 构建、初始化远程缓存并部署到 Cloudflare |
| `npm run cf:typegen` | 根据 Wrangler 配置生成本地绑定类型 |

`next start` 运行的是 Node.js 服务；验证 Workers 兼容性时使用 `npm run preview`。`.open-next`、`.wrangler`、生成的绑定类型以及本地环境文件已加入忽略规则。

`cloudflare-env.d.ts` 包含 Workers 的全局运行时类型，供检查绑定或独立 Worker 工具使用；Next.js 的 `tsconfig.json` 排除该文件，避免覆盖浏览器 DOM 类型。应用当前通过适配器使用缓存绑定，无需直接导入这些类型。

## 首次配置 Cloudflare

在目标 Cloudflare 账号中启用 Workers 和 R2，然后登录并创建增量缓存桶：

```sh
npx wrangler login
npx wrangler r2 bucket create playbloo-next-cache
```

已存在同名桶时直接使用，不要重复创建。`wrangler.jsonc` 定义以下资源：

| 配置 / 绑定 | 当前值 |
| --- | --- |
| Worker 名称 | `playbloo` |
| 入口与静态资源 | `src/worker.ts`（包装 OpenNext 生成的 `.open-next/worker.js`，为每个响应加边缘缓存判定）、`.open-next/assets` |
| 兼容日期 | `2026-10-18` |
| 兼容标记 | `nodejs_compat`、`global_fetch_strictly_public` |
| `WORKER_SELF_REFERENCE` | 同一 Worker：`playbloo` |
| `NEXT_INC_CACHE_R2_BUCKET` | R2 桶：`playbloo-next-cache` |
| `NEXT_CACHE_DO_QUEUE` | Durable Object 类：`DOQueueHandler` |
| `NEXT_TAG_CACHE_DO_SHARDED` | Durable Object 类：`DOShardedTagCache` |

首次部署时，Wrangler 使用 `v1` migration 创建这两个 SQLite Durable Object 类，无需另建 D1 数据库或 Cloudflare Queues。若修改 Worker 名称，必须同步修改 self reference 的 `service`；若修改桶名，必须同步修改 R2 绑定。

## 构建变量与运行时密钥

Cloudflare 的构建环境和 Worker 运行环境分别配置；本地 `.env.local` 不会自动变成线上 Worker secrets。

在 Worker 的运行时变量设置中配置上述四个变量。也可以逐项运行以下命令，在交互提示中输入值：

```sh
npx wrangler secret put NEXT_PUBLIC_SUPABASE_URL
npx wrangler secret put NEXT_PUBLIC_SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put SUBMISSION_FINGERPRINT_SECRET
```

最后一个变量可按前述回退规则省略。`SUPABASE_SERVICE_ROLE_KEY` 和 `SUBMISSION_FINGERPRINT_SECRET` 必须使用 secrets，不要放入可提交的配置或加上 `NEXT_PUBLIC_` 前缀。部署脚本带 `--keep-vars`，保留在 Dashboard 中配置的运行时普通变量；secrets 由 Cloudflare 保存。

如果使用 Workers Builds，进入 **Workers & Pages → playbloo → Settings → Build → Variables and secrets**（构建设置中的 **Build variables and secrets**），另外配置以下三个同名变量：

| 变量 | 构建配置类型 | 必需原因 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Variable | 注入客户端，并在静态生成时连接 Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Variable | 注入浏览器的 Supabase 客户端 |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | 构建时读取游戏、关卡和 sitemap 数据 |

`Settings → Variables and Secrets` 配置的是运行时，不能代替这一步；保留已有运行时配置。保存构建变量后，再重新运行失败的构建。公共变量会写入浏览器产物，修改后需要重新构建；只更新 Worker 运行时值无法替换已有客户端代码中的值。详见 [OpenNext 环境变量说明](https://opennext.js.org/cloudflare/howtos/env-vars)。

### 排查 `supabaseUrl is required`

若日志在 `Collecting page data` 阶段报 `supabaseUrl is required`，表示构建进程未获得 `NEXT_PUBLIC_SUPABASE_URL`。仅添加运行时变量后依然会失败。先检查上述构建设置中的三个变量是否同名、非空并已保存；若使用不同构建环境，也要检查本次构建对应的变量配置。

生产构建会在编译前检查这三个变量，缺失时只报告变量名和配置位置，不输出变量值。不要把 service role key 填到公共变量、构建命令或提交进仓库。

Next.js telemetry 提示不会中止构建。本地绑定代理只在 `next dev` 中初始化；生产构建不会为它启动本地 DO。若在开发日志里看到 `DOQueueHandler` 或 `DOShardedTagCache` 的内部绑定提示，不要为此删除正式部署需要的 DO 绑定；Workers 产物由 OpenNext 导出对应类。

## 预览与发布

先运行必要检查并在本地 Workers 中预览：

```sh
npm run lint
npm run test:submissions
npm run preview
```

使用命令输出的本地地址检查页面和只读 API。确认后，通过以下命令发布：

```sh
npm run deploy
```

该脚本执行 OpenNext 构建和 `opennextjs-cloudflare deploy -- --keep-vars`。OpenNext 部署命令会初始化远程构建缓存；直接执行 `wrangler deploy` 会跳过此步骤。缓存初始化期间，适配器可能临时创建 `open-next-cache-populate` 辅助 Worker，部署账号需要相应 Worker 和 R2 权限。详见 [OpenNext CLI](https://opennext.js.org/cloudflare/cli)。

通过 Git 仓库使用 Workers Builds 时，设置 Node.js 24，配置构建及运行时变量，命令填写：

| 设置 | 命令 |
| --- | --- |
| Build command | `npm run build:cloudflare` |
| Deploy command | `npx opennextjs-cloudflare deploy -- --keep-vars` |

若已按「rclone 直传」一节配置 R2 S3 凭据，Deploy command 改用 `npx opennextjs-cloudflare deploy --rclone -- --keep-vars`，避免每次部署消耗数万次 Workers 请求额度。

依赖安装应使用 `npm ci` 并安装 devDependencies，因为适配器和 Wrangler 位于 devDependencies。不要把 Build command 改成仅 `npm run build`；Workers 需要 `.open-next` 产物。详见 [Cloudflare OpenNext 配置文档](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/)。

### 云端预览（2026-12-12 实测）

本 Worker 没有版本预览地址：带 Durable Object 的 Worker 不生成 `<id>-playbloo.<子域>.workers.dev` 形式的预览 URL，所以“上传一个版本、不切流量、用预览地址验证”这条路走不通。

`wrangler preview`（open beta）可以创建与生产隔离的预览：独立的 Durable Object 命名空间、独立的变量，地址为 `<名称>-playbloo.<子域>.workers.dev`，不接生产路由，响应带 `X-Robots-Tag: noindex`。要点：

- 配置文件里必须有 `previews` 块。变量、R2、Durable Object 绑定、服务绑定都**不继承**生产设置，要逐项写明；接口会校验 R2 桶和服务绑定的目标 Worker 真实存在。预览不继承生产密钥，但 OpenNext 构建会把 `.env.local` 的全部变量写进服务端包，所以本地构建的预览无需另传密钥——这也意味着**本地构建产物含 `.env.local`**，不要把本地包交给别人。
- 预览里不启用 Workers Cache：wrangler 4.162 根本不把缓存选项发给预览，4.173.1 会发，平台侧仍不启用。
- 测完用 `wrangler preview delete --name <名称> -y` 删除，并用接口确认预览列表为空。
- 不要用 `opennextjs-cloudflare upload` 或 `preview` 做这件事：前者每次都先向生产 R2 桶写入当前构建的缓存（没有跳过选项）。
- `wrangler versions upload` 上传而未部署的版本会成为“最新版本”，它的纯文本变量会被下一次带 `--keep-vars` 的部署保留。因此 `wrangler.jsonc` 顶层显式写了 `NEXT_INC_CACHE_R2_PREFIX=incremental-cache`，这一行不能删：2026-12-12 验证时留下了一个值为 `preview-cache` 的未部署版本，靠这一行才不会进入生产。未部署的版本不能单独删除，不要在后台把它手动发布。

## 缓存与图片

站点使用页面 ISR、`unstable_cache` 和后台按需失效。页面声明的有效期：首页 2 小时，游戏详情、分类总览、系列、Guides、关卡页 24 小时，分类详情与标签详情 6 小时，`/new-games`、`/popular`、`/recently-released`、`/gacha` 1 小时，`/trending` 2 小时，`/sitemap.xml` 24 小时。

**页面声明的 TTL 是否生效，取决于渲染时读到的每一个数据缓存**：Next 会把整条路由的有效期压到其中最短的那个。2026-12-12 排查发现，根布局读的 Guides 目录数据缓存是 1 小时，于是全站所有页面——不论声明 6 小时还是 24 小时——实际都每小时重渲染一次。两次上调页面 TTL 的收效因此大打折扣：2026-11-20 那次只对原先 15/30 分钟的页面有效，其余页面仍被压在 1 小时；2026-12-06 那次完全没有生效（当时记录的“抬 TTL 可让重渲染 CPU 封顶”并未发生）。修复是把页面渲染路径上的数据缓存统一抬到不低于所属页面的 TTL（整目录类 24 小时，首页精选 2 小时，分类与标签 6 小时，普通榜单 1 小时、趋势榜 2 小时）。由此形成一条规则：**`unstable_cache` 的 `revalidate` 不得短于会读到它的页面的 `revalidate`**；内容新鲜度靠标签失效保证，不靠短 TTL。

读 `searchParams` 的列表页（`/search`、`/new-games`、`/popular`、`/trending`、`/recently-released`、`/tag/<slug>`）始终逐请求动态渲染，页面上的 `revalidate` 对它们无效，只有数据查询被缓存。2026-12-12 起它们的数据缓存 TTL 与各自页面声明对齐（此前榜单 15 分钟、标签 1 小时）。Workers Cache 开启后，不带参数的 `/search` 与四个榜单地址由边缘缓存 15 分钟（见下节）；要把这些页面做成真正的 ISR，需要改成路径分页（同分类页的 `/category/<slug>/page/N`），尚未实施。

**查询失败不得被缓存**：`unstable_cache` 只缓存正常返回值，抛出的错误不会被缓存。缓存函数内查询失败要抛出，兜底值放在调用方（`getHomePickGames`、`getCachedLandingPage`、`getSlugIndex`、`getCategoryNav` 都是这种写法）。在缓存函数里 `catch` 后返回空列表，会让一次数据库抖动被缓存整个 TTL——榜单页此前就是如此。

页面级 TTL 只是兜底：后台发布、下架、改名或调整关联仍会立即失效对应缓存并触发重渲染，内容变更不依赖 TTL 到期。拉长 TTL 是为了降低「每个被访问页面每个 TTL 周期一次的全页重渲染」的频率——2026-11-20 起，此前 15 分钟/1 小时/30 分钟的设定使这类重渲染约占 Worker 计量 CPU 的 65%（约每天 3,800 次）。各轮迭代只改 TTL 常量与失效入口，未动 `open-next.config.ts` 的队列与标签缓存设置（DO Queue / Tag Cache 配置保持原样；2026-12-12 在其外层加了 Workers Cache 的两个钩子，见下节）。绕过后台 API 直接写数据库的流程仍必须在写入后自行失效缓存，不能等 TTL。到期后有访问才刷新，不会定时扫描整个目录。游戏推荐池与共享导航缓存 24 小时。搜索筛选数据缓存 1 小时（搜索页本身逐请求渲染，不受页面 TTL 约束）。推荐池与 sitemap 共用的整目录条目（`src/lib/catalog.ts`，标签 `public-recommendations`、`public-category-catalog`）缓存 24 小时，与两处页面的 TTL 一致；后台关卡增删改会立即刷新 `/sitemap.xml`。后台发布、下架、改名或调整游戏关联会让对应共享数据立即过期，普通内容编辑只刷新相关页面和分类/标签列表。后台修改通过 API 后在下一次访问重新生成，不代表保存接口同步生成整站。

`open-next.config.ts` 使用 R2 保存页面和数据缓存，并启用 `enableCacheInterception`，缓存命中时跳过 NextServer 页面代码加载。DO Queue 外包一层 30 秒的 `queueCache`，只抑制同一旧缓存版本的重复刷新入队，不缓存 HTML 或失效标签；先等队列确认再记录去重。后台 `revalidatePath`/`revalidateTag` 的有效性仍直接由 Tag Cache 决定，不依赖刷新队列的缓存。

`wrangler.jsonc` 的 `MAX_REVALIDATE_CONCURRENCY=10` 将新刷新任务分散到十个队列分片，每个分片 `NEXT_CACHE_DO_QUEUE_MAX_REVALIDATION=8`（正常刷新最多约 80 个并发）；`NEXT_CACHE_DO_QUEUE_MAX_RETRIES=3` 提高失败重试上限，`NEXT_CACHE_DO_QUEUE_RETRY_INTERVAL_MS=1000` 缩短指数退避，`NEXT_CACHE_DO_QUEUE_REVALIDATION_TIMEOUT_MS=30000` 覆盖慢页面重渲染所需时间（默认 10 秒会让慢页面刷新一律失败）。这些上限原先设为 2/2/2，即实际只有 4 个并发，批量导入时刷新队列会整体排队。重试 Alarm 和旧部署已排队任务不受这一并发估算保证。升级后核对线上变量与配置一致；这些设置减少无效重试，不能提高 Free 的 CPU 限额。

分片 DO Tag Cache 保持 `baseShardSize: 4, regionalCache: false`。当前未配置全局 purge 凭据，因此不增加页面/标签的区域缓存，避免后台下架之后其他地区继续读到旧数据；不需要 purge Durable Object、`CACHE_PURGE_API_TOKEN` 或 `CACHE_PURGE_ZONE_ID`。以后启用这些缓存层必须一起验证全局按需清理。详见 [OpenNext 缓存说明](https://opennext.js.org/cloudflare/caching)。

### Workers Cache（边缘缓存，2026-12-12，默认关闭）

Workers Cache 是 Cloudflare 放在 Worker 前面的缓存：命中时请求由边缘直接应答，Worker 完全不运行，CPU 消耗为零。这是站点降低 CPU 的最大一项——当前每个页面请求，不论 R2 里是否命中，都要调用一次 Worker。没有单独的费用或额度；请求仍按标准请求计费（命中也算一次请求，静态资源请求也计入，近 7 天约 2.9 万次，约占每月 1,000 万包含额度的 1%）；清除缓存走全计划统一的限额（每分钟 5 次请求、突发 25 次，每次最多 100 个标签）。详见 [Workers Cache 文档](https://developers.cloudflare.com/workers/cache/)。

实现分三处：

- `wrangler.jsonc` 的 `cache.enabled`，当前为 `false`。
- 入口 `src/worker.ts` 包装 OpenNext 生成的 Worker，按 `src/worker/edge-cache-policy.ts` 的规则给每个响应加 `Cloudflare-CDN-Cache-Control`（Workers Cache 只看这个头，浏览器的 `Cache-Control` 不变）和 `Cache-Tag`。
- `open-next.config.ts` 的两个钩子：页面缓存读写时记下该页的标签，供入口写到响应上；写失效标签时把 3 秒内的标签合并成一次 `ctx.cache.purge({ tags })`，所以后台保存一次游戏只发一两次清除请求。清除失败不清除重试，副本最多存活到自己的到期时间。

规则是默认拒绝，只有同时满足以下条件的响应才会被保留：GET 请求、状态 200、`text/html`、不是 `/api` 与 `/admin`、响应没有 `Set-Cookie`、不是预览模式、不是 OpenNext 的后台刷新请求（带 `x-prerender-revalidate` 或 `x-isr`）、不是 STALE 响应。保留时长：

| 响应 | 边缘保留 |
| --- | --- |
| ISR 页面 | `min(页面剩余新鲜度, 1 小时) − 5 秒` |
| 不带 `q` 的 `/search`，以及不带任何参数的 `/new-games`、`/popular`、`/trending`、`/recently-released` | 15 分钟 |
| 已删除游戏的 410 页 | 24 小时 |
| 其余（RSC 请求、`?q=`、`?page=`、404、重定向、接口） | 不保留 |

ISR 页面的副本刻意不活到页面自己过期：OpenNext 刷新过期页面时用 HEAD 请求同一个 URL，而这个请求也经过边缘缓存；副本比页面活得久，刷新请求就会被副本应答，页面永远刷不出来。后台编辑的即时性不受边缘缓存影响：清除与标签失效同源，保存后下一次请求回到 Worker 重新渲染。每个 Worker 版本有各自的一份缓存，部署后从冷缓存开始，回滚不会读到新版本的页面。

**验证状态（2026-12-12）**：规则本身有单元测试，响应头在本地 Workers 运行时核对过；整套代码在 Cloudflare 的隔离预览上运行正常（页面缓存命中、路径与标签失效、签名失效接口、410、静态资源），而预览不启用 Workers Cache，所以这正是关闭状态下的生产行为。**尚未验证的是 Cloudflare 边缘上的实际命中与清除**，因为目前没有不触碰生产流量的验证途径：带 Durable Object 的 Worker 不生成版本预览地址；`wrangler preview` 的预览部署不启用 Workers Cache（[workers-sdk #16871](https://github.com/cloudflare/workers-sdk/issues/16871)，预览上所有响应都没有 `Cf-Cache-Status`）；本地运行时不模拟它。

开启只需把 `cache.enabled` 改为 `true` 并 push，其他代码已经在每次响应里生效。部署后做以下只读检查，任何一条不符就改回 `false` 再 push：

- 公开页面（如 `/about`）的第二次请求带 `Cf-Cache-Status: HIT`，且不再有 `x-opennext-cache` 头；客户端看不到 `Cache-Tag`。
- 带 `RSC: 1` 的请求、`/api/*`、`/admin`、`/search?q=x` 没有 `HIT`。
- 后台保存一次游戏后，对应游戏页的下一次请求是 `MISS`，再下一次是 `HIT`（说明按标签清除在边缘生效）。
- 当天 Workers 指标里 CPU 时间下降、请求数略有上升（静态资源开始计费）。
- 一个已过期页面的下一次请求仍能刷新（`x-nextjs-cache: MISS` 之后回到 `HIT`），说明副本没有挡住后台刷新。

构建阶段批量预渲染的游戏查询允许等待 30 秒；线上游戏详情的主数据查询最多等 4 秒，数据库错误会使本次生成失败而非写入错误的 404；共享目录与 sitemap 关卡清单的读取（`src/lib/catalog.ts`、sitemap 分页查询）最多等 5 秒，超时的生成失败后由下次访问重试，页面可暂时不显示推荐。更新记录和关卡存在性查询最多等 2 秒。推荐排名只保留六个最佳候选，不再对整池候选排序；导航链接关闭预加载，减少未点击页面的 RSC 请求。这些措施不能保证冷启动或重新生成一定低于 Free 的 10ms CPU 预算；网络等待和 CPU 执行时间是不同指标。

游戏详情页的预渲染按上线时间倒序取最近 1500 款，而不是按 `hot_score`。在架游戏的 `hot_score` 全为 0，按它排序等于取最旧的一批，最新游戏反而落在按需渲染路径上，而新 URL 只有一次抓取机会，冷渲染超时就会永久停在「已发现但未抓取」。预渲染顺序改动后，新游戏在构建时即写入缓存，首次抓取直接命中。

推荐池与 sitemap 统一走 `src/lib/catalog.ts`：从分类、标签、系列各自一侧读取成员关系，而不是在每行游戏上做三层嵌套 JOIN；上千行宽 JOIN 贴近超时上限，且曾使推荐池间歇性失败，页面渲染不出相关推荐。两处的整目录读取都落在同一个共享缓存条目上，每 24 小时最多回源一次；sitemap 的关卡清单按 1000 行分页取全并缓存（不带 range 的全量查询会被 PostgREST 静默截断，超出部分会从 sitemap 消失）。

## 部署与缓存预热

`npm run deploy` 通过临时创建的 `open-next-cache-populate` Worker（`*.workers.dev`）把构建产物上传到 R2。这条路径有两个已知问题：

1. **消耗 Workers 请求额度**：每个缓存条目对应一次打到该临时 Worker 的请求（2026-10-24 全量约 2.3 万条，其中 95% 是 `__fetch` 数据缓存，随目录增长还会变多）。临时 Worker 部署完即删除，这些请求在 Analytics 里全部归入 `__unknown__`，但**计入 Free 计划全账号每天 10 万次的请求额度**；目录再翻几倍，一次部署就可能耗尽当天额度，导致所有 Worker 返回 1027 配额错误。
2. 在 workers.dev 不可达的网络中，这一步会重试 15 次后失败并中止整次部署，线上仍停留在旧版本。

### rclone 直传（推荐，不占 Workers 额度）

OpenNext 内置 `--rclone` 选项：预热改走 R2 的 S3 端点（`<account>.r2.cloudflarestorage.com`）直传，完全绕开 Workers 请求额度；对象键名与 Worker 路径使用同一套 `computeCacheKey`，两者可互换。代价只计入 R2 Class A 操作（2026-11-19 修正账目）：Class A 主体是每对象一次的写入（2026-10-24 曾实测约 2.3 万次，2026-11-18 实测约 8000 次，随目录规模浮动），加上列目录的少量 LIST；**删除不计额度**——R2 将 DELETE 列为 Free operations，旧命名空间清理不产生 Class A。Free 每月 100 万次 Class A 按 8000 次写入/部署计约可支撑 120 次部署。S3 端点速率远高于 REST API，全量预热只需几分钟。

一次性配置：

1. Dashboard → **R2 → Manage R2 API Tokens** 创建 API Token，权限 Object Read & Write，范围限定 `playbloo-next-cache` 桶，得到 Access Key ID 和 Secret Access Key。
2. 本地部署：在 `.env.local` 中加入 `R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`CF_ACCOUNT_ID`（账号 ID 非密钥，可与脚本默认值相同）。OpenNext 通过 `process.env` / wrangler vars / `.env*` 读取这三个变量；wrangler 已把 `CF_ACCOUNT_ID` 标记为废弃名，需再补一行同值的 `CLOUDFLARE_ACCOUNT_ID`，否则部署时输出 deprecation 警告（OpenNext 的 rclone 预热只认旧名，两个都要保留）。
3. 之后本地用 `npm run deploy:rclone` 代替 `npm run deploy`；它会在部署成功后自动运行 `scripts/cleanup-r2-cache.mjs` 清理旧构建缓存。
4. Workers Builds 自动部署：在 **Settings → Build → Variables and secrets** 中配置构建变量——`R2_ACCESS_KEY_ID` 与 `R2_SECRET_ACCESS_KEY`（Secret）、`CF_ACCOUNT_ID` 与 `CLOUDFLARE_ACCOUNT_ID`（Variable，同值），Deploy command 改为 `npx opennextjs-cloudflare deploy --rclone -- --keep-vars && node scripts/cleanup-r2-cache.mjs`。

`rclone.js`（devDependency）自带对应平台的 rclone 二进制；npm 安装时被 allow-scripts 拦截的 `selfupdate` postinstall 只影响版本自更新，不影响使用。缺任意一个凭据变量时 `--rclone` 会直接报错中止，因此在配置完成前不要把默认 `deploy` 脚本切到该路径。

### 旧构建缓存清理

每次部署在新 buildId 命名空间下全量写入缓存，旧命名空间的条目不会自动删除——临时上传 Worker 与适配器都没有清理逻辑，R2 会以每次部署约 450 MB 的速度累积死数据。`scripts/cleanup-r2-cache.mjs` 删除 R2 `incremental-cache/` 前缀下除当前 buildId 外的所有条目，已接入 `deploy:rclone` 尾部自动运行，首次执行会把历史上积累的旧构建一次清完。它复用 rclone 直传的 S3 凭据；当前构建的 buildId 不在桶中时拒绝删除任何内容，防止桶配置错误时误清线上缓存。删除本身不计额度（R2 DELETE 属免费操作），仅列对象的 LIST 请求按次计入 Class A（每千条对象约一次）；`node scripts/cleanup-r2-cache.mjs --dry-run` 可预览将删除的构建及体量。默认 `npm run deploy`（Worker 路径）不执行清理，需要时手动运行上述脚本。

2026-11-20 的一次部署中，清理步骤在 wrangler 切版本（部署记录已「就绪」）之后零输出转圈 10+ 分钟，最终被手动取消；部署本身不受影响（预热在切版本之前完成）。2026-11-21 定案根因：脚本给旧命名空间按最后写入时间排名时，rclone 解析对象 ModTime 的调用（`lsf --format t`、`lsjson`）会在 R2 S3 端点上**对每个对象补发一次顺序 HEAD**（`--dump requests` 实证一行输出一个 HEAD，外网约 1 秒一个），扫一遍 ~7600 个对象的命名空间按小时计；不带 mtime 的 rclone 调用（路径列举、`size`、`purge`）不受影响。修复：排名扫描绕开 rclone，直接签名调用 S3 ListObjectsV2（LastModified 内联在响应里，十来个分页 GET，秒级完成）；保留的 rclone 调用统一带步骤日志与 3/5 分钟硬超时（超时自动重试一次），再出现卡顿会在构建日志里指明卡在哪一步并快速失败退出，不会再无限转圈。

清理相关的实测备忘（2026-11-21）：当前规模每个命名空间约 7.6k keys / ~550 MiB；`rclone size` 的人类可读输出形如「7.647k (7647)」，脚本取括号内精确值做展示。「保留最近写入的 1 个旧命名空间」的回滚语义已实测验证：上一代命名空间的最新写入恰好停在旧版本被切换下线的时刻（线上 ISR 重验证持续写入当前命名空间，被替换后即停），因此按 mtime 排名选出的旧命名空间就是回滚后会读到的那个。

### REST API 直传（无 S3 Token 时的兜底）

改用 `node scripts/populate-r2-cache.mjs` 走 Cloudflare REST API 直传：遇到 429 按 `retry-after` 全局退避，写入幂等、可中断续传。R2 REST API 对对象写入有速率限制，全量预热约需一小时；配额耗尽时返回 429，凭据过期时返回 401（跑一次 `npx wrangler whoami` 即可刷新）。REST API 请求同样不占 Workers 额度，但速度远慢于 rclone。

绕过 OpenNext 的自动转发可直接部署 Worker：`OPEN_NEXT_DEPLOY=true npx wrangler deploy --keep-vars`。

`wrangler deploy` 只上传已有的 `.open-next` 产物，不会重新构建。改了代码后必须先跑 `npm run build:cloudflare`，否则上线的仍是旧代码——这一点在排查"埋点没生效"时尤其容易误判。新构建的 build ID 会变，R2 里旧 build ID 的缓存条目随之失效，部署后需要重新预热。

预热脚本的键名必须与适配器一致：`__fetch` 条目直接用文件名做键，`route-cache` 条目先剥掉 `.cache` 后缀再做键（`.cache` 只是磁盘上的文件名，不属于键的一部分）。键名写错时对象照样上传成功，但 Worker 读不到，页面会退化成每次按需渲染。

部署后如果线上内容与构建产物不一致，通常是 R2 里残留了旧构建 ID 的缓存。删掉对应路由的 `route-cache` 条目即可让下次访问重新生成。

直接通过 Supabase、脚本或其他绕过后台 API 的写入不会自动调用这些失效函数：写入完成后运行 `node scripts/revalidate-site.mjs --games <slug,…>`（用 `.env.local` 里的密钥签名调用 `/api/admin/revalidate`，用法见脚本头注释；itch 导入与投稿审核两个 skill 已把这一步写进流程）。不调用的话，新游戏最多一天后才出现在首页、分类页和 sitemap。缓存优化不修改游戏的上线日期或 sitemap 时间戳。

已删除的游戏统一返回 410，不再进入页面渲染：名单在构建时由 `scripts/build-removed-games.mjs` 生成到 `src/lib/removed-game-slugs.json`。名单只增不减——以已提交的名单为基线，并入历次删除备份（`reports/deleted-games-backup-*/games.json`）和 `scripts/removed-games.extra.json`，再剔除数据库里仍然存在的 slug。因此被恢复的游戏会自动从名单消失，而备份目录日后被清理也不会让名单缩水。`src/proxy.ts` 据此直接应答。删除游戏后执行 `node scripts/build-removed-games.mjs --add <slug>` 把 slug 写进补充名单；`npm run build:cloudflare` 会在构建前对照数据库重新核对，数据库读不到时沿用已提交的名单。

图片继续通过原始 URL 加载，`images.unoptimized: true` 保持启用，无需配置 Cloudflare Images 绑定。新增图片仍须预先压缩；不要运行已停用的 `scripts/warm-image-cache.mjs`。`public/_headers` 为 `/_next/static/*` 设置长期不可变缓存。

## 扫描请求拦截

2026-10-19 在 `playbloo.net` 的 Cloudflare 自定义 WAF 规则中启用 `playbloo_block_sensitive_file_probes`，拦截 `/.env`、`/.env.*`、`/@fs/.env`、`/@fs/.env.*`、`/.git` 和 `/.git/` 下的请求，在进入 Worker 前返回 403。规则位于 zone 的 `http_request_firewall_custom` 阶段，不随代码部署创建；新环境需要单独配置。不封锁正常游戏页面、搜索引擎或所有 HEAD 请求（ISR 本身使用 HEAD）。

2026-11-20 起 `src/app/robots.ts` 另行禁止抓取 `/search?q=`（内部搜索结果页，Google 官方建议不抓）与 `/search?*view=`（列表/网格视图切换变体）——两者均为动态渲染、无独立收录价值；`/search` 的 `?sort=`、`?page=` 等其余参数仍可爬可收录。

## 正式域名与 Supabase Auth

预览完成后，在 Worker 的 **Settings → Domains & Routes** 中将 `playbloo.net` 配置为正式域名。切换前确认域名所属 Cloudflare zone、现有 DNS 和路由的接管方式；切换后检查 HTTPS 与站点访问。具体操作参考 [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。

站点 canonical、结构化数据、robots 和 sitemap 保持正式域名 `https://playbloo.net`，预览域名不会替换 SEO 地址。迁移承载平台不改变游戏上线日期，不批量修改旧游戏的 sitemap `lastModified` 或数据库 `updated_at`。

Supabase Auth 的 Site URL 应保持 `https://playbloo.net`。当前后台使用邮箱密码登录；如果项目还使用邮件确认、密码重置或 OAuth 跳转，应在 Supabase Auth 的 URL Configuration 中保留正式回调 URL，并按需加入受信任的本地或 Workers 预览回调地址。只加入实际使用的路径，不凭空配置不存在的 `/auth/callback` 路由。参考 [Supabase Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)。

## 发布前后只读检查

本轮适配不需要修改线上游戏、投稿、用户或图片数据。以下检查使用 GET 请求；缓存可能正常写入 R2/DO。游戏详情的浏览器脚本会发送统计请求，需要完全不写业务数据时，使用 `curl` 检查 HTML，或在浏览器中阻止 `/api/stats` 请求。

- 首页、`/search`、`/category`、`/series`、`/guides` 和一个已存在的游戏详情 URL 返回正常内容；不存在的游戏返回 404。
- `/api/games?limit=1`、`/api/categories` 和 `/api/series` 能读取数据；匿名请求 `/api/admin/check-auth` 返回 401。已有管理员会话只检查列表读取，不提交编辑表单。
- `/sitemap.xml`、`/robots.txt` 和 `/llms.txt` 正常返回；canonical 及 sitemap URL 使用 `https://playbloo.net`，迁移前后未变动游戏的 `<lastmod>` 一致。
- 代表性的封面原始 URL 和一个 `/_next/static/` 文件可访问；浏览器没有 `/_next/image` 请求，静态构建资源包含长期缓存头。
- Worker 日志没有未绑定的 R2/DO、环境变量缺失或运行时异常。首次和重复请求都正常，页面不存在整体 500。
- 已删除游戏的 URL 返回 410（任取名单中的一个 slug），存在的游戏返回 200。
- 部署后在 Worker 的 Settings → Variables and Secrets 中确认 `NEXT_INC_CACHE_R2_PREFIX` 为 `incremental-cache`，并且 R2 桶 `incremental-cache/<新 buildId>/` 下有本次预热写入的对象。线上读不到自己命名空间的缓存即为冷缓存，会触发 Error 1102。
- Workers Cache 开启后另需核对上一节列出的各项。
- 缓存按需失效、投稿提交和 CSV 导入涉及写操作；如需端到端验证，在独立测试环境使用测试数据，不通过修改正式游戏来做烟测。

可将实际预览或正式地址填入变量执行基础检查；`/game/<slug>` 使用站点已有游戏的 slug：

```sh
PLAYBLOO_CHECK_URL=https://playbloo.example.workers.dev
curl -fsS -o /dev/null "$PLAYBLOO_CHECK_URL/"
curl -fsS -o /dev/null "$PLAYBLOO_CHECK_URL/api/games?limit=1"
curl -fsS "$PLAYBLOO_CHECK_URL/sitemap.xml"
curl -sS -o /dev/null -w '%{http_code}\n' "$PLAYBLOO_CHECK_URL/api/admin/check-auth"
```

最后一条预期输出 `401`。正式切换后再对 `https://playbloo.net` 执行同一组只读检查；部署、域名切换和真实环境检查的结果需由实际操作确认。

## Trending 近期榜

上线顺序为先在 Supabase 应用 `supabase/migrations/00016_trending_games.sql`，再构建并部署应用。旧版仍可使用同名计数 RPC。新版首页、趋势页、搜索页与搜索 API 直接读取 `trending_games` 视图，缺少该迁移会导致近期榜查询失败。无需设置环境变量、启动定时任务或配置 R2。原有 R2 站点监控保持不变。

`/api/stats` 沿用一次 `increment_game_stat` RPC。站内游戏取 play，外链游戏取 external_click，同次启动的两种事件不会重复计入榜单。浏览不计入趋势。每款游戏最多保留 336 个 UTC 小时的计数槽位，超期数据不参与计算，槽位复用时覆盖。只保存游戏 ID、小时和次数。排名不写入游戏表，也不刷新游戏的更新时间。

按包含当前小时的最近 24 小时游玩量、最近 168 小时游玩量、近 168 小时相比前 168 小时的正增长量，分别除以各项已发布游戏的最高值，再按 50%、30%、20% 加权。没有数据的项按零计。迁移前的累计数据不补入小时统计，历史不足时只统计已记录的启动。同分时按累计游玩次数降序、ID 升序排列。筛选和分页都在数据库内完成。

首页 ISR 和趋势页数据缓存均为两小时，到期后按访问刷新。搜索直接按查询时的排名返回，各处缓存可能短暂不同。首页四个列表的查询上限合计为 134 条，沿用原有的两个分类分页和手选位读取。数据库承担新增的小时计数和排名计算，Worker 只读取展示所需的卡片。验证时运行 `node --test tests/catalog/*.test.mjs`，再在已应用迁移的本地测试库运行 `psql -v ON_ERROR_STOP=1 -f tests/catalog/trending.sql`。
