# 安巡智查前端（SWA-4.1）

企业演示请看[启动与验收](docs/企业演示与验收.md)和[后端接口清单](docs/后端接口清单.md)。双击 `start-enterprise.cmd` 或打开[本机企业工作台](http://127.0.0.1:5174/?demo=enterprise)。演示不访问真实业务服务。

安全法规查询与隐患核查协同前端工程，基于 React + TypeScript + Vite + Tailwind CSS，遵循 `SWA-4.1` 同源相对路径 `/inspection/api/` 协议，正式部署基址为 `/work/`。

---

## 一、统一入口与分工

| 用途 | 启动命令 / 访问地址 | 数据来源与隔离边界 |
| --- | --- | --- |
| **日常前端联调（支持热更新）** | `npm run dev:live` → `http://127.0.0.1:5173/work/` | 仅监听 `127.0.0.1:5173`，通过受控 Vite 安全代理转发 SWA-4.1 业务接口至固定目标 `http://127.0.0.1:18106`；保存源码自动热更新 |
| **离线演练（纯模拟数据）** | `npm run dev:fixture`（或别名 `npm run dev`）→ `http://127.0.0.1:5174/` | 仅使用 `src/dev/` 下本地模拟适配器，**绝不访问 18106 真实服务** |
| **已交付静态工作台** | `http://127.0.0.1:18106/work/` | 由 R5.1 后端托管已验收静态构建副本与真实业务 API |

> **端口保护**：`dev:live`（`5173`）与 `dev:fixture`（`5174`）均启用 `strictPort: true`，端口被占用时会直接明确报错退出，不会静默跳号。

---

## 二、开发联调代理安全边界（`config/liveApiProxy.ts`）

`npm run dev:live` 仅在开发服务模式下挂载代理中间件（**绝不打入生产构建**）：

1. **固定单一目标**：仅转发到 `http://127.0.0.1:18106`，浏览器不直连 QwenPaw Console 或大模型地址。
2. **严格路由与方法白名单**：仅放行以下 14 条 `SWA-4.1` 业务路径与方法，其余路径（管理、停服、版本查询 `/inspection/r51-version`、`/api/console/*`、路径穿越 `..` / `%2e`、`OPTIONS`/`PUT`/`DELETE`）一律就地拒绝：
   - `GET`：`/inspection/api/capabilities`、`/inspection/api/state`、`/inspection/api/parts`、`/inspection/api/file`
   - `POST`：`/inspection/api/new`、`/inspection/api/ask`、`/inspection/api/stop`、`/inspection/api/upload`、`/inspection/api/paste`、`/inspection/api/remove`、`/inspection/api/save`、`/inspection/api/decide`、`/inspection/api/restore`、`/inspection/api/export`
3. **先验原始头、再适配上游**：先校验原始 `Host`（严格 `127.0.0.1:5173`）、`Origin`、`Referer` 与 `Sec-Fetch-Site`（拒绝 `cross-site` / `same-site`），`POST` 强制要求同源 `Origin: http://127.0.0.1:5173` 与 `X-Inspection: 1`；全部通过后才适配上游 `Host`/`Origin`，且不添加任何 `Access-Control-Allow-*` 跨域放行头。
4. **完整透传业务载荷**：保留查询参数、`multipart/form-data` 上传边界与二进制下载响应头（`Content-Disposition`、`Content-Type` 等）；后端不可达时明确返回 `502 UPSTREAM_UNREACHABLE`，绝不自动降级为模拟数据。

---

## 三、目录与客户端分层

- `config/liveApiProxy.ts`：`dev:live` 专用安全代理与白名单守卫（不进入 `dist/`）。
- `src/services/swaClient.ts`：统一同源 `/inspection/api/` 客户端（`createSwaHttpTransport`）及按业务域划分的门面（`createSwaDomainApi`：`system` / `conversation` / `evidence` / `materials` / `draft` / `exports`）。
- `src/store/SwaContext.tsx`：任务隔离、未确认收件硬锁、双视角状态与运行环境状态管理。
- `src/utils/`：安全 Markdown 解析（`safeMarkdown.ts`）、办公/原文复制（`responseCopy.ts`）、提示分类聚合与跨视图去重（`noticeSystem.ts`）、统一异常分类与脱敏（`errorRecovery.ts`）、回答展示视图模型（`responsePresenter.ts`）、诚实运行环境识别（`runtimeEnv.ts`）。
- `src/components/swa/`：安全渲染、统一提示横幅、对话栏、材料/底稿/附件/导出面板与工作区外壳。
- `src/dev/` 与 `scripts/fixtures/`：仅限 `fixture` 模式与隔离测试使用，`build:live` 通过编译期常量 `__SWA_APP_MODE__ === 'live'` 完整裁剪，确保零泄漏。

---

## 四、常用校验与构建命令

```bash
# 1. 启动日常真实联调（http://127.0.0.1:5173/work/ -> 127.0.0.1:18106）
npm run dev:live

# 2. 启动离线模拟演练（http://127.0.0.1:5174/）
npm run dev:fixture

# 3. 自动化校验
npm run verify:proxy   # Vite 安全代理白名单、外站拒绝、流式上传/下载与离线 502 校验
npm run verify:swa     # SWA-4.1 客户端与多轮隔离校验
npm run verify:ux      # 全局回答呈现、安全 Markdown、提示聚合与异常恢复校验
npm run verify:rules   # 业务规则、引用核对与零泄漏规则校验

# 4. 演练与正式构建（交付时务必以 build:live 结尾，保持 dist/ 为 /work/ 正式包）
npm run build:fixture
npm run build:live
```
