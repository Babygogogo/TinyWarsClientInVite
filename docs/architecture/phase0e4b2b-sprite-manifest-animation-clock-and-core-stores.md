# Phase 0E-4b2b：`SpriteManifest` 整图尺寸与订阅、`CommonModel` 动画时钟收口及高频 Core Store 补缺设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4b2b**（纯 Core 视觉资产、动画时钟与高频 Store 补缺：`VisualAssets_SpriteManifest` 解析 TexturePacker `meta.sheetsize` 并补齐零依赖响应式快照；`Common_Model_CommonModel` 收口全部 4 路动画时钟、接入 `GameHidden`/`GameShown` 自动暂停恢复、`UnitFlashTick` 翻转去重、停播/暂停防白帧、`resetForTest()` 接入 `AppCore` 并提供隔离 100ms 网格的 `IconAnimationClockSnapshot`；`Timer_TimerModel` 补齐精简秒级快照并在 `AppCore.resetForTest()` 对称复位；`UiBridges_PanelOverrideRegistry` 在零 Barrel 变动前提下补齐字典序冻结快照与 `subscribe`；`AppSessions_AuthUserStore` 补全 `privileges.{canLogin,canChat}`、`profile.ownMedalArray`、`settings.coBgmSettings` 与新切片 `records.{mapRatings,cawHighScores,canRegisterAutoTourney}` 并消除 `Users_Model.ts` 全部 3 处 `_syncAuthUserStore(true)` 权宜刷新；以及 2 条零白名单 AST 守卫、新建 `common-model-clock.test.mjs`、扩展 6 份既有测试与真实 Chrome 3 场景冒烟 E2E 验收）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；Phase 1～4 已全部实施、验证并记录验收结果（见 §8「Phase 4 验收结果记录」）。
>
> **前置基线**：`0A`～`0E-4b2a`、`0D-1`～`0D-5c` 已完成（Client `86517b10` / Server `b4df44d3` / Externals `a62d5bd6e`）。
>
> **后续关联路线（已锁定执行顺序）**：
> - `0D-6a`：Kestrel 共享 CORS + `GET /healthz` + `GET /api/bootstrap` + `GET /api/config/{ver}.bin` 及前端脱钩静态 `.bin` 打包。
> - `0D-6b`：多标签会话一致性、`LogoutTypeId` 扩充、GM 封号撤会话、`MsgCommonServerDisconnect` 恢复策略、`BroadcastChannel` 跨 Tab 同步与 `IndexedDbAccessor` 健康态 Store / 缓存一致性。
> - `0E-4c`：Core 侧统一 `openLegacyPanel` / `closeLegacyPanel` 懒打开门面、`eslint.config.ts`（`ignores: ["dist/**"]` + React 规则边界）、`utils/publisher/index.js` 严格替换断言与 `index.html` / `DomHost` 防 Tailwind Preflight 冲垮预整备。
> - `npm install react react-dom tailwindcss`：启动 React-First 最小壳与垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与非目标

### 1.1 已核实代码缺口（6 项）

基于 `src/` 与 `tests/` 当前源码核实（基线 `86517b10`），在迈向 React 首批组件（`<SpriteIcon>`、动态单位/地形图标、倒计时、权限/禁言态、CO BGM 设置、地图评分、战役高分、勋章、自动锦标赛入口、混跑面板接管状态）之前，纯 Core 状态面存在以下 6 个实测缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **`VisualAssets_SpriteManifest` 未解析 `meta.sheetsize`，且无响应式快照订阅** | [SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts#L6-L20), [L57-L60](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts#L57-L60), [L246-L345](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts#L246-L345)；仓内 `src/assets/resource/assets/texture/` 下全部 **116 / 116** 份图集 JSON 均包含 `meta.sheetsize`（如 `"288x385"`） | React 使用 CSS `background-size` / `background-position` 对精灵帧做任意倍率缩放时缺乏整图宽高；缺少 `getSnapshot()` / `subscribe()` 导致 `<SpriteIcon>` 无法通过 `useSyncExternalStore` 响应图集异步加载完成。 |
| 2 | **`Common_Model_CommonModel` 动画时钟缺少生命周期收口、`GameHidden` 暂停、`UnitFlashTick` 去重与订阅快照** | [CommonModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/model/CommonModel.ts#L30-L37), [L64-L83](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/model/CommonModel.ts#L64-L83), [L85-L132](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/model/CommonModel.ts#L85-L132)：`init()` 无幂等保护；L72（100ms `GridAnimationTick`）与 L77（720ms `StateIndicatorTick`）为未保存句柄的裸 `setInterval`；切后台不暂停；`onTickForUnitAnimation()` 在 60Hz `FrameScheduler` 每帧无条件派发 `UnitFlashTick`；无 `resetForTest()` 与图标动画订阅快照 | 测试与重入无法清理定时器；后台页签空转消耗 CPU；满能量单位闪烁通知 60Hz 空刷且停播/暂停时若恰处闪烁帧可能卡死在纯白状态；React 图标无法按需订阅动画帧。 |
| 3 | **`Timer_TimerModel` 缺少只读秒级快照且 `AppCore.resetForTest()` 漏复位** | [TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts#L27-L84) 仅暴露命令式 `getServerTimestamp()` 与 1Hz `TimeTick` 通知；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L255), [L340-L411](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L340-L411) 调用了 `init()` 但未在 `resetForTest()` 对称复位 `Timer_TimerModel` | React 倒计时（出招倒计时、验证码冷却、在线态 `getOnlineStateId`、锦标赛阶段）无法直连 `useSyncExternalStore`；`AppCore.resetForTest()` 存在定时器和时间戳残留风险。 |
| 4 | **`UiBridges_PanelOverrideRegistry` 缺少冻结快照与 `subscribe`** | [PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts#L1-L122) 位于 [internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L11)（早于 L16 `AuxiliaryTypes_ExternalStore`），仅暴露事件型 `subscribeChange(event)` | 混跑壳层无法直接以 `useSyncExternalStore` 订阅已接管面板清单快照（只能自行维护影子 Set 并防事件丢失）。 |
| 5 | **`AppSessions_AuthUserStore` 漏投影关键用户字段，`Users_Model.ts` 残留 3 处 `forceBumpRevision`** | [AuthUserStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthUserStore.ts#L20-L85)；[users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L169-L235), [L572](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L572), [L798](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L798), [L831](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L831)：漏投影 `privileges.{canLogin,canChat}`、`profile.ownMedalArray`、`settings.coBgmSettings`、`mapRatings`、`cawHighScores` 与 `canRegisterAutoTourney` | 导致 `setSelfCawHighScore`（L572）、`updateOnMsgUserSetMapRating`（L798）、`updateOnMsgUserSetCoBgmSettings`（L831）被迫靠 `_syncAuthUserStore(true)` 硬顶 revision，且 React 组件仍需绕回 `Users_Model` 命令式 getter 读取禁言/勋章/CO BGM/评分/战役高分/自动锦标赛报名资格。 |
| 6 | **缺少 `CommonModel` 动画时钟单测与 2 条关键防回退 AST 守卫** | `tests/` 下尚无 `CommonModel` 专属单测；[infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 未禁止 `Users_Model.ts` 调用 `_syncAuthUserStore(true)` / `forceBumpRevision: true` 或 `CommonModel.ts` 裸 `setInterval` | 后续迭代容易重新引入不可清理的裸定时器或偷懒用 `forceBumpRevision` 绕过 Store 投影。 |

> [!NOTE]
> **全仓调用面核查结果**：`gridAnimationTick`（100ms）在全仓**仅**被 Board 层的 [ActionPlannerView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlannerView.ts#L109), [L274](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlannerView.ts#L274) 消费；而 `TileIconLayers` 与 `UnitIconLayers` 消费的是 `tileAnimationTick`、`unitAnimationTick`、`stateIndicatorTick` 与 `isUnitFlashVisible`。因此决策 2A 将 `gridAnimationTick` 隔离出 React 图标动画快照。

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`VisualAssets_SpriteManifest`** | **方案 A** | 解析 `meta.sheetsize`（`"WxH"`）为可空 `sheetW: number \| null` / `sheetH: number \| null`（缺失或畸形安全降级 `null`，绝不 throw，兼容既有合成测试夹具）；以零外部依赖的模块内冻结快照 `{ isInitialized, loadedSheetCount, revision }` 提供 `getSnapshot()` / `subscribe(listener)`（保持 `SyntheticModule(['Helpers_AssetLoader', 'Logger'])` 单测兼容）。 |
| **决策 2：`Common_Model_CommonModel`** | **方案 A** | `init()` 幂等化；管理全部 4 路时钟句柄（`tileAnimation`、`unitAnimation`、`gridAnimation` 100ms、`stateIndicator` 720ms）；监听 `GameHidden`/`GameShown`（按 `Helpers_Compatibility.getIsGameHidden()` 初始化隐藏态）自动暂停恢复并保留用户期望的 `_isTileAnimationEnabled`/`_isUnitAnimationEnabled`；`UnitFlashTick` 仅在 `_isUnitFlashVisible` 布尔翻转时派发（停播/暂停时若为 `true` 复位为 `false` 并补发通知防白帧）；新增 `resetForTest()` 并接入 `AppCore.resetForTest()`；提供隔离 100ms `gridAnimationTick` 的 `IconAnimationClockSnapshot` 订阅（复用 `AuxiliaryTypes_ExternalStore`）。 |
| **决策 3：`Timer_TimerModel` 与 `PanelOverrideRegistry`** | **方案 A** | `Timer_TimerModel` 复用 `AuxiliaryTypes_ExternalStore` 新增精简快照 `TimerSnapshot = { serverTimestamp, isSynced, revision }` 与 `getSnapshot()` / `subscribe()`（仅 `_serverTimestamp` 实际变化时通知），并在 `AppCore.resetForTest()` 对称调用 `Timer_TimerModel.resetForTest?.()`；`UiBridges_PanelOverrideRegistry` **零 Barrel 改动**（保留 `internal.ts` L11），以零外部依赖维护字典序冻结快照 `PanelOverrideSnapshot = { registeredPanelIds, revision }` 与 `getSnapshot()` / `subscribe()`（与 `subscribeChange` 共存，`resetForTest()` 保留监听且空表不冗余 bump `revision`）。 |
| **决策 4：`AppSessions_AuthUserStore` 与 `Users_Model`** | **方案 A** | `privileges` 补 `canLogin`/`canChat`；`profile` 补 `ownMedalArray`；`settings` 补 `coBgmSettings`（按 `coCategoryId` 排序）；新增第 6 切片 `records: AuthUserRecordsSlice`（`mapRatings`、`cawHighScores`、`canRegisterAutoTourney`）；输入端新增字段与 `records?` 均保持可选以向后兼容既有测试调用，输出快照严格全非空、深冻结、零 Proto 实例；消除 `Users_Model.ts` 全部 3 处 `_syncAuthUserStore(true)`（保留 `AuthUserStore.applyProjection` 可选 `forceBumpRevision?` 字段以兼容既有 API）。 |
| **决策 5：守卫、单测与真机 E2E** | **方案 A** | 在 `tests/infra-egret-boundary.test.mjs` 新增 2 条零白名单 TypeScript AST 守卫（`Users_Model.ts` 禁 `forceBumpRevision: true` / `_syncAuthUserStore(true)` + `CommonModel.ts` 禁未保存句柄的裸 `setInterval`，均附正负合成用例）；新建 `tests/common-model-clock.test.mjs`；扩展 5 份既有单测（合计改 6 份）；完成真实 Chrome（`chrome-devtools-local` MCP）3 场景冒烟 E2E（覆盖 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss`，不新增 `src/react/**`。
- **不修改** `src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序。
- **不触碰** `DomainReadModelRegistry`（严格保持 **`84` 项**；`CommonModel.resetForTest()` 不得注销 `CoStatisticsResource`）、客户端 Push 监听（严格保持 **`23` 文件 / `97` 条唯一 Push**）、`CommonBlockPanel` AST 守卫（严格保持 **`8` 文件白名单**）以及 `LegacyUiShell` / `LegacyUiBridgeAdapter` / `NavigationOverlayCoordinator` 既有全部零白名单 AST 守卫。
- **不涉及** `0D-6a`（Kestrel 共享 CORS、`/healthz`、`/api/bootstrap`、`/api/config/{ver}.bin`）、`0D-6b`（多标签会话一致性、`LogoutTypeId`、GM 封号撤会话、`MsgCommonServerDisconnect` 恢复、`BroadcastChannel`、`IndexedDbAccessor` 健康态 Store 与跨 Tab 缓存失效）、`0E-4c`（`openLegacyPanel` / `closeLegacyPanel` 门面、`eslint.config.ts`、`utils/publisher/index.js`、`index.html` / `DomHost` Preflight 隔离）。
- **不修改** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、任何 `.exml`、`AllSkins.json`、`default.res.json`、`AGENTS.md` 或根 `README.md`。
- **不手改** 任何生成产物；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件清单、Tri-barrel 核验与目标架构图

### 2.1 受影响文件精确审计表

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Core | 7 | [src/visualAssets/SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts)<br>[src/common/model/CommonModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/model/CommonModel.ts)<br>[src/timer/TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts)<br>[src/uiBridges/PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)<br>[src/appSessions/AuthUserStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthUserStore.ts)<br>[src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts)<br>[src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) | `SpriteManifest` 解析 `meta.sheetsize` + 零依赖快照订阅；`CommonModel` 4 路时钟收口 + `GameHidden` 暂停 + `UnitFlashTick` 翻转去重 + `resetForTest()` + `IconAnimationClockSnapshot`；`TimerModel` 精简 `TimerSnapshot`；`PanelOverrideRegistry` 零依赖字典序冻结快照；`AuthUserStore` 6 切片补全；`Users_Model` 全量投影并清零 3 处 `_syncAuthUserStore(true)`；`AppCore.resetForTest()` 对称调用 `Timer_TimerModel.resetForTest?.()` 与 `Common_Model_CommonModel.resetForTest?.()` |
| 新建测试 | 1 | `tests/common-model-clock.test.mjs` | 覆盖 `CommonModel` 4 路时钟幂等、`GameHidden`/`GameShown` 暂停恢复、`UnitFlashTick` 翻转去重与停播/暂停防白帧、`IconAnimationClockSnapshot` 隔离 100ms 网格及 `resetForTest()` |
| 扩展测试 | 6 | [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs)<br>[tests/visual-assets-sprite-manifest.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs)<br>[tests/timer-heartbeat.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/timer-heartbeat.test.mjs)<br>[tests/panel-override-registry.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/panel-override-registry.test.mjs)<br>[tests/auth-user-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/auth-user-store.test.mjs)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | 详见 §7.1 测试矩阵 |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）零改动；Board 层（`ActionPlannerView.ts`、`TileViewPool.ts`、`UnitViewPool.ts`、`TileView.ts`、`UnitView.ts`）与 Legacy 层零改动。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下相关导出在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 中的精确行号已核实：

- L5：`export * as Helpers_FrameScheduler from "./helpers/FrameScheduler.ts";`
- L11：`export * as UiBridges_PanelOverrideRegistry from "./uiBridges/PanelOverrideRegistry.ts";`
- L16：`export * as AuxiliaryTypes_ExternalStore from "./auxiliaryTypes/ExternalStore.ts";`
- L27：`export * as AppSessions_AuthUserStore from "./appSessions/AuthUserStore.ts";`
- L247：`export * as Common_Model_CommonModel from "./common/model/CommonModel.ts";`
- L380：`export * as VisualAssets_SpriteManifest from "./visualAssets/SpriteManifest.ts";`
- L530：`export * as Timer_TimerModel from "./timer/TimerModel.ts";`
- L574：`export * as Users_Model from "./users/Model.ts";`

**零 TDZ 保证**：
- `UiBridges_PanelOverrideRegistry`（L11）早于 `AuxiliaryTypes_ExternalStore`（L16），因此模块内自行维护轻量 `Set<PanelOverrideSnapshotListener>` 与冻结快照，**不**导入 `AuxiliaryTypes_ExternalStore`；
- `VisualAssets_SpriteManifest`（L380）维持仅导入 `Helpers_AssetLoader`、`Logger`，零新增运行时依赖，完全兼容既有 `SyntheticModule(['Helpers_AssetLoader', 'Logger'])` 单测；
- `Common_Model_CommonModel`（L247）与 `Timer_TimerModel`（L530）均晚于 `AuxiliaryTypes_ExternalStore`（L16），可安全直接调用 `AuxiliaryTypes_ExternalStore.createExternalStore(...)`；
- `Common_Model_CommonModel` 新增读取 `Helpers_Compatibility` 时需在函数体内惰性调用或核验导出顺序（`Helpers_Compatibility` 位于 `src/internal.ts` 中，若早于 L247 可直接导入；实际实施前以 `tests/internal-modules.test.mjs` 与 `Select-String` 双重核验零 TDZ）。

### 2.3 目标架构拓扑与核心状态流时序图

```mermaid
flowchart TD
    subgraph ZeroDep["零 ExternalStore 依赖快照层"]
        POR["UiBridges_PanelOverrideRegistry (L11)\n{ registeredPanelIds[], revision }"]
        SM["VisualAssets_SpriteManifest (L380)\n{ isInitialized, loadedSheetCount, revision }\n+ frame.sheetW / frame.sheetH"]
    end

    subgraph ExtStore["ExternalStore 响应式切片层"]
        CM["Common_Model_CommonModel (L247)\n4 路时钟收口 + GameHidden 暂停\nIconAnimationClockSnapshot (隔离 100ms grid)"]
        TM["Timer_TimerModel (L530)\nTimerSnapshot { serverTimestamp, isSynced, revision }"]
        AUS["AppSessions_AuthUserStore (L27)\n6 切片: auth / profile / privileges / settings / relations / records"]
    end

    subgraph Sources["生产者与生命周期托管"]
        UM["Users_Model (L574)\n全量投影 (零 forceBumpRevision)"]
        AC["AppSessions_AppCore\nresetForTest() 对称复位 CM + TM"]
        COMP["Notifications: GameHidden / GameShown"]
        FS["Helpers_FrameScheduler (60Hz)"]
    end

    subgraph Consumers["消费端 (React useSyncExternalStore & Board)"]
        RS["React SpriteIcon / AnimatedIcon / Countdown / User Panels"]
        BVP["Board: ActionPlannerView (100ms grid) / UnitViewPool (edge flash)"]
    end

    COMP --> CM
    FS --> CM
    UM --> AUS
    AC --> CM
    AC --> TM
    SM --> RS
    CM -->|"IconAnimationClockSnapshot"| RS
    CM -->|"GridAnimationTick / edge UnitFlashTick"| BVP
    TM --> RS
    POR --> RS
    AUS --> RS
```

```mermaid
sequenceDiagram
    participant React as "未来 React 组件"
    participant SM as "SpriteManifest"
    participant CM as "CommonModel"
    participant UM as "Users_Model"
    participant AUS as "AuthUserStore"

    rect rgb(235, 245, 255)
        Note over React,SM: 场景 A：SpriteManifest 异步加载图集与整图尺寸
        React->>SM: "subscribe() + getLoadedSprite(key)"
        SM->>SM: "ensureInitialized() -> _isInitialized = true -> revision++"
        SM->>SM: "_loadSheetByPath() 解析 meta.sheetsize -> sheetW/sheetH (缺失降级 null)"
        SM-->>React: "notify({ isInitialized: true, loadedSheetCount: 1, revision: 2 })"
        React->>SM: "getLoadedSprite(key) -> 命中冻结 descriptor (同引用不再重渲染)"
    end

    rect rgb(240, 253, 244)
        Note over React,CM: 场景 B：CommonModel 切后台暂停与 UnitFlashTick 翻转去重
        CM->>CM: "onTickForUnitAnimation(): visible false->true -> dispatch UnitFlashTick + snapshot++"
        CM->>CM: "后续 60Hz 帧 visible 仍为 true -> 零派发、零 snapshot 更新"
        CM->>CM: "GameHidden -> 暂停 4 路时钟，保留 enabled 标志；若 flash=true 则复位 false + dispatch"
        CM->>CM: "GameShown -> 按 enabled 标志恢复 tile/unit，并恢复 grid/stateIndicator"
    end

    rect rgb(255, 247, 237)
        Note over UM,AUS: 场景 C：Users_Model 消除 forceBumpRevision 后的结构共享
        UM->>AUS: "updateOnMsgUserSetMapRating() -> _syncAuthUserStore()"
        AUS->>AUS: "仅重建 records 切片 (auth / profile / privileges / settings / relations 全复用)"
        AUS-->>React: "订阅 profile/settings 的顶栏零重渲染；地图评分页精准刷新"
    end
```

---

## 3. 改造项 1：`VisualAssets_SpriteManifest` 整图尺寸解析与订阅快照（决策 1A）

目标文件：[src/visualAssets/SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts)。

### 3.1 新增与扩展类型定义

```ts
export interface SpriteSheetFrameDescriptor {
    readonly kind      : "sheetFrame";
    readonly key       : string;
    readonly sheetName : string;
    readonly sheetUrl  : string;
    readonly imageUrl  : string;
    readonly x         : number;
    readonly y         : number;
    readonly w         : number;
    readonly h         : number;
    readonly offX      : number;
    readonly offY      : number;
    readonly sourceW   : number;
    readonly sourceH   : number;
    readonly sheetW    : number | null;
    readonly sheetH    : number | null;
}

export interface SpriteManifestSnapshot {
    readonly isInitialized    : boolean;
    readonly loadedSheetCount : number;
    readonly revision         : number;
}

export type SpriteManifestListener = (snapshot: SpriteManifestSnapshot) => void;

interface RawSheetMeta {
    sheetsize? : unknown;
}

interface RawSheetConfig {
    file   : string;
    frames : Record<string, RawSheetFrame>;
    meta?  : RawSheetMeta;
}
```

### 3.2 `meta.sheetsize` 解析规则

新增纯函数 `_parseSheetSize(raw: unknown): Readonly<{ sheetW: number | null; sheetH: number | null }>`：

```ts
const SHEET_SIZE_REGEX = /^\s*([1-9]\d*)\s*x\s*([1-9]\d*)\s*$/i;

function _parseSheetSize(raw: unknown): Readonly<{ sheetW: number | null; sheetH: number | null }> {
    if (typeof raw !== "string") {
        return { sheetW : null, sheetH : null };
    }
    const match = SHEET_SIZE_REGEX.exec(raw);
    if (match == null) {
        return { sheetW : null, sheetH : null };
    }
    const sheetW = Number(match[1]);
    const sheetH = Number(match[2]);
    if (
        !Number.isSafeInteger(sheetW)
        || !Number.isSafeInteger(sheetH)
        || (sheetW <= 0)
        || (sheetH <= 0)
    ) {
        return { sheetW : null, sheetH : null };
    }
    return { sheetW : sheetW, sheetH : sheetH };
}
```

- 在 `_loadSheetByPath()`（[L246-L345](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts#L246-L345)）校验 `_isValidRawSheetConfig(rawSheet)` 通过后，解析 `const { sheetW, sheetH } = _parseSheetSize(rawSheet.meta?.sheetsize);`，写入每个 `SpriteSheetFrameDescriptor`（冻结对象，保留原有 `offX`/`offY`/`sourceW`/`sourceH` 规整逻辑）。
- 缺失 `meta`、`meta.sheetsize` 为空/非字符串/`"0x100"`/`"abc"`/`"288.5x100"` 时均安全降级为 `sheetW: null, sheetH: null`，绝不抛错也不跳过合法帧。

### 3.3 零依赖响应式快照与生命周期

在模块内新增状态与辅助函数（**严禁**新增任何 `internal.ts` 导入）：

```ts
const _listeners = new Set<SpriteManifestListener>();
let _revision = 0;
let _snapshot: SpriteManifestSnapshot = Object.freeze({
    isInitialized    : false,
    loadedSheetCount : 0,
    revision         : 0,
});

function _emitSnapshotIfChanged(forceBump = false): void {
    const nextLoadedSheetCount = _loadedSheetPaths.size;
    if (
        !forceBump
        && (_snapshot.isInitialized === _isInitialized)
        && (_snapshot.loadedSheetCount === nextLoadedSheetCount)
    ) {
        return;
    }
    ++_revision;
    _snapshot = Object.freeze({
        isInitialized    : _isInitialized,
        loadedSheetCount : nextLoadedSheetCount,
        revision         : _revision,
    });
    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(_snapshot);
        }
    }
}

export function getSnapshot(): SpriteManifestSnapshot {
    return _snapshot;
}

export function subscribe(listener: SpriteManifestListener): () => void {
    _listeners.add(listener);
    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _listeners.delete(listener);
    };
}
```

状态发布点精确核验：
1. `ensureInitialized()` 成功将 `_isInitialized` 置为 `true` 后调用 `_emitSnapshotIfChanged()`。
2. `_loadSheetByPath()` 成功执行 `_loadedSheetPaths.add(sheetVirtualPath)` 后调用 `_emitSnapshotIfChanged()`。
3. `setAssetTransport(transport)`: 调用 `_resetState()` 清空数据与缓存后，**保留 `_listeners`**，若清前 `_snapshot.isInitialized || _snapshot.loadedSheetCount > 0` 则调用 `_emitSnapshotIfChanged()`（`isInitialized → false` / `loadedSheetCount → 0`，`revision++`），否则零冗余通知。
4. `resetForTest()`: 清空 `_listeners`、重置 `_transport = _defaultTransport`、调用 `_resetState()`，并重置 `_revision = 0` 与初始冻结 `_snapshot`（`{ isInitialized: false, loadedSheetCount: 0, revision: 0 }`）。

---

## 4. 改造项 2：`Common_Model_CommonModel` 动画时钟收敛与 `IconAnimationClockSnapshot`（决策 2A）

目标文件：[src/common/model/CommonModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/model/CommonModel.ts) 与 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L340-L411)。

### 4.1 导出快照类型与 Store 契约

```ts
export type IconAnimationClockSnapshot = Readonly<{
    tileAnimationTick  : number;
    unitAnimationTick  : number;
    isUnitFlashVisible : boolean;
    stateIndicatorTick : number;
    isTileTicking      : boolean;
    isUnitTicking      : boolean;
    isPaused           : boolean;
    revision           : number;
}>;

export type IconAnimationClockListener = AuxiliaryTypes_ExternalStore.StoreListener<IconAnimationClockSnapshot>;
```

- 使用 `AuxiliaryTypes_ExternalStore.createExternalStore<IconAnimationClockSnapshot>(_INITIAL_ICON_ANIMATION_SNAPSHOT)`（`_INITIAL_ICON_ANIMATION_SNAPSHOT` 所有 tick 为 `0`，布尔为 `false`，`revision: 0`）。
- **刻意隔离** `gridAnimationTick`（100ms），避免纯棋盘网格闪烁驱动 React 图标组件无意义重算。
- 导出 `getIconAnimationSnapshot(): IconAnimationClockSnapshot` 与 `subscribeIconAnimation(listener: IconAnimationClockListener): () => void`。

### 4.2 时钟句柄、用户偏好与前后台状态机

新增模块私有变量：

```ts
let _isInitialized               = false;
let _isGameHidden                = false;
let _isTileAnimationEnabled      = false;
let _isUnitAnimationEnabled      = false;
let _intervalIdForGridAnimation  : ReturnType<typeof setInterval> | null = null;
let _intervalIdForStateIndicator : ReturnType<typeof setInterval> | null = null;
let _removeNotifyListeners       : (() => void) | null = null;
```

精确语义规则：
1. **同步快照助手 `_syncIconAnimationSnapshot()`**：仅当 7 个业务字段（4 个 tick/flash + `isTileTicking` + `isUnitTicking` + `isPaused`）任一变化时更新 Store 并 `revision + 1`。
2. **`_resetUnitFlashVisible()`**：若 `_isUnitFlashVisible` 为 `true`，置为 `false` 并派发 `Notifications_Dispatcher.dispatch("UnitFlashTick")`；供 `stopUnitAnimationTick()`、`_stopUnitAnimationLoopOnly()` 与 `_onNotifyGameHidden()` 调用，根治停播/切后台瞬间单位卡死在纯白闪光帧的问题。
3. **区分「用户期望开关」与「实际定时器运行」**：
   - `startTileAnimationTick()`：置 `_isTileAnimationEnabled = true`；若 `_isGameHidden` 为 `true`，仅更新快照（不启动 `setInterval`），待 `GameShown` 恢复时自动起表；否则启动 `_intervalIdForTileAnimation`（先清理旧句柄防重）。
   - `stopTileAnimationTick()`：置 `_isTileAnimationEnabled = false`，清理 `_intervalIdForTileAnimation`，更新快照。
   - `startUnitAnimationTick()`：置 `_isUnitAnimationEnabled = true`；若 `_isGameHidden` 为 `true`，仅更新快照（不启动 `FrameScheduler`）；否则启动 `_unitAnimationFrameHandle`（先清理旧句柄防重）。
   - `stopUnitAnimationTick()`：置 `_isUnitAnimationEnabled = false`，取消 `_unitAnimationFrameHandle`，置 `_isUnitAnimationTicking = false`，调用 `_resetUnitFlashVisible()`，更新快照。
   - **独立测试兼容**：单测中未调用 `init()` 直接调用 `startTileAnimationTick()` / `startUnitAnimationTick()` 时（此时 `_isGameHidden === false`），依然立即可用。
4. **`gridAnimation` 与 `stateIndicator` 循环启停助手**：
   - `_startGridAndStateIndicatorTicks()`：先调 `_stopGridAndStateIndicatorTicks()`；赋值 `_intervalIdForGridAnimation = globalThis.setInterval(...)` 与 `_intervalIdForStateIndicator = globalThis.setInterval(...)`（后者每次回调递增 `_stateIndicatorTickCount`、派发 `"StateIndicatorTick"` 并调 `_syncIconAnimationSnapshot()`；前者递增 `_gridAnimationTickCount` 并派发 `"GridAnimationTick"`，**不**触发 `_syncIconAnimationSnapshot()`）。
   - `_stopGridAndStateIndicatorTicks()`：安全 `clearInterval` 并置 `null`。
5. **`init()` 幂等化**：
   ```ts
   export function init(): void {
       if (_isInitialized) {
           return;
       }
       _isInitialized          = true;
       _isGameHidden           = Helpers_Compatibility.getIsGameHidden?.() === true;
       _isTileAnimationEnabled = LocalData_Storage.getShowTileAnimation();
       _isUnitAnimationEnabled = LocalData_Storage.getShowUnitAnimation();

       _removeNotifyListeners = Notifications_Dispatcher.addEventListeners([
           { type : "GameHidden", callback : _onNotifyGameHidden },
           { type : "GameShown",  callback : _onNotifyGameShown },
       ], null);

       if (!_isGameHidden) {
           if (_isTileAnimationEnabled) {
               _startTileAnimationLoop();
           }
           if (_isUnitAnimationEnabled) {
               _startUnitAnimationLoop();
           }
           _startGridAndStateIndicatorTicks();
       }

       updateOnUnitAndTileTextureVersionChanged();
       _syncIconAnimationSnapshot();
   }
   ```
6. **`_onNotifyGameHidden()` 与 `_onNotifyGameShown()`**：
   - `_onNotifyGameHidden()`：已隐藏则早退；置 `_isGameHidden = true`；暂停 4 路定时器/帧循环（**不改** `_isTileAnimationEnabled` / `_isUnitAnimationEnabled`），调用 `_resetUnitFlashVisible()`，更新快照。
   - `_onNotifyGameShown()`：未隐藏则早退；置 `_isGameHidden = false`；若 `_isTileAnimationEnabled` 启动 tile 循环，若 `_isUnitAnimationEnabled` 启动 unit 循环；启动 grid 与 stateIndicator 循环；更新快照。
7. **`onTickForUnitAnimation(time: number)`（翻转去重 + 单帧最多 1 次快照更新）**：
   ```ts
   function onTickForUnitAnimation(time: number): void {
       let hasIconClockChanged = false;
       const newCount = Math.floor(time / UNIT_ANIMATION_INTERVAL_MS);
       if (_unitAnimationTickCount !== newCount) {
           _unitAnimationTickCount = newCount;
           tickUnitImageSources();
           Notifications_Dispatcher.dispatch("UnitAnimationTick");
           hasIconClockChanged = true;
       }

       const nextFlashVisible = (newCount % 4 === 0) && (time % UNIT_FLASH_DIVIDER <= 100);
       if (_isUnitFlashVisible !== nextFlashVisible) {
           _isUnitFlashVisible = nextFlashVisible;
           Notifications_Dispatcher.dispatch("UnitFlashTick");
           hasIconClockChanged = true;
       }

       if (hasIconClockChanged) {
           _syncIconAnimationSnapshot();
       }
   }
   ```
8. **`resetForTest()`**：
   - 清理 `_removeNotifyListeners`、全部 3 个 `setInterval` 句柄与 `_unitAnimationFrameHandle`；
   - 重置 `_isInitialized = false`、`_isGameHidden = false`、`_isTileAnimationEnabled = false`、`_isUnitAnimationEnabled = false`、`_isUnitAnimationTicking = false`、`_isUnitFlashVisible = false`、4 个 tick 计数器与 `_isTransparentTouchLayerTouched = false`；
   - 清空 `_unitImageSourceDict`、`_unitFlashImageSourceDict`、`_tileBaseImageSourceDict`、`_tileDecorationImageSourceDict`、`_tileObjectImageSourceDict`、`_tileBuffImageSourceDict` 与 `_mrwRankArray = null`；
   - 调用 `_iconAnimationStore.reset(true)`；
   - **红线**：**不得**注销或修改 `CoStatisticsResource` 在 `AppSessions_DomainReadModelRegistry` 中的注册（严格保持 **`84` 项**）。
9. **[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L340-L411)**：
   - 在 `resetForTest()` 中对称补充 `Common_Model_CommonModel.resetForTest?.();`（使用可选链兼容 `tests/app-core-bootstrap.test.mjs` 中的极简 mock）。

> [!NOTE]
> 在 [CommonModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/model/CommonModel.ts) 顶部补充 `Helpers_Compatibility` 导入前，须核实 `Helpers_Compatibility` 在 `src/internal.ts` 中的导出行号早于 L247（若晚于 L247 则通过既有模块序核验或仅在 `init()` 中按运行时读取）。实施时直接运行 `node --experimental-vm-modules --test tests/internal-modules.test.mjs` 复核。

---

## 5. 改造项 3：`Timer_TimerModel` 与 `UiBridges_PanelOverrideRegistry` 快照补齐（决策 3A）

### 5.1 [src/timer/TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts) 与 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L340-L411)

1. 新增导出类型与 Store（复用 `AuxiliaryTypes_ExternalStore`，L16 早于 L530，零 TDZ）：
   ```ts
   export type TimerSnapshot = Readonly<{
       serverTimestamp : number;
       isSynced        : boolean;
       revision        : number;
   }>;

   export type TimerListener = AuxiliaryTypes_ExternalStore.StoreListener<TimerSnapshot>;

   const _INITIAL_TIMER_SNAPSHOT: TimerSnapshot = Object.freeze({
       serverTimestamp : 0,
       isSynced        : false,
       revision        : 0,
   });

   const _timerStore = AuxiliaryTypes_ExternalStore.createExternalStore<TimerSnapshot>(_INITIAL_TIMER_SNAPSHOT);

   export function getSnapshot(): TimerSnapshot {
       return _timerStore.getSnapshot();
   }

   export function subscribe(listener: TimerListener): () => void {
       return _timerStore.subscribe(listener);
   }

   function _syncTimerSnapshot(): void {
       const serverTimestamp = _serverTimestamp;
       const isSynced        = serverTimestamp > 0;
       _timerStore.update(prev => {
           if ((prev.serverTimestamp === serverTimestamp) && (prev.isSynced === isSynced)) {
               return prev;
           }
           return Object.freeze({
               serverTimestamp : serverTimestamp,
               isSynced        : isSynced,
               revision        : prev.revision + 1,
           });
       });
   }
   ```
2. 精确更新点：
   - L44–L48 每秒 `setInterval`：`++_serverTimestamp;` 后调用 `_syncTimerSnapshot();` 再派发 `Notifications_Dispatcher.dispatch("TimeTick")`（保证监听 `TimeTick` 的旧消费者和订阅 `TimerSnapshot` 的新消费者看到同一最新秒数）。
   - L80–L84 `checkAndUpdateServerTimestamp(timestamp)`：仅当 `(!_serverTimestamp) || (Math.abs(timestamp - _serverTimestamp) > 3)` 实际改写 `_serverTimestamp` 后调用 `_syncTimerSnapshot()`（误差 `<= 3s` 时零通知、零 `revision` 递增）。
   - L52–L75 `resetForTest()`：在 `_serverTimestamp = 0` 后调用 `_timerStore.reset(true)`。
3. [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L340-L411)：在 `resetForTest()` 中对称补充 `Timer_TimerModel.resetForTest?.();`（可选链兼容测试 mock）。

### 5.2 [src/uiBridges/PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)

**红线**：保持在 `src/internal.ts` L11，**不**导入 `AuxiliaryTypes_ExternalStore`（L16），零 Barrel 改动。

```ts
export type PanelOverrideSnapshot = Readonly<{
    registeredPanelIds : readonly string[];
    revision           : number;
}>;

export type PanelOverrideSnapshotListener = (snapshot: PanelOverrideSnapshot) => void;

const _EMPTY_PANEL_IDS: readonly string[] = Object.freeze([]);
const _snapshotListeners = new Set<PanelOverrideSnapshotListener>();
let _snapshotRevision = 0;
let _snapshot: PanelOverrideSnapshot = Object.freeze({
    registeredPanelIds : _EMPTY_PANEL_IDS,
    revision           : 0,
});

function _syncSnapshot(): void {
    const nextIds = _overrideMap.size === 0
        ? _EMPTY_PANEL_IDS
        : Object.freeze(Array.from(_overrideMap.keys()).sort());
    ++_snapshotRevision;
    _snapshot = Object.freeze({
        registeredPanelIds : nextIds,
        revision           : _snapshotRevision,
    });
    for (const listener of Array.from(_snapshotListeners)) {
        if (_snapshotListeners.has(listener)) {
            listener(_snapshot);
        }
    }
}

export function getSnapshot(): PanelOverrideSnapshot {
    return _snapshot;
}

export function subscribe(listener: PanelOverrideSnapshotListener): () => void {
    _snapshotListeners.add(listener);
    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _snapshotListeners.delete(listener);
    };
}
```

精确更新点：
1. `registerOverride`（L49–L79）：`_overrideMap.set(...)` 后、`_emitChange(...)` 前调用 `_syncSnapshot()`（保证 `subscribeChange` 回调内读取 `getSnapshot()` 已是最新态）。
2. `registerOverride` 返回的 token 清理闭包（L66–L78）与 `unregisterOverride`（L81–L93）：`_overrideMap.delete(...)` 后、`_emitChange(...)` 前调用 `_syncSnapshot()`；stale token 或不存在的 `panelId` 提前返回，零通知。
3. `resetForTest()`（L119–L122）：先记录 `const hadEntries = _overrideMap.size > 0;`，清空 `_overrideMap`；**仅当 `hadEntries` 为 `true` 时**调用 `_syncSnapshot()`（空表重置零冗余 `revision` 递增），且**保留** `_changeListeners` 与 `_snapshotListeners`（遵循既有测试约定）。

---

## 6. 改造项 4：`AppSessions_AuthUserStore` 6 切片补齐与 `Users_Model` 零 `forceBumpRevision`（决策 4A）

### 6.1 [src/appSessions/AuthUserStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthUserStore.ts)

#### 6.1.1 新增与扩展切片类型（输出严格非空冻结、零 Proto；输入新增字段可选向后兼容）

```ts
export type AuthUserMedalSnapshot = Readonly<{
    medalId         : number;
    obtainTimestamp : number;
    expireTimestamp : number | null;
}>;

export type AuthUserCoBgmSettingSnapshot = Readonly<{
    coCategoryId : number;
    bgmCodeArray : readonly number[];
}>;

export type AuthUserMapRatingSnapshot = Readonly<{
    normalMapId : number;
    rating      : number | null;
}>;

export type AuthUserCawHighScoreSnapshot = Readonly<{
    campaignId          : number;
    campaignMapId       : number;
    campaignMapRevision : number;
    configVersion       : string;
    highScore           : number | null;
}>;

export type AuthUserProfileSlice = Readonly<{
    nickname                      : string | null;
    avatarId                      : number | null;
    emailAddress                  : string | null;
    unverifiedEmailAddress        : string | null;
    emailVerificationEndTimestamp : number | null;
    showMedalIdArray              : readonly number[];
    ownMedalArray                 : readonly AuthUserMedalSnapshot[];
    discordInfo                   : AuthUserDiscordInfoSnapshot | null;
}>;

export type AuthUserPrivilegesSlice = Readonly<{
    canLogin               : boolean;
    canChat                : boolean;
    isAdmin                : boolean;
    isMapCommittee         : boolean;
    isChangeLogEditor      : boolean;
    isChatManager          : boolean;
    isAutoTourneyCommittee : boolean;
    isCampaignManager      : boolean;
    isRogueLikeManager     : boolean;
}>;

export type AuthUserSettingsSlice = Readonly<{
    textureVersion                : Graphics_Constants.TextureVersionId;
    isSetPathMode                 : boolean;
    isShowGridBorder              : boolean;
    isAutoScrollMap               : boolean;
    isUnitFlickeringOnFullEnergy  : boolean;
    isReplayResultVisible         : boolean;
    canAcceptNotFollowingMessages : boolean;
    unitMoveAniSpeedMultiplierPct : number;
    isScreenVibrationEnabled      : boolean;
    lobbyBgmCode                  : number;
    mapEditorBgmCode              : number;
    mapEditorAutoSaveTime         : number | null;
    opacitySettings               : AuthUserOpacitySettingsSnapshot | null;
    coBgmSettings                 : readonly AuthUserCoBgmSettingSnapshot[];
}>;

export type AuthUserRecordsSlice = Readonly<{
    mapRatings             : readonly AuthUserMapRatingSnapshot[];
    cawHighScores          : readonly AuthUserCawHighScoreSnapshot[];
    canRegisterAutoTourney : boolean;
}>;

export type AuthUserSnapshot = Readonly<{
    auth       : AuthUserAuthSlice;
    profile    : AuthUserProfileSlice;
    privileges : AuthUserPrivilegesSlice;
    settings   : AuthUserSettingsSlice;
    relations  : AuthUserRelationsSlice;
    records    : AuthUserRecordsSlice;
    revision   : number;
}>;

// 输入类型对新增字段与 records 保持可选（向后兼容既有测试夹具；未传时保持 prev 引用，不会覆盖已有数据）
export type AuthUserProfileProjectionInput = Omit<AuthUserProfileSlice, "ownMedalArray"> & {
    ownMedalArray? : readonly AuthUserMedalSnapshot[];
};
export type AuthUserPrivilegesProjectionInput = Omit<AuthUserPrivilegesSlice, "canLogin" | "canChat"> & {
    canLogin? : boolean;
    canChat?  : boolean;
};
export type AuthUserSettingsProjectionInput = Omit<AuthUserSettingsSlice, "coBgmSettings"> & {
    coBgmSettings? : readonly AuthUserCoBgmSettingSnapshot[];
};

export interface AuthUserProjectionInput {
    auth               : AuthUserAuthSlice;
    profile            : AuthUserProfileProjectionInput;
    privileges         : AuthUserPrivilegesProjectionInput;
    settings           : AuthUserSettingsProjectionInput;
    relations?         : AuthUserRelationsSlice;
    records?           : AuthUserRecordsSlice;
    forceBumpRevision? : boolean;
}
```

> [!NOTE]
> 默认初值：`_INITIAL_PRIVILEGES` 中 `canLogin: false, canChat: false`（与现有未登录全 `false` 语义一致）；`_INITIAL_PROFILE.ownMedalArray = Object.freeze([])`；`_INITIAL_SETTINGS.coBgmSettings = Object.freeze([])`；`_INITIAL_RECORDS = Object.freeze({ mapRatings: Object.freeze([]), cawHighScores: Object.freeze([]), canRegisterAutoTourney: false })`。

#### 6.1.2 排序归一化与结构共享比对规则

所有集合在对比前**先规范化排序再浅比**，确保数组顺序变动或调用方原地突变均不会破坏快照不可变性与引用复用：

- `ownMedalArray`：按 `(medalId - b.medalId) || (obtainTimestamp - b.obtainTimestamp) || ((expireTimestamp ?? -1) - (b.expireTimestamp ?? -1))` 排序，每项克隆冻结为 `{ medalId, obtainTimestamp, expireTimestamp }`。
- `coBgmSettings`：按 `coCategoryId` 升序排列，每项的 `bgmCodeArray` 独立克隆冻结（**保留** BGM 播放列表原始顺序，不重排 `bgmCodeArray`）。
- `mapRatings`：按 `normalMapId` 升序排列，每项克隆冻结为 `{ normalMapId, rating }`。
- `cawHighScores`：按 `(campaignId - b.campaignId) || (campaignMapId - b.campaignMapId) || (campaignMapRevision - b.campaignMapRevision) || configVersion.localeCompare(...)` 排序，每项克隆冻结为 `{ campaignId, campaignMapId, campaignMapRevision, configVersion, highScore }`。
- 省略可选字段（`next.profile.ownMedalArray === undefined`、`next.privileges.canLogin === undefined`、`next.privileges.canChat === undefined`、`next.settings.coBgmSettings === undefined`、`next.records === undefined`）时**原样沿用 `prev` 值与引用**，避免旧部分调用方把已投影数据意外清空。
- `applyProjection()` 仅在 `!next.forceBumpRevision && 6 个切片全 Object.is` 时返回 `prev`（零通知、零 `revision` 递增）。

### 6.2 [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts)

1. 移除 `_syncAuthUserStore(forceBumpRevision = false)`（[L169](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L169)）的参数，固定签名 `function _syncAuthUserStore(): void`。
2. 完整投影新增字段（全部纯原始值，零 Proto 实例）：
   - `profile.ownMedalArray`：
     ```ts
     (getSelfUserComplexInfo()?.getUserMedalInfo()?.getOwnMedalArray() ?? []).map(item => ({
         medalId         : item.getMedalId(),
         obtainTimestamp : item.getObtainTimestamp(),
         expireTimestamp : item.getExpireTimestamp() ?? null,
     }))
     ```
   - `privileges.canLogin`：`!!privilege?.getCanLogin()`
   - `privileges.canChat`：`!!privilege?.getCanChat()`
   - `settings.coBgmSettings`：
     ```ts
     (getSelfSettings()?.getCoBgmSettings() ?? []).map(item => ({
         coCategoryId : item.getCoCategoryId() ?? 0,
         bgmCodeArray : item.getBgmCodeArray(),
     }))
     ```
   - `records`：
     ```ts
     records : {
         mapRatings : (getSelfUserComplexInfo()?.getUserMapRatingArray() ?? [])
             .filter(item => item.getNormalMapId() != null)
             .map(item => ({
                 normalMapId : item.getNormalMapId()!,
                 rating      : item.getRating() ?? null,
             })),
         cawHighScores : (getSelfUserComplexInfo()?.getUserWarStatistics()?.getCawArray() ?? []).map(item => ({
             campaignId          : item.getCampaignId(),
             campaignMapId       : item.getCampaignMapId(),
             campaignMapRevision : item.getCampaignMapRevision(),
             configVersion       : item.getConfigVersion() ?? "",
             highScore           : item.getHighScore() ?? null,
         })),
         canRegisterAutoTourney : checkCanRegisterAutoTourney(),
     }
     ```
3. 将全部 3 处 `_syncAuthUserStore(true)` 改为 `_syncAuthUserStore()`：
   - `setSelfCawHighScore`（[L572](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L572)）
   - `updateOnMsgUserSetMapRating`（[L798](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L798)）
   - `updateOnMsgUserSetCoBgmSettings`（[L831](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L831)）

> [!NOTE]
> `AppSessions_AuthUserStore.applyProjection` 的输入接口仍保留可选 `forceBumpRevision?: boolean`，仅禁止 `src/users/Model.ts` 在生产路径使用它（由 §7.1 的 AST 守卫永久锁死）。

---

## 7. 测试矩阵、AST 守卫与常见踩坑清单（决策 5A）

### 7.1 受影响测试文件精确矩阵（新建 1 + 扩展 6）

| 测试文件 | 变更类型 | 具体覆盖 / 适配要点 |
| :--- | :-: | :--- |
| `tests/common-model-clock.test.mjs` | **新建** | ① `init()` 幂等性（重复调用只建立 1 套 4 路句柄）；<br>② `GameHidden` 暂停全部 4 路时钟并保留 `_isTileAnimationEnabled` / `_isUnitAnimationEnabled`，`GameShown` 按期望标志恢复（且隐藏期手动调用 `stopTileAnimationTick()` 后恢复不再重开）；<br>③ `UnitFlashTick` 翻转去重：连续 60Hz 帧同一可见态仅派发 1 次；<br>④ 闪烁帧中（`_isUnitFlashVisible === true`）触发 `stopUnitAnimationTick()` 或 `GameHidden`，均立即复位为 `false` 并补发 `"UnitFlashTick"`；<br>⑤ `IconAnimationClockSnapshot` 隔离 100ms `gridAnimationTick`（触发 10 次 `gridAnimationTick` 时 `revision` 与监听器零变化）；<br>⑥ `resetForTest()` 清理全部定时器、通知监听与缓存，同时保留 `CoStatisticsResource` 注册 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | **新增 2 条 AST 守卫** | ① **零白名单 AST 守卫 1**：禁止 `src/users/Model.ts` 出现 `_syncAuthUserStore(true)` 或对象字面量属性 `forceBumpRevision: true`（含正/负合成用例，覆及 `globalThis`/变量别名以外的常见写法）；<br>② **零白名单 AST 守卫 2**：禁止 `src/common/model/CommonModel.ts` 出现未赋值的裸 `setInterval(...)` / `globalThis.setInterval(...)` / `window.setInterval(...)` `ExpressionStatement`（附正/负合成用例，允许赋值给变量/属性以保存句柄） |
| [tests/visual-assets-sprite-manifest.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs) | 适配 + 扩展 | ① 适配 [L180](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs#L180), [L248](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs#L248), [L267](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs#L267) 既有 `assert.deepEqual` 期望补齐 `sheetW` / `sheetH`（真实图集为具体整数、无 `meta` 夹具为 `null`）；<br>② 校验全部 **116** 份真实图集 `meta.sheetsize` 均被正确解析为正整数；<br>③ 覆盖畸形 `sheetsize`（`"0x10"`、`"abc"`、`"12.5x20"`、`123`）安全降级 `null`；<br>④ 覆盖 `getSnapshot()` / `subscribe()`：初始化、加载新图集、重复加载零重复通知、`setAssetTransport` 保留监听与 `resetForTest()` 归零清监听；<br>⑤ 维持 `SyntheticModule(['Helpers_AssetLoader', 'Logger'])` 零额外依赖通过 |
| [tests/timer-heartbeat.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/timer-heartbeat.test.mjs) | 扩展 | 覆盖 `Timer_TimerModel.getSnapshot()` / `subscribe()`：初始 `{ serverTimestamp: 0, isSynced: false, revision: 0 }`、首次心跳同步、每秒 tick 递增、`<= 3s` 误差零通知、`> 3s` 纠偏更新、`resetForTest()` 复位与清监听 |
| [tests/panel-override-registry.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/panel-override-registry.test.mjs) | 扩展 | 覆盖 `getSnapshot()` / `subscribe()`：字典序排序与冻结、注册/token 注销/`unregisterOverride` 更新、stale token 与缺失键零通知、`subscribeChange` 回调内读到最新快照、`resetForTest()` 保留监听且空表不冗余 bump `revision` |
| [tests/auth-user-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/auth-user-store.test.mjs) | 适配 + 扩展 | ① 适配初始快照与 `assertNoProtoInstances` 校验 `privileges.{canLogin,canChat}`、`profile.ownMedalArray`、`settings.coBgmSettings` 与新切片 `records.{mapRatings,cawHighScores,canRegisterAutoTourney}` 全深冻结且零 Proto；<br>② 验证向后兼容（省略新可选输入字段与 `records?` 时保留 `prev`）；<br>③ 验证调用方突变防泄漏与排序稳定性（乱序传入返回同一引用，`bgmCodeArray` 内部顺序保留）；<br>④ 验证更新 `mapRatings`/`cawHighScores` 仅重建 `records`（`auth`/`profile`/`privileges`/`settings`/`relations` 全引用复用）；<br>⑤ 验证真实 `Users_Model` 经 `updateOnMsgUserSetMapRating`、`updateOnMsgUserSetCoBgmSettings`、`updateOnMsgCampaignGetScore`（无 `forceBumpRevision`）准确同步 Store |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | 扩展 | 断言 `AppCore.resetForTest()` 对称调用了 `Timer_TimerModel.resetForTest()` 与 `Common_Model_CommonModel.resetForTest()` |

### 7.2 常见踩坑检查清单（8 条）

1. **`SpriteManifest` 既有 `assert.deepEqual`**：`tests/visual-assets-sprite-manifest.test.mjs` 的 L180、L248、L267 均使用精确 `{ ...desc }` 对象比对，新增 `sheetW`/`sheetH` 后必须同步更新期望值；且不得为 `SpriteManifest.ts` 引入任何新模块导入（否则破坏该文件的 `SyntheticModule(['Helpers_AssetLoader', 'Logger'])` 用例）。
2. **`CommonModel` 未 `init()` 独立启停**：部分单测可能直接调用 `startTileAnimationTick()` / `startUnitAnimationTick()` 而不调 `init()`，须保持 `_isGameHidden === false` 时可立即启动。
3. **`CommonModel` 闪光白帧防卡死**：`_isUnitFlashVisible` 为 `true` 时停播或切 `GameHidden`，若不补发 `"UnitFlashTick"`，棋盘 `UnitView` 的 `_imgFlash` 会停留在显示状态。
4. **`CommonModel` 隐藏期手动切换偏好**：若页面在 `GameHidden` 期间玩家通过设置页关闭了单位/地形动画，仅更新 `_isUnitAnimationEnabled = false` / `_isTileAnimationEnabled = false` 与快照，切回 `GameShown` 后绝不可重新拉起已关闭的循环。
5. **`PanelOverrideRegistry` L11 < L16 TDZ 陷阱**：绝不能为了复用 `createExternalStore` 而导入 `AuxiliaryTypes_ExternalStore`，也绝不能改动 `src/internal.ts` 导出顺序；且 `resetForTest()` 必须保留 `_changeListeners` 与 `_snapshotListeners`。
6. **`AppCore.resetForTest()` Mock 兼容性**：调用 `Timer_TimerModel.resetForTest?.()` 与 `Common_Model_CommonModel.resetForTest?.()` 须保留可选链，以免破坏未补齐 `resetForTest` 的精简测试桩。
7. **`AuthUserStore` `bgmCodeArray` 顺序语义与零 Proto**：`coBgmSettings` 外层按 `coCategoryId` 排序，但每条内部的 `bgmCodeArray` 代表玩家自定义播放列表顺序，**禁止**对 `bgmCodeArray` 做数值排序；所有对象/数组均须克隆并 `Object.freeze`。
8. **红线坚守**：严禁修改三份 Barrel 导出顺序；严禁触碰 `DomainReadModelRegistry`（`84`）、Push（`23/97`）、`CommonBlockPanel`（`8` 文件白名单）与既有 AST 守卫。

---

## 8. 分阶段实施与验收计划

### Phase 1：`VisualAssets_SpriteManifest` + `Common_Model_CommonModel`（+ `AppCore` 接线）

- 修改 [src/visualAssets/SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts)（解析 `meta.sheetsize`、`sheetW`/`sheetH`、零依赖 `getSnapshot()`/`subscribe()`）。
- 修改 [src/common/model/CommonModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/model/CommonModel.ts)（4 路时钟句柄收敛、幂等 `init()`、`GameHidden`/`GameShown` 自动暂停恢复、`UnitFlashTick` 翻转去重、停播/暂停复位、`resetForTest()`、`IconAnimationClockSnapshot`）。
- 修改 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)（`resetForTest()` 接入 `Common_Model_CommonModel.resetForTest?.()`）。
- 检查：`npm run check` 通过。

### Phase 2：`Timer_TimerModel`（+ `AppCore` 接线）+ `UiBridges_PanelOverrideRegistry`

- 修改 [src/timer/TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts)（精简 `TimerSnapshot`、`getSnapshot()`/`subscribe()`、`resetForTest()` 复位 Store）。
- 修改 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)（`resetForTest()` 接入 `Timer_TimerModel.resetForTest?.()`）。
- 修改 [src/uiBridges/PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)（零依赖字典序冻结 `PanelOverrideSnapshot`、`getSnapshot()`/`subscribe()`、`resetForTest()` 语义）。
- 检查：`npm run check` 通过。

### Phase 3：`AppSessions_AuthUserStore` + `src/users/Model.ts`

- 修改 [src/appSessions/AuthUserStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthUserStore.ts)（补全 `privileges.{canLogin,canChat}`、`profile.ownMedalArray`、`settings.coBgmSettings` 与新切片 `records`，完成排序归一化与深冻结）。
- 修改 [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts)（全量投影新增字段，移除 `_syncAuthUserStore` 形参，清零 L572/L798/L831 全部 3 处 `_syncAuthUserStore(true)`）。
- 检查：`npm run check` 通过。

### Phase 4：AST 守卫、单测、Lint、构建与真实 Chrome 3 场景冒烟 E2E 验收

依次运行自动化基线（Windows PowerShell，各命令独立执行并检查 `$LASTEXITCODE`）：

1. `npm run check`（`tsc --noEmit`）
2. `node --experimental-vm-modules --test tests/common-model-clock.test.mjs tests/infra-egret-boundary.test.mjs tests/visual-assets-sprite-manifest.test.mjs tests/timer-heartbeat.test.mjs tests/panel-override-registry.test.mjs tests/auth-user-store.test.mjs tests/app-core-bootstrap.test.mjs`
3. `npm test`（含 `domain-read-models-lifecycle` `84` 项、`ws-rpc-manager` `23/97` 项、`constant-map-inlining` 等全量回归）
4. `npm run testEgretCircleRef`
5. `npx eslint src/visualAssets/SpriteManifest.ts src/common/model/CommonModel.ts src/timer/TimerModel.ts src/uiBridges/PanelOverrideRegistry.ts src/appSessions/AuthUserStore.ts src/users/Model.ts src/appSessions/AppCore.ts`
6. `npm run build`（验证 `tsc && vite build` 成功产出）

**真实 Chrome 3 场景冒烟 E2E 验收表**：

> [!IMPORTANT]
> 按本机调试规则，执行 E2E 时优先使用 **`chrome-devtools-local` MCP**（连接 `http://127.0.0.1:9222`），不静默回退至内置 `browser` subagent。验收结束关闭临时标签页、清除临时状态并停止临时后台服务。

| 场景 | 验证步骤 | 预期结果 |
| :-: | :--- | :--- |
| 1 | **启动/登录/战局时钟与 `AuthUserStore` 投影（`vite dev`）**：完整启动并登录进入单人战局或回放，检查 `Timer_TimerModel.getSnapshot()` 随秒递增、`Common_Model_CommonModel.getIconAnimationSnapshot()` 正常推进、`AppSessions_AuthUserStore.getSnapshot()` 包含完整的 `canLogin`/`canChat`/`ownMedalArray`/`coBgmSettings`/`records` 且零 Proto 实例 | 动画、满能量闪烁与服务器秒级倒计时均正常；`AuthUserStore` 6 切片冻结且 Console 零运行期错误 |
| 2 | **`GameHidden` / `GameShown` 切后台暂停与恢复（`vite dev`）**：战局内触发隐藏事件，验证 `isPaused: true`、`isUnitFlashVisible: false` 且 4 路动画时钟停跳；等待数秒后触发恢复事件，验证时钟按用户偏好恢复且无白帧卡死 | 暂停期零 tick 推进、恢复后无缝续播，单位动画与闪烁视觉正常 |
| 3 | **`SpriteManifest` 真实图集尺寸校验与 `vite preview` 生产包回归**：① `vite dev` 下核验真实加载的 `common_json` / `unit_*` / `tileBase_*` 帧返回正整数 `sheetW`/`sheetH` 且与对应 WebP `naturalWidth`/`naturalHeight` 完全一致；② `vite preview` 生产包跑通冷启动 → 登录 → 大厅 → 战局 | `sheetW`/`sheetH` 与真实纹理尺寸 100% 吻合；生产包零回归、Console 零 JS/应用运行期错误 |

### Phase 4 验收结果记录（2026-12-30）

- **关联提交与运行环境**：
  - 提交范围：`45c6bc4d`（设计文档）、`d49ffe9a`（Phase 1：`SpriteManifest` `meta.sheetsize`/快照与 `CommonModel` 动画时钟收敛 + `AppCore.resetForTest()` 接线）、`0c7df21f`（Phase 2：`TimerModel` 与 `PanelOverrideRegistry` 快照 + `AppCore.resetForTest()` 接线）、`df1e40f6`（Phase 3：`AuthUserStore` 6 切片投影补全并消除 `Users_Model` 全部 3 处 `_syncAuthUserStore(true)`），以及本次 Phase 4（修复 `CommonModel.ts` 既有 27 处 `object-shorthand` ESLint 错误、`tests/infra-egret-boundary.test.mjs` 新增 2 条零白名单 AST 守卫及正负合成用例 + 本验收记录）。
  - 浏览器与工具：`chrome-devtools-local` MCP（`http://127.0.0.1:9222`），`Chrome/159.0.0.0`（Windows x64）；未改动 `src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`、`TinyWarsGameServerCs`、`TinyWarsExternals`、`README.md`、`AGENTS.md` 或任何生成产物。
  - 服务配置：复用预存 MySQL `3306`、预存 Vite dev（`5173`/`5174`）与调试 Chrome `9222`；验收期临时启动并清理 `Twgs.MainServer`（`dotnet run --no-build`，`ws://127.0.0.1:4000` / Orleans `11111`/`30001`）、纯净 Vite dev（`http://127.0.0.1:5175/`）与 `vite preview`（`http://127.0.0.1:4173/`）。
- **自动化基线验证（全部退出码 `0`）**：
  - `npm run check`（`tsc --noEmit`）：通过（`0` 错误，`19s`）。
  - 专项 7 文件测试（`common-model-clock`、`infra-egret-boundary`、`visual-assets-sprite-manifest`、`timer-heartbeat`、`panel-override-registry`、`auth-user-store`、`app-core-bootstrap`）：**90 / 90** 通过（`50.00s`）。
  - `npm test`：**987 / 987** 通过，`0` 失败、`0` 跳过（`167.66s`）；红线不变：`DomainReadModelRegistry` **84** 项、客户端 Push 监听 **23** 文件 / **97** 条唯一消息、`CommonBlockPanel` **8** 文件白名单、`inlineConstantMapsPlugin` 守卫，以及本次新增 `Users_Model.ts` 零 `_syncAuthUserStore(true)`/`forceBumpRevision: true` 与 `CommonModel.ts` 零未保存句柄裸 `setInterval` 守卫（均含正负合成用例）全部通过。
  - `npm run testEgretCircleRef`：**7 / 7** 通过（`12.63s`）。
  - `npx eslint`（全部 7 个修改源文件：`SpriteManifest.ts`、`CommonModel.ts`、`TimerModel.ts`、`PanelOverrideRegistry.ts`、`AuthUserStore.ts`、`users/Model.ts`、`AppCore.ts`）：**0 错误、0 警告**（已修复 `CommonModel.ts` 5 处既有对象字面量的 27 处 `object-shorthand` 报错，按 `eslint.config.ts` 规整为显式键值对与冒号对齐）。
  - `npm run build`（`tsc && vite build`）：成功（`vite v8.3.4`，`3239` modules transformed，`2.92s`）；主要产物：`rolldown-runtime-XKyaHtl9.js` `0.72 kB`（gz `0.42 kB`）、`index-ZBbTFO2N.js` `4.19 kB`（gz `1.85 kB`）、`board-DAirvlqK.js` `511.62 kB`（gz `137.26 kB`）、`legacy-DieGN6ig.js` `2,710.44 kB`（gz `408.18 kB`）、`core-a7h31rvx.js` `4,959.44 kB`（gz `733.20 kB`）、`AllSkins-BTNAzpvL.json` `1,777.54 kB`（gz `100.60 kB`）。
- **Chrome E2E 场景 1～3 实测结果**：
  - **场景 1（`vite dev` `http://127.0.0.1:5175/` + 本地服 `ws://127.0.0.1:4000` 启动/登录/战局时钟与 `AuthUserStore` 6 切片投影）**：
    - `#outLoadingLayer` 移除，内存重定向至本地服并游客登录（`userId: 1000035`，未打印或落盘任何 Token），经 Lobby 进入 `Replay #1`（`route: { type: "ReplayWar", replayId: 1 }`，`isTileTicking: true`、`isUnitTicking: true`）。
    - `Timer_TimerModel`：`Object.isFrozen === true`，`2.3s` 观察窗口 `serverTimestamp` `1798597598 → 1798597600`（`+2`）、`revision` `57 → 59`（`+2`）、`subscriberTicks === 2`。
    - `Common_Model_CommonModel`：`Object.isFrozen === true`，`1.6s` 观察窗口 `tileDelta === 8`、`unitDelta === 13`、`stateDelta === 2`、`gridDelta === 16`、`revisionDelta === 24`、`subscriberTicks === 24`（100ms 网格跳动与 `IconAnimationClockSnapshot` 完全隔离）。
    - `AppSessions_AuthUserStore`：完整 6 切片 `["auth","profile","privileges","settings","relations","records","revision"]`，`isLoggedIn: true`、`userId: 1000035`、`isSilentAccount: true`、`privileges.{canLogin: true, canChat: true}`、`profileOwnMedalCount: 0`、`settingsCoBgmCount: 0`、`records: { mapRatingsCount: 0, cawHighScoresCount: 0, canRegisterAutoTourney: false }`，`unfrozenPaths: []`、`protoViolations: []`。Console 错误消息：`0` 条。
  - **场景 2（`vite dev` `http://127.0.0.1:5175/` `GameHidden`/`GameShown` 切后台暂停与恢复）**：
    - 在 `Replay #1` 内通过 `requestAnimationFrame` 精确命中满能量闪光帧（`wasFlashVisibleBeforeHide: true`），派发 `Helpers_Compatibility` 监听的 `qbrowserVisibilityChange`（`hidden: true`）：立即触发 `flashDispatchesDuringHide === 1`，`isUnitFlashVisible: false`、`isTileTicking: false`、`isUnitTicking: false`、`isPaused: true`（`revision: 1040`）。
    - 保持隐藏 `2000ms`：`tile: 0`、`unit: 0`、`state: 0`、`grid: 0`、`revision: 0`，`stillPaused: true`、`flashStillFalse: true`。
    - 派发 `qbrowserVisibilityChange`（`hidden: false`）：立即恢复 `isPaused: false`、`isTileTicking: true`、`isUnitTicking: true`；续播 `1500ms` 后 `tile: 7`、`unit: 29`、`state: 2`、`grid: 15`、`revision: 24`；截图核实棋盘单位正常、无白帧卡死。
  - **场景 3（`SpriteManifest` 真实图集尺寸校验与 `vite preview` `http://127.0.0.1:4173/` 生产包回归）**：
    - **Part A（`vite dev` `http://127.0.0.1:5175/`）**：`VisualAssets_SpriteManifest` 订阅收到 `4` 次快照推进（`{ isInitialized: true, loadedSheetCount: 3, revision: 4 }`）；3 份真实图集帧全部 `kind: "sheetFrame"`、`isFrozen: true` 且 `sheetW`/`sheetH` 与磁盘 JSON 及 Chrome `Image.decode()` 后的 `naturalWidth`/`naturalHeight` 100% 一致：`common_json`（`1749×128`）、`unit_res01_ver01_json`（`1720×1720`）、`tileBase_res01_ver01_json`（`1015×1794`）。
    - **Part B（`vite preview` `http://127.0.0.1:4173/` 生产包）**：冷启动 `1280×720`、`#outLoadingLayer` 移除、`.egret-player` 保持 `position: "fixed"`；浏览器内经短生命周期 Cookie（立即清除，零 Token 字节落出浏览器）复用同游客账号 `Player_1000035`，内存重定向 WebSocket 至本地服，经真实 UI 点击跑通 **Login → Lobby → Multi Player → Replays → Replay #1（`mapId: 302`，`20×15`）→ Turn 1**，截图核实渲染正常。Console 共 `104` 条消息，**0** 条 JS/应用运行期错误（仅重定向前默认远端 `wss://ws_legacy.tinywars.online/` 握手报错 `3` 次）。
- **清理确认**：
  - 已清理 `5175` 与 `4173` 临时 `localStorage`/cookie，关闭临时标签页 `47`、`48`，仅保留预存标签页 `4`。
  - 已停止全部临时后台服务（`Twgs.MainServer` `4000`/`11111`/`30001`、`vite dev` `5175`、`vite preview` `4173`），核实上述端口均已释放，预存 `3306`/`5173`/`5174`/`9222` 保持正常。
  - 三仓（`TinyWarsClientInVite`、`TinyWarsExternals`、`TinyWarsGameServerCs`）无临时脚本、截图或多余日志落盘，未记录任何密钥或 Token。
