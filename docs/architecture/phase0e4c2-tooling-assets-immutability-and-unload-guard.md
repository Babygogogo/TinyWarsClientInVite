# Phase 0E-4c2：工具链堵漏、AllSkins 彻底隔离、缩略图租约、文本降级、不可变 Map 更新与 UnloadGuard 设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4c2**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `CommonProto.proto` / **零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` / **零** `langTextGenerator` / **零** `.exml` / **零** `AllSkins.json` 内容改动 / **零** `default.res.json` 改动 / **零** `index.html` 改动 / **零** `internalBoard.ts` 与 `internalLegacy.ts` 改动；仅在 `src/internal.ts` 末尾追加 1 项 `AppSessions_UnloadGuard`）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4B / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（Client `refactor_for_ui_2`：`4d678135` + `ce0d2af6` + `e349052d` + `4a5ec195` + 本次 Phase 4 验收回写；Server `c1e2cc05` / Externals `bb8e78ed2` 零改动；详见 §8）。
>
> **前置基线**：`0A`～`0E-4c1`、`0D-1`～`0D-6b2` 已全部完成（Client `refactor_for_ui_2` @ `a2b04c53` / Server @ `c1e2cc05` / Externals @ `bb8e78ed2`）。
>
> **后续关联路线**：
> - `0D-6c`（轻量跨仓）：`Users_Utils` 前后端校验对齐（nickname `trim()`、Discord ID 规则、`guest_` 保留前缀统一）+ 表单 Proxy/Controller `silentErrorToast` 透传、`/api/bootstrap` `minClientVersion`/`protocolVersion` + 重连刷新 + 游客 `SilentLogin` 自动重登兜底、服务端 `StoreForUser.getUserStatistics()` TTL 缓存 + HTTP 压缩/安全头/受信任代理 `UseForwardedHeaders`（防 `CF-Connecting-IP` 伪造）/WS `Origin` 校验与全局/单 IP 连接上限（可选同步拆分 `ErrorText.{0,1,2}.json`）。
> - `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react`：开启 `jsx: "react-jsx"`、配 `eslint-plugin-react-hooks`、建立 Tailwind v4 `@theme` Token，启动 React-First 最小壳与垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（8 项）

基于 `TinyWarsClientInVite` 当前源码核实（基线 `a2b04c53`），在执行 `npm install react` 之前存在以下 8 项确定性工程与运行时缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **`utils/vite/inlineConstantMaps.ts` 存在别名/命名空间/直导绕过漏洞** | [inlineConstantMaps.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts#L64) 仅用 `FAST_PREFILTER_REGEX` 预筛 3 个命名空间名，且 [L288-L290](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts#L288-L290) 直接跳过 `ImportDeclaration` / `ExportDeclaration`；而 `load()`（[L445-L454](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts#L445-L454)）在生产构建期将 3 个源文件置空为 `Object.freeze({})` | 未来 `src/react/**/*.{ts,tsx}` 脱离手动 Barrel 后，若写出 `import { Lang_TextType as T } from "../internal.ts"`、`import * as Internal from "../internal.ts"` 或 `import { TextType } from "../lang/TextType.ts"`，会出现 **`tsc` 和 `vite dev` 全绿，但 `vite build` 生产包运行时静默变成 `undefined`**。 |
| 2 | **`eslint.config.ts` 缺少 `ignores` 与 Node/Browser/CJS 全局分区** | [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts#L7-L18) 未忽略 `dist/**`，且将 `globals.browser` 无差别套用到 `utils/**`、`tests/**`、`vite.config.ts`、`eslint.config.ts` 等 Node 脚本（其中 `utils/publisher/index.js`、`utils/fileCopier/*.js` 为 CommonJS） | 整仓运行 `npx eslint .` 会扫描编译产物并对 Node/CommonJS 脚本误报未定义全局与 `require` 规则。 |
| 3 | **`utils/publisher/index.js` 缺少替换命中校验、`rmSync` 缺 `force: true` 且无法单测** | [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js#L4), [L11-L32](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js#L11-L32)：3 处 `.replace(...)` 未断言命中次数；`fs.rmSync(releasePath, { recursive: true })` 缺 `force: true`；`publishConfig == null` 仅 `return`（exit code `0`）；顶层 `require("../../../TinyWarsExternals/utils/Publisher/PublishConfig")` 强耦合外部仓 | HTML 模板变动会静默发版错误版本；首次发布到空目标目录直接抛 `ENOENT`；配置缺失无失败退出码；无法零副作用编写单测。 |
| 4 | **`AllSkins.json`（1.78 MB）仍留在 Core `AssetLoader` 通配 glob 中** | [AssetLoader.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/AssetLoader.ts#L3-L12) 仅排除 `!../assets/resource/config/*.bin`，仍将 `AllSkins.json` 的 `?url` 映射打入 `core-*.js`；而该文件仅服务 Legacy 面板 | 纯 React 壳与 Board 层仍保留旧皮肤资产 URL 耦合，不符合 `0D-6a` 确立的 Core 资产洁净边界。 |
| 5 | **`VisualAssets_MapThumbnailRenderer` LRU 驱逐与 `clearCache()` 缺乏租约保护** | [MapThumbnailRenderer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/MapThumbnailRenderer.ts#L288-L300) 与 [L969-L977](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/MapThumbnailRenderer.ts#L969-L977) 超 128 条上限或 `clearCache()` 时立即 `URL.revokeObjectURL(entry.url)` | 未来 React 地图列表滚动渲染 `<img src={blobUrl}>` 或切换纹理/画质时，屏幕内仍挂载的缩略图会被挤出/吊销并立刻裂图。 |
| 6 | **`Helpers_Text.format()` 遇异常输入直接抛错** | [Text.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts#L39), [L53](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts#L53), [L85](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts#L85), [L102](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts#L102) 在缺参、非数字或非法/孤立 `%` 时直接 `throw new Error(...)`（既有单测 [lang-split-and-error-text.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/lang-split-and-error-text.test.mjs#L645-L664) 显式断言抛错） | React 渲染周期内若命中单条畸形多语言串或参数缺失，会击穿组件树导致整页白屏；且句中孤立 `%` 会连坐打断后续合法占位符。 |
| 7 | **`NormalMapModel` 7 处地图管理更新原地篡改缓存 Proto 实例** | [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L341-L377) 中 `updateOnMsgMmSetMapName`、`AddWarRule`、`DeleteWarRule`、`SetWarRuleName`、`SetWarRuleFixedTileTheme`、`SetWarRuleAvailability`、`SetMapTagIdFlags` 直接对 `getBriefData` / `getRawData` 返回实例调用 `.set*()` / `.push()` / `.splice()` | 既不产生新的 `ReadResource` 对象引用（React `useSyncExternalStore` 按 `Object.is` 判定无变化、**不重渲染**），也不持久化回写 IndexedDB。 |
| 8 | **`AppCore` 未在启动期并行预热 `SpriteManifest`，且无 URL 路由 SPA 缺乏 `beforeunload` 多源脏状态守卫** | [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L280-L306) 未并行调用 `VisualAssets_SpriteManifest.ensureInitialized()`；全仓零 `beforeunload` 监听 | 进入 React-First 壳后首批图标（CO 头像/玩家头像/勋章/地形单位）将承受二次瀑布流延迟；误刷新或关闭页签会静默清空地图编辑器（`MeEditorStore.isMapModified`）等未保存进度，也缺乏供未来 React 表单草稿复用的统一注册点。 |

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3A / 4B / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：工具链防线与 `AllSkins.json` 隔离边界** | **方案 A** | `AssetLoader` 排除 `!../assets/resource/AllSkins.json`；由 `LegacyUiShell.ts`（`legacy` chunk）独立 `import allSkinsUrl from "../assets/resource/AllSkins.json?url&no-inline"` 并注入 `ResManager.setLegacySkinsUrl(allSkinsUrl)`，`VersionController.getVirtualUrl("resource/AllSkins.json")` 优先返回注入 URL，实现 **`core-*.js` 与 `board-*.js` 双零 `AllSkins` 引用**；同步落地 `inlineConstantMaps.ts` 封堵 3 类绕过、`eslint.config.ts` 补 `ignores` 与 Node/Browser/CJS 分区、`utils/publisher/index.js` 严格替换断言与 `rmSync(..., { force: true })` 及可测抽取。 |
| **决策 2：`MapThumbnailRenderer` 租约与 `revoke` 策略** | **方案 A** | 保留既有 `renderMapRawDataThumbnail` / `renderWarDataThumbnail` 签名与单测 100% 兼容；新增幂等租约 API（`acquireMapRawDataThumbnail` / `acquireWarDataThumbnail` 返回 `MapThumbnailLease`，以及 `retainThumbnail`、`getActiveLeaseCount`）；按 `url` 维护引用计数，LRU 驱逐跳过 `refCount > 0` 条目，`clearCache()` 对活跃 URL 延迟至最后一次 `release()` 归零再 `revokeObjectURL`；归零后若缓存仍超限自动补做驱逐。 |
| **决策 3：`Helpers_Text.format()` 非抛错降级位置** | **方案 A** | `Helpers_Text.format()` 自身改为逐段非抛错安全降级 + `Logger.warn`（缺参数/非数字保留原占位符字面量、非法/尾部孤立 `%` 按单个字符消费并继续解析后续合法占位符、越界精度防 `RangeError`）；同步更新 `tests/lang-split-and-error-text.test.mjs` 对应断言。 |
| **决策 4：`NormalMapModel`、`SpriteManifest` 预热与 `UnloadGuard`** | **方案 B** | 新建独立 Core 模块 `src/appSessions/UnloadGuard.ts`（`AppSessions_UnloadGuard`，追加在 `src/internal.ts` 末尾，支持多源 `registerGuard(id, predicate)`）；`AppCore.bootstrap()` 新增 `prefetchSpriteManifest?: boolean`（默认 `true`，并行非阻塞预热 `VisualAssets_SpriteManifest.ensureInitialized()`）与 `enableUnloadGuard?: boolean`（默认 `true`，安装 `UnloadGuard` 并注册 `"meEditor"` 脏标谓词，在 `resetForTest()` 对称卸载复位）；`NormalMapModel` 7 处 `updateOnMsgMm*` 全部改为 `.clone()` 深拷贝 → 修改克隆体 → `await setBriefData` / `setRawData`（刷新引用并落盘 IDB），并配 AST 防回退守卫。 |
| **决策 5：本次交付边界与验收深度** | **方案 A（仅落盘文档）** | 本轮仅创建本文档，不改源码。后续实施阶段执行 4 个 Phase、新建 2 份 + 扩展 8 份测试与 AST 守卫、`npx eslint .` / `npm run check` / `npm test` / `npm run build` / `dist/` 依赖图与零 `AllSkins` 残留校验，以及真实 Chrome（`chrome-devtools-local` MCP）3 场景冒烟 E2E。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm 包，不新增 `src/react/**`。
- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json` 内容、`default.res.json`、`index.html` 改动。
- **零** `src/internalBoard.ts` 与 `src/internalLegacy.ts` 导出清单改动；`src/internal.ts` **仅允许**在末尾（L791 之后）追加 1 行 `export * as AppSessions_UnloadGuard from "./appSessions/UnloadGuard.ts";`。
- **严格保持** `AppSessions_DomainReadModelRegistry` 注册清单为 **`84` 项**（`AppSessions_UnloadGuard` **不得**注册进 `DomainReadModelRegistry`）、`KnownPanelOpenDataMap` = **`134` 项**、客户端 Push 监听 = **`23` 文件 / `97` 条唯一消息**、`CommonBlockPanel` 白名单 = **`8` 文件**、`LegacyUiShell.ts` 保持 **零** `Stages_BoardRuntime` 与 **零** `Ui_Utils_UiSizerHelpers` AST 引用（允许导入 `ResManager`）。
- **不涉及** `0D-6c` 中的任何跨仓/服务端事项；**不扩展**为全仓地毯式清理所有 Model 的原地 Proto 修改（仅处理 `NormalMapModel` 的 7 处 `updateOnMsgMm*`）。
- **不修改** 根 `README.md`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 核验与架构/时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 新建 Core | 1 | `src/appSessions/UnloadGuard.ts` | 新建多源 `beforeunload` 离页守卫模块（`AppSessions_UnloadGuard`） |
| 修改 Core Barrel | 1 | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L789-L791) | 末尾 L792 追加 `export * as AppSessions_UnloadGuard from "./appSessions/UnloadGuard.ts";` |
| 修改 Core | 5 | [src/helpers/AssetLoader.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/AssetLoader.ts#L3-L12) | `import.meta.glob` 增加 `"!../assets/resource/AllSkins.json"` |
| | | [src/helpers/Text.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts#L1-L110) | 导入 `Logger`；`format()` 改为逐段非抛错降级 + `Logger.warn`（含精度越界保护） |
| | | [src/normalMap/model/NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L341-L377) | 7 个 `updateOnMsgMm*` 改为 `.clone()` 不可变更新 + `await setBriefData` / `setRawData` |
| | | [src/visualAssets/MapThumbnailRenderer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/MapThumbnailRenderer.ts#L170-L310) | 保留 `render*` 兼容；新增 `acquire*`、`retainThumbnail`、`getActiveLeaseCount` 与延迟 `revokeObjectURL` |
| | | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L130-L150) | 新增 `prefetchSpriteManifest?` 与 `enableUnloadGuard?`；并行预热 `SpriteManifest`；安装/卸载 `UnloadGuard` 与 `"meEditor"` 脏标谓词 |
| 修改 Board | 1 | [src/ResManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ResManager.ts#L22-L227) | 新增 `setLegacySkinsUrl` / `getLegacySkinsUrl`；`VersionController.getVirtualUrl` 优先返回注入 URL；`resetForTest()` 复位 |
| 修改 Legacy | 1 | [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L1-L260) | 独立导入 `../assets/resource/AllSkins.json?url&no-inline`，在模块顶层与关键入口注入 `ResManager.setLegacySkinsUrl(allSkinsUrl)` |
| 修改工具/构建 | 3 | [utils/vite/inlineConstantMaps.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts#L24-L450) | 新增 `forbiddenImport` 与 `barrelPaths`；扩大 `FAST_PREFILTER_REGEX`；封堵直导/别名/命名空间导入绕过 |
| | | [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts#L1-L66) | 补 `ignores: ["dist/**", "**/node_modules/**"]` 与 Browser / Node / CommonJS / tests 分区 |
| | | [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js#L1-L61) | 抽取可测纯函数（`replaceRequired` / `patchIndexHtml` / `copyDistToRelease` / `getVersion`）；`rmSync(..., { force: true })`；失败显式设 `process.exitCode = 1`；下沉 `PublishConfig` 依赖 |
| 新建测试 | 2 | `tests/unload-guard.test.mjs`<br>`tests/publisher.test.mjs` | 详见 §7.2 测试矩阵 |
| 扩展/适配测试 | 8 | [tests/constant-map-inlining.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/constant-map-inlining.test.mjs)<br>[tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs)<br>[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs)<br>[tests/map-thumbnail-renderer.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/map-thumbnail-renderer.test.mjs)<br>[tests/lang-split-and-error-text.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/lang-split-and-error-text.test.mjs)<br>[tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs)<br>[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 详见 §7.2 测试矩阵 |

> [!NOTE]
> `src/internalBoard.ts`、`src/internalLegacy.ts`、`index.html`、`vite.config.ts`、`package.json` **零改动**。

### 2.2 Tri-barrel 导出顺序、零 TDZ 与既有守卫核验

以下导出行号均已在基线 `a2b04c53` 仓内实测确认：

- [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts)：
  - L7：`export * as Logger from "./Logger.ts";`
  - L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
  - L380：`export * as VisualAssets_SpriteManifest from "./visualAssets/SpriteManifest.ts";`
  - L387：`export * as Helpers_Text from "./helpers/Text.ts";`
  - L791：`export * as AppSessions_MeEditorStore from "./appSessions/MeEditorStore.ts";`
  - 新增 L792：`export * as AppSessions_UnloadGuard from "./appSessions/UnloadGuard.ts";`
- [src/internalBoard.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalBoard.ts)：
  - L15：`export * as ResManager from "./ResManager.ts";`
  - L16：`export * as Stages_EgretHost from "./stages/EgretHost.ts";`

**零 TDZ 保证**：
- `Helpers_Text`（L387）晚于 `Logger`（L7），且仅在 `format()` 函数体内调用 `Logger.warn`，零顶层求值依赖。
- `AppSessions_UnloadGuard`（L792）仅依赖 `Logger`（L7），零顶层副作用；`AppSessions_AppCore`（L376）仅在 `bootstrap()` 与 `resetForTest()` 函数体内调用 `VisualAssets_SpriteManifest`（L380）、`AppSessions_MeEditorStore`（L791）与 `AppSessions_UnloadGuard`（L792），零 TDZ。
- `LegacyUiShell.ts`（`internalLegacy.ts`）从 `../internalLegacy.ts` 导入 `ResManager` 并以 `import allSkinsUrl from "../assets/resource/AllSkins.json?url&no-inline";` 声明资产 URL（受 [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L518-L526) 非 `.ts`/`.tsx` 放行与 [tests/module-loader.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/module-loader.mjs#L72-L88) `?url` 解析原生支持），零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` 引用。

### 2.3 目标架构拓扑图与关键链路时序图

```mermaid
flowchart TD
    subgraph Build["构建与工具链防线"]
        ICM["utils/vite/inlineConstantMaps.ts\n(拦截直导 / 别名 / barrel 命名空间)"]
        ESL["eslint.config.ts\n(ignores dist + Browser / Node / CJS / tests)"]
        PUB["utils/publisher/index.js\n(replaceRequired + rmSync force + exitCode)"]
    end

    subgraph Core["Core 层 (core-*.js, 零 AllSkins 引用)"]
        AL["Helpers_AssetLoader\n(排除 config/*.bin 与 AllSkins.json)"]
        TXT["Helpers_Text\n(逐段非抛错降级 + Logger.warn)"]
        NMM["NormalMapModel\n(7 处 updateOnMsgMm* clone + 持久化)"]
        MTR["MapThumbnailRenderer\n(render* 兼容 + acquire* 幂等租约)"]
        SM["VisualAssets_SpriteManifest\n(启动并行预热)"]
        UG["AppSessions_UnloadGuard (L792)\n(多源 beforeunload 守卫)"]
        MES["AppSessions_MeEditorStore"]
        AC["AppSessions_AppCore"]
    end

    subgraph Board["Board 层 (board-*.js, 零 AllSkins 引用)"]
        RM["ResManager\n(setLegacySkinsUrl / getVirtualUrl)"]
    end

    subgraph Legacy["Legacy 层 (legacy-*.js)"]
        LUS["UiBridges_LegacyUiShell\n(import AllSkins.json?url&no-inline)"]
        SKIN["AllSkins.json (1.78 MB 独立产物)"]
    end

    ICM -.->|"build 期 AST 校验"| Core
    ICM -.->|"build 期 AST 校验"| Board
    ICM -.->|"build 期 AST 校验"| Legacy
    LUS -->|"?url&no-inline"| SKIN
    LUS -->|"setLegacySkinsUrl(url)"| RM
    AL -.->|"不含 AllSkins.json"| SKIN
    AC -->|"prefetchSpriteManifest"| SM
    AC -->|"install + registerGuard('meEditor')"| UG
    MES -->|"isActive && isMapModified"| UG
```

```mermaid
sequenceDiagram
    participant List as "未来 React 地图列表"
    participant MTR as "MapThumbnailRenderer"
    participant BE as "Canvas / Blob Backend"

    List->>MTR: "acquireMapRawDataThumbnail(map1)"
    MTR->>BE: "createUrl(blob1) -> url1"
    Note over MTR: "同一同步微任务内先 retain(url1) 再 _storeInCache(k1, url1)\n(杜绝并发 clearCache TOCTOU)"
    MTR-->>List: "lease1 { url: url1, release() } (refCount=1)"

    Note over List,MTR: "场景 A: 列表滚动触发 LRU 超限 (maxEntries=1)"
    List->>MTR: "acquireMapRawDataThumbnail(map2)"
    MTR->>MTR: "_evictExcessEntries(): url1 refCount=1 -> 跳过驱逐"
    MTR-->>List: "lease2 { url: url2, release() } (cache.size=2 暂超限)"

    Note over List,MTR: "场景 B: 切换画质调用 clearCache()"
    List->>MTR: "clearCache()"
    MTR->>MTR: "移出 _cache；url1 / url2 均 refCount=1\n记入 _pendingRevokeByUrl (不立即裂图)"

    Note over List,MTR: "场景 C: 组件卸载释放租约"
    List->>MTR: "lease1.release() (幂等)"
    MTR->>MTR: "url1 refCount: 1->0，命中 _pendingRevokeByUrl"
    MTR->>BE: "revokeUrl(url1)"
    List->>MTR: "lease1.release() (二次调用)"
    MTR-->>List: "no-op (不重复扣减)"
```

---

## 3. 改造项 1：构建/工具链防线与 `AllSkins.json` 彻底隔离（决策 1A）

### 3.1 [utils/vite/inlineConstantMaps.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts)

1. 扩展违规类型：
   ```ts
   export type ConstantMapViolationKind =
       | "unknownMember"
       | "dynamicAccess"
       | "escapedReference"
       | "forbiddenImport";
   ```
2. 扩大 `FAST_PREFILTER_REGEX`，避免直导/命名空间导入在预筛阶段被静默漏检：
   ```ts
   const FAST_PREFILTER_REGEX = /\b(?:Utils_ServerErrorCode|Utils_ClientErrorCode|Lang_TextType|ServerErrorCode|ClientErrorCode|TextType)\b|import\s*\*\s*as/;
   ```
3. 在 `ConstantMapRegistry` 中新增 `readonly barrelPaths: ReadonlySet<string>`（存放 `internal.ts` / `internalBoard.ts` / `internalLegacy.ts` 归一化绝对路径），由 `loadConstantMapsFromSources()` 一并构建。
4. 新增相对路径解析辅助函数 `_resolveRelativeTarget(fromFilePath, specifier)`（`specifier.startsWith(".")` 时 `normalizePath(path.resolve(path.dirname(fromFilePath), stripQueryAndHash(specifier)))`，否则返回 `null`）。
5. 在 `transformConstantMapReferences` 的 `visit(node)` 中，**不再直接 `return` 跳过 `ImportDeclaration` / `ExportDeclaration`**，改为精确检测 3 类绕过（同时保持纯类型导入/重导出合法放行）：
   - **绕过 A（直接值导入/重导出/动态导入 3 个常量源文件）**：
     - `ImportDeclaration` 解析目标命中 `registry.byPath`：若 `!node.isTypeOnly` 且并非“无默认导入、无命名空间导入、且为非空 named specifiers 全部 `isTypeOnly === true`”（例如 `import { TextType } from "../lang/TextType.ts"`、`import * as T from "../lang/TextType.ts"`、`import "../lang/TextType.ts"`）→ 报 `forbiddenImport`。
     - `ExportDeclaration`（带 `moduleSpecifier`）解析目标命中 `registry.byPath` 且 `!node.isTypeOnly` 且并非“named exports 全部 `isTypeOnly === true`” → 报 `forbiddenImport`。
     - 动态 `import("...")`（`ts.isCallExpression` 且 `node.expression.kind === ts.SyntaxKind.ImportKeyword` 且首个参数为 `ts.StringLiteral`）解析目标命中 `registry.byPath` → 报 `forbiddenImport`。
   - **绕过 B（命名导入/重导出别名重命名）**：
     - `ImportSpecifier`（外层 `!importDecl.isTypeOnly` 且 `!specifier.isTypeOnly`）：若 `specifier.propertyName != null` 且 `registry.byNamespace.has(specifier.propertyName.text)`（如 `import { Lang_TextType as T } from "../internal.ts"`）→ 报 `forbiddenImport`。
     - `ExportSpecifier`（带 `moduleSpecifier` 命中 `registry.barrelPaths`，且外层 `!exportDecl.isTypeOnly` 且 `!specifier.isTypeOnly`）：若 `registry.byNamespace.has((specifier.propertyName ?? specifier.name).text)` 且 `specifier.propertyName != null`（如 `export { Lang_TextType as T } from "../internal.ts"`）→ 报 `forbiddenImport`。
   - **绕过 C（对三份 Barrel 做命名空间整体导入）**：
     - `ImportDeclaration` 解析目标命中 `registry.barrelPaths` 且 `!node.isTypeOnly` 且 `node.importClause?.namedBindings != null` 且 `ts.isNamespaceImport(node.importClause.namedBindings)`（如 `import * as Internal from "../internal.ts"`）→ 报 `forbiddenImport`。
   - 检查完 `ImportDeclaration` / `ExportDeclaration` 后立即 `return`（不把导入语句里的 `Utils_ServerErrorCode` / `Lang_TextType` 误报为 Case 4 `escapedReference`）。
   - **放行清单**：`registry.skippedPaths`（3 份 barrel 与 3 份源文件自身）、`import type { ... }`、`import { type Lang_TextType as LT }`、`export type { ... }`、标准 `import { Lang_TextType, Utils_ServerErrorCode, Utils_ClientErrorCode } from "../internal.ts"`。
   - **已核查基线**：仓内 `src/**/*.ts`（除 `proto/` 与三份 barrel）目前 **0 处**命中上述 3 类禁令，零存量破坏。

### 3.2 [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts)

按以下分区调整（完整保留既有 `src/react/**/*.{ts,tsx}` 放宽分区与核心规则）：

1. 首项追加全局忽略：
   ```ts
   {
       ignores : ["dist/**", "**/node_modules/**"],
   },
   ```
2. 将浏览器全局限定到前端源码 `src/**/*.{ts,tsx}`（`globals.browser`）。
3. 为 Root 配置与 ESM 工具/测试（`vite.config.ts`、`eslint.config.ts`、`utils/vite/**/*.ts`、`tests/**/*.{js,mjs,ts}`）配置 `globals.node`。
4. 为 CommonJS 脚本（`utils/publisher/**/*.js`、`utils/fileCopier/**/*.js`）显式配置：
   ```ts
   {
       files           : ["utils/publisher/**/*.js", "utils/fileCopier/**/*.js"],
       languageOptions : {
           sourceType : "commonjs",
           globals    : globals.node,
       },
       rules : {
           "@typescript-eslint/no-require-imports" : "off",
       },
   },
   ```
5. **存量测试风格防噪音**：若实施期运行 `npx eslint .` 发现存量 `tests/*.mjs`（140+ 份）大面积触发 `indent` / `key-spacing` / `semi` 等历史格式差异，在 `tests/**/*.{js,mjs,ts}` 分区仅放宽纯格式类规则（保留 `no-unused-vars` / `no-undef` / `@typescript-eslint/no-shadow` 等语义检查），**严禁**为了过 lint 而批量重排存量测试文件。

### 3.3 [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js)

保持 CommonJS（因 `utils/publisher/package.json` 无 `"type": "module"`），改造如下：

1. 将顶层 `require("../../../TinyWarsExternals/utils/Publisher/PublishConfig")` 下沉至 `main()` 内（避免测试 `require("../utils/publisher/index.js")` 时依赖外部仓路径或触发副作用）。
2. 抽取并导出以下纯函数（`module.exports = { replaceRequired, patchIndexHtml, copyDistToRelease, getVersion, main };`）：
   - `replaceRequired(content, pattern, replacement, label)`：将 `pattern` 标准化为带 `g` 标志的正则（或对字符串做 `split` 精确计数），严格断言命中次数 `=== 1`；若 `0` 次或 `> 1` 次则抛出明确 `Error`（含 `label` 与实际命中数）。
   - `patchIndexHtml(html, { clientVersion, gameVersion, gameName })`：通过 `replaceRequired` 依次精确替换：
     - `/window\.CLIENT_VERSION\s*=\s*"[^"]*";/g` → `` `window.CLIENT_VERSION = "${clientVersion}";` ``
     - `/window\.GAME_VERSION\s*=\s*"[^"]*";/g` → `` `window.GAME_VERSION = "${gameVersion}";` ``
     - `/<title>TinyWars<\/title>/g` → `` `<title>${gameName}</title>` ``
   - `copyDistToRelease(distPath, releasePath, fsImpl = fs)`：
     ```js
     fsImpl.rmSync(releasePath, { recursive: true, force: true });
     fsImpl.mkdirSync(releasePath, { recursive: true });
     fsImpl.cpSync(distPath, releasePath, { recursive: true });
     ```
   - `getVersion(date = new Date())`：保留既有 `YY.MMDD.HHMM` 输出格式。
3. CLI 入口守卫：
   - `if (require.main === module) { main().catch(err => { console.error(err); process.exitCode = 1; }); }`
   - 当 `publishConfig == null` 时打印错误并显式设置 `process.exitCode = 1`（修复原代码静默返回 exit code `0`）。

### 3.4 `AllSkins.json` 从 Core 剥离并归位 Legacy（`AssetLoader` + `ResManager` + `LegacyUiShell`）

1. **[src/helpers/AssetLoader.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/AssetLoader.ts#L3-L12)**：
   - `import.meta.glob` 过滤数组新增 `"!../assets/resource/AllSkins.json"`（紧跟 `"!../assets/resource/config/*.bin"`）。
2. **[src/ResManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ResManager.ts)**：
   - 新增模块态 `let _legacySkinsUrl: string | null = null;`。
   - 新增导出函数：
     ```ts
     export function setLegacySkinsUrl(url: string | null): void {
         _legacySkinsUrl = ((typeof url === "string") && (url.length > 0)) ? url : null;
     }

     export function getLegacySkinsUrl(): string | null {
         return _legacySkinsUrl;
     }
     ```
   - `VersionController.getVirtualUrl(url: string)` 更新为：
     ```ts
     public getVirtualUrl(url: string): string {
         const normalized = url.replace(/^\/+/, "");
         if (normalized === ALL_SKINS_FILENAME) {
             if (_legacySkinsUrl != null) {
                 return _legacySkinsUrl;
             }
             Logger.error(`ResManager.VersionController: legacy skins URL is not registered for ${ALL_SKINS_FILENAME}`);
             return "";
         }
         return Helpers_AssetLoader.getAssetUrl(url);
     }
     ```
   - `ensureLegacySkinsLoaded()` 保持调用 `adapter.getResByUrl<Record<string, Ui_Types_UiSkin.UiSkin>>(ALL_SKINS_FILENAME)`（100% 兼容 Egret `.json` 扩展名识别与 [tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs#L353)）。
   - `resetForTest()` 同步复位 `_legacySkinsUrl = null;`。
3. **[src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)**：
   - 顶部增加 `import allSkinsUrl from "../assets/resource/AllSkins.json?url&no-inline";`，并从 `../internalLegacy.ts` 导入 `ResManager`。
   - 新增 `function _registerLegacySkinsUrl(): void { ResManager.setLegacySkinsUrl(allSkinsUrl); }`。
   - 在模块求值期调用一次，并在 `install()`、`ensureLegacyEmbeddedReady()`、`startLegacyApp()` 与 `openPanelById()` 入口处调用 `_registerLegacySkinsUrl()`（防止单测调用 `ResManager.resetForTest()` 后丢失注入）。

---

## 4. 改造项 2：`VisualAssets_MapThumbnailRenderer` 幂等租约与延迟 revoke（决策 2A）

目标文件：[src/visualAssets/MapThumbnailRenderer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/MapThumbnailRenderer.ts)。

### 4.1 新增导出类型与 API

```ts
export interface MapThumbnailLease extends MapThumbnailResult {
    readonly release : () => void;
}

export function retainThumbnail(result: Pick<MapThumbnailResult, "url"> | string): () => void;
export function getActiveLeaseCount(url?: string): number;

export function acquireMapRawDataThumbnail(
    mapRawData         : MapRawData,
    gameConfig         : GameConfigs_GameConfig.GameConfig,
    overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options?           : MapThumbnailOptions,
): Promise<MapThumbnailLease | null>;

export function acquireWarDataThumbnail(
    warData            : SerialWar,
    showInitialWarData : boolean,
    overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options?           : MapThumbnailOptions,
): Promise<MapThumbnailLease | null>;
```

- 既有 `renderMapRawDataThumbnail` / `renderWarDataThumbnail` 返回 `Promise<MapThumbnailResult | null>` 签名与语义 100% 保持不变（包括 `maxEntries === 0` 下不立即 revoke 返回 URL 的既有行为）。

### 4.2 按 `url` 记账与延迟 revoke 状态机

新增模块态：
- `const _leaseCountByUrl = new Map<string, number>();`
- `const _pendingRevokeByUrl = new Map<string, ThumbnailRenderBackend>();`（绑定创建该 URL 时的 `backend` 实例，避免 `setBackendForTest` 切换后错调新 backend）。

核心不变量：
1. **`_retainUrl(url: string): () => void`**：
   - 将 `_leaseCountByUrl.get(url) ?? 0` 加 `1`；
   - 返回严格幂等的 `release()` 函数（内部用 `let isReleased = false` 保护，二次调用为 no-op）；
   - 当计数归零（`next <= 0`）：
     1. `_leaseCountByUrl.delete(url);`
     2. 若 `_pendingRevokeByUrl.has(url)`，取出 `pendingBackend` 并从 `_pendingRevokeByUrl` 删除，立即调用 `_revokeCachedUrl(pendingBackend, url)`；
     3. 若 `_cache.size > _maxCacheEntries`，调用 `_evictExcessEntries()` 补做回收。
2. **`_scheduleOrRevokeUrl(backend, url)`**：
   - 若 `(_leaseCountByUrl.get(url) ?? 0) > 0`，记录 `_pendingRevokeByUrl.set(url, backend)` 延迟释放；
   - 否则直接调用 `_revokeCachedUrl(backend, url)`。
3. **`_evictExcessEntries()`**：
   - 按 `_cache` 插入/LRU 顺序遍历候选键，跳过 `(_leaseCountByUrl.get(entry.url) ?? 0) > 0` 的活跃条目，仅驱逐无租约的最旧条目；
   - 遍历完仍无可驱逐条目时立即 `break`（绝不死循环，允许 `_cache.size` 临时大于 `_maxCacheEntries`，待 `release()` 归零后收口）。
4. **`clearCache()`**：
   - 递增 `_cacheGeneration`，清空 `_cache` 与 `_inFlight`，对所有移出缓存的条目走 `_scheduleOrRevokeUrl(_backend, entry.url)`（活跃条目不立即裂图，非活跃条目立即 revoke）。
5. **`_acquireWithCache`（零 TOCTOU 竞态）**：
   - 缓存命中时：同一同步步骤内 `_touchLruEntry(cacheKey, cached)` + `_retainUrl(cached.url)` 返回冻结 `MapThumbnailLease`。
   - 并发未命中时：共享既有 `_inFlight` Promise；在 `producer` 返回且通过 `generation === _cacheGeneration` 校验的同一同步微任务内，**先调用 `_retainUrl(result.url)` 再调用 `_storeInCache(cacheKey, result)`**，确保即使并发发生 `clearCache()` 或 `_maxCacheEntries` 收缩，也不会在 `acquire*` 返回前抢先 revoke。
   - 对未入 `_cache` 的临时结果（`cacheKey == null` 即 ephemeral，或 `_maxCacheEntries === 0`）：`acquire*` 将 `(result.url, backend)` 同步记入 `_pendingRevokeByUrl` 并同步 `_retainUrl(result.url)`，从而保证在最后一次 `release()` 归零时自动 revoke 该临时 `blob:` URL（零泄漏）。
6. **`retainThumbnail(resultOrUrl)`**：支持为既有 `render*` 返回值显式补挂租约；若传入空串返回 no-op 释放函数。
7. **`getActiveLeaseCount(url?)`**：传入 `url` 返回该 URL 当前租约计数；不传返回全部活跃 URL 的总租约数。
8. **`resetForTest()`**：清空 `_leaseCountByUrl`，对残留 `_pendingRevokeByUrl` 执行 `_revokeCachedUrl` 并清空，确保单测零泄漏。

---

## 5. 改造项 3：`Helpers_Text.format()` 逐段非抛错降级（决策 3A）

目标文件：[src/helpers/Text.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts)。

1. 顶部从 `../internal.ts` 导入 `Logger`（`Logger` 位于 L7，`Helpers_Text` 位于 L387，零 TDZ）。
2. 在 `format(...args)` 循环中，全部异常路径改为非抛错安全降级 + `Logger.warn(...)`：
   - **缺参数（`rawArg == null`）**：调用 `Logger.warn(...)`，将 `placeholderMatch[0]` 原样 push 进 `o`，推进 `f = f.substring(placeholderMatch[0].length)` 并 `continue`。
   - **数值占位符收到非数字（`Number.isNaN(num)`）**：调用 `Logger.warn(...)`，将 `placeholderMatch[0]` 原样 push 进 `o`，推进 `f = f.substring(placeholderMatch[0].length)` 并 `continue`。
   - **精度越界（防 `RangeError`）**：对 `specifier === "e"` 或 `"f"` 且 `precision != null`，若 `precision < 0 || precision > 100`，调用 `Logger.warn(...)`，原样保留 `placeholderMatch[0]` 并推进 `continue`。
   - **`switch (specifier)` 的 `default` 防御分支**：调用 `Logger.warn(...)`，原样保留 `placeholderMatch[0]` 并推进 `continue`。
   - **非法占位符或尾部孤立 `%`**（正则未命中 literal / `%%` / placeholder 时）：调用 `Logger.warn(...)`，仅消费单个字符（`o.push(f.charAt(0)); f = f.substring(1);`）并 `continue`，确保 `"50% done %s"` + `"ok"` 输出 `"50% done ok"`，既不死循环也不丢弃后续合法占位符。
3. 同步更新 [tests/lang-split-and-error-text.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/lang-split-and-error-text.test.mjs#L645-L664) 对应测试（改为断言非抛错 + 精确降级输出 + `Logger.warn` 调用，并补充混合句、尾部孤立 `%` 与越界精度断言）。

---

## 6. 改造项 4：`NormalMapModel` 不可变更新、`AppCore` 预热与 `AppSessions_UnloadGuard`（决策 4B）

### 6.1 [src/normalMap/model/NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L341-L377)

已核实 `NormalMapBriefData.prototype.clone()`（[NormalMapBriefData.ts:304](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/proto/schema/CommonProto/Map/NormalMapBriefData.ts#L304)）与 `MapRawData.prototype.clone()`（[MapRawData.ts:470](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/proto/schema/CommonProto/Map/MapRawData.ts#L470)）均原生返回精确类型的深拷贝（内部 `decode(encode())`），零新增导入。

7 个 `updateOnMsgMm*` 方法逐一改为不可变克隆更新并持久化：

| 方法 | 改造语义 |
| :--- | :--- |
| `updateOnMsgMmSetMapName` | 若 `mapBriefData` 存在：`const nextBrief = mapBriefData.clone(); nextBrief.setMapNameArray(mapNameArray.map(v => v.clone())); await setBriefData(normalMapId, nextBrief);`；若 `mapRawData` 存在：同法克隆 `nextRaw` 并 `await setRawData(normalMapId, nextRaw);` |
| `updateOnMsgMmAddWarRule` | 读取 `mapRawData`（不存在时 `Helpers_Misc.getExisted` 保持既有行为）→ `const nextRaw = mapRawData.clone(); nextRaw.getTemplateWarRuleArray().push(templateWarRule.clone()); await setRawData(normalMapId, nextRaw);` |
| `updateOnMsgMmDeleteWarRule` | 读取 `mapRawData` → 先查 `index`（`< 0` 直接 `return`，避免无意义克隆与写盘）→ `const nextRaw = mapRawData.clone(); nextRaw.getTemplateWarRuleArray().splice(index, 1); await setRawData(normalMapId, nextRaw);` |
| `updateOnMsgMmSetWarRuleName` | 读取 `mapRawData` → 先确认存在匹配 `ruleId`（否则直接 `return`）→ `const nextRaw = mapRawData.clone(); nextRule.setRuleNameArray(data.getRuleNameArray().map(v => v.clone())); await setRawData(normalMapId, nextRaw);` |
| `updateOnMsgMmSetWarRuleFixedTileTheme` | 读取 `mapRawData` → 先确认存在匹配 `ruleId`（否则直接 `return`）→ `const nextRaw = mapRawData.clone(); nextRule.createIfNotExistsWarRuleCommonData().setFixedTileTheme(data.getTileTheme()); await setRawData(normalMapId, nextRaw);` |
| `updateOnMsgMmSetWarRuleAvailability` | 读取 `mapRawData` → 先确认存在匹配 `ruleId`（保留原 `getExisted` 错误语义）→ `const nextRaw = mapRawData.clone(); nextRule.setRuleAvailability(data.getAvailability()?.clone() ?? null); await setRawData(normalMapId, nextRaw);` |
| `updateOnMsgMmSetMapTagIdFlags` | 读取 `mapRawData` → `const nextRaw = mapRawData.clone(); nextRaw.setMapTagIdFlags(data.getMapTagIdFlags()); await setRawData(normalMapId, nextRaw);` |

### 6.2 新建 Core 模块 `src/appSessions/UnloadGuard.ts`（`AppSessions_UnloadGuard`）

- 登记位置：[src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 末尾 L792：`export * as AppSessions_UnloadGuard from "./appSessions/UnloadGuard.ts";`。
- 边界归属：位于 `src/appSessions/` 下，自动落入 [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 的 `BOUNDARY_PREFIXES` 零 Egret 扫描。
- **红线**：**不得**注册进 `AppSessions_DomainReadModelRegistry`（保持 `84` 项不变）。

完整接口契约：

```ts
export type UnloadGuardPredicate = () => boolean;

export interface BeforeUnloadEventLike {
    preventDefault : () => void;
    returnValue?   : unknown;
}

export interface UnloadGuardRuntimeAdapter {
    addBeforeUnloadListener : (listener: (event: BeforeUnloadEventLike) => void) => () => void;
}

export function registerGuard(id: string, isDirty: UnloadGuardPredicate): () => void;
export function hasDirtyGuard(): boolean;
export function getDirtyGuardIds(): readonly string[];
export function getRegisteredGuardCount(): number;
export function install(): () => void;
export function isInstalled(): boolean;
export function setRuntimeAdapterForTest(adapter: Partial<UnloadGuardRuntimeAdapter> | null): void;
export function resetForTest(): void;
```

核心不变量：
- `registerGuard(id, isDirty)`：空串 `id` 或重复 `id` 抛明确 `Error`（对齐 `DomainReadModelRegistry`）；返回幂等且 token-safe 的注销函数（仅当 `_guards.get(id) === entry` 时删除，防旧 disposer 误删重注册条目）。
- `hasDirtyGuard()` / `getDirtyGuardIds()`：遍历快照并逐个在 `try / catch` 内求值谓词；单个谓词抛错仅 `Logger.warn` 并视为 `false`，绝不影响其余守卫。
- `_onBeforeUnload(event)`：**仅**在 `hasDirtyGuard() === true` 时调用 `event.preventDefault()` 并设置 `event.returnValue = ""`；干净状态下**绝不**触碰 `event.preventDefault()` 或 `event.returnValue`（避免误弹窗及破坏浏览器 BFCache）。
- `install()`：幂等挂载单一 `beforeunload` 监听器；返回幂等卸载函数（卸载仅释放本次安装句柄，再次 `install()` 可正常重挂）。
- `resetForTest()`：卸载监听器、清空全部守卫 Map、恢复 `_defaultRuntimeAdapter`。

### 6.3 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)

1. 从 `../internal.ts` 导入 `AppSessions_UnloadGuard` 与 `VisualAssets_SpriteManifest`。
2. `AppCoreBootstrapOptions` 新增 2 个可选字段：
   - `prefetchSpriteManifest?: boolean;`（默认 `true`）
   - `enableUnloadGuard?: boolean;`（默认 `true`）
3. 在 `bootstrap()` 中（与 [L284-L300](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L284-L300) 的 `fetchHttpBootstrap()` 和 `LocalData_Storage.init()` 并行）：
   ```ts
   if (options.prefetchSpriteManifest !== false) {
       void Promise.resolve(VisualAssets_SpriteManifest.ensureInitialized?.()).catch(() => {
           // Defensive swallow; SpriteManifest already logs warnings and resolves false.
       });
   }
   ```
4. 在 `bootstrap()` 安装 `AppSessions_MeEditorStore`（[L392](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L392)）之后：
   - 先清理旧的 `_unregisterMeEditorUnloadGuard` 与 `_uninstallUnloadGuard`；
   - 若 `options.enableUnloadGuard !== false`：
     ```ts
     _uninstallUnloadGuard = AppSessions_UnloadGuard.install();
     _unregisterMeEditorUnloadGuard = AppSessions_UnloadGuard.registerGuard(
         "meEditor",
         () => {
             const snap = AppSessions_MeEditorStore.getSnapshot();
             return snap.isActive && snap.isMapModified;
         },
     );
     ```
5. `AppCore.resetForTest()`（[L452-L545](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L452-L545)）对称清理 `_unregisterMeEditorUnloadGuard`、`_uninstallUnloadGuard` 并调用 `AppSessions_UnloadGuard.resetForTest?.()`。
   - 注：`VisualAssets_SpriteManifest` 预热自身具有幂等性，且其状态被多份视觉资产单测独立管理，因此 `AppCore.resetForTest()` **不**强行调用 `VisualAssets_SpriteManifest.resetForTest()`，避免意外抹掉其他测试已准备好的图集状态。

---

## 7. 分阶段施工计划、测试与 AST 守卫矩阵、产物核验与真机 E2E 方案

### 7.1 4 个 Phase 实施清单

- **Phase 1：构建工具链防线与 `AllSkins.json` 彻底隔离**
  - 修改 `utils/vite/inlineConstantMaps.ts`、`eslint.config.ts`、`utils/publisher/index.js`、`src/helpers/AssetLoader.ts`、`src/ResManager.ts`、`src/uiBridges/LegacyUiShell.ts`。
  - 门禁：`npm run check`。
- **Phase 2：Core 运行时与渲染安全加固**
  - 修改 `src/visualAssets/MapThumbnailRenderer.ts`、`src/helpers/Text.ts`、`src/normalMap/model/NormalMapModel.ts`；新建 `src/appSessions/UnloadGuard.ts`；末尾追加 `src/internal.ts` L792；修改 `src/appSessions/AppCore.ts`。
  - 门禁：`npm run check`。
- **Phase 3：单测矩阵、AST 守卫与 `dist/` 产物校验**
  - 新建 2 份 + 扩展 8 份测试（见 §7.2）。
  - 门禁：`npx eslint .`、`npm run check`、`npm run testEgretCircleRef`、全量 `npm test`、`npm run build` + `dist/` 校验。
- **Phase 4：真实 Chrome 3 场景冒烟 E2E 与验收结果回写**
  - 按 §7.3 完成 `vite dev` 与 `vite preview` 冒烟验证并回写 §8。

### 7.2 精确测试与 AST 守卫矩阵（新建 2 + 扩展 8）

| 测试文件 | 动作 | 覆盖 / 适配内容 |
| :--- | :-: | :--- |
| [tests/constant-map-inlining.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/constant-map-inlining.test.mjs) | 扩展 | 覆盖 3 类绕过负例（命名别名 `import { Lang_TextType as T } from "../internal.ts"`、barrel 命名空间 `import * as Internal from "../internal.ts"`、直接值导入/重导出/动态导入 `ServerErrorCode.ts`/`ClientErrorCode.ts`/`TextType.ts`）、`import type` 与 `{ type Lang_TextType as LT }` 正例放行、以及全仓 `src/` 0 违例扫描 |
| `tests/publisher.test.mjs` | 新建 | 覆盖 `patchIndexHtml` 成功替换、`CLIENT_VERSION`/`GAME_VERSION`/`<title>` 缺失或重复命中抛错、`copyDistToRelease` 目标目录不存在时不抛 `ENOENT`（`force: true`）且完整复制、`getVersion` 格式化 |
| [tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs) | 扩展 | 覆盖 `ResManager.setLegacySkinsUrl` / `getLegacySkinsUrl`、`VersionController.getVirtualUrl("resource/AllSkins.json")` 命中注入 URL、未注册时记错误并返回 `""`（不回落 Core glob）、`resetForTest()` 复位、以及 `LegacyUiShell` 加载后自动注入 |
| [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs) | 扩展 | 在 `dist/` 产物静态校验中新增断言：`dist/assets/core-*.js` 与 `dist/assets/board-*.js` 均**不含** `AllSkins` 字符串引用、`dist/assets/legacy-*.js` **包含** `AllSkins` 引用、`dist/assets/AllSkins-*.json` 存在；断言 `AppSessions_UnloadGuard` 归属 `internal.ts`（不在 `internalBoard.ts` / `internalLegacy.ts`） |
| [tests/map-thumbnail-renderer.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/map-thumbnail-renderer.test.mjs) | 扩展 | 覆盖 `acquireMapRawDataThumbnail` / `acquireWarDataThumbnail` 租约保护：LRU 超限跳过活跃条目、全活跃不死循环、`clearCache()` 延迟至最后一次 `release()` 再 revoke、`release()` 幂等、归零后自动补做超限驱逐、`maxEntries === 0` 与 ephemeral 在释放时自动 revoke、并发 `clearCache()` 零 TOCTOU、`retainThumbnail` 与 `getActiveLeaseCount`、`resetForTest()` 清理待 revoke URL |
| [tests/lang-split-and-error-text.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/lang-split-and-error-text.test.mjs) | 扩展 | 更新 `Helpers_Text.format()` 测试：断言缺参数、非数字、非法 `%q`、尾部孤立 `%`、混合句 `"50% done %s"` 与越界精度均**不抛错**、返回精确降级文本并触发 `Logger.warn` |
| [tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs) | 扩展 | 覆盖 `NormalMapModel` 全部 7 个 `updateOnMsgMm*` 方法：原缓存 Proto 实例零原地修改（`prevRef !== nextRef` 且原对象字段不变）、`BriefDataResource` / `RawDataResource` 快照引用刷新触发订阅回调、且同步持久化至 `StoreNormalMapBriefData` / `StoreNormalMapRawData`；无匹配 `ruleId` 时不冗余克隆写盘 |
| `tests/unload-guard.test.mjs` | 新建 | 覆盖 `registerGuard` 注册/重复 ID 拒收/空 ID 拒收/token-safe 幂等注销、多源谓词组合、单谓词抛错隔离、`beforeunload` 仅脏态调用 `preventDefault` 与设置 `returnValue = ""`（干净态零副作用保护 BFCache）、`install()` 幂等与卸载重挂、`resetForTest()` 全量清理 |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | 扩展 | 覆盖 `prefetchSpriteManifest` 默认并行预热与 `false` 关闭、`enableUnloadGuard` 默认注册 `"meEditor"` 并在 `MeEditorStore` `isActive && isMapModified` 时触发 `hasDirtyGuard() === true`、`enableUnloadGuard: false` 跳过安装、`resetForTest()` 对称卸载复位 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 扩展 | ① `matchedFiles` 显式断言包含 `'src/appSessions/UnloadGuard.ts'`；② 新增零白名单 AST 守卫（附正负合成用例）：禁止 `NormalMapModel.ts` 中 `updateOnMsgMm*` 对未克隆的 `getBriefData` / `getRawData` 返回值直接原地调用 `.set*()` / `.push()` / `.splice()`；③ 复核全部既有红线（`DomainReadModelRegistry` = `84`、`KnownPanelOpenDataMap` = `134`、Push = `23/97`、`CommonBlockPanel` = `8`、`LegacyUiShell` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`） |

### 7.3 关键陷阱与真实 Chrome（`chrome-devtools-local` MCP）冒烟 E2E 方案

**常见陷阱（7 条）**：
1. **`FAST_PREFILTER_REGEX` 漏筛**：若不把 `ServerErrorCode|ClientErrorCode|TextType` 与 `import\s*\*\s*as` 纳入预筛，直导与 barrel 命名空间导入会被直接短路跳过。
2. **`eslint.config.ts` 存量测试噪音**：`npx eslint .` 会同时扫描 `tests/*.mjs` 与 CommonJS 脚本；必须明确区分 `src/`、Node ESM、CommonJS 与 `tests/` 分区，严禁为过 lint 大面积重排 140+ 份存量测试。
3. **`utils/publisher/index.js` CommonJS 强约束**：`utils/publisher/package.json` 无 `"type": "module"`，须保持 CommonJS 且下沉 `require(PublishConfig)` 到 `main()` 内。
4. **`ResManager.resetForTest()` 抹除皮肤 URL**：`LegacyUiShell.ts` 除模块求值期外，必须在 `install()` / `ensureLegacyEmbeddedReady()` / `startLegacyApp()` / `openPanelById()` 入口重注册 `ResManager.setLegacySkinsUrl(allSkinsUrl)`。
5. **`MapThumbnailRenderer` 竞态与跨 backend revoke**：`acquire*` 必须在生成 `blob:` URL 且通过 generation 校验的同一同步微任务内**先 `retain` 再 `_storeInCache`**，防止并发 `clearCache()` 抢先 revoke；`_pendingRevokeByUrl` 必须保存生成时的 `backend` 引用。
6. **`UnloadGuard` 误弹窗与破坏 BFCache**：干净态下严禁调用 `event.preventDefault()` 或写入 `event.returnValue`；且绝不注册进 `DomainReadModelRegistry`（保持 `84` 项红线）。
7. **`AppCore.resetForTest()` 残留全局监听**：必须对称注销 `"meEditor"` 守卫、卸载 `beforeunload` 监听并调用 `AppSessions_UnloadGuard.resetForTest()`。

**自动化命令行验收清单**：
- `npx eslint .`（确认 `dist/**` 被忽略且 `0` error）
- `npm run check`（`tsc --noEmit`，`0` error）
- `npm run testEgretCircleRef`
- 定向运行 §7.2 全部 10 份测试文件
- 全量 `npm test`
- `npm run build`（`tsc && vite build`）及 `dist/` 静态核验（`core-*.js` 与 `board-*.js` 零 `AllSkins`、`legacy-*.js` 含 `AllSkins`、`AllSkins-*.json` 存在）

**真实 Chrome（`chrome-devtools-local` MCP）3 场景冒烟 E2E**（本地 `Twgs.MainServer` `DevelopmentA`，覆盖 `vite dev` 与 `vite preview`）：
1. **场景 1（启动预热与 `AllSkins` 按需链路）**：`vite preview` 完整冷启动至登录页与大厅，核查网络面板 `AllSkins-*.json` 仅在 Legacy 启动阶段成功拉取、无 404/控制台错误、`VisualAssets_SpriteManifest.getSnapshot().isInitialized === true`。
2. **场景 2（地图编辑器 `UnloadGuard` 真机验证）**：进入地图编辑器，未修改时核验 `AppSessions_UnloadGuard.hasDirtyGuard() === false`；落笔修改地图触发 `MeEditorStore.isMapModified === true` 后核验 `hasDirtyGuard() === true` 且派发合成 `new Event("beforeunload", { cancelable: true })` 会触发 `defaultPrevented === true`；退出/复位后核验 `hasDirtyGuard() === false`（零 DB 写盘脏数据）。
3. **场景 3（文本降级与无回归冒烟）**：在大厅 / 单机战局 / 弹窗切换间冒烟巡检，确认零未捕获异常、零控制台错误，验证完清理临时会话并停止本地临时服务。

---

## 8. Phase 4 验收结果记录（2026-12-30）

- **单仓提交基线（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / `CommonProto.proto` / 根 `README.md` 改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：
    - `4d678135`：设计与实施文档落盘。
    - `ce0d2af6`：Phase 1（强化 `inlineConstantMaps.ts` / `eslint.config.ts` / `utils/publisher/index.js`，并将 `AllSkins.json` 从 Core `AssetLoader` 剥离至 Legacy）。
    - `e349052d`：Phase 2（`MapThumbnailRenderer` 幂等租约与延迟 revoke、`Helpers_Text.format()` 非抛错逐段降级、`NormalMapModel` 7 处 `updateOnMsgMm*` 不可变克隆更新与持久化、新建 `AppSessions_UnloadGuard` 并追加至 `src/internal.ts` L792、接入 `AppCore.bootstrap()` 并行预热 `SpriteManifest` 与 `"meEditor"` 脏状态守卫）。
    - `4a5ec195`：Phase 3（补齐 §7.2 测试矩阵边界用例、修复本次改动文件 lint 问题并校验构建/产物门禁）。
    - 本次 Phase 4：完成全量自动化门禁、`dist/` 静态核验与真实 Chrome（`chrome-devtools-local` MCP）`vite preview` & `vite dev` 双环境 3 场景冒烟 E2E，并回写本验收记录。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`c1e2cc05`（工作区干净）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`bb8e78ed2`（工作区干净）。
- **自动化验证结果（`TinyWarsClientInVite`）**：
  - `npx eslint`（21 个 Phase 0E-4c2 改动文件：`utils/vite/inlineConstantMaps.ts`、`eslint.config.ts`、`utils/publisher/index.js`、8 个 `src/` 文件、10 个 `tests/` 文件）：exit `0`（`0` 错误，`0` 警告）。
  - `npx eslint .`：确认 `dist/**` 已忽略（`0` 个 `dist/` 文件被扫描）；退出码 `1` 仅来自 `1,828` 个未改动存量文件（`src/`、`tests/`、`utils/fileCopier/*.js`）的历史 lint 问题（`35,018` errors，`166` warnings），按范围约束未触碰存量文件或放宽 `eslint.config.ts`。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`13.90s`）。
  - 定向 10 文件测试矩阵（§7.2：`constant-map-inlining`、`publisher`、`egret-host`、`internal-modules`、`map-thumbnail-renderer`、`lang-split-and-error-text`、`domain-read-models-m3`、`unload-guard`、`app-core-bootstrap`、`infra-egret-boundary`）：exit `0`，**118 / 118** 通过（`0` 失败，`0` 跳过，`52.81s`）。
  - 全量 `npm test`：exit `0`，**1051 / 1051** 通过（`0` 失败，`0` 取消，`0` 跳过，`204.26s`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3234` modules，Vite `2.99s`）；产物：`rolldown-runtime-XKyaHtl9.js` `726 B`（gz `0.42 kB`）、`index-CR3sBG-g.js` `5,095 B`（gz `2.34 kB`）、`board-Ca54EfOg.js` `512,558 B`（gz `137.56 kB`）、`legacy-BGPWSuGn.js` `2,711,790 B`（gz `408.55 kB`）、`core-CmmXa2v_.js` `4,994,450 B`（gz `743.42 kB`）、`AllSkins-BTNAzpvL.json` `1,777,549 B`（gz `100.60 kB`）。
  - `dist/` 静态核验：`dist/index.html` 含 `0` 个 `board`/`legacy`/`AllSkins` 预载；`dist/assets/AllSkins-*.json` 恰好 `1` 个（`AllSkins-BTNAzpvL.json`）；`core-CmmXa2v_.js` 含 **`0`** 处 `"AllSkins"`；`board-Ca54EfOg.js` 含 **`0`** 处 hashed `AllSkins-*.json` 资产引用与 **`0`** 处 Core glob `../assets/resource/AllSkins.json`（仅保留 `ResManager.ts` 中的虚拟路径字符串常量 `"resource/AllSkins.json"`，符合 `tests/internal-modules.test.mjs` 断言）；`legacy-BGPWSuGn.js` 精确引用 `AllSkins-BTNAzpvL.json`（`1` 处）。
  - 服务端构建前置核验（`dotnet build TinyWarsGameServerCs.sln --no-restore -m:1`）：exit `0`（`0` 警告，`0` 错误）。
- **真实 Chrome（`chrome-devtools-local` MCP）3 场景冒烟 E2E**（本地 `Twgs.MainServer` `DevelopmentA` `http://127.0.0.1:4000` + MySQL `3306`；隔离上下文复用同一游客账号 `1000041`，零源码改动、零 DB 存档写入、零 Token/密码落盘）：
  - **`vite preview`（`http://127.0.0.1:4173/`，产物 `core-CmmXa2v_.js` / `board-Ca54EfOg.js` / `legacy-BGPWSuGn.js`）**：
    1. **场景 1（启动预热与 `AllSkins` 按需链路）**：冷启动网络序 `index-CR3sBG-g.js` → `core-CmmXa2v_.js` → `rolldown-runtime-XKyaHtl9.js` → `legacy-BGPWSuGn.js` → `board-Ca54EfOg.js` → `default.res-Bs0kwCB1.json` → `AllSkins-BTNAzpvL.json`（HTTP `200`，仅在 Legacy 加载后拉取），本地资源零 404/失败；`#outLoadingLayer` 退出、`VisualAssets_SpriteManifest.getSnapshot()` 为 `{ isInitialized: true, loadedSheetCount: 0, revision: 1 }`；切至本地 WS 后完成 `fetchHttpBootstrap()` 与游客登录进入大厅（截图确认）。
    2. **场景 2（地图编辑器 `UnloadGuard` 真机验证）**：进入内存地图编辑器时 `MeEditorStore` `{ isActive: true, isMapModified: false }`、`UnloadGuard` `{ isInstalled: true, registeredGuardCount: 1, hasDirtyGuard: false, dirtyIds: [] }`，派发合成 `beforeunload` `defaultPrevented: false`；在 `(0, 0)` 落笔将地形由 `1` 改为 `3`（Sea）后 `war.getIsMapModified() === true`、`MeEditorStore.isMapModified === true`、`UnloadGuard.hasDirtyGuard() === true`、`dirtyIds: ["meEditor"]`，合成 `beforeunload` `defaultPrevented: true`（截图确认）；退回大厅后复位为 `{ isActive: false, isMapModified: false, hasDirtyGuard: false, dirtyIds: [], defaultPrevented: false }`。
    3. **场景 3（文本降级、缩略图租约与无回归冒烟）**：`Helpers_Text.format()` 6 组异常用例（缺参/非数字/非法 `%q`/尾部孤立 `%`/混合句 `"50% done %s"`/越界精度 `"%.101f"`）均零抛错、输出精确降级文本并触发对应 `Logger.warn`；`MapThumbnailRenderer.acquireMapRawDataThumbnail`（地图 `1`）返回 `blob:` URL，租约计数 `1 → 0 → 0`（双次 `release()` 幂等）；创建内存 `SinglePlayerWar`（`slotIndex: null`）并依次打开/关闭 `BwWarInfoPanel`、`SpwWarMenuPanel` 与大厅 `CommonAlertPanel`（截图确认）；除切换 `serverUrl` 前默认 prod `ws_legacy.tinywars.online` 握手/CORS 报错外，**`0`** 应用错误、**`0`** 未捕获异常。
  - **`vite dev`（`http://127.0.0.1:5175/`）**：
    1. **场景 1**：`ResManager.checkIsLegacySkinsLoaded() === true`、`getLegacySkinsUrl() === "/src/assets/resource/AllSkins.json?no-inline"`（HTTP `200`）、`SpriteManifest` `{ isInitialized: true, loadedSheetCount: 0, revision: 1 }`、`http://127.0.0.1:4000/api/bootstrap` 与 `/api/config/A0000000.bin?h=7f152b6cda25` 均 HTTP `200`，本地请求零 404/失败，复用游客 `1000041` 进入大厅（截图确认）。
    2. **场景 2**：干净态 `hasDirtyGuard: false` / `dirtyIds: []` / `defaultPrevented: false`；落笔 `(0, 0)`（`1 → 3`）后 `warModified: true` / `isMapModified: true` / `hasDirtyGuard: true` / `dirtyIds: ["meEditor"]` / `defaultPrevented: true`（截图确认）；退回大厅后全部复位为 `false` / `[]`。
    3. **场景 3**：`Helpers_Text.format()` 6 组异常用例、`MapThumbnailRenderer` 租约计数 `1 → 0 → 0`、内存 `SinglePlayerWar` + `BwWarInfoPanel` / `SpwWarMenuPanel` / `CommonAlertPanel` 开合全部通过（截图确认）；除切换 `serverUrl` 前默认 prod `ws_legacy.tinywars.online` 报错外，**`0`** 应用错误、**`0`** 未捕获异常。
- **红线与清理确认**：
  - `src/internal.ts` 仅末尾 L792 追加 1 行 `AppSessions_UnloadGuard`；`src/internalBoard.ts` 与 `src/internalLegacy.ts` 零改动。
  - `AppSessions_DomainReadModelRegistry` = **`84`** 项（79 ReadResources / 4 list stores / 1 controller）、`KnownPanelOpenDataMap` = **`134`** 项、客户端 Push 监听 = **`97`** 条唯一消息（`tests/ws-rpc-manager.test.mjs` 通过）、`CommonBlockPanel` = **`8`** 文件白名单、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` & 零 `Ui_Utils_UiSizerHelpers`。
  - 已登出全部临时会话、关闭全部临时 Chrome 标签页（仅保留预存标签页 `4`）、停止并确认清理 `Twgs.MainServer` / `vite dev`（`5175`）/ `vite preview`（`4173`）全部后台任务。
  - 三仓无临时文件、未改动根 `README.md`，`TinyWarsGameServerCs` 与 `TinyWarsExternals` 工作区完全干净。
