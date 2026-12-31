# Phase 0E-4e：路由级混跑交接、`disabledReactSlices` 路由/整壳降级闭环与 `Users_Model` 缓存一致性设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4e**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` / **零** `CommonProto.proto` / **零** `langTextGenerator` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** `index.html` / **零** 三份 Barrel 改动 / **零** `GamePanels_Manager.ts` 改动 / **零** `package.json` 改动）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-31 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（`TinyWarsClientInVite` `refactor_for_ui_2`：`65dda986` + `6aa2c9d1` + `960cf62c` + `7c5b84a2` + 本次 Phase 4 验收回写；`TinyWarsGameServerCs` `refactor_for_ui`：`50328c55` 零改动；`TinyWarsExternals` `refactor_for_ui`：`4ec80997e` 零改动；详见 §8）。
>
> **前置基线**：`0A`～`0E-4d`、`0D-1`～`0D-6d` 已全部完成（三仓工作区均干净）：
> - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`2bbe60c3`
> - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`
> - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`
>
> **后续关联路线**：完成本单 Phase 1–4 并通过全部门禁与真机 E2E 验收后，即可直接执行 `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react`，按 [phase0e4d §6.3](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e4d-proxy-rpc-options-lazy-bridge-fallback-and-sourcemaps.md#L444-L457) 启用 `tsconfig.react.json`、`eslint-plugin-react-hooks`、`vendor-react` 分包与 Vitest 双轨测试，启动 **React-First 最小壳 + 登录 / 大厅 / 设置** 首批垂直切片迁移。（双仓零 Proto 的 `Phase 0D-6e`——`/api/bootstrap` 维护态公告与剩余低风险 `(2, 1)` 限流放宽——不阻塞 `npm install react`，可按节奏并行或后置。）

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（4 项）

基于 `TinyWarsClientInVite`（`2bbe60c3`）当前源码实测，在启动 React-First 最小壳与首批垂直切片前，仍存在以下 4 项确定性缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **缺少统一的 React 路由归属注册表与路由/整壳级 `disabledReactSlices` 判定** | [PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts#L1-L333)（尤其是 `setDisabledSlices` L216–L253）仅维护弹窗/面板级 `override` 与 `_disabledSlices`；[NavigationTypes.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationTypes.ts#L34-L59) 的 `MainRoute` 含 23 种 `type`（22 种非 `"Boot"`，其中 `LobbyMenu`/`MpwJoinRoomList`/`RoomInfo`/`CreateMapList`/`CreateSettings`/`PreviewMapList`/`WatchWar` 为多变体路由） | 若 React-First 根壳按 `NavigationStore.currentRoute` 渲染，缺少单一数据源判定某个路由（或其子变体）归属 React 还是 Legacy，且服务端下发 `disabledReactSlices: ["*"]` 或 `["lobby"]` 时无法统一把路由级页面安全降级回 Legacy。 |
| 2 | **缺少路由级混跑场景自动同步器（Hybrid Scene Sync）与战局 `BwWarHudCoordinator` 动态挂卸** | [LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts#L21-L39) 仅提供弹窗级 `openLegacyPanel` 与原语级 `installLazyBridgeFallback()`（31+4 项）；[LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L110-L169) `"hybrid"` 模式下 `installSceneSync` 与 `installWarHudCoordinator` 默认均为 `false`；[LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts#L25-L452) 一旦安装即无条件接管全部 `MainRoute`，不感知 React 路由归属也不支持清场 | React 大厅点击任意未迁移场景路由（如 `MpwMyWarList`、`CreateMapList`、`RoomInfo`、旧战局 HUD）时无标准门面懒拉 Legacy 场景面板与 `BwWarHudCoordinator`；切回 React 路由时无法对称清场、释放 `"legacy-ui-hybrid"` 渲染租约并还原 `"viewport"` 模式；且易受异步 chunk 下载竞态或未来 React StrictMode 双执行干扰。 |
| 3 | **`AppCore.bootstrap()` 启动期完全不等待 `/api/bootstrap`，紧急 `disabledReactSlices` 首帧存在闪屏/误挂载风险** | [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L285-L347) 并行发起 `fetchHttpBootstrap()` 但不等待返回即执行 [L454-L466](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L454-L466) `onBeforeFirstLoginScene()` → `Helpers_GameFlow.gotoLogin()` | 当服务端已下发 `disabledReactSlices: ["*"]` 或 `["login"]` 紧急止血时，未来 React-First 壳仍会在首帧挂载有问题的 React 登录页，待 50–150ms 响应返回后再切回 Legacy（产生闪屏甚至先触发 ErrorBoundary）。 |
| 4 | **`Users_Model` 改昵称/头像/展示勋章/完善账号/GM 改权限后未同步自身 `UserPublicInfoResource` / `UserBriefInfoResource`，旧 `UserPanel` 依赖视图层链式补发 RPC** | [Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L768-L1020) 中 5 个写回点仅更新 `_selfInfo` 与 `AuthUserStore`；[UserPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts#L88-L145) 仍监听 `MsgUserSetNickname`/`MsgUserSetAvatarId` 后手动调用 `Users_Proxy.reqUserGetPublicInfo(userId)`，且未监听 `MsgUserSetShowMedalIdArray` | 迁至 React 后，资料页/聊天列表/房间/排行榜中已缓存的自己 `UserBriefInfo`/`UserPublicInfo` 不会自动刷新，且会产生冗余网络 RPC 与视图层副作用耦合。 |

### 1.2 已锁定决策表（2026-12-31，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：React 路由归属注册表与 `disabledReactSlices` 统一判定** | **方案 A** | 直接扩展既有 Core 模块 [PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)（零 `src/internal.ts` Barrel 改动，共用唯一 `_disabledSlices` 原子状态），新增 `registerReactRoute(routeType, { sliceId?, match? })`、`isRouteOwnedByReact(route)`、`getMatchedReactRouteSliceId(route)` 与快照字段 `registeredRouteTypes`；支持整类与变体级渐进迁移，自动检查 `"*"` / `route.type` / `sliceId` 禁用。 |
| **决策 2：路由级混跑交接与 `BwWarHudCoordinator` 联动架构** | **方案 A** | Core 侧新增自动同步器 `UiBridges_LegacyRuntime.installHybridSceneSync()`（含 `isHybridSceneSyncInstalled()`、`retryHybridSceneSync()`、`hybridSceneStatus`、`hybridSceneErrorMessage`）+ 代际防竞态单飞懒拉 `legacy`；[LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts) 抽出无状态 `syncRoute()` / `clearScene()`；[LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts) 暴露 `syncHybridSceneRoute()` / `clearHybridScene()` 并仅对 4 类普通/回放战局路由动态挂卸 `BwWarHudCoordinator`。 |
| **决策 3：启动期 `disabledReactSlices` 等待策略与路由切换清场语义** | **方案 A** | `AppCore.bootstrap()` 新增可选 `awaitHttpBootstrapTimeoutMs?: number`（默认 `0` 零改动现有 Legacy 路径；未来 React-First 可传如 `800` ms，有界等待且超时不阻塞、晚到仍热切换）；`installHybridSceneSync()` 在 **Legacy→React** 及 **React A→React B 路由实际变化** 时均自动清场（仅保留活跃 `CommonBlockPanel` 与 `CommonErrorPanel`），同路由仅弹窗覆写注册表变化时严禁误清已开 Legacy 弹窗。 |
| **决策 4：`Users_Model` 自身公有/简略信息缓存一致性收口** | **方案 A** | 在 [Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts) 新增私有 `_patchCachedUserPublicAndBriefInfo()`，在全部 **5 个**服务端成功写回点用 `.clone()` 不可变更新并 `setData()` 刷新已缓存的 `UserPublicInfoResource` / `UserBriefInfoResource`（零额外 RPC、未缓存跳过）；[UserPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts) 移除 2 处冗余 `reqUserGetPublicInfo` 链式调用并补 `MsgUserSetShowMedalIdArray` 刷新（保留 `_doApplyOpenData()` 初开拉取）。 |
| **决策 5：本轮交付边界与文档详尽度** | **方案 A（仅落盘文档）** | 本轮仅创建本施工文档，不修改任何业务源码或测试文件；按 4 个 Phase 编排并附完整测试矩阵、AST 守卫与真实 Chrome（`chrome-devtools-local` MCP，`vite preview`）冒烟验收方案。 |

### 1.3 明确非目标与红线

- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、`CommonProto.dll`、`src/proto/schema/`、`langTextGenerator`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、根 `README.md` 改动。
- **零**三份 Barrel 改动（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序完全不变）。
- **零** `src/gamePanels/Manager.ts` 改动（`PanelOverrideChangeEvent` 保持既有 3 联合成员不变）。
- **零** `src/baseWar/view/BwWarHudCoordinator.ts` 改动（直接复用其既有的 `init()` 与 `uninstallForTest()`）。
- **零** `Users_Proxy.ts` 改动；不清理 `UserPanel` 之外其余 24 个 Legacy 面板的 `_onNotifyMsg*` 跳转/链式 RPC 逻辑（留待对应 React 切片逐页替代）。
- **严格保持**：
  - `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**；
  - `KnownPanelOpenDataMap` = **`134` 项**；
  - 客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**；
  - `CommonBlockPanel` AST 白名单 = **`8` 文件**；
  - `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` AST 引用；
  - `scene-navigation-boundary.test.mjs` 的 `DIRECT_SCENE_PANEL_ALLOWLIST`（4 文件）与 `40` 个活跃 `Scene` 面板断言保持不变。
- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm 包，不新增 `src/react/**`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 核验、目标架构图与关键时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Core | 4 | [src/uiBridges/PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts) | 新增 `ReactRouteType`/`ReactRouteMatcher`/`ReactRouteRegisterOptions`、`registerReactRoute`、`isRouteOwnedByReact`、`getMatchedReactRouteSliceId`；`PanelOverrideSnapshot` 增 `registeredRouteTypes`；共用唯一 `_disabledSlices` 原子状态 |
| | | [src/uiBridges/LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts) | `LegacyRuntimeHandle` 增 `syncHybridSceneRoute`/`clearHybridScene`；`LegacyRuntimeSnapshot` 增 `hybridSceneStatus`/`hybridSceneErrorMessage`；新增 `installHybridSceneSync`/`isHybridSceneSyncInstalled`/`retryHybridSceneSync` 及代际防竞态同步器 |
| | | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) | `AppCoreBootstrapOptions` 增可选 `awaitHttpBootstrapTimeoutMs?: number`（默认 `0`）；包装 `appliedBootstrapPromise` 并在 `onBeforeFirstLoginScene()`/`gotoLogin()` 前做零泄漏定时器有界等待 |
| | | [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts) | 新增私有 `_patchCachedUserPublicAndBriefInfo()`，在 5 个服务端写回点以 `.clone()` 不可变更新已缓存的 `UserPublicInfoResource`/`UserBriefInfoResource` |
| 修改 Legacy | 3 | [src/uiBridges/LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts) | 抽出无状态 `syncRoute(route): boolean` 与 `clearScene(): Promise<void>`（仅保留活跃 `CommonBlockPanel` 与 `CommonErrorPanel`）；原 `install()` 保持 100% 兼容 |
| | | [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts) | 新增 `_hybridWarHudCoordinatorActive` 与 `_syncHybridWarHudCoordinator()`；新增并导出 `syncHybridSceneRoute(route)`、`clearHybridScene()`；`uninstallForTest()` 对称复位；`createLegacyRuntimeHandle()` 暴露 2 个新方法 |
| | | [src/users/views/UserPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts) | 补监听 `MsgUserSetShowMedalIdArray`；移除 `_onNotifyMsgUserSetNickname`/`_onNotifyMsgUserSetAvatarId` 内 2 处冗余 `Users_Proxy.reqUserGetPublicInfo(userId)` 改为直接 `_updateView()`；`_onNotifyMsgUserCompleteAccount` 改为 `_updateView()`；保留 `_doApplyOpenData()` 拉取 |
| 扩展测试 | 6 | [tests/panel-override-registry.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/panel-override-registry.test.mjs)<br>[tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs)<br>[tests/scene-navigation-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/scene-navigation-boundary.test.mjs)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs)<br>[tests/auth-user-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/auth-user-store.test.mjs)<br>[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 详见 §7.2 测试与 AST 守卫矩阵（注：另复跑 `tests/bw-war-hud-coordinator.test.mjs` 与 `tests/internal-modules.test.mjs` 作零回归校验） |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）、`src/gamePanels/Manager.ts`、`src/baseWar/view/BwWarHudCoordinator.ts`、`src/users/Proxy.ts`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts` 均**零改动**。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下导出行号均已在基线 `2bbe60c3` 的 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 核实：

- L7：`export * as Logger from "./Logger.ts";`
- L11：`export * as UiBridges_PanelOverrideRegistry from "./uiBridges/PanelOverrideRegistry.ts";`
- L14：`export * as UiBridges_LegacyRuntime from "./uiBridges/LegacyRuntime.ts";`
- L22：`export * as AppSessions_NavigationTypes from "./appSessions/NavigationTypes.ts";`
- L24：`export * as AppSessions_ActiveWarStore from "./appSessions/ActiveWarStore.ts";`
- L25：`export * as AppSessions_NavigationStore from "./appSessions/NavigationStore.ts";`
- L26：`export * as AppSessions_NetworkStore from "./appSessions/NetworkStore.ts";`
- L27：`export * as AppSessions_AuthUserStore from "./appSessions/AuthUserStore.ts";`
- L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- L574：`export * as Users_Model from "./users/Model.ts";`
- L575：`export * as Users_Proxy from "./users/Proxy.ts";`

**零 TDZ 保证**：
- `PanelOverrideRegistry.ts`（L11）：新增值导入 `Logger`（L7，在其之前导出）与纯类型导入 `type AppSessions_NavigationTypes`（L22，编译期完全擦除），**零 TDZ**。
- `LegacyRuntime.ts`（L14）：新增 `AppSessions_NavigationStore`（L25，在其**之后**导出）与 `UiBridges_PanelOverrideRegistry`（L11）导入时，**严禁在模块顶层读取 `AppSessions_NavigationStore`**，仅允许在 `installHybridSceneSync()`、`retryHybridSceneSync()` 等运行时函数体/回调闭包内访问，**零 TDZ**。
- `LegacyUiShell.ts`（`internalLegacy.ts`）：仅在运行时函数体内调用 `BaseWar_View_BwWarHudCoordinator`、`UiBridges_LegacyScenePanelSync`、`Stages_EgretHost`，严守零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` 边界。
- `AppCore.ts`（L376）与 `Users_Model`（L574）：零新增跨模块顶层求值依赖。

### 2.3 目标架构拓扑图与关键时序图

```mermaid
flowchart TD
    subgraph ReactFirst["未来 React-First 最小壳 (src/react/**)"]
        Shell["根壳 (useSyncExternalStore 订阅 Navigation / Override / LegacyRuntime)"]
        ErrUI["Hybrid 场景加载/重试占位 UI"]
    end

    subgraph Core["Core 层 (src/internal.ts, 零 Barrel 改动)"]
        AC["AppSessions_AppCore\n(awaitHttpBootstrapTimeoutMs 有界等待)"]
        NS["AppSessions_NavigationStore\n(currentRoute)"]
        POR["UiBridges_PanelOverrideRegistry\n(override + reactRoutes + 唯一 disabledSlices)"]
        LR["UiBridges_LegacyRuntime\n(installHybridSceneSync + hybridSceneStatus + 代际锁)"]
        UM["Users_Model\n(5 写回点 .clone() 同步补丁)"]
    end

    subgraph Legacy["Legacy 层 (internalLegacy.ts, 按需懒加载)"]
        LUS["UiBridges_LegacyUiShell\n(syncHybridSceneRoute / clearHybridScene)"]
        LSPS["UiBridges_LegacyScenePanelSync\n(syncRoute / clearScene)"]
        COORD["BaseWar_View_BwWarHudCoordinator\n(仅 4 类普通/回放战局动态挂卸)"]
        UP["UserPanel\n(移除 2 处冗余 reqUserGetPublicInfo)"]
        GPM["GamePanels_Manager\n(零改动)"]
    end

    AC -->|"setDisabledSlices"| POR
    NS -->|"currentRoute"| LR
    POR -->|"isRouteOwnedByReact / subscribe"| LR
    LR -->|"lazy ensure + sync/clear"| LUS
    LUS --> LSPS
    LUS -->|"init / uninstallForTest"| COORD
    LSPS --> GPM
    NS -.-> Shell
    POR -.-> Shell
    LR -.-> ErrUI
    UM -.->|"UserPublicInfo / BriefInfo"| UP
```

```mermaid
sequenceDiagram
    participant Nav as "NavigationStore"
    participant POR as "PanelOverrideRegistry"
    participant LR as "LegacyRuntime (installHybridSceneSync)"
    participant LUS as "LegacyUiShell"
    participant LSPS as "LegacyScenePanelSync"

    Note over Nav,LR: 场景 A：用户从 React 大厅点击未迁移路由，下载中又快速返回 React
    Nav-->>LR: "currentRoute = MpwMyWarList (gen=1)"
    LR->>POR: "isRouteOwnedByReact(MpwMyWarList) -> false"
    LR->>LR: "hybridSceneStatus = 'loading'"
    LR->>LR: "await ensureLegacyLoaded() (进行中)"
    Nav-->>LR: "用户快速返回 Lobby (gen=2)"
    LR->>POR: "isRouteOwnedByReact(Lobby) -> true"
    alt "!hasHandle()"
        LR->>LR: "零下载直接 hybridSceneStatus = 'idle'"
    else "hasHandle() 且路由变化"
        LR->>LUS: "await clearHybridScene()"
        LUS->>LSPS: "closeAllPanelsExcept(Block/TopError)"
        LR->>LR: "hybridSceneStatus = 'idle'"
    end
    Note over LR: "gen=1 异步加载完成 -> 检查 gen !== _hybridSyncGeneration -> 直接丢弃过期 syncRoute！"
```

```mermaid
sequenceDiagram
    participant Srv as "GET /api/bootstrap"
    participant AC as "AppCore.bootstrap(timeout=800ms)"
    participant POR as "PanelOverrideRegistry"
    participant LR as "LegacyRuntime (installHybridSceneSync)"
    participant LUS as "LegacyUiShell"

    Note over AC,LR: 场景 B：React-First 启动前有界等待 + 运行期热降级
    AC->>Srv: "fetchHttpBootstrap()"
    alt "800ms 内返回 disabledReactSlices: ['login']"
        Srv-->>AC: "200 JSON (['login'])"
        AC->>POR: "setDisabledSlices(['login'])"
        AC->>AC: "执行 onBeforeFirstLoginScene() -> gotoLogin()"
        Note over LR: "首帧即判定 Login 非 React 托管 -> 直接拉 Legacy，零闪屏！"
    else "超过 800ms 仍未返回（弱网）"
        AC->>AC: "clearTimeout -> 不阻塞直接 gotoLogin()"
        Srv-->>AC: "1500ms 后晚到 200 JSON (['login'])"
        AC->>POR: "setDisabledSlices(['login']) -> 递增 revision 通知"
        POR-->>LR: "subscribe 触发重算"
        LR->>POR: "isRouteOwnedByReact(Login) -> false"
        LR->>LUS: "单飞懒拉 -> ensureLegacyEmbeddedReady() -> syncHybridSceneRoute(Login)"
        Note over LR,LUS: "无刷新热降级至 Legacy 登录页"
    end
```

---

## 3. 改造项 1：扩展 `UiBridges_PanelOverrideRegistry` 路由归属注册与统一禁用判定（决策 1A）

文件：[src/uiBridges/PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)

### 3.1 新增导入与导出类型

1. 顶部调整导入（`Logger` L7 早于本模块 L11，`AppSessions_NavigationTypes` 仅 `import type`）：
   ```ts
   import {
       Logger,
       type AppSessions_NavigationTypes,
       type UiBridges_PanelOpenDataMap,
   } from "../internal.ts";
   ```
2. 新增导出类型：
   ```ts
   export type ReactRouteType = Exclude<AppSessions_NavigationTypes.MainRoute["type"], "Boot">;

   export type ReactRouteMatcher<T extends ReactRouteType = ReactRouteType> = (
       route: Extract<AppSessions_NavigationTypes.MainRoute, { readonly type : T }>,
   ) => boolean;

   export interface ReactRouteRegisterOptions<T extends ReactRouteType = ReactRouteType> {
       readonly sliceId? : string;
       readonly match?   : ReactRouteMatcher<T>;
   }
   ```
3. `PanelOverrideSnapshot` 向后兼容扩充 1 个只读字段：
   ```ts
   export type PanelOverrideSnapshot = Readonly<{
       registeredPanelIds   : readonly string[];
       registeredRouteTypes : readonly ReactRouteType[];
       disabledSlices       : readonly string[];
       revision             : number;
   }>;
   ```
   - **严格保持** `PanelOverrideChangeEvent` 既有 3 联合成员（`"registered" | "unregistered" | "reset"`）不变，避免波及 `src/gamePanels/Manager.ts`。

### 3.2 内部存储、防重冲突规则与异常防护

```ts
interface ReactRouteEntry {
    readonly token   : number;
    readonly sliceId : string | null;
    readonly match   : ((route: AppSessions_NavigationTypes.MainRoute) => boolean) | null;
}

const _EMPTY_ROUTE_TYPE_LIST: readonly ReactRouteType[] = Object.freeze([]);
const _reactRouteMap = new Map<ReactRouteType, ReactRouteEntry[]>();
```

1. **`registerReactRoute<T extends ReactRouteType>(routeType: T, options?: ReactRouteRegisterOptions<T>): () => void`**：
   - 若 `routeType === "Boot"`（运行期防御非法强转），直接抛 `Error`。
   - **冲突 fail-fast 规则**：
     - 同一 `routeType` 下，若已存在整类注册（`match == null`），严禁再注册任何整类或带 `match` 规则 → 抛 `Error`；
     - 若已存在带 `match` 规则，严禁再注册整类规则（`match == null`） → 抛 `Error`；
     - 允许同一 `routeType` 注册**多个**带 `match` 的细粒度变体规则（如 `LobbyMenu` 按 `menu === "Mcr"` 与 `menu === "Spm"` 分步上线），按注册顺序首个返回 `true` 命中。
   - **快照与通知**：写入后无条件调用 `_syncSnapshot()`（若该条注册当前未被禁用，更新 `registeredRouteTypes` 并递增 `revision`；即使当前已被 `disabledSlices` 禁用，亦保证后续热恢复时自动生效——注意注册本身若处于启用态才通知，或按 `_isRouteEntryEnabled` 判定是否变更并通知）。
   - 返回按 `token` 幂等移除的注销函数 `() => void`；空数组时从 `_reactRouteMap` 删除键，并触发 `_syncSnapshot()`。

2. **内部匹配辅助 `_findMatchedReactRouteEntry(route: AppSessions_NavigationTypes.MainRoute): ReactRouteEntry | null`**：
   - `route.type === "Boot"` → 返回 `null`；
   - 取 `entries = _reactRouteMap.get(route.type)`，空则返回 `null`；
   - 按注册顺序遍历 `entry`：
     - 若 `entry.match == null` → 直接命中返回 `entry`；
     - 否则在 `try/catch` 内执行 `Boolean(entry.match(route))`；若抛错则记录 `Logger.warn(...)` 并视作未命中（防止异常谓词击穿导航与混跑同步器）。

3. **`isRouteOwnedByReact(route: AppSessions_NavigationTypes.MainRoute): boolean`**：
   - `if (route.type === "Boot") { return false; }`
   - `if (_disabledSliceSet.has("*") || _disabledSliceSet.has(route.type)) { return false; }`
   - `const entry = _findMatchedReactRouteEntry(route);`
   - 若 `entry == null` → 返回 `false`；
   - 返回 `(entry.sliceId === null) || (!_disabledSliceSet.has(entry.sliceId))`。

4. **`getMatchedReactRouteSliceId(route: AppSessions_NavigationTypes.MainRoute): string | null`**：
   - 调用 `_findMatchedReactRouteEntry(route)`；命中则返回 `entry.sliceId ?? route.type`，否则返回 `null`（即使当前被禁用也返回逻辑切片 ID，方便埋点/调试显示；是否启用由 `isRouteOwnedByReact` 判定）。

5. **`_collectActiveRouteTypes(): ReactRouteType[]`**：
   - 仅当 `!_disabledSliceSet.has("*")` 时遍历 `_reactRouteMap`：对于未命中 `_disabledSliceSet.has(routeType)` 且至少存在 1 条 `entry` 满足 `(entry.sliceId === null) || (!_disabledSliceSet.has(entry.sliceId))` 的 `routeType`，纳入结果并字典序排序冻结。

6. **`setDisabledSlices(slices: readonly string[]): boolean`**：
   - 当 `_disabledSlices` 实际变化时，除原有面板 `transitionEvents` 外，**始终**调用 `_syncSnapshot()`（确保即使同一个 `routeType` 下仅部分变体切片被禁用、`registeredRouteTypes` 集合未变时，`revision` 仍递增并通知 `subscribe()` 监听者重算 `isRouteOwnedByReact(currentRoute)`！）。

7. **`resetForTest(): void`**：
   - 同步清空 `_reactRouteMap`；`hadSnapshotState` 条件补齐 `|| (_snapshot.registeredRouteTypes.length > 0)`，对称复位 `_snapshot`。

---

## 4. 改造项 2：路由级混跑场景同步器与战局 `BwWarHudCoordinator` 动态挂卸（决策 2A & 3A）

### 4.1 [src/uiBridges/LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts)

1. 抽出纯保留白名单函数（与原 `_withActiveBlockException` 同源）：
   ```ts
   function _getPreservedOverlayExceptions(): AnyPanelConfig[] {
       const dict = GamePanels_Dict.getDict();
       const exceptions: AnyPanelConfig[] = [];
       if (AppSessions_BlockStore.hasActiveBlock()) {
           exceptions.push(dict.CommonBlockPanel);
       }
       if (GamePanels_Manager.checkIsPanelOpen(dict.CommonErrorPanel)) {
           exceptions.push(dict.CommonErrorPanel);
       }
       return exceptions;
   }
   ```
   - **说明**：`clearScene()` 必须保留活跃的 `CommonBlockPanel`（避免清场打断进行中的 `withBlock` 请求锁）和 `CommonErrorPanel`（避免吞掉未确认的致命报错窗）；其余面板（含 `Bottom` 层 `LobbyBackgroundPanel`/`UserLoginBackgroundPanel`/`BwBackgroundPanel` 与 `BroadcastPanel`）全部关闭，以确保 `activeLegacyPanelCount` 归零、释放 `"legacy-ui-hybrid"` 租约、复位 z-index 与 `"viewport"` 模式。
2. 抽出 **`export function syncRoute(route: AppSessions_NavigationTypes.MainRoute): boolean`**：
   - 完整承载原 `_onNavigationChanged`（[L103-L452](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts#L103-L452)）全部 23 种 `MainRoute["type"]` 分支（含 `CreateSettings` draft 缺失时的 `_fallbackFromMissingCreateSettingsDraft`）。
   - `"Boot"` 或 5 类战局路由 `ActiveWarStore.getActiveWar()?.kind !== route.type` 时返回 `false`；其余成功派发打开的场景返回 `true`。
   - **兼容提示**：`syncRoute()` 不自行修改 `_lastSyncedRoute`；`_lastSyncedRoute` 仅保留在旧 `install()` / `_onNavigationChanged()` 去重使用。
3. 抽出 **`export async function clearScene(): Promise<void>`**：
   ```ts
   export async function clearScene(): Promise<void> {
       await GamePanels_Manager.closeAllPanelsExcept(_getPreservedOverlayExceptions());
   }
   ```
4. 原 `_onNavigationChanged()` 简化为 `syncRoute(route)`，保持 `install()` 与现有全部 Legacy 单测 100% 向后兼容。

### 4.2 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)

1. 新增模块私有状态：
   ```ts
   let _hybridWarHudCoordinatorActive = false;
   ```
2. 新增战局路由判定与对称挂卸辅助函数：
   ```ts
   function _needsWarHudCoordinator(route: AppSessions_NavigationTypes.MainRoute): boolean {
       return (route.type === "MultiPlayerWar")
           || (route.type === "SinglePlayerWar")
           || (route.type === "ReplayWar")
           || (route.type === "HalfwayReplayWar");
   }

   function _syncHybridWarHudCoordinator(shouldBeActive: boolean): void {
       // In "full" mode, install() owns the coordinator globally for the whole app lifetime.
       if (_installedWarHudCoordinator) {
           return;
       }
       if (shouldBeActive && (!_hybridWarHudCoordinatorActive)) {
           BaseWar_View_BwWarHudCoordinator.init();
           _hybridWarHudCoordinatorActive = true;
       } else if ((!shouldBeActive) && _hybridWarHudCoordinatorActive) {
           _hybridWarHudCoordinatorActive = false;
           BaseWar_View_BwWarHudCoordinator.uninstallForTest();
       }
   }
   ```
   - **说明**：`MapEditorWar` 不使用 `BwWarHudCoordinator`（编辑器使用自有 `MeTopPanel` 与画笔状态），因此 `_needsWarHudCoordinator` 精确限定于 4 类普通/回放战局路由，与 `WarHudStore` 支持集合完全一致。
3. 新增并导出 2 个混跑场景方法：
   ```ts
   export async function syncHybridSceneRoute(
       route: AppSessions_NavigationTypes.MainRoute,
   ): Promise<boolean> {
       _registerLegacySkinsUrl();
       if ((_installedMode == null) || (!Stages_EgretHost.isBooted())) {
           await ensureLegacyEmbeddedReady();
       }
       _syncHybridWarHudCoordinator(_needsWarHudCoordinator(route));
       return UiBridges_LegacyScenePanelSync.syncRoute(route);
   }

   export async function clearHybridScene(): Promise<void> {
       _syncHybridWarHudCoordinator(false);
       await UiBridges_LegacyScenePanelSync.clearScene();
   }
   ```
4. `uninstallForTest()` 对称复位：在 `if (_installedWarHudCoordinator)` 分支之外补 `_syncHybridWarHudCoordinator(false);`。
5. `createLegacyRuntimeHandle()` 暴露 `syncHybridSceneRoute` 与 `clearHybridScene`。
6. **AST 红线自检**：`LegacyUiShell.ts` 不新增任何 `Stages_BoardRuntime` 或 `Ui_Utils_UiSizerHelpers` 引用。

### 4.3 [src/uiBridges/LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts)

1. 顶部仅导入运行时安全命名空间（**严禁顶层读取 `AppSessions_NavigationStore`**，其导出 L25 晚于本模块 L14）：
   ```ts
   import {
       AppSessions_ClientErrorReporter,
       AppSessions_NavigationStore,
       type AppSessions_NavigationTypes,
       Logger,
       UiBridges_AppUiBridge,
       type UiBridges_PanelOpenDataMap,
       UiBridges_PanelOverrideRegistry,
       UiBridges_WarUiBridge,
   } from "../internal.ts";
   ```
2. 扩展 `LegacyRuntimeHandle` 与 `LegacyRuntimeSnapshot`（向后兼容）：
   ```ts
   export type HybridSceneSyncStatus = "idle" | "loading" | "active" | "error";

   export interface LegacyRuntimeHandle {
       readonly startLegacyApp            : () => Promise<void>;
       readonly install                   : (options?: LegacyShellInstallOptions) => void;
       readonly uninstallForTest          : () => void;
       readonly getInstalledMode          : () => LegacyShellMode | null;
       readonly ensureLegacyEmbeddedReady : (options?: Omit<LegacyShellInstallOptions, "mode">) => Promise<void>;
       readonly openPanelById             : (panelId: string, openData: unknown) => Promise<boolean>;
       readonly closePanelById            : (panelId: string) => Promise<boolean>;
       readonly checkIsPanelOpenById      : (panelId: string) => boolean;
       readonly syncHybridSceneRoute      : (route: AppSessions_NavigationTypes.MainRoute) => Promise<boolean>;
       readonly clearHybridScene          : () => Promise<void>;
   }

   export interface LegacyRuntimeSnapshot {
       readonly status                    : LegacyLoadStatus;
       readonly hasHandle                 : boolean;
       readonly lastErrorMessage          : string | null;
       readonly hybridSceneStatus         : HybridSceneSyncStatus;
       readonly hybridSceneErrorMessage   : string | null;
       readonly revision                  : number;
   }
   ```
   - `_INITIAL_SNAPSHOT` 初始值：`hybridSceneStatus: "idle"`, `hybridSceneErrorMessage: null`。
3. 混跑同步状态机（`_HybridSceneSyncState`）：
   - 维护：`generation`（单调递增 `_hybridSyncGeneration`）、`lastObservedRoute`（上次看到的 `MainRoute` 引用）、`lastSyncedLegacyRoute`（上次成功同步给 Legacy 的 `MainRoute` 引用）、`lastOwner`（`"boot" | "react" | "legacy" | null`）。
   - **完整分支决策表**：

| 条件 | 前置动作 | `legacy` 下载 | 状态更新 |
| :--- | :--- | :-: | :--- |
| `getHandle()?.getInstalledMode() === "full"` | 全量传统 Legacy 模式不干涉，直接跳过 | 否 | 维持现状 |
| `route.type === "Boot"` | 若 `hasHandle()` 且 `lastOwner === "legacy"` 调 `clearHybridScene()` | 否 | `"idle"`, `null` |
| `isRouteOwnedByReact(route) === true` 且 `!hasHandle()` | 仅更新 `lastObservedRoute` / `lastOwner = "react"` | 否 | `"idle"`, `null` |
| `isRouteOwnedByReact(route) === true` 且 `hasHandle()` 且 **`(lastOwner === "legacy") \|\| (route !== lastObservedRoute)`** | 更新 `lastOwner = "react"`、`lastSyncedLegacyRoute = null`，异步调用 `handle.clearHybridScene()`（带 generation 守卫；失败仅 `Logger.warn` 不阻断 React 渲染） | 否（已有 handle） | `"idle"`, `null` |
| `isRouteOwnedByReact(route) === true` 且 `hasHandle()` 且 `lastOwner === "react"` 且 **`route === lastObservedRoute`** | 同路由仅弹窗覆写注册表变化：**严禁清场** | 否 | 维持 `"idle"` |
| `isRouteOwnedByReact(route) === false`（未迁移或已禁用）且 `!forceRetry` 且 `lastOwner === "legacy"` 且 `lastSyncedLegacyRoute === route` 且 `_hybridSceneStatus === "active"` | 幂等跳过 | 否 | 维持 `"active"` |
| `isRouteOwnedByReact(route) === false`（其余情况） | 递增 `generation` → 置 `"loading"` → `await ensureLegacyLoaded()` → 校验 `generation` 与最新路由仍非 React 托管 → 若 `handle.getInstalledMode() !== "full"` 调 `await handle.ensureLegacyEmbeddedReady()` → 再次校验 `generation` → `await handle.syncHybridSceneRoute(route)` → 若仍为最新 `generation` 则置 `"active"`、`lastSyncedLegacyRoute = route` | 是（单飞） | `"loading"` → `"active"`（或失败 `"error"` + message） |

4. **导出函数**：
   - `export function installHybridSceneSync(): () => void`（幂等，重复调用返回同一卸载函数；安装时同时订阅 `AppSessions_NavigationStore.subscribe` 与 `UiBridges_PanelOverrideRegistry.subscribe`，并立即同步一次当前路由；卸载时递增 `_hybridSyncGeneration` 使在途任务自动作废并清除 `_hybridSceneSyncActive`）。
   - `export function isHybridSceneSyncInstalled(): boolean`
   - `export function retryHybridSceneSync(): void`（仅在已安装且当前路由非 `"Boot"` 且 `!isRouteOwnedByReact(currentRoute)` 时以 `forceRetry = true` 重触发同步）。
5. **`resetForTest()` 对称复位**：卸载 `_hybridSceneSyncActive`、递增 `_hybridSyncGeneration`、复位 `_hybridSceneStatus = "idle"` 与 `_hybridSceneErrorMessage = null`。

---

## 5. 改造项 3：`AppCore.bootstrap()` 有界等待 `disabledReactSlices` 与 React-First 启动契约（决策 3A）

文件：[src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)

### 5.1 `AppCoreBootstrapOptions` 扩展

```ts
export interface AppCoreBootstrapOptions {
    // ...既有字段不变...
    /**
     * 启动期在进入首次 Login 场景前最多等待 GET /api/bootstrap 应用 disabledReactSlices 的毫秒数。
     * 默认为 0（不等待，保持现有 Legacy 启动路径零耗时变化）；未来 React-First 壳可传如 800。
     * 超时不阻塞启动，响应晚到后仍会执行 _applyBootstrapInfo() 触发热降级。
     */
    awaitHttpBootstrapTimeoutMs?: number;
}
```

### 5.2 实现细节（零句柄泄漏、零竞态）

1. 将现有 `httpBootstrapPromise`（[AppCore.ts L288-L347](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L288-L347)）挂载 `.then(...)` 的返回值保存为 `const appliedBootstrapPromise: Promise<void> | null`（内部依旧检查 `bootstrapGeneration === _bootstrapGeneration` 且吞掉异常永不 reject，确保 `Promise.race` 不会产生未捕获 rejection）。
2. 新增私有零泄漏有界等待辅助函数：
   ```ts
   async function _awaitWithTimeout(promise: Promise<void>, timeoutMs: number): Promise<void> {
       let timerId: ReturnType<typeof globalThis.setTimeout> | null = null;
       const timeoutPromise = new Promise<void>(resolve => {
           timerId = globalThis.setTimeout(resolve, timeoutMs);
       });
       try {
           await Promise.race([promise, timeoutPromise]);
       } finally {
           if (timerId != null) {
               globalThis.clearTimeout(timerId);
               timerId = null;
           }
       }
   }
   ```
3. 在 `await options.onBeforeFirstLoginScene?.()` 之前：
   ```ts
   const rawAwaitMs = options.awaitHttpBootstrapTimeoutMs ?? 0;
   const awaitHttpBootstrapTimeoutMs = Number.isFinite(rawAwaitMs) && (rawAwaitMs > 0)
       ? Math.floor(rawAwaitMs)
       : 0;
   if ((appliedBootstrapPromise != null) && (awaitHttpBootstrapTimeoutMs > 0)) {
       await _awaitWithTimeout(appliedBootstrapPromise, awaitHttpBootstrapTimeoutMs);
   }
   ```
   - **默认行为核验**：不传或传 `0` / 负数 / `NaN` 时完全不创建定时器、不引入额外微任务延迟，现有 Legacy 路径与全部单测 100% 零改动。
   - **晚到热降级核验**：若超时放行后 `appliedBootstrapPromise` 晚到 resolve，其 `.then` 依然执行 `_applyBootstrapInfo(info)` → `UiBridges_PanelOverrideRegistry.setDisabledSlices(disabledReactSlices)` → 通知 `installHybridSceneSync()` 自动热切换至 Legacy。

### 5.3 未来 React-First 入口启动顺序契约（ADR）

装完 React 后，`src/react/` 入口须严格按以下 4 步顺序启动：
1. `UiBridges_AppUiBridge.patchHandler(...)` 接管基础原语（Toast / Alert / Confirm / Error / Block）；
2. `UiBridges_PanelOverrideRegistry.registerReactRoute(...)` 与 `registerOverride(...)` 注册首批 React 路由与面板覆写；
3. `UiBridges_LegacyRuntime.installLazyBridgeFallback()` + `UiBridges_LegacyRuntime.installHybridSceneSync()`；
4. `AppSessions_AppCore.bootstrap({ awaitHttpBootstrapTimeoutMs: 800, requireUiReadyForLobby: false, ... })`（配合根壳渲染前判定 `isRouteOwnedByReact(currentRoute)`，在 `"Boot"` 或非 React 路由下不挂载 React 业务视图）。

---

## 6. 改造项 4：`Users_Model` 不可变缓存同步补丁与 `UserPanel.ts` 去冗余链式 RPC（决策 4A）

### 6.1 [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts)

新增私有辅助函数（零额外 RPC、未缓存跳过、`.clone()` 产生新引用符合 React `useSyncExternalStore` / `useReadResource` 不可变契约）：

```ts
interface UserPublicAndBriefPatch {
    readonly nickname?         : string;
    readonly avatarId?         : number;
    readonly showMedalIdArray? : readonly number[];
    readonly userPrivilege?    : UserPrivilege;
}

function _patchCachedUserPublicAndBriefInfo(
    userId : number | null | undefined,
    patch  : UserPublicAndBriefPatch,
): void {
    if (userId == null) {
        return;
    }

    if (_userPublicInfoController.hasKey(userId)) {
        const cached = UserPublicInfoResource.getSnapshot(userId).data;
        if (cached != null) {
            const cloned = cached.clone();
            if (patch.nickname !== undefined) {
                cloned.setNickname(patch.nickname);
            }
            if (patch.avatarId !== undefined) {
                cloned.setAvatarId(patch.avatarId);
            }
            if (patch.showMedalIdArray !== undefined) {
                cloned.setShowMedalIdArray([...patch.showMedalIdArray]);
            }
            if (patch.userPrivilege !== undefined) {
                cloned.setUserPrivilege(patch.userPrivilege.clone());
            }
            _userPublicInfoController.setData(userId, cloned);
        }
    }

    const hasBriefPatch = (patch.nickname !== undefined)
        || (patch.avatarId !== undefined)
        || (patch.showMedalIdArray !== undefined);
    if (hasBriefPatch && _userBriefInfoController.hasKey(userId)) {
        const cached = UserBriefInfoResource.getSnapshot(userId).data;
        if (cached != null) {
            const cloned = cached.clone();
            if (patch.nickname !== undefined) {
                cloned.setNickname(patch.nickname);
            }
            if (patch.avatarId !== undefined) {
                cloned.setAvatarId(patch.avatarId);
            }
            if (patch.showMedalIdArray !== undefined) {
                cloned.setShowMedalIdArray([...patch.showMedalIdArray]);
            }
            _userBriefInfoController.setData(userId, cloned);
        }
    }
}
```

接入全部 **5 个**服务端成功写回点：
1. `updateOnMsgUserSetNickname(data)`（[L817-L822](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L817-L822)）：
   `const nickname = Helpers_Misc.getExisted(data.getNickname());` → `setSelfNickname(nickname);` → `_patchCachedUserPublicAndBriefInfo(getSelfUserId(), { nickname : nickname });`
2. `updateOnMsgUserSetAvatarId(data)`（[L933-L935](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L933-L935)）：
   `const avatarId = Helpers_Misc.getExisted(data.getAvatarId(), Utils_ClientErrorCode.ClientErrorCode.UserModel_UpdateOnMsgUserSetAvatarId_00);` → `setSelfAvatarId(avatarId);` → `_patchCachedUserPublicAndBriefInfo(getSelfUserId(), { avatarId : avatarId });`
3. `updateOnMsgUserSetShowMedalIdArray(data)`（[L1013-L1020](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L1013-L1020)）：
   `const showMedalIdArray = data.getShowMedalIdArray();` → 写入 `selfInfo` 后 → `_patchCachedUserPublicAndBriefInfo(getSelfUserId(), { showMedalIdArray : showMedalIdArray });`
4. `updateOnMsgUserCompleteAccount(data)`（[L768-L796](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L768-L796)）：
   当 `nickname` 非空时，在 `setSelfNickname(nickname)` 后同步调用 `_patchCachedUserPublicAndBriefInfo(getSelfUserId(), { nickname : nickname });`
5. `updateOnMsgGmSetUserPrivilege(data)`（[L827-L833](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L827-L833)）：
   `const userId = data.getUserId() ?? 0;`、`const userPrivilege = data.getUserPrivilege() ?? new UserPrivilege();`；若 `userId === getSelfUserId()` 仍同步 `setSelfUserPrivilege(userPrivilege)` 与 `_syncAuthUserStore()`；同时无论目标是不是自己，均调用 `_patchCachedUserPublicAndBriefInfo(userId, { userPrivilege : userPrivilege });`（同时保持 GM 修改他人权限后已缓存的 `UserPublicInfo` 实时一致）。

> **一致性说明**：上述 5 处均在收到服务端 `Msg*S` 权威响应后触发，绝无乐观脏写；若 `UserPublicInfoResource` 或 `UserBriefInfoResource` 尚未缓存该 `userId`，`hasKey(userId)` 为 `false` 直接跳过，绝不伪造半残对象；`cached.clone()` 确保不原地篡改旧快照。

### 6.2 [src/users/views/UserPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts)

1. `_setNotifyListenerArray`（[L88-L94](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts#L88-L94)）新增：
   `{ type : "MsgUserSetShowMedalIdArray", callback : this._onNotifyMsgUserSetShowMedalIdArray },`
2. 改造 4 个回调（[L130-L145](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts#L130-L145)）：
   - `_onNotifyMsgUserSetNickname()`：移除 `Users_Proxy.reqUserGetPublicInfo(userId)`，改为若 `(userId != null) && (userId === Users_Model.getSelfUserId())` 直接 `this._updateView();`；
   - `_onNotifyMsgUserSetAvatarId()`：移除 `Users_Proxy.reqUserGetPublicInfo(userId)`，改为若 `(userId != null) && (userId === Users_Model.getSelfUserId())` 直接 `this._updateView();`；
   - `_onNotifyMsgUserSetShowMedalIdArray()`：若 `(userId != null) && (userId === Users_Model.getSelfUserId())` 直接 `this._updateView();`；
   - `_onNotifyMsgUserCompleteAccount()`：改为 `this._updateView();`（同步刷新昵称与 `_btnSetProfile`）。
3. **保留** `_doApplyOpenData()`（[L116-L121](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts#L116-L121)）中打开面板时的 `Users_Proxy.reqUserGetPublicInfo(userId)`，确保每次主动点开他人或自己资料页仍获取最新排位与战绩统计。

---

## 7. 分阶段施工计划、测试与 AST 守卫矩阵、关键陷阱与真机冒烟方案

### 7.1 4 个 Phase 实施清单

- **Phase 1（路由归属注册表 + `Users_Model` 缓存收口）**：
  1. 核查 `git status --short`，确认工作区干净。
  2. 修改 [PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts) 实现 §3 全部 API 与 `registeredRouteTypes` 快照。
  3. 修改 [Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts) 与 [UserPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserPanel.ts) 实现 §6 不可变补丁与去冗余链式 RPC。
- **Phase 2（混跑场景同步器 + `BwWarHudCoordinator` 挂卸 + `AppCore` 有界等待）**：
  1. 修改 [LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts) 抽出 `syncRoute()` / `clearScene()`。
  2. 修改 [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts) 实现 `syncHybridSceneRoute()` / `clearHybridScene()` 与 `_syncHybridWarHudCoordinator()`。
  3. 修改 [LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts) 实现 `installHybridSceneSync()`、`isHybridSceneSyncInstalled()`、`retryHybridSceneSync()` 及代际防竞态状态机。
  4. 修改 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) 接入可选 `awaitHttpBootstrapTimeoutMs`。
- **Phase 3（测试与 AST 守卫全矩阵）**：
  1. 扩展 §7.2 所列 **6 份**测试文件（含 `tests/legacy-runtime.test.mjs` 中既有 `createStubHandle()` / `createIsolatedLegacyRuntime()` 适配与 `UserPanel.ts` 零冗余 RPC 守卫正负例）。
- **Phase 4（全量门禁、产物校验、真实 Chrome 冒烟与验收回写）**：
  1. 执行改动文件定向 `npx eslint`、`npm run check`、`npm run testEgretCircleRef`、定向测试矩阵、全量 `npm test`、`npm run build`。
  2. 核验 `dist/assets/` 依赖图与零 `AllSkins` / 零 `sourceMappingURL=` 回归。
  3. 使用 `chrome-devtools-local` MCP 在 `vite preview` 下执行冒烟验证（见 §7.4）。
  4. 回写本文档 §8 验收记录，复核三仓 `git status --short`。

### 7.2 精确测试与 AST 守卫矩阵（扩展 6 份）

| 测试文件 | 核心断言与适配要求 |
| :--- | :--- |
| [tests/panel-override-registry.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/panel-override-registry.test.mjs) | ① `registerReactRoute` 整类注册与 `match` 多变体按序匹配、幂等注销；② 冲突 fail-fast（重复整类、整类与 `match` 混用、非法 `"Boot"`）；③ `match` 抛错被捕获记 warning 并视作未命中（不崩）；④ `disabledSlices` 覆盖 `"*"` / `route.type` / `sliceId` 且部分变体禁用时 `revision` 必递增通知 `subscribe()`；⑤ `getMatchedReactRouteSliceId` 与 `registeredRouteTypes` 冻结排序去重；⑥ `resetForTest()` 对称清空路由表与快照；⑦ `PanelOverrideChangeEvent` 对纯路由注册不发多余面板事件 |
| [tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs) | **先适配既有 `createStubHandle()` 补 `syncHybridSceneRoute`/`clearHybridScene`，适配 `createIsolatedLegacyRuntime()` 补 `AppSessions_NavigationStore` / `UiBridges_PanelOverrideRegistry` / `Logger` stub**；新增 `installHybridSceneSync()` 全矩阵：① 幂等安装/卸载与 `isHybridSceneSyncInstalled()`；② `"Boot"` 或 React 路由且无 handle 时零下载 `legacy`；③ 未迁路由与 `disabledReactSlices` 热降级触发单飞加载并置 `"loading" → "active"`；④ 异步下载期间切回 React 路由或跳转新路由（`generation` 过期）丢弃过期 `syncHybridSceneRoute`；⑤ `Legacy → React` 与 `React A → React B` 均触发 `clearHybridScene()`，同路由仅覆写注册表变化严禁误清场；⑥ `"full"` 模式不干涉；⑦ chunk 加载失败置 `"error"` + `hybridSceneErrorMessage`，调用 `retryHybridSceneSync()` 可恢复；⑧ `resetForTest()` 对称复位；⑨ 联动验证 `LegacyUiShell.syncHybridSceneRoute()` 仅对 4 类战局路由挂卸 `BwWarHudCoordinator`（不含 `MapEditorWar`） |
| [tests/scene-navigation-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/scene-navigation-boundary.test.mjs) | 校验 `LegacyScenePanelSync.syncRoute()` 与 `clearScene()`：`clearScene()` 关闭所有场景/底图/广播面板但精确保留活跃的 `CommonBlockPanel` 与打开的 `CommonErrorPanel`；既有 `DIRECT_SCENE_PANEL_ALLOWLIST`（4 文件）与 40 个活跃 `Scene` 面板断言零放宽 |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | `awaitHttpBootstrapTimeoutMs` 矩阵：① 默认/0/负数/`NaN` 零等待且不设定时器；② 正值且 `/api/bootstrap` 先返回时，在 `onBeforeFirstLoginScene()`/`gotoLogin()` 之前已完成 `PanelOverrideRegistry.setDisabledSlices` 应用；③ 超时后按期放行不阻塞且 `clearTimeout` 被调用（无定时器泄漏）；④ 超时后晚到响应仍触发 `_applyBootstrapInfo` 热降级；⑤ `resetForTest()` 或二次 bootstrap 后过期响应被 `_bootstrapGeneration` 拦截 |
| [tests/auth-user-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/auth-user-store.test.mjs) | `Users_Model` 缓存一致性矩阵：① 5 个写回点（`SetNickname` / `SetAvatarId` / `SetShowMedalIdArray` / `CompleteAccount` / `GmSetUserPrivilege`）对已缓存 `UserPublicInfoResource`（与前 4 项对 `UserBriefInfoResource`）产生**新对象引用**（`!== prev`）且原旧引用字段未被原地篡改；② `GmSetUserPrivilege` 同时支持非自身 `targetUserId` 补丁；③ 未缓存 `userId` 时 `hasKey` 仍为 `false`（不伪造对象、零网络 RPC）；④ `subscribe` 收到通知 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 新增 AST 守卫（含合成正负例）：断言 `src/users/views/UserPanel.ts` 的 `_onNotifyMsgUserSetNickname` 与 `_onNotifyMsgUserSetAvatarId` 方法体内零 `reqUserGetPublicInfo` 调用（同时允许 `_doApplyOpenData` 内保留调用）；复核既有 `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` 零白名单守卫全绿 |

另行复跑既有零回归测试：`tests/bw-war-hud-coordinator.test.mjs`、`tests/internal-modules.test.mjs`、`npm run testEgretCircleRef`。

### 7.3 关键陷阱清单

1. **严禁在 `LegacyRuntime.ts` 模块顶层读取 `AppSessions_NavigationStore`**：`internal.ts` 中 `UiBridges_LegacyRuntime`（L14）早于 `AppSessions_NavigationStore`（L25），顶层访问必触发 TDZ。
2. **`setDisabledSlices` 变化必须无条件触发 `_syncSnapshot()`**：否则当同一 `routeType`（如 `LobbyMenu`）下仅某一个子变体切片（如 `"lobby-menu-spm"`）被禁用时，若 `registeredRouteTypes` 集合看起来没变而不递增 `revision`，`installHybridSceneSync()` 将漏收降级通知。
3. **同路由覆写注册表变化严禁误清 Legacy 弹窗**：例如用户在 React 大厅中已打开旧 `UserPanel`，若仅某弹窗覆写状态变动触发 `PanelOverrideRegistry.subscribe`，`route === lastObservedRoute && lastOwner === "react"` 必须跳过 `clearHybridScene()`。
4. **`clearScene()` 必须保留活跃 `CommonBlockPanel` 与 `CommonErrorPanel`**：否则切换路由时会强行关闭 `withBlock` 等待遮罩或吞掉用户尚未确认的致命报错。
5. **异步竞态双端检查**：`ensureLegacyLoaded()` 与 `ensureLegacyEmbeddedReady()` 返回后均须核对 `generation === _hybridSyncGeneration` 以及最新路由仍非 React 托管，杜绝过期 `syncHybridSceneRoute()` 覆盖用户当前页面。
6. **`_awaitWithTimeout` 必须吞掉原 promise 拒绝并在 `finally` 中 `clearTimeout`**：防止未捕获 rejection 与残留定时器拖住 Node 单测退出。
7. **`Users_Model` 必须调用 `cached.clone()` 再改字段并 `setData`**：严禁原地修改 `UserPublicInfoResource`/`UserBriefInfoResource` 缓存实例（否则 `Object.is` 不变导致 React 不重渲染且污染旧快照）。
8. **严禁改动 `src/gamePanels/Manager.ts` 与 `src/internal*.ts`**：路由归属变更统一走 `PanelOverrideRegistry.subscribe(snapshot)`，绝不污染 `PanelOverrideChangeEvent`。

### 7.4 真实 Chrome 冒烟验证方案（`chrome-devtools-local` MCP，`vite preview`）

1. 启动 `npm run preview`，使用 `chrome-devtools-local`（独立 context）打开页面，确认既有 Legacy 启动链路（登录页 → 游客 `Guest` 登录进入大厅）正常、控制台零错误、零失败请求。
2. 在大厅打开 `My Profile`（`UserPanel`），确认首次打开正常拉取并展示 `UserPublicInfo`；打开/关闭 `Settings` / `Chat` 无回归；切入单人战局或回放确认 `BwWarHudCoordinator` 正常弹出单位行动/伤害预览浮层（无旧 `"full"` 模式回归）。
3. 检查 `git status --short` 确认无临时文件残留且 Server/Externals 零改动；关闭临时 Chrome 标签页并停止临时 `vite preview`。

---

## 8. 验收结果记录（2026-12-31）

- [x] Phase 1：`PanelOverrideRegistry` 路由归属扩展 + `Users_Model` 5 写回点不可变补丁 + `UserPanel.ts` 去冗余链式 RPC（Client `6aa2c9d1`）
- [x] Phase 2：`LegacyScenePanelSync` `syncRoute`/`clearScene` + `LegacyUiShell` `syncHybridSceneRoute`/`clearHybridScene`/`BwWarHudCoordinator` 动态挂卸 + `LegacyRuntime` `installHybridSceneSync` + `AppCore` `awaitHttpBootstrapTimeoutMs`（Client `960cf62c`）
- [x] Phase 3：6 份测试文件扩展/适配与 `UserPanel.ts` AST 守卫（含合成正负例）（Client `7c5b84a2`）
- [x] Phase 4 门禁：改动文件定向 `npx eslint`、`npm run check`、`npm run testEgretCircleRef`、定向 8 文件测试矩阵、全量 `npm test`、`npm run build` 全绿
- [x] `dist/` 产物校验：哈希资源 `/assets/AllSkins-*.json` 仅入 `legacy`（`core`/`index`/`rolldown-runtime` 零引用，`board` 仅含既有字面量 `"resource/AllSkins.json"`）、零 `sourceMappingURL=`、4 份 V3 hidden `.js.map` 齐全
- [x] Chrome 冒烟验证（`chrome-devtools-local` MCP）通过：`vite preview` 生产包静态启动/懒加载/零 `.map` + `vite dev` 对接本地 Release `Twgs.MainServer`（`127.0.0.1:4000`）全链路交互 E2E 通过，控制台零错误、零失败 HTTP 请求
- [x] 三仓 `git status --short` 核验（仅 Client 预期文档改动，Server / Externals / `README.md` / 三份 Barrel 零改动）

### 实测明细

- **单仓提交基线（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / `CommonProto.proto` / 根 `README.md` 改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`65dda986`（设计文档落盘）、`6aa2c9d1`（Phase 1）、`960cf62c`（Phase 2）、`7c5b84a2`（Phase 3）及本次 Phase 4 验收回写。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`（工作区干净，零改动）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（工作区干净，零改动）。
- **自动化门禁与测试结果（`TinyWarsClientInVite`）**：
  - `npx eslint`（13 个 Phase 0E-4e 变动文件）：exit `0`（`0` errors，`0` warnings）。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` errors）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`8917.71 ms`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3237` modules，`2.23s`；仅含既有 `chunkSizeWarningLimit` 提示，**`0`** 条 Vite 8 / Rolldown sourcemap 警告）。
  - 定向 8 文件测试矩阵（`panel-override-registry`、`legacy-runtime`、`scene-navigation-boundary`、`app-core-bootstrap`、`auth-user-store`、`infra-egret-boundary`、`bw-war-hud-coordinator`、`internal-modules`）：exit `0`，**117 / 117** 通过（`0` 失败，`0` 取消，`0` 跳过，`110716.09 ms`）。
  - 全量 `npm test`：exit `0`，**1101 / 1101** 通过（`0` 失败，`0` 取消，`0` 跳过，`210678.68 ms`）；关键不变量确认：`AppSessions_DomainReadModelRegistry` = **`84`**，`KnownPanelOpenDataMap` = **`134`**，客户端 Push 监听器 = **`97`** 条唯一消息，`CommonBlockPanel` AST 白名单 = **`8`** 文件，`LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`。
- **`dist/` 产物与 Hidden SourceMap 核验**：
  - `dist/index.html`：`0` 处 `.js.map` 引用，`<link>` 仅含 `favicon.ico`（`0` 个 `board-`/`legacy-`/`AllSkins-` 预载）。
  - `dist/assets/*.js`（5 份，均 `0` 处 `sourceMappingURL=`，静态依赖 DAG 严格单向，动态 `import()` 为 `[]`）：
    - `rolldown-runtime-XKyaHtl9.js`（`726 B`，`staticImports: []`，`AllSkins`: `0`）
    - `index-BvQACstm.js`（`5,095 B`，`staticImports: []`，`AllSkins`: `0`）
    - `core-GZbYm3fc.js`（`5,027,038 B`，`staticImports: ["rolldown-runtime-XKyaHtl9.js"]`，`AllSkins`: `0`）
    - `board-Bw9wAFsU.js`（`512,677 B`，`staticImports: ["rolldown-runtime-XKyaHtl9.js","core-GZbYm3fc.js"]`，`AllSkins` 哈希资源引用 `0` 处；仅含既有路径字面量 `"resource/AllSkins.json"`）
    - `legacy-CNKg5KHe.js`（`2,714,143 B`，`staticImports: ["rolldown-runtime-XKyaHtl9.js","core-GZbYm3fc.js","board-Bw9wAFsU.js"]`，唯一引用哈希资源 `/assets/AllSkins-BTNAzpvL.json`）
  - `dist/assets/*.js.map`（4 份，均通过 JSON 解析且 `version === 3`、`sources.length > 0`、`mappings.length > 0`）：
    - `index-BvQACstm.js.map`（`10,202 B`，`2` sources，`mappingsLen: 2478`）
    - `board-Bw9wAFsU.js.map`（`2,110,844 B`，`52` sources，`mappingsLen: 560820`）
    - `legacy-CNKg5KHe.js.map`（`10,518,738 B`，`417` sources，`mappingsLen: 2482151`）
    - `core-GZbYm3fc.js.map`（`23,101,393 B`，`2710` sources，`mappingsLen: 5670508`）
- **真实 Chrome（`chrome-devtools-local` MCP）双阶段冒烟与 E2E 验收**：
  - **`vite preview` 生产包静态启动核验**（`http://127.0.0.1:4173/`，`isolatedContext: "phase0e4e-preview"`）：`#outLoadingLayer` 正常退出、`<canvas>` 渲染 `1280×720` 登录页（截图核验）；`AllSkins-BTNAzpvL.json`（`200`，`startTime: 5042ms`）在 `legacy-CNKg5KHe.js`（`200`，`startTime: 3550ms`）之后加载；`0` 个 `.map` 请求、`0` 个失败本地资源请求。注：干净 `dist/` 中 `DEV === false`（生产模式禁用 `VITE_DEV_SERVER_URL`），请求指向 `https://ws_legacy.tinywars.online/api/bootstrap`（本地源 `http://127.0.0.1:4173` 被 CORS 阻止）与 `wss://ws_legacy.tinywars.online/`（握手未回应 `Sec-WebSocket-Protocol`），因此后续交互式后端 E2E 在零仓库改动下切换至本地 Release `Twgs.MainServer` + `vite dev`。
  - **本地 Release `Twgs.MainServer` + `vite dev` 全流程交互 E2E**（`Twgs.MainServer` `50328c55` on `http://127.0.0.1:4000`，因宿主 PID `21872` 临时占用 `11111` 端口故通过 CLI 参数将 Orleans 端口覆盖为 `11191`/`30091`，`/healthz` 返回 `200 {"status":"ok"}`；`vite dev` on `http://127.0.0.1:5180/` 环境变量注入 `VITE_DEV_SERVER_URL=ws://127.0.0.1:4000`；`isolatedContext: "phase0e4e-e2e"`）：
    - 启动与连接：`serverUrl === "ws://127.0.0.1:4000"`，`GET /api/bootstrap` 与 `GET /api/config/A0000000.bin?h=7f152b6cda25`、`AllSkins.json?no-inline` 均返回 `200`，`MsgCommonHeartbeat`（`reqId=1`）收发正常（截图核验）。
    - Guest 登录与大厅：点击蓝色 `Guest` 按钮以游客 `Player_1000045`（`ID: 1000045`）进入 `Lobby`（截图核验；未记录任何 token）。
    - `My Profile`（`UserPanel`）：首次打开拉取并渲染 `UserPublicInfo`（`User ID: 1000045`、`Registration: 2026/12/31 10:31:16`、`Rank Score: 1200 (Unlisted)`、`Games Played: 0`、`War Room: -- (Unlisted)`，截图核验），正常关闭。
    - `Settings` 与 `Online Chat`：`UserSettingsPanel` 与 `ChatPanel`（显示 `"No Messages"`）均正常打开、渲染并关闭（截图核验）。
    - 单人战局与 `BwWarHudCoordinator`：进入 `SINGLE PLAYER`（`LobbyMenu/Spm`）→ `Custom Mode`（`CreateMapList/Scr`，`#177 .My enemy's enemy (awbw)`）→ `CreateSettings` → `Confirm` 进入 `SinglePlayerWar`（`slotIndex: 0`）→ 点击 `Idle Tile` 定位并点击红方工厂 `(2, 4)`，成功触发 `AppSessions_WarHudStore.overlays.produceUnit` 与 `BwProduceUnitPanel`（`"Production"`，显示 `Infantry 1500G Build`、`Remaining Fund 6000 - 1500 = 4500`，截图核验），零 `"full"` 模式回归。
    - 控制台与网络统计：全程 **`0`** 个控制台错误、**`0`** 个失败 HTTP 请求。
- **红线与清理确认**：
  - `git diff --stat 65dda986..HEAD -- src/internal.ts src/internalBoard.ts src/internalLegacy.ts src/gamePanels/Manager.ts src/baseWar/view/BwWarHudCoordinator.ts src/users/Proxy.ts index.html package.json tsconfig.json eslint.config.ts vite.config.ts README.md src/proto/schema src/lang/TextType.ts src/assets/resource/AllSkins.json src/assets/resource/default.res.json` 完全为空。
  - 已关闭临时 Chrome 标签页 `87` 与 `88`（保留预存标签页 `4`），已停止本次临时启动的 `vite preview`（`4173`）、`vite dev`（`5180`）与 Release `Twgs.MainServer`（`4000`），未触碰预存 MySQL（`3306`）与 Vite 服务（`5173`、`5174`）；三仓均无临时文件残留。
