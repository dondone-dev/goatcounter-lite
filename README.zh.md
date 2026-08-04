# goatcounter-lite

[English](./README.md)

一个极简的 Cloudflare Workers 代理服务,把 [GoatCounter](https://www.goatcounter.com/) 的统计 API 封装成一个体积小、带缓存、对前端友好的 JSON API——这样你就可以自己搭一个统计面板,而不用嵌入 GoatCounter 官方的仪表盘和默认图表。

## 为什么需要它

GoatCounter 的统计 API 需要为每个站点配一个 Bearer token,而这个 token 不能直接放进静态站点的前端 JS 里。这个 Worker 把 token 存成 secret,只对外暴露几个只读、带缓存的接口,任何静态前端都能拿到干净的 JSON,而永远看不到 token 本身。

## API

| 接口 | 说明 |
|---|---|
| `GET /health` | 服务健康检查 |
| `GET /:site/summary?days=30` | 过去 N 天(滚动窗口)的总浏览量/事件数 |
| `GET /:site/summary?range=today\|month\|all` | 按自然周期统计:今天至今、本自然月至今、全部时间(从 GoatCounter 开始记录这个站点算起——用 token 的 `/api/v0/me` 里的 `created_at` 锚定起始时间,不是瞎猜的日期) |
| `GET /:site/timeseries?days=30` | 按天的浏览量序列——给 sparkline 或折线图用 |
| `GET /:site/top-pages?days=30&limit=10` | 浏览量最高的 N 篇文章 |
| `GET /:site/breakdown/:kind?days=30&limit=10` | 取 `toprefs`(来源)、`browsers`、`systems`(操作系统)、`locations`(地区)、`sizes`(设备类型)其中一种的 Top N。`:kind` 只认这个白名单,其他值返回 400。 |

`:site` 是你在 `GC_SITES` secret(见下文)里自定义的 key,调用方永远拿不到背后真实的 GoatCounter code 或 token。

`breakdown` 每一项是 `{ label, count }`,`label` 优先取 GoatCounter 的 `name`,取不到就退回 `id`,**可能是空字符串**——比如"直接访问/其他"来源、或者未识别的浏览器。`sizes` 这一种的 `name` 永远是空,真正的标签在 `id`(`phone`/`tablet`/`desktop`/`desktophd`/`unknown`)里。空 label 具体怎么展示,由你自己的前端决定,这个 Worker 不替你编造文案。

**没有独立访客(UV)数据。** 这个 token 用到的 GoatCounter 基础统计 API,`/api/v0/stats/total` 和 `/api/v0/stats/hits` 都只暴露浏览量(PV),没有单独的"独立访客数"字段。这里所有的 `total`/`daily`/`count` 都是浏览量,不是访客数。

## 配置

运行时变量(`wrangler.toml`):

```toml
[vars]
CACHE_TTL_SECONDS = "300"
ALLOWED_ORIGINS = "https://your-blog.example.com"
```

Secret(不进版本库):

```sh
wrangler secret put GC_SITES
# JSON 数组,例如:
# [{"key":"myblog","code":"mygoatcountercode","token":"gc-api-token"}]
```

本地开发时把 `.dev.vars.example` 复制成 `.dev.vars` 供 `wrangler dev` 使用。

## 开发

```sh
pnpm install
pnpm test
pnpm build
pnpm dev
```

## 现状

已部署,并在 2026-08-04 对照真实 GoatCounter 站点(blog.yasking.org)核实过,包括 `toprefs`/`browsers`/`systems`/`locations`/`sizes` 这几个 breakdown 接口:所有接口都用 `wrangler dev` 和线上部署做过端到端实测,`src/goatcounter.ts` 里的响应字段结构对照过真实返回值。`src/pages.test.ts`、`src/timeseries.test.ts`、`src/breakdown.test.ts` 把真实响应里的边界情况(未命名页面的 `title` 是 `""` 而不是 null、`weekly`/`monthly` 会出现在任意一天、"直接访问/其他"来源的 `name`/`id` 都是空)固化成了回归测试。如果 GoatCounter 改了 API,按 `AGENTS.md` 里的流程重新核实。

## License

MIT
