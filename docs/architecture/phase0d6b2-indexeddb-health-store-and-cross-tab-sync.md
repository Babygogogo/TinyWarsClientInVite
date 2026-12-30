# Phase 0D-6b2：`IndexedDbAccessor` 健康态 Store、细粒度缓存失效与跨 Tab 同步设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0D-6b2**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `CommonProto.proto` / **零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` 改动，直接复用 `0D-6b1` 已预发布的三语文案 `A1082` / `A1083`：`LocalData_IndexedDbAccessor` 暴露健康态 `ExternalStore` 快照与写入变更钩子、`Store1Impl` / `Store2Impl` 补充按 key / key1 精准失效 `_cache` 接口并对齐 `setData` 至 `tx.oncomplete`、`LocalData_Storage` 建立 20 个 IDB Store 统一注册表与 `localStorage` 逻辑键写入钩子、`Lang_Utils` / `LocalSettingsController` / `AuthController` 补齐防回环远端应用入口、新建 `AppSessions_CrossTabSync` 实现 `BroadcastChannel` 主通道 + `window.storage` 兜底与微任务合并、`AppCore` 接入单次防重 `A1082` 刷新确认框与 `A1083` 降级 Toast，以及完整单测矩阵、静态守卫与真实 Chrome 双 Tab 3 场景 E2E 验收方案）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5C`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（Client `refactor_for_ui_2`：`3e6563f4` + `5fe97467` + `ad8eea1a` + 本次 Phase 4 修复与验收回写；Server `c1e2cc05` / Externals `bb8e78ed2` 零改动；详见 §8）。
>
> **前置基线**：`0A`～`0E-4b2b`、`0D-1`～`0D-6b1` 已完成（Client `f3744acb` / Server `c1e2cc05` / Externals `bb8e78ed2`）。
>
> **后续关联路线**：
> - `0E-4c`（增强版，纯前端）：包含原定 `openLegacyPanel` / `closeLegacyPanel` 门面、`AllSkins.json` 移出 `AssetLoader` 通配 glob、`eslint.config.ts`（`ignores` + React 规则边界）、`utils/publisher/index.js` 严格替换断言与 `rmSync(..., { force: true })`、`vite:preloadError` 兜底，以及前期审计识别的 P0 阻断（`inlineConstantMaps.ts` 别名/命名空间导入封堵、`NavigationOverlayCoordinator` 在 `BlockStore.isBlocked` 下持有 `InputGate`、混跑 Z-index / `screenAdapterMode` / Tailwind Preflight Canvas 豁免、`NormalMapModel` 原地改 Proto、`MapThumbnailRenderer` LRU 租约、`Helpers_Text` 非抛错格式化、`internal-modules.test.mjs` 放宽 `Main.ts` 懒加载 `src/react/**` 与 `SpriteManifest.ensureInitialized()` 启动预热）。
> - `0D-6c`（轻量跨仓收口）：服务端 `getUserStatistics()` TTL 缓存、HTTP 压缩 / 安全头 / `UseForwardedHeaders()` / WS `Origin` 校验、`/api/bootstrap` `minClientVersion`/`protocolVersion` + 重连刷新 + 游客静默重登兜底、`Users_Utils` 前后端校验对齐与表单 Proxy 透传 `silentErrorToast`（可选同步拆分 `MessageContainer` 非核心协议域与 `ErrorText.{0,1,2}.json`）。
> - `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react`：启动 React-First 最小壳与垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（6 项）

基于 `TinyWarsClientInVite` 当前源码核实（基线 `f3744acb`），在启动 `0E-4c` 与 React-First 单页常驻改造前，本地存储健康态、事务一致性与多标签同步存在以下 6 项实测缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **`LocalData_IndexedDbAccessor` 健康态无响应式 Store，且 `A1082`/`A1083` 未消费** | [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L166-L194)、[L251-L396](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L251-L396) 仅维护私有变量 `connectionState` 与命令式 `getConnectionState()` | 上层 `AppCore` 与未来 React 组件无法通过 `useSyncExternalStore` 订阅连接健康态（`closedByVersionChange` / `versionError` / `degraded` / `blocked`），也无法在异常发生时主动提示玩家刷新或降级。 |
| 2 | **`Store1Impl` / `Store2Impl` 缺少精准 `_cache` 失效接口、写入变更钩子，且 `setData` 早于 `tx.oncomplete` 提交缓存** | [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L814-L821)（`Store1Impl.setData`）与 [L1408-L1415](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L1408-L1415)（`Store2Impl.setData`）均在 `request.onsuccess` 即更新 `_cache` 并 `resolve()`，与 `setDataBatch` / `clearStore` / `deleteForKey1`（均等待 `tx.oncomplete`）不一致；两端均仅有全量 `clearMemoryCache()`，无按 key / key1 精准失效与写入订阅钩子 | 单条 `setData` 若发生事务 commit abort 会留下内存脏缓存；若在 `request.onsuccess` 就向其他 Tab 广播失效，远端 Tab 可能在事务真正提交前重读到旧值；缺少按 key 失效会导致单条更新被迫全清整表解码缓存。 |
| 3 | **`LocalData_Storage` 缺少 20 个 IDB Store 统一注册表与 `localStorage` 写入订阅钩子** | [Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L360-L544)、[L583-L611](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L583-L611) 将 20 个 Store 各自导出，无按 `storeName` 索引表；`setValue`/`deleteValue` 无外部通知机制 | 无法在保持 `LocalData` 层零反向依赖（不导入 `AppSessions_*`）的前提下，将存储变更自动转发给跨 Tab 同步通道或按 `storeName` 路由精准失效。 |
| 4 | **缺少 `BroadcastChannel`（+ `window.storage` 兜底）跨 Tab 同步通道** | 全仓目前仅 [users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L336-L399) 存在 `0D-6b1` 的 2 秒旋转 Token `storage` 竞态守卫（`_persistAndGuardRotatedSavedSession`），无通用的语言、本地设置、会话快照与 IDB 失效跨 Tab 广播 | 同浏览器双 Tab 中，Tab A 切换语言、静音/调音量、开关动画、清除记住会话或写入 IDB 缓存后，Tab B 的内存 Store、播放节点与解码缓存全部滞后，刷新前状态不一致。 |
| 5 | **`Lang_Utils`、`LocalSettingsController`、`AuthController` 缺少防回环远端应用入口** | [lang/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/Utils.ts#L66-L143) 的 `changeLanguageType()` 会写入 `localStorage` 并弹网络错误 Toast；[LocalSettingsController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/LocalSettingsController.ts#L95-L217) 的全部 setter 均会落盘 `localStorage`（且 `setScreenOrientation` 会调 APK）；[AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L80-L118) 的 `_syncSnapshot()` 为私有函数 | 直接调用现有 setter 应用远端消息会造成双 Tab 乒乓死循环、重复写磁盘、远端误弹报错 Toast 或误调 APK 原生接口。 |
| 6 | **预发布文案 `A1082` / `A1083` 尚无消费方** | `src/lang/TextType.ts`（`A1082 : 1082`、`A1083 : 1083`）与 `src/lang/CommonText.{0,1,2}.json` 已由 `0D-6b1` 发布三语文案，但全仓零引用 | 见下方已核实原文。 |

**已核实预发布三语文案（直接复用，零 `langTextGenerator` 改动）**：
- `Lang_TextType.TextType.A1082`（`1082`）：
  - 中文：`检测到本地数据已在新版本标签页中更新，请刷新当前页面以继续使用。`
  - 英文：`Local data was updated by a newer version in another tab. Please refresh this page to continue.`
  - 西语：`Los datos locales se actualizaron con una versión más nueva en otra pestaña. Actualiza esta página para continuar.`
- `Lang_TextType.TextType.A1083`（`1083`）：
  - 中文：`本地存储暂不可用，当前仅使用临时内存缓存，刷新页面后部分离线数据可能丢失。`
  - 英文：`Local storage is temporarily unavailable. Using in-memory mode; some cached data may be lost after refresh.`
  - 西语：`El almacenamiento local no está disponible temporalmente. Usando modo en memoria; algunos datos en caché podrían perderse al actualizar.`

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3A / 4A / 5C`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`IndexedDbAccessor` 健康态 Store 与 `A1082`/`A1083` 提示策略** | **方案 A** | 主库暴露 `ExternalStore` 健康快照（`connectionState` / `isDegraded` / `needsRefresh` / `lastErrorName` / `revision`）；`closedByVersionChange` 与 `versionError` 弹单次防重可取消确认框（标题 `B0025`、正文 `A1082`，确认即 `reloadPage()`）；`degraded` 弹单次防重轻 Toast（`A1083`）；短暂 `blocked` 不提前误报；`DeprecatedIndexedDbAccessor` 不触发 UI 提示。 |
| **决策 2：跨 Tab 传输层与 `0D-6b1` 守卫融合** | **方案 A** | `BroadcastChannel` 主通道（按 `gameVersion` 隔离频道名）+ `window.storage` 既有键兜底（严格**不**写专用 `localStorage` ping key）；保留 `0D-6b1` 在 `users/Model.ts` 的 2s 旋转 Token `storage` 守卫；远端会话变更仅刷新 `AuthController` 快照，绝不误踢同浏览器双开账号。 |
| **决策 3：跨 Tab 语言与本地设置远端生效深度** | **方案 A** | **实时热生效**：远端语言变更异步加载语言包后更新 `LangStore` + 派发 `LanguageChanged`（不写 `localStorage`、不二次广播、不弹网络错误 Toast）；远端本地设置变更全量同步 `LocalSettingsStore` 并应用音频内存 GainNode、瓦片/单位动画启停、天气/编辑器通知与 `stageScaleApplier`（零回写、不调 APK `setScreenOrientation`）。 |
| **决策 4：IDB 内存缓存失效粒度与上层 `ReadResource` 边界** | **方案 A** | `Store1`/`Store2` 按 key / keyPair / key1 精准失效（批量 `> 128` 键自动折叠为 `op: "all"` 全清该 Store）；单条 `setData` 统一对齐到 `tx.oncomplete` 后更新缓存并发射变更事件；仅作用 IDB `_cache`，**不**侵入改动 20 个业务 Model 的上层 `ReadResource`。 |
| **决策 5：测试验收深度与本次落地范围** | **方案 C（仅落盘文档）** | 本轮仅创建本设计与实施文档，不修改任何代码。后续代码实施阶段沿用 5A 标准：完整单测（新建 `cross-tab-sync.test.mjs` + 扩展 4 份既有单测）+ 全部静态/Barrel/常量内联守卫 + `npm run check` / `npm run build` + 真实 Chrome 双 Tab 3 场景 E2E（覆盖 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm 包，不新增 `src/react/**`。
- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json` 改动。
- **严格保持** `AppSessions_DomainReadModelRegistry` 注册清单为 **`84` 项**，客户端 Push 监听严格保持 **`23` 文件 / `97` 条唯一 Push**。
- **严格隔离旧库**：`LocalData_DeprecatedIndexedDbAccessor` / `LocalData_DeprecatedStorage` 不触发 `A1082`/`A1083` 提示、不接入跨 Tab 失效广播。
- **不侵入** 20 个业务 Model 的上层 `ReadResource`（不做跨 Tab 自动 `invalidateAll`/重拉）；**不破坏** `0D-6b1` 的 `_persistAndGuardRotatedSavedSession` 2 秒竞态保护器。
- **不涉及** `0E-4c` 或 `0D-6c` 中的任何事项。
- **不修改** `src/internalBoard.ts`、`src/internalLegacy.ts` 或根 `README.md`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 与守卫核验、目标架构与时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Core | 7 | [src/localData/IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts) | 健康态 `ExternalStore`（`getHealthSnapshot`/`subscribeHealth` + `lastErrorName`）；`Store1`/`Store2` 精准 `_cache` 失效 API；`setData` 对齐 `tx.oncomplete`；`subscribeMutation` 钩子 + `> 128` 键折叠为 `op: "all"` |
| | | [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts) | 20 个 IDB Store 统一注册表 `IDB_STORE_REGISTRY` 与 `invalidateIdbStoreCache(event)`；导出逻辑键分组常量与 `subscribeLocalKeyWrite` / `resetLocalKeyWriteListenersForTest`（在 `setValue`/`deleteValue` 写入完成后触发） |
| | | [src/lang/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/Utils.ts) | 新增防回环 `applyRemoteLanguageType(language)`（异步确保语言包加载、受 `_switchGeneration` 保护、零 `localStorage` 写入、失败仅 `Logger.warn`） |
| | | [src/appSessions/LocalSettingsController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/LocalSettingsController.ts) | 新增防回环 `applyRemoteSettings(patch)`（同步 `LocalSettingsStore` 并应用音频内存 GainNode、动画启停、天气/编辑器通知与 `stageScaleApplier`，零回写、不调 APK `setScreenOrientation`） |
| | | [src/appSessions/AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts) | 导出 `syncFromStorage()`（委托内部 `_syncSnapshot()`，供跨 Tab 会话变更刷新 `hasSavedSession` / `savedAccount` / `rememberSession`） |
| | | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) | 在 `bootstrap()` 安装 `AppSessions_CrossTabSync.install()`；在 `onBeforeFirstLoginScene` 之后订阅主库 `LocalData_IndexedDbAccessor.subscribeHealth()` 并同步初检一次；单次防重弹 `A1082` 确认框 / `A1083` Toast；导出 `setIdbHealthRuntimeForTest`；`resetForTest()` 对称清理 |
| | | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L578) | 仅在 L578 `AppSessions_AuthController` 之后（L579）新增 1 行：`export * as AppSessions_CrossTabSync from "./appSessions/CrossTabSync.ts";` |
| 新建 Core | 1 | `src/appSessions/CrossTabSync.ts` | `BroadcastChannel` 主通道（按 `gameVersion` 隔离频道名）+ `window.storage` 既有键兜底（不写 ping key）、`senderId` + `_applyingRemoteDepth` 防回环、微任务合并、Schema v1 校验、零明文 Token 上总线、可注入 `CrossTabSyncRuntimeAdapter` |
| 新建测试 | 1 | `tests/cross-tab-sync.test.mjs` | 覆盖 `BroadcastChannel` 4 类消息、频道隔离、微任务合并、防回环、`window.storage` 兜底与 `key === null` 清空、畸形消息防护、无 `BroadcastChannel` 降级、`0D-6b1` 守卫兼容性及 `resetForTest()` |
| 扩展测试 | 4 | [tests/indexed-db-accessors.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs)<br>[tests/local-settings-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/local-settings-controller.test.mjs)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs)<br>[tests/session-logout-and-disconnect-recovery.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/session-logout-and-disconnect-recovery.test.mjs) | 详见 §6.1 测试矩阵 |

> [!NOTE]
> `src/users/Model.ts` 保留 `0D-6b1` 已验证的 `_persistAndGuardRotatedSavedSession()`（[L336-L399](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L336-L399)）零破坏性改动；`src/internalBoard.ts` 与 `src/internalLegacy.ts` 零改动。

### 2.2 Tri-barrel 导出顺序、零 TDZ 与既有守卫核验

以下相关导出在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 中的精确行号已实测核验：

- L16：`export * as AuxiliaryTypes_ExternalStore from "./auxiliaryTypes/ExternalStore.ts";`
- L29：`export * as AppSessions_LocalSettingsStore from "./appSessions/LocalSettingsStore.ts";`
- L247：`export * as Common_Model_CommonModel from "./common/model/CommonModel.ts";`
- L253：`export * as AppSessions_LangStore from "./appSessions/LangStore.ts";`
- L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- L393：`export * as Lang_CommonText from "./lang/CommonText.ts";`
- L397：`export * as Lang_Utils from "./lang/Utils.ts";`
- L401：`export * as LocalData_Utils from "./localData/Utils.ts";`
- L402：`export * as LocalData_IndexedDbAccessor from "./localData/IndexedDbAccessor.ts";`
- L403：`export * as LocalData_Storage from "./localData/Storage.ts";`
- L404：`export * as LocalData_DeprecatedIndexedDbAccessor from "./localData/DeprecatedIndexedDbAccessor.ts";`
- L405：`export * as LocalData_DeprecatedStorage from "./localData/DeprecatedStorage.ts";`
- L492：`export * as Sounds_SoundPlayer from "./sounds/SoundPlayer.ts";`
- L493：`export * as AppSessions_LocalSettingsController from "./appSessions/LocalSettingsController.ts";`
- L574：`export * as Users_Model from "./users/Model.ts";`
- L578：`export * as AppSessions_AuthController from "./appSessions/AuthController.ts";`
- **L579（新增）**：`export * as AppSessions_CrossTabSync from "./appSessions/CrossTabSync.ts";`

**零 TDZ 保证**：
- **控制反转零反向依赖**：`LocalData_IndexedDbAccessor`（L402）与 `LocalData_Storage`（L403）仅对外暴露 `subscribeMutation` / `subscribeLocalKeyWrite` 订阅钩子，**严禁**导入 `AppSessions_CrossTabSync`；由 `AppSessions_CrossTabSync`（L579）在 `install()` 中主动订阅底层钩子。
- `LocalData_IndexedDbAccessor`（L402）晚于 `AuxiliaryTypes_ExternalStore`（L16），可直接创建健康态 `ExternalStore`。
- `AppSessions_CrossTabSync`（L579）晚于其全部依赖（`Helpers_AppEnv`、`LocalData_Utils`、`LocalData_IndexedDbAccessor`、`LocalData_Storage`、`Lang_Utils`、`AppSessions_LocalSettingsStore`、`AppSessions_LocalSettingsController`、`AppSessions_AuthController`、`Logger`），无顶层循环求值。
- `AppSessions_AppCore`（L376）早于 `AppSessions_CrossTabSync`（L579）与 `LocalData_IndexedDbAccessor`（L402），**严禁**在 `AppCore.ts` 模块顶层读取上述命名空间，全部仅在 `bootstrap()` / `resetForTest()` / 回调闭包内运行时调用。

**既有守卫红线清单**：
1. `tests/internal-modules.test.mjs`：新增 `src/appSessions/CrossTabSync.ts` 已登记至 `src/internal.ts` L579，零循环顶层求值 / 零 TDZ。
2. `tests/constant-map-inlining.test.mjs`：`AppCore.ts` 新增的 `Lang_TextType.TextType.A1082`、`Lang_TextType.TextType.A1083`、`Lang_TextType.TextType.B0025` **必须**为静态 3 段式成员访问（严禁别名、解构或动态下标）。
3. `tests/domain-read-models-lifecycle.test.mjs`：`DomainReadModelRegistry` 注册总数严格保持 **`84` 项**。
4. `tests/ws-rpc-manager.test.mjs`：客户端 Push 监听器严格保持 **`23` 文件 / `97` 条唯一 Push**。
5. `tests/infra-egret-boundary.test.mjs`：Core 层严禁引入 `Egret_*`、`Stages_*`、`Ui_*`、`GamePanels_*`。

### 2.3 目标架构拓扑与核心时序图

```mermaid
flowchart TD
    subgraph StorageLayer["LocalData 层 (零反向依赖 CrossTabSync)"]
        IDB["LocalData_IndexedDbAccessor (主库)\nHealth ExternalStore + Store1/2 精准失效\nsetData tx.oncomplete + subscribeMutation"]
        LS["LocalData_Storage\n20 Store 注册表 + invalidateIdbStoreCache\nlocalStorage subscribeLocalKeyWrite"]
        DEP["DeprecatedIndexedDbAccessor / DeprecatedStorage\n(隔离: 不接健康提示, 不接跨 Tab 同步)"]
    end

    subgraph SyncBus["AppSessions_CrossTabSync (L579)"]
        BC["BroadcastChannel\ntw-cross-tab-sync:{gameVersion}"]
        ST["window.storage 兜底监听\n(仅既有键, 不写 ping key)"]
        COALESCE["微任务合并队列 +\nsenderId & _applyingRemoteDepth 防回环"]
    end

    subgraph Consumers["Core 消费端 (防回环远端应用入口)"]
        AC["AppSessions_AppCore\n(订阅主库 Health -> A1082 确认 / A1083 Toast)"]
        AUTH["AppSessions_AuthController\n(syncFromStorage)"]
        LANG["Lang_Utils\n(applyRemoteLanguageType)"]
        SET["LocalSettingsController\n(applyRemoteSettings: 内存音效/动画/缩放)"]
        GUARD["Users_Model._persistAndGuardRotatedSavedSession\n(保留 0D-6b1 2s 竞态保护)"]
    end

    IDB -->|"HealthSnapshot"| AC
    IDB -->|"IndexedDbMutationEvent"| COALESCE
    LS -->|"LocalKeyWriteEvent"| COALESCE
    COALESCE --> BC
    BC -->|"远端消息 (senderId != self)"| AUTH
    BC --> LANG
    BC --> SET
    BC -->|"invalidateIdbStoreCache"| LS
    ST -->|"兜底 / 外部直改"| AUTH
    ST --> LANG
    ST --> SET
    LS -.->|"routing"| IDB
    GUARD -.->|"协同 window.storage"| ST
```

```mermaid
sequenceDiagram
    participant TabA as "Tab A (发起方)"
    participant Bus as "BroadcastChannel / storage"
    participant TabB as "Tab B (接收方)"

    Note over TabA,TabB: 场景 1: 设置 / 语言 / 会话 / IDB 写入同步与防回环
    TabA->>TabA: persistAudioSettings() 连续写 6 键\n或 Store1.setData() 等待 tx.oncomplete
    TabA->>TabA: 微任务合并为 1 条 CrossTabEnvelope(v:1, senderId:A)
    TabA->>Bus: postMessage(envelope)
    Bus->>TabB: onmessage(envelope) (校验 v===1 && senderId!==B)
    TabB->>TabB: _applyingRemoteDepth++
    TabB->>TabB: applyRemoteSettings / applyRemoteLanguageType\n/ syncFromStorage / invalidateIdbStoreCache\n(零 localStorage 写, 零 IDB 写, 零二次广播)
    TabB->>TabB: _applyingRemoteDepth--
    Note over TabB: 若同时收到 window.storage 兜底事件,\n远端应用入口因状态相等/幂等自然 no-op
```

```mermaid
sequenceDiagram
    participant NewTab as "新版本 Tab (触发 IDB vN+1 升级)"
    participant OldIDB as "旧 Tab IndexedDbAccessor"
    participant OldCore as "旧 Tab AppCore"
    participant UI as "AppUiBridge (Legacy / 未来 React)"

    NewTab->>OldIDB: indexedDB.open(name, vN+1) 触发 onversionchange
    OldIDB->>OldIDB: closeDatabaseSafely(db)\n_setConnectionState("closedByVersionChange")
    OldIDB->>OldCore: 通知 IndexedDbHealthSnapshot\n{ connectionState: "closedByVersionChange", needsRefresh: true }
    OldCore->>OldCore: 检查 !_hasNotifiedIdbNeedsRefresh (置 true)
    OldCore->>UI: showConfirm(title: B0025, content: A1082,\nshowButtonClose: true, callback: reloadPage)
    Note over OldCore,UI: 即使玩家点取消, 本会话也不再重复弹窗骚扰;\n未来 React 壳可直接订阅 getHealthSnapshot() 展示常驻横幅
```

---

## 3. 详细设计（模块 1）：`IndexedDbAccessor` 健康态 Store、`Store1`/`Store2` 精准失效与 `AppCore` 提示闭环

### 3.1 [src/localData/IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts)

#### （1）健康态快照 `IndexedDbHealthSnapshot`

引入 `AuxiliaryTypes_ExternalStore`（位于 `internal.ts` L16，早于 L402 零 TDZ），新增导出类型：

```ts
export type IndexedDbHealthSnapshot = Readonly<{
    connectionState : IndexedDbConnectionState;
    isDegraded      : boolean;
    needsRefresh    : boolean;
    lastErrorName   : string | null;
    revision        : number;
}>;

export type IndexedDbHealthListener =
    AuxiliaryTypes_ExternalStore.StoreListener<IndexedDbHealthSnapshot>;
```

状态转换规则：
- 内部统一通过 `_setConnectionState(nextState: IndexedDbConnectionState, errorName?: string | null): void` 更新 `connectionState` 与 `_healthStore`（禁止各处直接写裸变量 `connectionState = ...`）。
- 派生语义：
  - `isDegraded = nextState === "degraded"`
  - `needsRefresh = (nextState === "closedByVersionChange") || (nextState === "versionError")`
- `lastErrorName` 处理：
  - 进入 `"open"` 或 `"idle"` 时强制清空为 `null`；
  - 传入非空字符串时记录之（例如 `"VersionError"`、`"NonRetryableBlockedTimeoutError"`、`"Unavailable"`、`err.name`），否则保留原值（除非进入 `"open"` / `"idle"`）。
- 去重：若 `connectionState`、`isDegraded`、`needsRefresh`、`lastErrorName` 四项均 `Object.is` 相等，返回 `prev`（不递增 `revision`、不通知监听方）。
- `resetForTest()`：将 `connectionState` 复位为 `"idle"`、`lastErrorName = null` 并清空健康态监听与变更监听（对齐模块测试隔离规范；`AppCore.resetForTest()` 若需保留 `AppCore` 外订阅，应通过 `bootstrap()` 重新订阅）。

#### （2）写入变更事件 `IndexedDbMutationEvent` 与键数折叠

```ts
export const MAX_GRANULAR_MUTATION_KEYS = 128;

export type IndexedDbMutationEvent =
    | Readonly<{
        storeKind : "store1";
        storeName : string;
        op        : "keys";
        keys      : readonly (string | number)[];
    }>
    | Readonly<{
        storeKind : "store2";
        storeName : string;
        op        : "keyPairs";
        keyPairs  : readonly (readonly [number, number])[];
    }>
    | Readonly<{
        storeKind : "store2";
        storeName : string;
        op        : "key1";
        key1      : number;
    }>
    | Readonly<{
        storeKind : "store1" | "store2";
        storeName : string;
        op        : "all";
    }>;

export type IndexedDbMutationListener = (event: IndexedDbMutationEvent) => void;
```

- 模块内部维护 `_mutationListeners = new Set<IndexedDbMutationListener>()`，暴露 `subscribeMutation(listener): () => void`。
- `_emitMutation(event)` 对 `Array.from(_mutationListeners)` 快照派发，单个监听抛错时 `Logger.warn` 吞掉，绝不影响事务收尾或其它监听方。
- 键数折叠规则：
  - `Store1Impl.setDataBatch`：`ops.size > MAX_GRANULAR_MUTATION_KEYS` → 发射 `{ storeKind: "store1", storeName, op: "all" }`；否则发射 `op: "keys"`（复制不可变数组 `Object.freeze(...)`）。
  - `Store2Impl.setDataBatch`：`ops.size > MAX_GRANULAR_MUTATION_KEYS` → 发射 `{ storeKind: "store2", storeName, op: "all" }`；否则发射 `op: "keyPairs"`（每个 tuple `Object.freeze([op.key1, op.key2])`）。
  - `Store1Impl.setData` → `op: "keys", keys: [key]`。
  - `Store2Impl.setData` → `op: "keyPairs", keyPairs: [[key1, key2]]`。
  - `Store2Impl.deleteForKey1` → `op: "key1", key1`。
  - `Store1Impl.clearStore` / `Store2Impl.clearStore` → `op: "all"`。
- 注意：`evictCorruptedKeys` 属于本地读取时的损坏条目自愈，不发射跨 Tab 广播（避免无谓广播）。

#### （3）`Store1Impl` 与 `Store2Impl` 精准内存 `_cache` 失效 API

在保留既有 `clearMemoryCache()` 的基础上，扩展接口与实现：

- **`IndexedDbStore1` / `Store1Impl`**：
  ```ts
  public invalidateMemoryCacheKey(key: KeyType): void {
      this._cache.delete(key);
      this._hasCalledGetAllData = false;
  }

  public invalidateMemoryCacheKeys(keys: ReadonlyArray<KeyType>): void {
      if (keys.length === 0) {
          return;
      }
      for (const key of keys) {
          this._cache.delete(key);
      }
      this._hasCalledGetAllData = false;
  }
  ```
- **`IndexedDbStore2` / `Store2Impl`**：
  ```ts
  public invalidateMemoryCacheKey(key1: number, key2: number): void {
      const dict1 = this._cache.get(key1);
      if (dict1 != null) {
          dict1.delete(key2);
          if (dict1.size === 0) {
              this._cache.delete(key1);
          }
      }
      this._hasCalledGetAllData = false;
  }

  public invalidateMemoryCacheKeys(pairs: ReadonlyArray<readonly [number, number]>): void {
      if (pairs.length === 0) {
          return;
      }
      for (const [key1, key2] of pairs) {
          const dict1 = this._cache.get(key1);
          if (dict1 != null) {
              dict1.delete(key2);
              if (dict1.size === 0) {
                  this._cache.delete(key1);
              }
          }
      }
      this._hasCalledGetAllData = false;
  }

  public invalidateMemoryCacheForKey1(key1: number): void {
      this._cache.delete(key1);
      this._hasCalledGetAllData = false;
  }
  ```
  > 为什么每次局部失效必须复位 `_hasCalledGetAllData = false`？因为远端 Tab 可能是**新增**了一条记录（本地 `_cache` 里本来没有），若不复位 `_hasCalledGetAllData`，后续调用 `getAllDataDict()` / `getAllDataDictForKey1()` 会直接命中本地残缺缓存而漏掉新增记录。同时同表其余已缓存 key 完好保留，单条 `getData(otherKey)` 仍零 I/O 命中内存。

#### （4）`setData` 对齐 `tx.oncomplete`

将 `Store1Impl.setData`（[L814-L821](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L814-L821)）与 `Store2Impl.setData`（[L1408-L1415](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L1408-L1415)）的缓存更新、`resolve()` 与 `_emitMutation(...)` 统一移入 `tx.oncomplete`（`request.onsuccess` 不再提前 resolve），与 `setDataBatch` / `clearStore` / `deleteForKey1` 保持完全一致：

- 优点 1：消除单条写事务在 commit 阶段 abort 时留下内存脏缓存的隐患；
- 优点 2：保证 `_emitMutation` 只在事务真正持久化后触发，远端 Tab 重读 IDB 必见最新值；
- 兼容核实：[tests/indexed-db-accessors.test.mjs:458-475](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs#L458-L475) 的 `createDatabase` mock 已完整实现 `tx.oncomplete` 调度逻辑；**施工时需逐一检查该测试文件内所有自定义极简 mock 是否均会触发 `tx.oncomplete`**（若有个别手工 stub 只调用 `request.onsuccess()` 漏掉 `tx.oncomplete()`，需同步补全）。

#### （5）新增导出

`IndexedDbAccessorInstance` 及模块默认实例（`_defaultAccessor`）新增导出：
- `getHealthSnapshot(): IndexedDbHealthSnapshot`
- `subscribeHealth(listener: IndexedDbHealthListener): () => void`
- `subscribeMutation(listener: IndexedDbMutationListener): () => void`

### 3.2 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) 健康态提示闭环

新增可注入测试适配器（默认委托 `window.location.reload()`）：

```ts
export interface IdBHealthRuntimeAdapter {
    readonly reloadPage : () => void;
}
```

关键状态与生命周期：
- 模块级状态：
  - `_unsubscribeIdbHealth: (() => void) | null = null`
  - `_hasNotifiedIdbNeedsRefresh = false`
  - `_hasNotifiedIdbDegraded = false`
  - `_idbHealthRuntimeAdapter: IdBHealthRuntimeAdapter = _defaultIdbHealthRuntimeAdapter`
- 在 `bootstrap()` 中：
  1. 在 `LocalData_Storage.init()` 完成后（与现有 `AppSessions_CrossTabSync.install()` 衔接，见 §5）；
  2. 在 `await options.onBeforeFirstLoginScene?.();` **之后**（确保 `#outLoadingLayer` 即将撤销且 `AppUiBridge` Toast/Confirm 处理器已就绪，避免启动期 `degraded`/`versionError` 被黑屏遮罩吞掉），订阅主库 `LocalData_IndexedDbAccessor.subscribeHealth(_handleIdbHealthSnapshot)` 并立即同步调用一次 `_handleIdbHealthSnapshot(LocalData_IndexedDbAccessor.getHealthSnapshot())`。
- `_handleIdbHealthSnapshot(snapshot)` 行为：
  - 若 `snapshot.needsRefresh && !_hasNotifiedIdbNeedsRefresh`：
    - `_hasNotifiedIdbNeedsRefresh = true;`
    - 调用 `UiBridges_AppUiBridge.showConfirm`：
      - `getTitle          : () => Lang_Utils.getText(Lang_TextType.TextType.B0025)`（静态 3 段式）
      - `getContent        : () => Lang_Utils.getText(Lang_TextType.TextType.A1082)`（静态 3 段式）
      - `showButtonClose   : true`
      - `callback          : () => { _idbHealthRuntimeAdapter.reloadPage(); }`
  - 若 `snapshot.isDegraded && !_hasNotifiedIdbDegraded`：
    - `_hasNotifiedIdbDegraded = true;`
    - 调用 `UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A1083))`（静态 3 段式）
  - 若 `snapshot.connectionState === "blocked"`：不弹提示（仅写入快照供未来 React 状态栏消费）。
- 导出 `setIdbHealthRuntimeForTest(adapter: Partial<IdBHealthRuntimeAdapter> | null): void`。
- `resetForTest()`：退订 `_unsubscribeIdbHealth`、清空 `_hasNotifiedIdbNeedsRefresh`/`_hasNotifiedIdbDegraded`、还原 `_idbHealthRuntimeAdapter`、调用 `AppSessions_CrossTabSync.resetForTest()`。

---

## 4. 详细设计（模块 2）：`LocalData_Storage` 注册表/写入钩子与防回环远端应用入口

### 4.1 [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts)

#### （1）20 个 IDB Store 统一注册表与按事件路由失效

```ts
// 覆盖 STORAGE_SCHEMA 中全部 20 个主库 Store
const _IDB_STORE_REGISTRY: ReadonlyMap<
    string,
    | { readonly kind: "store1"; readonly store: LocalData_IndexedDbAccessor.IndexedDbStore1<string | number, unknown, unknown> }
    | { readonly kind: "store2"; readonly store: LocalData_IndexedDbAccessor.IndexedDbStore2<unknown, unknown> }
> = new Map([
    ["NormalMapBriefData",      { kind : "store1", store : StoreNormalMapBriefData as never }],
    ["NormalMapRawData",        { kind : "store1", store : StoreNormalMapRawData as never }],
    ["MpmFullReplayData",       { kind : "store1", store : StoreMpmFullReplayData as never }],
    ["MpmFullReplayInfo",       { kind : "store1", store : StoreMpmFullReplayInfo as never }],
    ["SpmReplayData",           { kind : "store1", store : StoreSpmReplayData as never }],
    ["McrRoomStaticInfo",       { kind : "store1", store : StoreMcrRoomStaticInfo as never }],
    ["CcrRoomStaticInfo",       { kind : "store1", store : StoreCcrRoomStaticInfo as never }],
    ["MfrRoomStaticInfo",       { kind : "store1", store : StoreMfrRoomStaticInfo as never }],
    ["MpwWarSettings",          { kind : "store1", store : StoreMpwWarSettings as never }],
    ["MpwWarProgressInfo",      { kind : "store1", store : StoreMpwWarProgressInfo as never }],
    ["RlwUserSave",             { kind : "store1", store : StoreRlwUserSave as never }],
    ["GameConfig",              { kind : "store1", store : StoreGameConfig as never }],
    ["SpmWarSaveSlotFullData",  { kind : "store2", store : StoreSpmWarSaveSlotFullData as never }],
    ["MeFullData",              { kind : "store2", store : StoreMeFullData as never }],
    ["CampaignMapRawData",      { kind : "store2", store : StoreCampaignMapRawData as never }],
    ["RlwMapRawData",           { kind : "store2", store : StoreRlwMapRawData as never }],
    ["MpwHalfwayReplayData",    { kind : "store2", store : StoreMpwHalfwayReplayData as never }],
    ["MpwWatchWarData",         { kind : "store2", store : StoreMpwWatchWarData as never }],
    ["MpwOngoingWarData",       { kind : "store2", store : StoreMpwOngoingWarData as never }],
    ["MpwUnitStatistics",       { kind : "store2", store : StoreMpwUnitStatistics as never }],
]);
```

导出 `invalidateIdbStoreCache(event: LocalData_IndexedDbAccessor.IndexedDbMutationEvent): boolean`：
- 找不到 `event.storeName` 或 `entry.kind !== event.storeKind` → 安全返回 `false`；
- `event.op === "all"` → 调用 `entry.store.clearMemoryCache()`，返回 `true`；
- `entry.kind === "store1"` 且 `event.op === "keys"` → 调用 `entry.store.invalidateMemoryCacheKeys(event.keys)`，返回 `true`；
- `entry.kind === "store2"` 且 `event.op === "keyPairs"` → 调用 `entry.store.invalidateMemoryCacheKeys(event.keyPairs)`，返回 `true`；
- `entry.kind === "store2"` 且 `event.op === "key1"` → 调用 `entry.store.invalidateMemoryCacheForKey1(event.key1)`，返回 `true`；
- 其他畸形组合 → 安全返回 `false`。

*(注：施工时建议增加轻量自检断言或单测，确认 `_IDB_STORE_REGISTRY.size === STORAGE_SCHEMA.stores.length === 20`，防止后续新增 IDB Store 漏登记。)*

#### （2）`localStorage` 逻辑键写入钩子与共享键分类

```ts
export interface LocalKeyWriteEvent {
    readonly key   : string;        // 未加前缀的逻辑键名，如 "Language"、"SavedSessionToken"
    readonly value : string | null; // setValue 传新值；deleteValue 传 null
}
export type LocalKeyWriteListener = (event: LocalKeyWriteEvent) => void;
```

- 在 `setValue(logicalKey, value)` 与 `deleteValue(logicalKey)` 成功写入存储（或 Cookie 兜底）后触发 `_emitLocalKeyWrite({ key: logicalKey, value })`；
- 导出 `subscribeLocalKeyWrite(listener): () => void` 与 `resetLocalKeyWriteListenersForTest(): void`；
- 导出精确逻辑键分组常量（与 `Storage.ts` 顶部 `KEY_*` 严格一致，零硬编码重复）：
  - `SESSION_SYNC_KEYS`：`SavedSessionToken`、`SavedSessionAccount`、`RememberSession`、`SilentLoginToken`
  - `LANGUAGE_SYNC_KEY`：`Language`
  - `LOCAL_SETTINGS_SYNC_KEYS`（共 15 项，严格映射 `LocalSettingsStore` 5 个切片）：
    - `audio`：`SoundMainMute`、`SoundMainVolume`、`SoundBgmMute`、`SoundBgmVolume`、`SoundEffectMute`、`SoundEffectVolume`
    - `graphics`：`ShowTileAnimation`、`ShowUnitAnimation`、`ShowWeatherAnimation`
    - `replay`：`ReplayPauseTime`、`ShowReplayTurnStartPopup`
    - `mapEditor`：`ShowMapEditorAutoAdjustToggle`、`ShowExportMapCachePopup`
    - `display`：`ScreenOrientation`、`StageScale`
  - **显式不同步键**：`Account`（上次登录输入框记忆）、`AutoTourneyNotification*`、`*OverridingSkinIdArray*`、`*BoardViewTransformId*`。

### 4.2 [src/lang/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/Utils.ts)

新增导出防回环远端语言应用函数：

```ts
export async function applyRemoteLanguageType(language: Lang_Constants.LanguageType): Promise<boolean> {
    if (!checkIsValidLanguageType(language)) {
        return false;
    }

    const generation = ++_switchGeneration;
    if (getCurrentLanguageType() === language) {
        AppSessions_LangStore.setLoadingLanguageType(null);
        return true;
    }

    if (Lang_CommonText.isLanguageLoaded(language)) {
        AppSessions_LangStore.setLoadingLanguageType(null);
        setCurrentLanguageType(language);
        Notifications_Dispatcher.dispatch("LanguageChanged");
        _prefetchSecondaryLanguage(language);
        return true;
    }

    AppSessions_LangStore.setLoadingLanguageType(language);
    try {
        await Lang_CommonText.ensureLanguageLoaded(language);
    } catch (error: unknown) {
        if (generation !== _switchGeneration) {
            return false;
        }
        AppSessions_LangStore.setLoadingLanguageType(null);
        try {
            Logger.warn(`Failed to apply remote language ${language}:`, error);
        } catch {
            // ignore logging failures in minimal environments
        }
        return false;
    }

    if (generation !== _switchGeneration) {
        return false;
    }

    AppSessions_LangStore.setLoadingLanguageType(null);
    setCurrentLanguageType(language);
    Notifications_Dispatcher.dispatch("LanguageChanged");
    _prefetchSecondaryLanguage(language);
    return true;
}
```

> 关键约束：**绝不**调用 `LocalData_Storage.setLanguageType()`（零回写、零回环）；失败时**不**弹 `showToast(A0014)` 骚扰未操作的后台标签页。

### 4.3 [src/appSessions/LocalSettingsController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/LocalSettingsController.ts)

新增导出防回环远端设置应用函数 `applyRemoteSettings(patch: AppSessions_LocalSettingsStore.LocalSettingsPatchInput): void`：

- 在应用前读取 `const prev = AppSessions_LocalSettingsStore.getSnapshot();`：
  - **`audio`**：若 `patch.audio` 存在，对实际传入的字段分别调用 `_runtimeAdapter.set{MainMute,MainVolume,BgmMute,BgmVolume,EffectMute,EffectVolume}`（均只更新 `Sounds_SoundPlayer` 内存 GainNode 与 `LocalSettingsStore`，**绝不**调用 `persist*()`）。
  - **`graphics`**：
    - `showTileAnimation`：若与 `prev.graphics.showTileAnimation` 不同，更新 `AppSessions_LocalSettingsStore.updateSlices({ graphics: { showTileAnimation } })` 并调用 `_runtimeAdapter.startTileAnimationTick()` / `stopTileAnimationTick()`；
    - `showUnitAnimation`：若不同，更新 Store 并调用 `startUnitAnimationTick()` / `stopUnitAnimationTick()`；
    - `showWeatherAnimation`：若不同，更新 Store 并调用 `_runtimeAdapter.dispatchWeatherAnimationChanged()`。
  - **`replay`**：若 `patch.replay` 存在，直接 `AppSessions_LocalSettingsStore.updateSlices({ replay: patch.replay })`。
  - **`mapEditor`**：若 `patch.mapEditor` 存在，更新 Store；仅当 `showAutoAdjustToggle !== undefined && showAutoAdjustToggle !== prev.mapEditor.showAutoAdjustToggle` 时调用 `_runtimeAdapter.dispatchAutoAdjustToggleChanged()`。
  - **`display`**：若 `patch.display` 存在，更新 Store；仅当 `stageScale !== undefined && stageScale !== prev.display.stageScale` 时调用 `_stageScaleApplier?.(stageScale)`；**绝不**调用 `_runtimeAdapter.applyApkScreenOrientation(...)`（避免多 Tab 重复驱动原生屏幕旋转）。
- 全部路径**零** `localStorage` 写入，且 `LocalSettingsStore.updateSlices` 自带切片级 `shallowEqual` 去重，保证与 `window.storage` 兜底事件并发到达时完全幂等。

### 4.4 [src/appSessions/AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts)

新增一行导出：

```ts
export function syncFromStorage(): void {
    _syncSnapshot();
}
```

> 关键约束：仅从 `LocalData_Storage` 同步 `hasSavedSession` / `savedAccount` / `rememberSession` 字段到 `AuthControllerSnapshot`，**绝不**改动 `_isLoggedIn`、不触发 `Users_Model.updateOnMsgUserLogout()`（同浏览器双 Tab 登出联动踢出已由 `0D-6b1` 服务端 `SessionRevoked` 精确处理，不会误踢同浏览器双开不同账号）。

---

## 5. 详细设计（模块 3）：`AppSessions_CrossTabSync` 协议、微任务合并、兜底与竞态协同

### 5.1 频道命名与消息协议（Schema v1，零明文 Token）

- 频道名：`tw-cross-tab-sync:${Helpers_AppEnv.getGameVersion()}`（隔离 Legacy / Test / Dor / Trilogy）。
- 消息信封（**严禁**携带 `SavedSessionToken` / `SilentLoginToken` 等敏感凭证明文）：

```ts
export type CrossTabMessagePayload =
    | { readonly kind : "sessionChanged" }
    | { readonly kind : "languageChanged"; readonly language : Lang_Constants.LanguageType }
    | { readonly kind : "settingsChanged"; readonly patch : AppSessions_LocalSettingsStore.LocalSettingsPatchInput }
    | { readonly kind : "idbMutated"; readonly event : LocalData_IndexedDbAccessor.IndexedDbMutationEvent };

export interface CrossTabEnvelope {
    readonly v        : 1;
    readonly senderId : string;
    readonly seq      : number;
    readonly payload  : CrossTabMessagePayload;
}
```

- `tabId` 生成：优先使用 `globalThis.crypto.randomUUID()`，不可用时退化为 `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`。

### 5.2 防回环三重保障

1. **`senderId` 过滤**：接收 `BroadcastChannel` 消息时，若 `envelope.senderId === _tabId` 直接丢弃。
2. **`_applyingRemoteDepth > 0` 重入锁**：应用任何远端消息（`BroadcastChannel` 或 `window.storage`）期间递增计数、`try/finally` 递减；计数 `> 0` 时禁止任何本地写入钩子向外发送广播。
3. **远端入口零落盘**：§4.2–§4.4 的全部远端应用入口均不写 `localStorage`、不写 IDB。

### 5.3 发送端微任务合并（Microtask Coalescing）

为避免同一次用户提交产生消息风暴（如 `persistAudioSettings()` 连写 6 个音频键、`clearSavedSession()` 连删 Token 与 Account）：

- 维护待发送缓冲：
  - `_pendingSessionChanged: boolean`
  - `_pendingLanguage: Lang_Constants.LanguageType | null`（同微任务内多次切换仅保留最后一次）
  - `_pendingSettingsPatch: MutableSettingsPatch | null`（同微任务内深度按切片合并）
  - `_pendingFlushScheduled: boolean`
- 任何本地键写入命中对应分组时，写入缓冲并通过 `queueMicrotask(_flushPendingBroadcasts)` 调度单次发送；
- `idbMutated` 保持按事务提交顺序直接广播（已在 `IndexedDbAccessor` 对 `> 128` 键折叠为 `op: "all"`），避免无谓合并丢失精准 key 信息；
- `resetForTest()` 递增 `_lifecycleGeneration` 并清空缓冲，确保已排队的微任务在测试复位后直接空退。

### 5.4 `window.storage` 既有键兜底与 `0D-6b1` 守卫协同

监听 `window.addEventListener("storage", onStorage)`：
1. 若 `event.key === null`（表示另一 Tab 调用了 `localStorage.clear()`）：在 `_applyingRemoteDepth` 保护下，统一调用：
   - `AuthController.syncFromStorage()`
   - `void Lang_Utils.applyRemoteLanguageType(LocalData_Storage.getLanguageType())`
   - `LocalSettingsController.applyRemoteSettings(_readAllSettingsFromStorage())`
2. 否则，校验 `const prefix = LocalData_Utils.getKeyPrefix();`，若 `!event.key.startsWith(prefix)` 直接忽略（隔离不同 `gameVersion` 或第三方存储键）。
3. 剥离前缀得到 `logicalKey = event.key.slice(prefix.length)`：
   - 命中 `SESSION_SYNC_KEYS` → `AuthController.syncFromStorage()`；
   - 命中 `LANGUAGE_SYNC_KEY` → `void Lang_Utils.applyRemoteLanguageType(LocalData_Storage.getLanguageType())`；
   - 命中 `LOCAL_SETTINGS_SYNC_KEYS` → 仅重读该键所属切片并调用 `LocalSettingsController.applyRemoteSettings(slicePatch)`。
4. **严格约束**：**绝不**向 `localStorage` 写入任何专用 ping key；浏览器不支持 `BroadcastChannel` 时，`idbMutated` 跨 Tab 失效静默降级（不抛错、不污染存储）。
5. **与 `0D-6b1` 2s 旋转 Token 守卫的协同**：
   - 改密并发场景下，Tab A（发起页）写入新 Token 并注册 `Users_Model._persistAndGuardRotatedSavedSession()`；Tab B（旧镜像兄弟页）误删新 Token 时触发 Tab A 的 `storage` 监听；
   - Tab A 的守卫瞬间写回新 Token，随后两端收到 `storage` / `sessionChanged` 后各自执行 `AuthController.syncFromStorage()`，最终双端 `AuthControllerSnapshot.hasSavedSession` 与 `savedAccount` 收敛至有效的新 Token，零误踢、零竞争死循环。

### 5.5 畸形消息校验、生命周期与可注入适配器

```ts
export interface CrossTabChannelLike {
    onmessage : ((event: { readonly data: unknown }) => void) | null;
    postMessage(message: unknown): void;
    close(): void;
}

export interface CrossTabSyncRuntimeAdapter {
    readonly createChannel          : (name: string) => CrossTabChannelLike | null;
    readonly addStorageListener     : (listener: (event: StorageEvent) => void) => () => void;
    readonly getGameVersion         : () => string;
    readonly getStorageKeyPrefix    : () => string;
    readonly scheduleMicrotask      : (callback: () => void) => void;
    readonly createTabId            : () => string;
}
```

- 收包校验 `_parseEnvelope(raw: unknown): CrossTabEnvelope | null`：严格检查 `v === 1`、`senderId` 非空字符串、`seq` 为有限数字、`payload.kind` 在 4 种合法值内，以及 `languageChanged` 校验语言枚举合法、`idbMutated` 校验 `storeKind`/`storeName`/`op` 与参数数组合法。不合法直接丢弃并 `Logger.warn`（绝不 throw）。
- 导出 API：`install(): () => void`（幂等）、`isInstalled(): boolean`、`getTabId(): string`、`setRuntimeAdapterForTest(adapter)`、`resetForTest()`。
- `AppCore.bootstrap()` 接入时机：在 `LocalData_Storage.init()` / `syncGlobalSettingsToStore()` 与 `Lang_Utils.init()` 之后调用 `AppSessions_CrossTabSync.install()`，保证远端消息到达时初始语言与设置 Store 已水合完成。

---

## 6. 测试矩阵、防回退守卫与常见踩坑清单

### 6.1 单测矩阵

| 测试文件 | 类型 | 覆盖重点 |
| :--- | :-: | :--- |
| `tests/cross-tab-sync.test.mjs` | 新建 | 1. 两个独立模拟 Tab 共享内存 `BroadcastChannel`：语言切换热生效且零回写 `localStorage`、音频/画面/回放/编辑器/缩放热生效且不调 APK `setScreenOrientation`、会话键变化刷新 `AuthController.syncFromStorage()`（不携带明文 Token）、IDB 写入精准失效远端 `Store1`/`Store2` `_cache`（不误伤同表其他已缓存键）；<br>2. 频道按 `gameVersion` 隔离（`Legacy` 与 `Dor` 不串台）；<br>3. 微任务合并：同事件循环 6 次音频写入合并为 1 条 `settingsChanged`、Token+Account 合并为 1 条 `sessionChanged`、多次语言切换只发最后值；<br>4. 防回环：自发消息（相同 `senderId`）丢弃、`_applyingRemoteDepth > 0` 期间不二次广播；<br>5. `window.storage` 兜底：无 `BroadcastChannel` 时语言/设置/会话仍同步、零 ping key 写入、忽略非本前缀键、`event.key === null` 全量重读收敛；<br>6. 畸形消息与 `postMessage` 抛错安全降级；<br>7. `resetForTest()` 关闭频道、移除 `storage` 监听、清空微任务队列与退订钩子。 |
| `tests/indexed-db-accessors.test.mjs` | 扩展 | 1. `getHealthSnapshot()` / `subscribeHealth()` 状态机转换（`idle → connecting → open`、`blocked → degraded`、`closedByVersionChange`、`versionError`、`lastErrorName` 清理与相同状态去重）；<br>2. `Store1` / `Store2` 新增 `invalidateMemoryCacheKey(s)` / `invalidateMemoryCacheForKey1`（保留同表其他已缓存键、复位 `_hasCalledGetAllData = false`、空内层 Map 清理）；<br>3. `Store1.setData` 与 `Store2.setData` 等待 `tx.oncomplete` 后才更新 `_cache`、resolve 并触发 `_emitMutation`（commit abort 时零脏缓存、零虚假广播）；<br>4. `setDataBatch` 超过 `128` 键折叠为 `op: "all"`；<br>5. `Storage.invalidateIdbStoreCache()` 覆盖全部 20 个 Store，校验注册表数 `=== 20` 且未知 `storeName` 安全返回 `false`；<br>6. `subscribeLocalKeyWrite` 返回未加前缀逻辑键名。 |
| `tests/local-settings-controller.test.mjs` | 扩展 | 验证 `applyRemoteSettings()` 全切片热生效、零 `localStorage` 回写、不变字段不冗余派发通知、**绝不**调用 `applyApkScreenOrientation`。 |
| `tests/app-core-bootstrap.test.mjs` | 扩展 | 1. 主库进入 `closedByVersionChange` / `versionError` 时仅弹 1 次 `A1082` 确认框且点击确认调 `reloadPage()`（取消后不再重复弹）；<br>2. 主库进入 `degraded` 时仅弹 1 次 `A1083` Toast；<br>3. 短暂 `blocked` 不弹提示；<br>4. `DeprecatedIndexedDbAccessor` 进入降级/版本变更不弹提示；<br>5. `bootstrap()` 启动期即已降级时在 `onBeforeFirstLoginScene` 之后补弹一次；<br>6. `resetForTest()` 清理 `CrossTabSync` 与 IDB 健康态订阅/防重标记。 |
| `tests/session-logout-and-disconnect-recovery.test.mjs` | 扩展 | 复验 `CrossTabSync` 安装态下，`Users_Model._persistAndGuardRotatedSavedSession()` 的 2s 旋转 Token 守卫仍正确恢复被旧镜像误删的新 Token，且 `AuthController` 快照最终收敛至有效 Token。 |

### 6.2 静态守卫与构建校验（后续代码施工期执行）

1. `npx eslint src/localData/IndexedDbAccessor.ts src/localData/Storage.ts src/lang/Utils.ts src/appSessions/LocalSettingsController.ts src/appSessions/AuthController.ts src/appSessions/CrossTabSync.ts src/appSessions/AppCore.ts`：0 错误 0 警告。
2. `npm run check`（`tsc --noEmit`）：0 错误。
3. 定向守卫与新增单测：`node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/constant-map-inlining.test.mjs tests/infra-egret-boundary.test.mjs tests/domain-read-models-lifecycle.test.mjs tests/ws-rpc-manager.test.mjs tests/cross-tab-sync.test.mjs` 全绿（复核 `DomainReadModelRegistry` = **`84`**、Push 监听 = **`23` 文件 / `97` 条唯一 Push**）。
4. `npm test` 全量客户端单测通过。
5. `npm run build` 成功，并校验 `dist/` 中 `A1082` / `A1083` / `B0025` 全部已静态内联、零未内联引用。

### 6.3 常见踩坑清单（7 条）

1. **`setData` 迁至 `tx.oncomplete` 的双 settle 风险**：务必保留 `settled` 守卫，确保 `onerror` / `onabort` / `tx.oncomplete` / catch 路径最多 resolve 一次；同时检查 `tests/indexed-db-accessors.test.mjs` 中既有手工 mock 是否均会触发 `tx.oncomplete`。
2. **启动期 `A1082`/`A1083` 被加载遮罩吞掉**：`AppCore.bootstrap()` 必须在 `await options.onBeforeFirstLoginScene?.()` 之后订阅主库健康态并立即检查一次初态快照。
3. **远端应用引发双 Tab 乒乓死循环**：`applyRemoteLanguageType()` 与 `applyRemoteSettings()` 严禁调用任何写 `localStorage` 的 setter；`CrossTabSync` 须同时维护 `senderId` 过滤与 `_applyingRemoteDepth` 重入锁。
4. **敏感凭证泄露到总线**：`CrossTabMessagePayload` 中 `sessionChanged` 仅传信号类型，严禁携带明文 `SavedSessionToken` 或 `SilentLoginToken`。
5. **`window.storage` 边界漏处理**：须正确区分 `event.key === null`（`localStorage.clear()`）、非本 `gameVersion` 前缀键与本前缀业务键。
6. **破坏 `0D-6b1` 旋转 Token 守卫**：`CrossTabSync` 收到 `sessionChanged` 后仅允许调用 `AuthController.syncFromStorage()` 刷新快照，严禁主动调用 `Users_Model.updateOnMsgUserLogout()`。
7. **常量内联规则**：`AppCore.ts` 中所有新文本 ID 必须写完整的 3 段式静态访问（`Lang_TextType.TextType.A1082` / `A1083` / `B0025`），严禁别名、解构或动态下标。

---

## 7. 分阶段实施路线与真实 Chrome 双 Tab 3 场景 E2E 验收方案

### Phase 1：`IndexedDbAccessor` 健康态/精准失效、`Storage` 注册表与 `AppCore` 提示
1. 修改 `src/localData/IndexedDbAccessor.ts`（健康态 `ExternalStore`、`Store1`/`Store2` 精准失效、`setData` 对齐 `tx.oncomplete`、`subscribeMutation` + `>128` 键折叠）。
2. 修改 `src/localData/Storage.ts`（`_IDB_STORE_REGISTRY`、`invalidateIdbStoreCache`、`subscribeLocalKeyWrite` 与共享键分组常量）。
3. 修改 `src/appSessions/AppCore.ts`（订阅主库健康态触发单次防重 `A1082` 确认框 / `A1083` Toast、`setIdbHealthRuntimeForTest`）。

### Phase 2：防回环远端应用入口与 `AppSessions_CrossTabSync`
1. 修改 `src/lang/Utils.ts`（`applyRemoteLanguageType`）、`src/appSessions/LocalSettingsController.ts`（`applyRemoteSettings`）与 `src/appSessions/AuthController.ts`（`syncFromStorage`）。
2. 新建 `src/appSessions/CrossTabSync.ts`，并在 `src/internal.ts` L579 注册导出。
3. 在 `AppCore.bootstrap()` 安装 `AppSessions_CrossTabSync.install()`，在 `AppCore.resetForTest()` 对称清理。

### Phase 3：单元测试、静态守卫与构建
1. 新建 `tests/cross-tab-sync.test.mjs` 并扩展 §6.1 中的 4 份既有单测。
2. 执行 §6.2 全部 ESLint、类型检查、守卫单测、全量 `npm test`、`npm run build` 与 `dist/` 常量内联校验。

### Phase 4：真实 Chrome（`chrome-devtools-local` MCP）双 Tab 3 场景 E2E 与文档回写
分别在 **`vite dev`** 与 **`vite preview`** 下打开同源双 Tab（Tab A / Tab B）实测以下 3 个场景：

1. **场景 1（语言 + 本地设置实时热同步与零回环）**：Tab A 切换语言（如中文 ↔ 英文）并调整音量/静音/瓦片或单位动画开关 → 验证 Tab B 无需刷新立即切换 UI 文案与 `LangStore`/`LocalSettingsStore` 快照，且不产生循环 `BroadcastChannel` 消息或 `localStorage` 回写风暴，控制台零错误。
2. **场景 2（记住会话跨 Tab 快照同步 + `0D-6b1` 守卫共存）**：Tab A 写入/清除记住会话（`SavedSessionToken`/`SavedSessionAccount`）→ 验证停留在登录页的 Tab B `AuthController` 快照（`hasSavedSession`/`savedAccount`）即时刷新；在双 Tab 同账号改密场景确认不误删新 Token 且零报错。
3. **场景 3（IDB 精准缓存失效 + `A1082`/`A1083` 单次防重提示）**：Tab A 向主库某 Store 写入单条 key → 验证 Tab B 仅失效该 key（并复位 `_hasCalledGetAllData`）、同表其他已缓存 key 仍命中内存；通过更高版本号 `indexedDB.open(name, version + 1)` 触发 Tab B `onversionchange` → 验证 Tab B 进入 `closedByVersionChange` 且仅弹 1 次 `A1082` 确认框（点取消不再重复弹）；通过模拟阻塞超时/禁用 IDB 触发 `degraded` → 验证仅弹 1 次 `A1083` 轻 Toast。

完成验收后将实测输出与截图要点回写至 §8。

---

## 8. 验收结果记录（2026-12-30）

- **单仓提交基线（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / `CommonProto.proto` / 根 `README.md` 改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：
    - `3e6563f4`：Phase 1（`IndexedDbAccessor` 健康态 `ExternalStore`、精准 `_cache` 失效、`setData` 对齐 `tx.oncomplete`、`LocalData_Storage` 20-store 注册表与 `subscribeLocalKeyWrite`、`AppCore` 单次防重 `A1082`/`A1083` 提示）。
    - `5fe97467`：Phase 2（`Lang_Utils.applyRemoteLanguageType`、`LocalSettingsController.applyRemoteSettings`、`AuthController.syncFromStorage`、`AppSessions_CrossTabSync` 总线、`src/internal.ts` L579 导出与 `AppCore` 接入）。
    - `ad8eea1a`：Phase 3（新建 `tests/cross-tab-sync.test.mjs`、扩展 4 份既有单测与 `Lang_Utils` lint 修复）。
    - 本次 Phase 4：修复真实 Chrome 启动期 `versionError` E2E 捕获的 `AppCore.ts` 订阅顺序 bug、补强回归断言，并回写本验收记录。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`c1e2cc05`（工作区干净）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`bb8e78ed2`（工作区干净）。
- **Phase 4 真实浏览器联调捕获并修复的问题（1 项）**：
  - **启动期 `versionError` 的 `A1082` 确认框被 `gotoLogin()` 立即关闭（`vite dev` Tab C 捕获）**：原 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) 中 `_subscribeIdbHealth()` 位于 `Helpers_GameFlow.gotoLogin()` 之前；启动期已处于 `versionError` 时，`_subscribeIdbHealth()` 立即打开 `CommonConfirmPanel`（`A1082`）并置位 `_hasNotifiedIdbNeedsRefresh = true`，紧接着 `gotoLogin()` 触发 `LegacyScenePanelSync` 的 `case "Login": closeAllPanelsExcept(...)` 将其立刻关闭且不再重弹。修复：将 `_subscribeIdbHealth()` 移至 `Helpers_GameFlow.gotoLogin()` 之后；并在 `tests/app-core-bootstrap.test.mjs` 增加 `['onBeforeFirstLoginScene', 'route:Login', expected]` 时序回归断言（同时在 `vite dev` 与 `vite preview` Tab C 复验通过）。
- **Phase 1–3 终态验证（修复后代码，`TinyWarsClientInVite`）**：
  - `npx eslint src/localData/IndexedDbAccessor.ts src/localData/Storage.ts src/lang/Utils.ts src/appSessions/LocalSettingsController.ts src/appSessions/AuthController.ts src/appSessions/CrossTabSync.ts src/appSessions/AppCore.ts`：exit `0`（`0` 错误，`0` 警告）。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`9.67s`）。
  - 定向守卫与 Phase 0D-6b2 单测（10 文件：`internal-modules`、`constant-map-inlining`、`infra-egret-boundary`、`domain-read-models-lifecycle`、`ws-rpc-manager`、`cross-tab-sync`、`indexed-db-accessors`、`local-settings-controller`、`app-core-bootstrap`、`session-logout-and-disconnect-recovery`）：exit `0`，**175 / 175** 通过（`109.87s`）；关键红线：`DomainReadModelRegistry` = **`84`**、客户端 Push 监听 = **`23` 文件 / `97` 条唯一消息**。
  - 全量 `npm test`：exit `0`，**1021 / 1021** 通过（`0` 失败，`0` 取消，`0` 跳过，`178.80s`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3233` modules，Vite `11.14s`）；产物：`rolldown-runtime-XKyaHtl9.js` `726 B`、`index-5_oLy22S.js` `4,194 B`、`board-CqIQNWuS.js` `511,674 B`、`legacy-Q_lpfaa_.js` `2,710,494 B`、`core-s4w31oez.js` `4,985,842 B`、`AllSkins-BTNAzpvL.json` `1,777,549 B`。
  - `dist/` 常量内联校验（`core-s4w31oez.js`）：`UNINLINED_TEXTTYPE=0`、`UNINLINED_A1082=0`、`UNINLINED_A1083=0`、`UNINLINED_B0025=0`、`HAS_CROSS_TAB_CHANNEL=True`。
- **Phase 4 真实 Chrome（`chrome-devtools-local` MCP）双 Tab 3 场景 E2E**（本地 `Twgs.MainServer` `DevelopmentA` `http://127.0.0.1:4000` + MySQL `3306`；隔离上下文 + 临时测试账号 `p0d6b2_user1`，仅经 `navigate_page.initScript` 在浏览器内存重定向 `ws_legacy.tinywars.online` 并挂载被动 `BroadcastChannel`/`Storage`/`IDBObjectStore` spy；零源码改动、零 Token/密码落盘）：
  - **`vite dev`（`5175`，起始中文 locale `0`）**：
    1. **场景 1（语言 + 本地设置实时热同步与零回环）**：Tab A 切换中文 `0` → 英文 `1`、调整音频并调用 `persistAudioSettings()`（6 次持久化音频写入与 2 次画面开关写入合并为 **1** 条 `settingsChanged`）、关闭瓦片/单位动画（Tab A 仅发 2 条信封：`languageChanged` + `settingsChanged`）→ Tab B 无需刷新立即切换为英文 UI（截图确认），`LangStore`/`LocalSettingsStore`/`SoundPlayer` 全量对齐、`iconAnimationSnapshot` 为 `{ isTileTicking: false, isUnitTicking: false }`，且 `lsWritesCount=0`、`bcPostedCount=0`（`bcReceivedCount=2`）、`0` 控制台错误。随后 Tab A 切至未预取西语 `2` 并重新开启瓦片/单位动画 → Tab B 异步加载西语包（`loadedLanguages=[0,1,2]`）热生效（截图确认）且 `{ isTileTicking: true, isUnitTicking: true }`，`lsWritesCount=0`、`bcPostedCount=0`。
    2. **场景 2（记住会话跨 Tab 快照同步 + `0D-6b1` 守卫共存）**：Part 2a 登录页写入占位会话键后 Tab A 仅发 **1** 条 `sessionChanged`（`hasTokenLeak=false`），Tab B `AuthController` 快照即时变为 `{ hasSavedSession: true, savedAccount: "p0d6b2_user1" }`，清除后即时归零（两端均 `lsWritesCount=0`、`bcPostedCount=0`）。Part 2b 注册临时账号 `p0d6b2_user1` 并双 Tab 记密登录（`43` 字符 Token）后，Tab A 调用 `reqUserSetPassword` 成功：Tab A 保持登录态且持有轮换后的新 `43` 字符 Token（`tokenChanged=true`、`savedMatchesActive=true`），总线仅发 `1` 条 `sessionChanged` 且零明文 Token 泄露（`leakedBefore=false`、`leakedAfter=false`）；Tab B 退回登录页并显示 `A1076` 提示与 `已记住密码，可直接登录`（截图确认），`AuthController` 快照收敛至 `{ phase: "idle", hasSavedSession: true, savedAccount: "p0d6b2_user1" }`，`bcPostedCount=0`、`lsWrites=[]`、`0` 控制台错误。
    3. **场景 3（IDB 精准缓存失效 + `A1082`/`A1083` 单次防重提示）**：Part 3a `StoreGameConfig` 双键预热后复读 `get=0, getAll=0`；Tab A 仅修改 `__p0d6b2_k1__` 并广播 `idbMutated(store1, GameConfig, keys, ["__p0d6b2_k1__"])` → Tab B 读未改 `__p0d6b2_k2__` 命中内存（`v1-b`，`get=0, getAll=0`）、读已改 `__p0d6b2_k1__` 精准重读 IDB（`v2-a` / `[9,8,7]`，`get=1, getAll=0`）、调 `getAllDataDict()` 复位 `_hasCalledGetAllData` 后重读全表（`get=1, getAll=1`），`lsWritesCount=0`、`bcPostedCount=0`。Part 3b 升级主库至 `v11` 触发 `onversionchange` → Tab B 进入 `closedByVersionChange` / `needsRefresh=true`，弹出中文 `B0025` + `A1082` 确认框（截图确认），按 `k` 取消后关闭且再次 `initDatabase()` 不重弹（`0` 控制台错误）；同上下文新开 Tab C（启动期 `versionError` / `lastErrorName="VersionError"`）在 `AppCore.ts` 修复后确认框稳定保留在登录页上方（截图确认），按 `k` 关闭后不再重弹（`0` 控制台错误）。Part 3c 在独立隔离上下文禁用 `window.indexedDB` 启动 Tab D → 进入 `degraded` / `lastErrorName="Unavailable"`，登录页捕获 `FloatText` 含 `A1083` 英文文案且仅弹 **1** 次（截图确认），`0` 控制台错误。
  - **`vite preview`（`4173`，终态构建产物 `core-s4w31oez.js`，起始英文 locale `1`）**：
    1. **场景 1（语言 + 本地设置实时热同步与零回环）**：Tab A 切换英文 `1` → 中文 `0` + 音频/动画关闭（合并为 `1` 条 `settingsChanged`）→ Tab B 热切为中文 UI（截图确认），`SoundPlayer`/`LocalSettingsStore`/`iconAnimationSnapshot`（`isTileTicking=false, isUnitTicking=false`）全量对齐，`lsWritesCount=0`、`bcPostedCount=0`、`bcReceivedCount=2`、`0` 控制台错误；回切英文 `1` 并恢复动画开启后 Tab B 对称恢复。
    2. **场景 2（记住会话跨 Tab 快照同步 + 真实 TOCTOU 竞态协同）**：Part 2a 登录页写入/清除会话键同步正常（`hasTokenLeak=false`、`0` 回写）。Part 2b 复用 `p0d6b2_user1` 双 Tab 登录后改密，实测触发真实 Chromium 跨 Tab TOCTOU 竞态（Tab B 旧镜像误删 `SavedSessionToken` / `SavedSessionAccount` 并发出 `1` 条 `sessionChanged`），Tab A 的 `0D-6b1` 2s 守卫立即写回新 `43` 字符 Token（Tab A 共发 `3` 条 `sessionChanged`）；最终 Tab A 保持登录态且 `tokenChanged=true`、`savedMatchesActive=true`，Tab B 回到英文登录页并显示 `p0d6b2_user1` 与 `Saved — click Login directly`（截图确认），`AuthController` 快照收敛至 `{ phase: "idle", hasSavedSession: true, savedAccount: "p0d6b2_user1" }`，两端总线零明文 Token 泄露，`0` 控制台错误。
    3. **场景 3（IDB 精准缓存失效 + `A1082`/`A1083` 单次防重提示）**：Part 3a `StoreGameConfig` 精准失效指标完全一致（未改键 `get=0`、已改键 `get=1` 返回 `v2-a` / `[9,8,7]`、`getAllDataDict()` `getAll=1`、`lsWritesCount=0`、`bcPostedCount=0`）。Part 3b `onversionchange` → Tab B 进入 `closedByVersionChange` 并弹出英文 `Disconnected` + `A1082` 确认框（截图确认），按 `k` 取消后再次 `initDatabase()` 不重弹（`0` 控制台错误）；同上下文新开 Tab C（启动期 `versionError`）确认英文 `A1082` 确认框在生产包中同样稳定保留（截图确认，`0` 控制台错误）。Part 3c 在独立隔离上下文仅对 `NewTinyWarsDb_*` 注入 `onblocked` 超时（不干扰旧库），`5s` 超时后进入 `degraded` / `lastErrorName="NonRetryableBlockedTimeoutError"`，英文 `A1083` 轻 Toast 仅弹 **1** 次（截图确认），`0` 控制台错误。
- **清理确认**：
  - 已关闭全部临时 Chrome 标签页（仅保留预存标签页 `4`）；已停止 `Twgs.MainServer`、`vite dev`（`5175`）与 `vite preview`（`4173`）并确认 `4000`/`11111`/`30001`/`5175`/`4173` 全部释放（预存 `3306`/`9222` 保持正常）。
  - 已删除临时 MySQL 测试账号 `p0d6b2_user1` 与关联 `UserSession` 行（`remainingTempUsers=0`、`remainingTempSessions=0`、`intactSeedAccounts=6` 即 `babygogogo` 与 `babytest1..5` 完好）。
  - 已清空任务 scratch 临时目录（`scratchRemaining=0`），三仓无临时文件、未改动根 `README.md`。
