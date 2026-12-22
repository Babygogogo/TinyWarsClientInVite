# TinyWars AppScene 纯值化、ActiveWarStore 与无 URL 路由 NavigationStore 技术规格书

> **文档用途**：本文档为 TinyWars **引入 React + Tailwind 之前（阶段 A 第 4 点）**「`AppScene` 100% 纯 JSON 值化、`AppSessions_ActiveWarStore` 统一活跃战局真相源、`AppSessions_SessionDraftStore` 运行期草稿托管、无 URL 路由的 `AppSessions_NavigationStore` 双栈真相源（直接替换并删除 `AppSessions_SceneStore`）以及 `AppSessions_NavigationOverlayCoordinator`（`InputGate` + DOM `keydown` Escape 捕获解耦）」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 [AGENTS.md](../../AGENTS.md) 与本文档，即可按里程碑 **M1–M4** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：
> - **纳入范围（M1–M4）**：
>   1. **M1 — 纯值类型契约与两大伴生 Store（`ReplayFilterData`、`SceneTypes`、`ActiveWarStore`、`SessionDraftStore`）**：在 `src/auxiliaryTypes/ReplayFilter.ts` 增加 `ReplayFilterData` 及 `toPlainData` / `fromPlainData` 双向转换；在 `src/replayWar/Types.ts` 新增纯值 `ReplayListSceneOpenData`；重写 `src/appSessions/SceneTypes.ts`，将 21 个 `AppScene` 彻底纯 JSON 值化，并定义精简可扩展的 `NavOverlay` 联合原型与 `NavigationSnapshot`（拆分 `sceneRevision`、`overlayRevision` 与总 `revision`）；新增 `src/appSessions/ActiveWarStore.ts` 与 `src/appSessions/SessionDraftStore.ts` 并纳入 `src/internal.ts`。
>   2. **M2 — `NavigationStore` 双栈真相源（替换并删除 `SceneStore`）与 `NavigationOverlayCoordinator`**：新增 `src/appSessions/NavigationStore.ts`（维护 `mainStack` + `overlays` 双栈、`MAX_MAIN_STACK_DEPTH = 32`、精确去重与非持久化 overlay 清理语义），直接删除 `src/appSessions/SceneStore.ts`；新增 `src/appSessions/NavigationOverlayCoordinator.ts`（解耦 `Helpers_InputGate.pushModalBlocker()` 与 DOM capture phase `keydown` Escape 退栈处理）。
>   3. **M3 — 宿主、控制器、流程与旧面板同步层全量切流**：`Stages_BoardHost` 与 `AppSessions_WarSessionController` 改订 `AppSessions_ActiveWarStore`（彻底脱离导航层）；`Helpers_GameFlow` 遵循「先 `ActiveWarStore` 后 `NavigationStore`」写入顺序、根场景走 `resetTo`、大厅子场景走 `push`（`LobbyShell` 走 `replace(..., { forceNotify: true })`）、`MfrCreateSettings` 与 `RwReplayList` 接入草稿托管与纯值转换；`AppSessions_AppCore` 安装 `NavigationStore -> SessionDraftStore.retainOnly(...)` 自动草稿回收订阅；`UiBridges_LegacyScenePanelSync` 改订 `AppSessions_NavigationStore` 并按 `sceneRevision` 去重（杜绝 overlay 变更误触旧主面板重绘）。
>   4. **M4 — 测试套件全量迁移与边界守卫补充**：替换 `tests/app-scene-store.test.mjs` 为 `tests/navigation-store.test.mjs`，新增 `tests/active-war-store.test.mjs`、`tests/session-draft-store.test.mjs`、`tests/navigation-overlay-coordinator.test.mjs`；同步更新 `tests/app-core-bootstrap.test.mjs`、`tests/board-host.test.mjs`、`tests/board-camera-bridge.test.mjs`、`tests/war-session-controller.test.mjs` 与 `tests/infra-egret-boundary.test.mjs`。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件，不修改 `package.json`、`vite.config.ts`、`tsconfig.json`；
>   - 不改动 6 个领域 Model/Provider（`MpwModel`、`RwModel`、`HrwModel`、`SinglePlayerWars_ProviderForUnifiedWar`、`SinglePlayerWars_ProviderForDualWars`、`MeModel`）内部原有的 `_war` 字段及其 56 处域内引用；
>   - 不提前扩张 21 个既有 `AppScene` 之外的大厅一二级菜单（随未来 React 页面迁移批次按需增补，由 TypeScript `never` 穷尽检查兜底）；
>   - 不实现 `WarHudStore`、`ClockStore` 或领域 `CachedDataAccessor` 快照化；
>   - 不引入浏览器 URL 路由、`history.pushState` / `popstate` 监听或 `hashchange` 同步；
>   - 不修改 `src/uiBridges/CanvasSurfaceBridge.ts`、`src/stages/DomHost.ts`、`src/stages/StageManager.ts` 或 `src/helpers/PointerInput.ts`（已由 [dom-host-and-stage-scale-decoupling.md](./dom-host-and-stage-scale-decoupling.md) 完成）。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 8 条不变量已在方案对齐（`/grill-me`）阶段确认，实现期间必须严格遵守：

1. **零 React / 零边界越权**：
   - 所有新增模块均位于 `src/appSessions/`，自动被 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_PREFIXES` 覆盖。
   - 仅导出在 `src/internal.ts`，绝不加入 `src/internalLegacy.ts`，绝不依赖 `internalLegacy.ts`、`Egret_*`、`Stages_*`、`GamePanels_*`、`Ui_*` 或 React。
2. **单一导航真相源（直接删除 `SceneStore`）**：
   - 直接删除 `src/appSessions/SceneStore.ts`，全仓库源码与测试一次性切换为 `AppSessions_NavigationStore`。
   - 不保留 `@deprecated` 薄门面，避免双出口造成新代码混用或心智割裂。
3. **`AppScene` 与 `NavOverlay` 严格 100% 纯 JSON 值化**：
   - 零类实例、零函数、深度冻结、可无损通过 `JSON.stringify` / `JSON.parse` 往返序列化。
   - 5 个战局场景只保留标量元数据（`warId`、`slotIndex`、`replayId`、`isReview` 等），不携带 `war` 实例；
   - `MfrCreateSettings` 仅保留 `draftId: string`，不携带 `MfrRoomCreator` 实例；
   - `RwReplayList` 中的 `filter` 改为冻结纯数据 `ReplayFilterData | null`，不携带 `ReplayFilter` 类实例。
4. **`ActiveWarStore` 为单一活跃战局真相源（带 `kind` 的 discriminated union）**：
   - `ActiveWarStore` 持有 5 种 `kind` 的 `ActiveWarEntry` 联合类型（`"MultiPlayerWar" | "SinglePlayerWar" | "ReplayWar" | "HalfwayReplayWar" | "MapEditorWar"`），由 `Helpers_GameFlow` 在 `loadWar` / `_unloadAllWars` 时同步维护。
   - 保留 6 个域 Model/Provider 内部原有的 `_war` 字段不动（零风险影响网络消息回包与单人双战局 `innerWar` / `outerWar` 语义）。
   - **严格写入顺序**：进入战局或离开战局时，必须**先更新 `ActiveWarStore`，再更新 `NavigationStore`**，保证任何订阅 `NavigationStore` 的消费方（如 `LegacyScenePanelSync` 或未来 React 页面）在收到新场景通知的同一时刻读取 `ActiveWarStore` 一定是同步的最新战局。
5. **`SessionDraftStore` 托管运行期草稿并自动防泄漏**：
   - 托管 `MfrRoomCreator` 等跨场景可变草稿对象（大对象如 `SerialWar` 留在草稿 Store，绝不进入导航快照）。
   - 登出重置（`AppCore._resetToLogin()` / `AppCore.resetForTest()`）或任意 `NavigationStore` 状态变更导致某 `draftId` 不再被 `mainStack` 中任意场景引用时，自动通过 `SessionDraftStore.retainOnly(referencedDraftIds)` 回收，防止内存泄漏。
6. **`NavigationStore` 双栈语义与 Legacy 共存精确通知**：
   - `mainStack` 永不为空（初始为 `[{ type: "Boot" }]`），最大深度 `MAX_MAIN_STACK_DEPTH = 32`；当 `push` 导致长度超过上限时，保留 `mainStack[0]` 根场景并剔除 `mainStack[1]`（最旧中间帧）。
   - `NavigationSnapshot` 将版本号拆分为 `sceneRevision`、`overlayRevision` 与总 `revision`：
     - `LegacyScenePanelSync` **仅在 `sceneRevision` 变化时执行同步**，保证打开/关闭/弹出 `overlays` 绝不误触旧主面板重绘或 `closeAllPanelsExcept`。
   - `Helpers_GameFlow` 栈策略：
     - 根场景（`Login`、`Lobby`、5 类 `War`）走 `resetTo(scene)`：强制递增 `sceneRevision`，并自动清空 `persistAcrossScene !== true` 的 `overlays`；
     - 大厅子场景走 `push(scene, { onSameTop: "refresh" })`：默认值 `onSameTop = "noop"` 供未来 React 保持引用稳定，显式 `"refresh"` 则保持栈长不变并递增 `sceneRevision`；
     - `LobbyShell` 走 `replace(scene, { forceNotify: true })`：保证既有重复 `LobbyShell` 同步触发 `closeAllPanelsExcept` 零回归。
7. **`NavigationOverlayCoordinator` 的 `InputGate` 与 DOM `keydown` 捕获解耦**：
   - 只要 `overlays.some(v => v.blocking)` 为 `true`，协调器自动持有唯一一枚 `Helpers_InputGate.pushModalBlocker()`；当不存在阻塞型 overlay 或协调器卸载时配对释放。
   - **关键坑点规避**：`Helpers_InputGate.pushModalBlocker()` 内部会调用 `Keyboard_KbManager.pushBlocker()`，阻断所有经由 `Keyboard_KbManager` 注册的监听。因此 **Escape 退栈绝不能挂在 `Keyboard_KbManager` 上**，必须通过可注入的 `NavigationOverlayCoordinatorRuntimeAdapter` 直接监听 DOM `keydown`（**capture phase**）：
     - 忽略 `e.isComposing === true`、`e.repeat === true`、`e.defaultPrevented === true` 或 `e.key !== "Escape"`；
     - `overlays.length === 0` 时直接放行，对纯 Legacy 面板零干扰；
     - 顶层 `overlay.dismissibleByEscape === true` 时调用 `NavigationStore.closeOverlay(top.id)` 并调用 `e.preventDefault()` 与 `e.stopPropagation()`；
     - 顶层 `overlay.blocking === true && overlay.dismissibleByEscape === false` 时仅调用 `e.preventDefault()` 与 `e.stopPropagation()`（阻止事件穿透到底层），不关闭该 overlay。
8. **快照引用稳定性与测试完全可复位**：
   - 所有新增 Store 返回经 `Object.freeze` 冻结的不可变快照（`NavigationStore` 对 `scene`、`overlay`、`mainStack`、`overlays`、`params` 递归浅/深冻结）；无语义变化的操作必须复用旧引用、不递增版本号、不触发订阅通知。
   - 所有新增模块均提供 `resetForTest()`，确保 Node VM 测试用例间零状态残留。

---

## 2. 总体架构与依赖流图

### 2.1 状态源、宿主、Legacy 共存与未来 React 依赖流图

```mermaid
flowchart LR
    ExternalStore["AuxiliaryTypes_ExternalStore"]
    ReplayFilter["AuxiliaryTypes_ReplayFilter (ReplayFilterData)"]
    SceneTypes["AppSessions_SceneTypes"]
    ActiveWarStore["AppSessions_ActiveWarStore"]
    DraftStore["AppSessions_SessionDraftStore"]
    NavStore["AppSessions_NavigationStore"]
    OverlayCoord["AppSessions_NavigationOverlayCoordinator"]
    InputGate["Helpers_InputGate"]

    GameFlow["Helpers_GameFlow"]
    AppCore["AppSessions_AppCore"]
    BoardHost["Stages_BoardHost"]
    WarCtrl["AppSessions_WarSessionController"]
    LegacySync["UiBridges_LegacyScenePanelSync"]
    FutureReact["Future ReactUiShell"]

    ExternalStore --> ActiveWarStore
    ExternalStore --> NavStore
    ReplayFilter --> SceneTypes
    SceneTypes --> NavStore
    NavStore --> OverlayCoord
    InputGate --> OverlayCoord

    GameFlow -->|"1. setActiveWar / clearActiveWar"| ActiveWarStore
    GameFlow -->|"putMfrRoomCreator"| DraftStore
    GameFlow -->|"2. resetTo / push / replace"| NavStore

    AppCore -->|"subscribe: retainOnly(draftIds)"| NavStore
    AppCore -->|"reclaim unused drafts"| DraftStore

    ActiveWarStore -->|"war lifecycle"| BoardHost
    ActiveWarStore -->|"entry.kind listeners"| WarCtrl
    NavStore -->|"sceneRevision only"| LegacySync
    ActiveWarStore -->|"getActiveWarEntry"| LegacySync
    DraftStore -->|"getMfrRoomCreator"| LegacySync

    NavStore -->|"useSyncExternalStore"| FutureReact
    ActiveWarStore -->|"Future WarHudStore"| FutureReact
```

### 2.2 `GameFlow` 跳转时序与 `NavigationOverlayCoordinator` 键盘分流图

```mermaid
sequenceDiagram
    participant Caller as "Caller (UI / Controller)"
    participant GameFlow as "Helpers_GameFlow"
    participant Draft as "SessionDraftStore"
    participant ActiveWar as "ActiveWarStore"
    participant Nav as "NavigationStore"
    participant Board as "Stages_BoardHost"
    participant Sync as "LegacyScenePanelSync"

    Caller->>GameFlow: "gotoMultiPlayerWar(serialWar)"
    GameFlow->>GameFlow: "loadWar() & unload other models"
    GameFlow->>ActiveWar: "setActiveWar({ kind: MultiPlayerWar, war, warId })"
    ActiveWar-->>Board: "notify -> acquire lease & mount WarView"
    GameFlow->>Nav: "resetTo({ type: MultiPlayerWar, warId })"
    Nav-->>Draft: "retainOnly(referencedDraftIds)"
    Nav-->>Sync: "sceneRevision changed -> open Mpw HUD panels"
    Sync->>ActiveWar: "getActiveWarEntry() -> reads matched MpwWar"
```

```mermaid
flowchart TD
    KeyDown["DOM keydown (capture phase)"] --> Guard{"isComposing / repeat / defaultPrevented / key != Escape?"}
    Guard -->|"Yes"| PassThrough["Pass through"]
    Guard -->|"No"| CheckTop{"overlays.length > 0?"}
    CheckTop -->|"No"| PassThrough
    CheckTop -->|"Yes"| CheckDismiss{"top.dismissibleByEscape?"}
    CheckDismiss -->|"Yes"| CloseTop["closeOverlay(top.id) + preventDefault + stopPropagation"]
    CheckDismiss -->|"No"| CheckBlocking{"top.blocking?"}
    CheckBlocking -->|"Yes"| Swallow["preventDefault + stopPropagation (keep open)"]
    CheckBlocking -->|"No"| PassThrough
```

---

## 3. 详细模块设计（M1–M4）

### 3.1 M1：纯值类型契约、`ActiveWarStore` 与 `SessionDraftStore`

#### 3.1.1 `src/auxiliaryTypes/ReplayFilter.ts`
在保留既有 `ReplayFilter` 类及其全部字段与 `clone()` 方法的前提下，新增纯冻结数据类型与双向转换函数：
```ts
export type ReplayFilterData = Readonly<{
    replayId                 : number | null;
    normalMapId              : number | null;
    minMyRating              : number | null;
    globalRatingRange        : readonly number[] | null;
    userId                   : number | null;
    coCategoryId             : number | null;
    hasFog                   : boolean | null;
    gameMode                 : number | null;
    isFavorite               : boolean | null;
    minPlayersCountUnneutral : number | null;
    maxPlayersCountUnneutral : number | null;
    minMapWidth              : number | null;
    maxMapWidth              : number | null;
    minMapHeight             : number | null;
    maxMapHeight             : number | null;
    minRankScore             : number | null;
    maxRankScore             : number | null;
    minTurnsCount            : number | null;
    maxTurnsCount            : number | null;
    minWarOperationsCount    : number | null;
    maxWarOperationsCount    : number | null;
}>;

export function toPlainData(
    filter: AuxiliaryTypes_AuxiliaryTypes.Undefinable<ReplayFilter | ReplayFilterData>,
): ReplayFilterData | null;

export function fromPlainData(
    data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<ReplayFilterData | ReplayFilter>,
): ReplayFilter | null;
```
- **归一化约束**：
  - `toPlainData` 将所有 `undefined` 统一规整为 `null`，避免 `JSON.stringify` 丢键或深比较歧义；
  - `globalRatingRange` 若存在数组则复制并 `Object.freeze([...arr])`；若为 `undefined` / `null` 则置 `null`；
  - `toPlainData` 返回的对象本身通过 `Object.freeze` 冻结；
  - `fromPlainData` 接收 `null` / `undefined` 返回 `null`；接收 `ReplayFilter` 实例时返回 `filter.clone()`；接收纯数据时构造 `new ReplayFilter(...)` 并浅拷贝 `globalRatingRange`（`data.globalRatingRange ? [...data.globalRatingRange] : null`），保持旧面板完全兼容。

#### 3.1.2 `src/replayWar/Types.ts`
保留旧面板依赖的 `ReplayListOpenData`，新增纯值场景载荷类型：
```ts
export interface ReplayListOpenData {
    filter               : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_ReplayFilter.ReplayFilter>;
    usePreviousFilter    : boolean;
    usePreviousPageIndex : boolean;
}

export type ReplayListSceneOpenData = Readonly<{
    filter               : AuxiliaryTypes_ReplayFilter.ReplayFilterData | null;
    usePreviousFilter    : boolean;
    usePreviousPageIndex : boolean;
}>;
```

#### 3.1.3 `src/appSessions/SceneTypes.ts`
彻底移除所有运行期类实例导入（不再 `import type` 任何 `*War` 或 `MfrRoomCreator`）：
```ts
import type {
    ReplayWar_Types,
} from "../internal.ts";

export type AppScene =
    | { readonly type : "Boot" }
    | { readonly type : "Login" }
    | { readonly type : "Lobby" }
    | { readonly type : "LobbyShell" }
    | { readonly type : "MultiPlayerWar";    readonly warId : number | null }
    | { readonly type : "SinglePlayerWar";   readonly warId : number | null; readonly slotIndex : number | null }
    | { readonly type : "ReplayWar";         readonly replayId : number;     readonly warId : number | null }
    | { readonly type : "HalfwayReplayWar";  readonly warId : number | null }
    | { readonly type : "MapEditorWar";      readonly slotIndex : number;    readonly isReview : boolean }
    | { readonly type : "MpwMyWarList" }
    | { readonly type : "SpmWarList" }
    | { readonly type : "RwReplayList";      readonly openData : ReplayWar_Types.ReplayListSceneOpenData }
    | { readonly type : "WatchWarList" }
    | { readonly type : "McrRoomInfo";       readonly roomId : number }
    | { readonly type : "CcrRoomInfo";       readonly roomId : number }
    | { readonly type : "MfrRoomInfo";       readonly roomId : number }
    | { readonly type : "MfrCreateSettings"; readonly draftId : string }
    | { readonly type : "SrrCreateMapList" }
    | { readonly type : "CampaignCreateMaps"; readonly campaignId : number }
    | { readonly type : "RlwCampaignList" }
    | { readonly type : "RlwCamp" };

export type AppSceneType = AppScene["type"];

export type WarScene = Extract<
    AppScene,
    { type : "MultiPlayerWar" | "SinglePlayerWar" | "ReplayWar" | "HalfwayReplayWar" | "MapEditorWar" }
>;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export type NavOverlayPayload =
    | { readonly type : "AppDialog";   readonly dialogKey : string; readonly params? : Readonly<Record<string, JsonValue>> }
    | { readonly type : "Chat";        readonly channelId? : number | null; readonly targetId? : number | null }
    | { readonly type : "UserProfile"; readonly userId : number }
    | { readonly type : "Settings";    readonly initialTab? : string | null }
    | { readonly type : "CoInfo";      readonly coId : number; readonly configVersion? : string | null }
    | { readonly type : "WarMenu" };

export type NavOverlay = Readonly<{
    id                  : string;
    payload             : NavOverlayPayload;
    blocking            : boolean;
    dismissibleByEscape : boolean;
    persistAcrossScene  : boolean;
}>;

export type NavigationSnapshot = Readonly<{
    scene           : AppScene;
    mainStack       : readonly AppScene[];
    overlays        : readonly NavOverlay[];
    canGoBack       : boolean;
    sceneRevision   : number;
    overlayRevision : number;
    revision        : number;
}>;
```
- **纯值辅助函数**（同文件导出，供 `NavigationStore`、`AppCore` 与单测复用）：
  - `isWarScene(scene: AppScene): scene is WarScene`
  - `deepFreezePlainValue<T>(value: T): T`（对普通对象与数组递归 `Object.freeze`，若遇非法非 JSON 值如函数/类实例则抛错或由 `assertPlainJsonSerializable` 校验）
  - `freezeScene(scene: AppScene): AppScene`（按 `scene.type` 显式重建并冻结纯字段，剔除潜在多余属性）
  - `freezeOverlay(overlay: NavOverlay): NavOverlay`（校验非空 `id`、规整布尔默认值并深度冻结 `payload`）
  - `areJsonValuesEqual(a: unknown, b: unknown): boolean`（深度值等价比较，处理 `Object.is`、数组长度/元素、普通对象键集合）
  - `areScenesEqual(a: AppScene, b: AppScene): boolean`
  - `areOverlaysEqual(a: NavOverlay, b: NavOverlay): boolean`
  - `extractReferencedDraftIds(mainStack: readonly AppScene[]): ReadonlySet<string>`（扫描所有 `MfrCreateSettings` 收集 `draftId`）

- *说明*：`NavOverlayPayload` 首期收敛 6 种高确定性弹层，后续迁 React 弹层时按需新增分支，TypeScript `never` 检查保证分发器不会漏配。

#### 3.1.4 `src/appSessions/ActiveWarStore.ts`（新增）
```ts
import {
    AuxiliaryTypes_ExternalStore,
    type HalfwayReplayWar_Model_HrwWar,
    type MapEditor_Models_MeWar,
    type MultiPlayerWar_Model_MpwWar,
    type ReplayWar_Model_RwWar,
    type SinglePlayerWars_War,
} from "../internal.ts";

export type ActiveWarEntry =
    | Readonly<{ kind : "MultiPlayerWar";   war : MultiPlayerWar_Model_MpwWar.MpwWar;     warId : number | null }>
    | Readonly<{ kind : "SinglePlayerWar";  war : SinglePlayerWars_War.War;               warId : number | null; slotIndex : number | null }>
    | Readonly<{ kind : "ReplayWar";        war : ReplayWar_Model_RwWar.RwWar;            replayId : number;     warId : number | null }>
    | Readonly<{ kind : "HalfwayReplayWar"; war : HalfwayReplayWar_Model_HrwWar.HrwWar;   warId : number | null }>
    | Readonly<{ kind : "MapEditorWar";     war : MapEditor_Models_MeWar.MeWar;           slotIndex : number;    isReview : boolean }>;

export type ActiveWar = ActiveWarEntry["war"];

export type ActiveWarSnapshot = Readonly<{
    entry    : ActiveWarEntry | null;
    revision : number;
}>;

export type ActiveWarListener =
    AuxiliaryTypes_ExternalStore.StoreListener<ActiveWarSnapshot>;

export function getSnapshot(): ActiveWarSnapshot;
export function getActiveWarEntry(): ActiveWarEntry | null;
export function getActiveWar(): ActiveWar | null;
export function setActiveWar(entry: ActiveWarEntry): ActiveWarSnapshot;
export function clearActiveWar(): ActiveWarSnapshot;
export function subscribe(listener: ActiveWarListener): () => void;
export function resetForTest(): void;
```
- **状态等价性与冻结约束**：
  - `entry` 外层包装对象必须 `Object.freeze`（注意：**绝不能冻结 `entry.war` 实例本身**，因为 `war` 是可变运行期模型）；
  - `setActiveWar(entry)` 若 `prev.entry` 与 `entry` 的 `kind`、`war` 引用及全部标量字段完全一致，直接返回 `prev`（不递增 `revision`、不通知）；
  - `clearActiveWar()` 若 `prev.entry === null`，直接返回 `prev`；
  - `resetForTest()` 调用 `_store.reset(true)`（重置为 `{ entry: null, revision: 0 }` 并清空订阅者）。

#### 3.1.5 `src/appSessions/SessionDraftStore.ts`（新增）
```ts
import type {
    MultiFreeRoom_Model_MfrRoomCreator,
} from "../internal.ts";

export type SessionDraftEntry =
    | { readonly kind : "mfrRoomCreator"; readonly value : MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator };

export function putMfrRoomCreator(
    roomCreator: MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator,
    preferredDraftId?: string,
): string;
export function getMfrRoomCreator(
    draftId: string,
): MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator | null;
export function hasDraft(draftId: string): boolean;
export function remove(draftId: string): boolean;
export function retainOnly(keepIds: ReadonlySet<string>): number;
export function clearAll(): void;
export function getDraftCount(): number;
export function resetForTest(): void;
```
- **ID 生成与清理约束**：
  - 未传 `preferredDraftId` 时使用模块内单调递增计数器生成确定性字符串 `mfr-draft-${++_nextDraftSeq}`（零 `crypto.randomUUID` 依赖，方便 Node VM 单测与日志可读）；
  - `retainOnly(keepIds)` 删除不在 `keepIds` 中的全部条目并返回删除数量；
  - `resetForTest()` 清空 Map 并归零 `_nextDraftSeq = 0`。

---

### 3.2 M2：`NavigationStore` 双栈真相源与 `NavigationOverlayCoordinator`

#### 3.2.1 `src/appSessions/NavigationStore.ts`（新增，取代并删除 `src/appSessions/SceneStore.ts`）
- **核心常量与选项类型**：
  ```ts
  export const MAX_MAIN_STACK_DEPTH = 32;

  export interface PushSceneOptions {
      /**
       * 当目标场景与当前栈顶深等价时的行为：
       * - "noop"（默认）：跳过更新，保持快照引用稳定（适合未来 React）；
       * - "refresh"：保持栈长不变，但递增 sceneRevision 并通知订阅者（适合 Legacy 子场景重复进入刷新）。
       */
      readonly onSameTop?: "noop" | "refresh";
  }

  export interface ReplaceSceneOptions {
      /** 为 true 时即使目标场景与栈顶深等价也强制递增 sceneRevision 并通知（如重复进入 LobbyShell）。 */
      readonly forceNotify?: boolean;
  }

  export interface ResetSceneOptions {
      /** 为 true 时保留所有现有 overlay；默认 false（仅保留 persistAcrossScene === true 的 overlay）。 */
      readonly preserveAllOverlays?: boolean;
  }

  export interface OpenOverlayOptions {
      readonly id?                  : string;
      readonly blocking?            : boolean;
      readonly dismissibleByEscape? : boolean;
      readonly persistAcrossScene?  : boolean;
  }

  export type NavigationListener =
      AuxiliaryTypes_ExternalStore.StoreListener<AppSessions_SceneTypes.NavigationSnapshot>;
  ```
- **导出 API**：
  ```ts
  export function getSnapshot(): AppSessions_SceneTypes.NavigationSnapshot;
  export function getCurrentScene(): AppSessions_SceneTypes.AppScene;
  export function getMainStack(): readonly AppSessions_SceneTypes.AppScene[];
  export function getOverlays(): readonly AppSessions_SceneTypes.NavOverlay[];
  export function canGoBack(): boolean;
  export function subscribe(listener: NavigationListener): () => void;

  export function push(
      scene    : AppSessions_SceneTypes.AppScene,
      options? : PushSceneOptions,
  ): AppSessions_SceneTypes.NavigationSnapshot;
  export function replace(
      scene    : AppSessions_SceneTypes.AppScene,
      options? : ReplaceSceneOptions,
  ): AppSessions_SceneTypes.NavigationSnapshot;
  export function pop(): AppSessions_SceneTypes.NavigationSnapshot;
  export function resetTo(
      scene    : AppSessions_SceneTypes.AppScene,
      options? : ResetSceneOptions,
  ): AppSessions_SceneTypes.NavigationSnapshot;

  export function openOverlay(
      payload  : AppSessions_SceneTypes.NavOverlayPayload,
      options? : OpenOverlayOptions,
  ): string;
  export function closeOverlay(id: string): boolean;
  export function popOverlay(): boolean;
  export function clearOverlays(options?: { readonly includePersistent?: boolean }): number;

  export function resetForTest(): void;
  ```
- **关键行为规范**：
  1. **初始快照**：`mainStack = Object.freeze([freezeScene({ type: "Boot" })])`、`overlays = Object.freeze([])`、`canGoBack = false`、`sceneRevision = 0`、`overlayRevision = 0`、`revision = 0`。
  2. **`push(scene, options)`**：
     - 先用 `freezeScene(scene)` 校验并冻结；
     - 若与栈顶 `areScenesEqual`：`"noop"`（默认）直接返回 `prev`；`"refresh"` 替换栈顶引用（可选复用旧 `scene` 引用）、`sceneRevision + 1`、`revision + 1`、`overlayRevision` 不变；
     - 否则压入栈顶；若长度 `> MAX_MAIN_STACK_DEPTH`，按 `[nextStack[0], ...nextStack.slice(nextStack.length - (MAX_MAIN_STACK_DEPTH - 1))]` 保留根场景 `mainStack[0]` 并剔除 `mainStack[1]` 等最旧中间帧；
     - 切换主场景不自动清空 `persistAcrossScene === true` 的 overlay（是否清空普通 overlay？**规范**：`push` / `replace` / `pop` / `resetTo` 均只清理 `persistAcrossScene === false` 的 overlay，除非显式传 `preserveAllOverlays: true`；若没有非持久化 overlay 被清理，`overlayRevision` 保持不变、`overlays` 数组复用旧引用）。
  3. **`replace(scene, options)`**：
     - 替换栈顶元素；若与栈顶深等价且 `!options?.forceNotify`，直接返回 `prev`；
     - 否则递增 `sceneRevision` 与 `revision`，并按相同规则清理非持久化 overlay（若有移除才递增 `overlayRevision`）。
  4. **`pop()`**：
     - 若 `mainStack.length <= 1`（无法继续回退），直接返回 `prev`（保证 `mainStack` 永不为空）；
     - 否则弹出栈顶，递增 `sceneRevision` 与 `revision`，清理非持久化 overlay（若有移除才递增 `overlayRevision`）。
  5. **`resetTo(scene, options)`**：
     - 将 `mainStack` 重置为 `[freezeScene(scene)]`、`canGoBack = false`；
     - **始终强制递增 `sceneRevision` 与 `revision`**（匹配原 `SceneStore.setScene` 对同类型根场景如重复 `Login`/`Lobby`/`War` 的通知语义）；
     - 默认清理非持久化 overlay（`preserveAllOverlays === true` 时全部保留）。
  6. **`openOverlay(payload, options)`**：
     - 默认值：`blocking = true`、`dismissibleByEscape = true`、`persistAcrossScene = false`；
     - 若传入 `options.id` 且已存在同 `id` overlay，则将该条目移至栈顶并更新其属性与 `payload`（无变化时直接返回 `id` 不通知）；
     - 未传 `options.id` 时生成 `overlay-${++_nextOverlaySeq}`；
     - **只递增 `overlayRevision` 与总 `revision`，绝不递增 `sceneRevision`**（避免 `LegacyScenePanelSync` 误同步）。
  7. **`closeOverlay(id)` / `popOverlay()` / `clearOverlays(options)`**：
     - 仅在确实移除了至少一个 overlay 时递增 `overlayRevision` 与总 `revision`，并返回 `true` / 移除数量；`sceneRevision` 保持不变。
  8. **`resetForTest()`**：
     - 重置 `_store.reset(true)` 并归零 `_nextOverlaySeq = 0`。

#### 3.2.2 `src/appSessions/NavigationOverlayCoordinator.ts`（新增）
- **职责**：将 `NavigationStore.overlays` 状态翻译为两个全局副作用——`Helpers_InputGate.pushModalBlocker()` 与 DOM capture phase `keydown` 的 Escape 栈顶消费。
- **接口与适配器**：
  ```ts
  import {
      AppSessions_NavigationStore,
      Helpers_InputGate,
  } from "../internal.ts";

  export interface EscapeKeyEventLike {
      readonly key              : string;
      readonly isComposing?     : boolean;
      readonly repeat?          : boolean;
      readonly defaultPrevented?: boolean;
      preventDefault            : () => void;
      stopPropagation           : () => void;
  }

  export interface NavigationOverlayCoordinatorRuntimeAdapter {
      pushModalBlocker       : () => () => void;
      addCaptureKeydown      : (handler: (event: EscapeKeyEventLike) => void) => () => void;
  }

  export function install(): () => void;
  export function isInstalled(): boolean;
  export function setRuntimeAdapterForTest(
      adapter: Partial<NavigationOverlayCoordinatorRuntimeAdapter> | null,
  ): void;
  export function resetForTest(): void;
  ```
- **默认运行时适配器**：
  - `pushModalBlocker`: `() => Helpers_InputGate.pushModalBlocker()`；
  - `addCaptureKeydown`: 若 `typeof document !== "undefined" && typeof document.addEventListener === "function"`，注册 `document.addEventListener("keydown", handler, { capture: true })` 并返回幂等移除函数；无 DOM 环境（Node VM）返回 no-op。
- **核心同步逻辑**：
  1. **阻塞令牌配对**：
     - 每次 `NavigationStore` 更新时计算 `shouldBlock = snapshot.overlays.some(v => v.blocking)`；
     - `shouldBlock && _releaseModalBlocker == null` -> `_releaseModalBlocker = _runtimeAdapter.pushModalBlocker()`；
     - `!shouldBlock && _releaseModalBlocker != null` -> 释放并置 `null`。
  2. **Escape 捕获分流**（**不经过 `Keyboard_KbManager`**）：
     ```ts
     function _onCaptureKeydown(event: EscapeKeyEventLike): void {
         if ((event.key !== "Escape")
             || (event.isComposing === true)
             || (event.repeat === true)
             || (event.defaultPrevented === true)
         ) {
             return;
         }

         const overlays = AppSessions_NavigationStore.getOverlays();
         if (overlays.length === 0) {
             return;
         }

         const top = overlays[overlays.length - 1];
         if (top.dismissibleByEscape) {
             event.preventDefault();
             event.stopPropagation();
             AppSessions_NavigationStore.closeOverlay(top.id);
         } else if (top.blocking) {
             event.preventDefault();
             event.stopPropagation();
         }
     }
     ```
  3. **幂等 `install()` 与异常安全卸载**：重复调用返回同一个 `uninstall`；卸载时取消订阅、移除 DOM 监听并确保释放 `_releaseModalBlocker`。

---

### 3.3 M3：宿主、控制器、流程与旧面板同步层全量切流

#### 3.3.1 `src/stages/BoardHost.ts`
- 移除 `AppSessions_SceneStore` 与 `AppSessions_SceneTypes` 导入，改为导入 `AppSessions_ActiveWarStore`。
- 删除 `_extractWarFromScene`。
- `_syncActiveWar(entry: AppSessions_ActiveWarStore.ActiveWarEntry | null)`：直接取 `const nextWar = entry?.war ?? null`，其余租约、挂载、淡入、安全区、`BoardCameraBridge` 与 `CanvasSurfaceBridge.setBoardActive` 逻辑完全保持不变。
- `install()` 改为订阅 `AppSessions_ActiveWarStore.subscribe(snapshot => _syncActiveWar(snapshot.entry))`，并立即用 `AppSessions_ActiveWarStore.getActiveWarEntry()` 初始化同步一次。

#### 3.3.2 `src/appSessions/WarSessionController.ts`
- 移除 `AppSessions_SceneStore` 与 `AppSessions_SceneTypes` 导入，改为导入 `AppSessions_ActiveWarStore`。
- 删除 `_extractActiveWarScene`，内部 `_activeEntry: AppSessions_ActiveWarStore.ActiveWarEntry | null`。
- `_attachModeListeners(entry)` 改为按 `entry.kind` 分支（5 种 `kind` 精确对应现有监听表）。
- `install()` 订阅 `AppSessions_ActiveWarStore.subscribe(snapshot => _syncActiveWar(snapshot.entry))` 并立即同步当前状态。
- `getActiveWar()` 返回 `AppSessions_ActiveWarStore.getActiveWar()`（与 `_activeEntry?.war ?? null` 一致）。

#### 3.3.3 `src/helpers/GameFlow.ts`
严格遵循**「先更新 `ActiveWarStore`，再更新 `NavigationStore`」**与**纯值参数构造**规则：
- `_unloadAllWars()`：在卸载 6 个域 Model 之后调用 `AppSessions_ActiveWarStore.clearActiveWar()`。
- `getOngoingWar()`：优先返回 `AppSessions_ActiveWarStore.getActiveWar()`，若为空则保留现有域 Model 查询链作为兜底（兼容单测或绕过 `GameFlow` 直接 `loadWar` 的边界情形）。
- `gotoLogin()` / `gotoLobby()`：`_unloadAllWars()` -> `AppSessions_NavigationStore.resetTo({ type: "Login" | "Lobby" })`。
- 5 个战局跳转函数（均先 `ActiveWarStore.setActiveWar(...)` 再 `NavigationStore.resetTo(...)`）：
  1. `gotoMultiPlayerWar`：`setActiveWar({ kind: "MultiPlayerWar", war, warId: war.getWarId() })` -> `resetTo({ type: "MultiPlayerWar", warId: war.getWarId() })`；
  2. `gotoSinglePlayerWar`：`setActiveWar({ kind: "SinglePlayerWar", war, warId: war.getWarId(), slotIndex: war.getSaveSlotIndex() })` -> `resetTo({ type: "SinglePlayerWar", warId: war.getWarId(), slotIndex: war.getSaveSlotIndex() })`；
  3. `gotoReplayWar`：`setActiveWar({ kind: "ReplayWar", war, replayId: war.getReplayId(), warId: war.getWarId() })` -> `resetTo({ type: "ReplayWar", replayId: war.getReplayId(), warId: war.getWarId() })`；
  4. `gotoHalfwayReplayWar`：`setActiveWar({ kind: "HalfwayReplayWar", war, warId: war.getWarId() })` -> `resetTo({ type: "HalfwayReplayWar", warId: war.getWarId() })`；
  5. `gotoMapEditorWar`：`setActiveWar({ kind: "MapEditorWar", war, slotIndex: war.getMapSlotIndex(), isReview: war.getIsReviewingMap() })` -> `resetTo({ type: "MapEditorWar", slotIndex: war.getMapSlotIndex(), isReview: war.getIsReviewingMap() })`。
  - *已核实全部 Getter*：`BaseWar.War.getWarId(): number | null`、`SinglePlayerWars.War.getSaveSlotIndex(): number | null`、`RwWar.getReplayId(): number`、`MeWar.getMapSlotIndex(): number`、`MeWar.getIsReviewingMap(): boolean`。
- `_enterLobbySubScene(scene, strategy)`：
  - `LobbyShell`：`AppSessions_NavigationStore.replace(scene, { forceNotify: true })`；
  - 其余 11 个大厅子场景：`AppSessions_NavigationStore.push(scene, { onSameTop: "refresh" })`。
- `gotoMfrCreateSettingsPanel(warData)`：
  - 调用 `const draftId = AppSessions_SessionDraftStore.putMfrRoomCreator(roomCreator);`
  - 进入 `{ type: "MfrCreateSettings", draftId }`。
- `gotoRwReplayListPanel(openData)`：
  - 使用 `AuxiliaryTypes_ReplayFilter.toPlainData(openData?.filter)` 构造纯值 `ReplayListSceneOpenData`。

#### 3.3.4 `src/appSessions/AppCore.ts`
- 在 `bootstrap()` 中安装草稿回收订阅（先清理旧订阅再注册）：
  ```ts
  _unsubscribeDraftReclaim?.();
  _unsubscribeDraftReclaim = AppSessions_NavigationStore.subscribe(snapshot => {
      const keepIds = AppSessions_SceneTypes.extractReferencedDraftIds(snapshot.mainStack);
      AppSessions_SessionDraftStore.retainOnly(keepIds);
  });
  ```
- 在 `_resetToLogin()` 中调用 `AppSessions_SessionDraftStore.clearAll()`（确保登出不残留上一账号房间草稿）。
- 在 `resetForTest()` 中：取消 `_unsubscribeDraftReclaim`、依次复位 `AppSessions_NavigationOverlayCoordinator.resetForTest()`、`AppSessions_NavigationStore.resetForTest()`、`AppSessions_ActiveWarStore.resetForTest()`、`AppSessions_SessionDraftStore.resetForTest()`。

#### 3.3.5 `src/uiBridges/LegacyScenePanelSync.ts`
- 改为订阅 `AppSessions_NavigationStore`（移除 `AppSessions_SceneStore`）。
- 维护 `_lastSyncedSceneRevision: number | null = null`：
  ```ts
  function _onNavigationChanged(snapshot: AppSessions_SceneTypes.NavigationSnapshot): void {
      if (_lastSyncedSceneRevision === snapshot.sceneRevision) {
          return;
      }
      _lastSyncedSceneRevision = snapshot.sceneRevision;
      _syncScene(snapshot.scene);
  }
  ```
  - `uninstall` 时清空 `_lastSyncedSceneRevision = null`，确保重新 `install()` 可正常同步。
- **三类数据还原**：
  1. 5 个战局场景：通过辅助函数 `_requireActiveWar<K>(kind: K)` 读取 `AppSessions_ActiveWarStore.getActiveWarEntry()` 并校验 `entry?.kind === kind`；若不匹配则打 `Logger.warn(...)` 并安全跳过（避免静默传入错误 `war`）；
  2. `MfrCreateSettings`：调用 `AppSessions_SessionDraftStore.getMfrRoomCreator(scene.draftId)`；若草稿已失效返回 `null` 则打 `Logger.warn(...)` 并安全跳过；
  3. `RwReplayList`：将 `scene.openData.filter` 经 `AuxiliaryTypes_ReplayFilter.fromPlainData(...)` 还原为 `ReplayFilter | null` 后传给 `RwReplayListPanel`。

---

### 3.4 M4：测试迁移与新增测试清单

| 类别 | 文件 | 关键改动 / 覆盖点 |
|---|---|---|
| 删除 | `tests/app-scene-store.test.mjs` | 被 `tests/navigation-store.test.mjs` 完整取代 |
| 新增 | `tests/navigation-store.test.mjs` | 双栈初始态、`push` 去重/刷新、`MAX_MAIN_STACK_DEPTH = 32` 裁剪保根、`replace` `forceNotify`、`pop` 保底非空、`resetTo` 清非持久化 overlay 并强增 `sceneRevision`、overlay 变更不增 `sceneRevision`、`JSON.stringify` 无损纯值断言、深度冻结、`LegacyScenePanelSync` 全部 21 场景映射与 overlay 不误触验证 |
| 新增 | `tests/active-war-store.test.mjs` | 5 种 `kind` 写入/读取/等价去重/`clearActiveWar`/冻结外层不冻结 `war` 实例/订阅取消与 `resetForTest` |
| 新增 | `tests/session-draft-store.test.mjs` | `putMfrRoomCreator` 自增 ID/覆盖 ID、`getMfrRoomCreator`、`remove`、`retainOnly` 精准回收、`clearAll`、`resetForTest` |
| 新增 | `tests/navigation-overlay-coordinator.test.mjs` | `blocking` 配对 `pushModalBlocker`、多 overlay 仅持有一枚令牌、DOM capture `keydown` Escape 退栈（验证即使 `Keyboard_KbManager` 被阻断仍能关闭顶层）、`isComposing`/`repeat`/`defaultPrevented` 忽略、`overlays` 为空透传、`blocking && !dismissibleByEscape` 仅拦截不关闭、`resetForTest` |
| 更新 | `tests/app-core-bootstrap.test.mjs` | 切换 `AppSessions_NavigationStore` mock，补充 `retainOnly` 自动回收与 `_resetToLogin` 清空草稿断言 |
| 更新 | `tests/board-host.test.mjs` | 切换 `AppSessions_ActiveWarStore` mock（不再依赖 `SceneStore`） |
| 更新 | `tests/board-camera-bridge.test.mjs` | 切换 `AppSessions_ActiveWarStore` / `AppSessions_NavigationStore` mock |
| 更新 | `tests/war-session-controller.test.mjs` | 切换 `AppSessions_ActiveWarStore` mock，按 `entry.kind` 验证监听挂载与卸载 |
| 更新 | `tests/infra-egret-boundary.test.mjs` | 补充 4 个新文件的 `matchedFiles.has(...)` 非空覆盖断言 |

---

## 4. `src/internal.ts` 导出顺序与 AST 边界守卫

### 4.1 `src/internal.ts` 导出位置约束（严防 TDZ）

已核实当前 `src/internal.ts` 关键导出行号：
- 第 28 行：`export * as AuxiliaryTypes_ExternalStore from "./auxiliaryTypes/ExternalStore.ts";`
- 第 30 行：`export * as AppSessions_SceneTypes from "./appSessions/SceneTypes.ts";`
- 第 31 行：`export * as AppSessions_SceneStore from "./appSessions/SceneStore.ts";`（**本轮删除**）
- 第 121 行：`export * as AuxiliaryTypes_ReplayFilter from "./auxiliaryTypes/ReplayFilter.ts";`
- 第 380 行：`export * as AppSessions_WarSessionController from "./appSessions/WarSessionController.ts";`
- 第 381 行：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- 第 382 行：`export * as Helpers_GameFlow from "./helpers/GameFlow.ts";`
- 第 396 行：`export * as Keyboard_KbManager from "./keyboard/KbManager.ts";`
- 第 397 行：`export * as Helpers_InputGate from "./helpers/InputGate.ts";`
- 第 442 行：`export * as MultiFreeRoom_Model_MfrRoomCreator from "./multiFreeRoom/model/MfrRoomCreator.ts";`
- 第 499 行：`export * as AppSessions_LocalSettingsController from "./appSessions/LocalSettingsController.ts";`
- 第 504 行：`export * as Stages_BoardHost from "./stages/BoardHost.ts";`

据此，导出顺序必须严格满足：
1. 紧跟 `AuxiliaryTypes_ExternalStore`（第 28 行）与 `AppSessions_SceneTypes`（第 30 行）之后，**删除原第 31 行 `AppSessions_SceneStore`**，并按以下顺序导出 3 个纯 Store（顶层仅依赖 `AuxiliaryTypes_ExternalStore` 或纯类型，无 TDZ 风险）：
   ```ts
   export * as AppSessions_ActiveWarStore from "./appSessions/ActiveWarStore.ts";
   export * as AppSessions_SessionDraftStore from "./appSessions/SessionDraftStore.ts";
   export * as AppSessions_NavigationStore from "./appSessions/NavigationStore.ts";
   ```
   - *注意*：`AppSessions_SceneTypes` 内部只在 `freezeScene` / `freezeOverlay` 等纯函数中操作普通对象与数组，无需在模块顶层读取 `AuxiliaryTypes_ReplayFilter`，因此不会触发对第 121 行的 TDZ。
2. `export * as AppSessions_NavigationOverlayCoordinator from "./appSessions/NavigationOverlayCoordinator.ts";`
   - 依赖 `Helpers_InputGate`（第 397 行）与 `AppSessions_NavigationStore`，**必须放在第 397 行 `Helpers_InputGate` 之后**（建议紧邻第 499 行 `AppSessions_LocalSettingsController` 之前/之后）。
3. **双 Barrel 规则**：以上 4 个新模块均位于核心会话层，**只导出在 `src/internal.ts`**，绝不加入 `src/internalLegacy.ts`。

### 4.2 AST 边界守卫覆盖（`tests/infra-egret-boundary.test.mjs`）
- `src/appSessions/` 已位于 `BOUNDARY_PREFIXES`，所有新增文件自动受 `Egret_*` 与 forbidden UI/host identifier 扫描保护。
- 在非空覆盖断言区新增以下 4 条断言：
  - `assert.ok(matchedFiles.has('src/appSessions/ActiveWarStore.ts'), ...)`
  - `assert.ok(matchedFiles.has('src/appSessions/SessionDraftStore.ts'), ...)`
  - `assert.ok(matchedFiles.has('src/appSessions/NavigationStore.ts'), ...)`
  - `assert.ok(matchedFiles.has('src/appSessions/NavigationOverlayCoordinator.ts'), ...)`

---

## 5. 分里程碑实施与验收清单（M1–M4）

### M1 — 纯值类型契约、`ActiveWarStore` 与 `SessionDraftStore`
- **新增 / 修改文件**：
  - `src/auxiliaryTypes/ReplayFilter.ts`（`ReplayFilterData`、`toPlainData`、`fromPlainData`）
  - `src/replayWar/Types.ts`（新增 `ReplayListSceneOpenData`）
  - `src/appSessions/SceneTypes.ts`（21 个纯值 `AppScene`、`NavOverlay`、`NavigationSnapshot` 与纯辅助函数）
  - `src/appSessions/ActiveWarStore.ts`（新增）
  - `src/appSessions/SessionDraftStore.ts`（新增）
  - `src/internal.ts`（导出 `AppSessions_ActiveWarStore`、`AppSessions_SessionDraftStore`）
  - `tests/active-war-store.test.mjs`（新增）
  - `tests/session-draft-store.test.mjs`（新增）
- **核心验收点**：
  - `AppScene` 与 `NavOverlay` 类型零运行期类实例导入，无损 `JSON.stringify` / `JSON.parse` 往返等价；
  - `ActiveWarStore` 冻结外层快照但不冻结 `war` 实例，重复写入相同 `(kind, war, scalars)` 复用引用；
  - `SessionDraftStore` 的 `retainOnly` 精准保留被引用草稿并回收过期条目。
- **验证命令**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/active-war-store.test.mjs tests/session-draft-store.test.mjs tests/internal-modules.test.mjs tests/infra-egret-boundary.test.mjs`

### M2 — `NavigationStore` 双栈真相源（删除 `SceneStore`）与 `NavigationOverlayCoordinator`
- **新增 / 修改 / 删除文件**：
  - `src/appSessions/NavigationStore.ts`（新增）
  - `src/appSessions/NavigationOverlayCoordinator.ts`（新增）
  - `src/appSessions/SceneStore.ts`（删除）
  - `src/internal.ts`（替换 `AppSessions_SceneStore` 为 `AppSessions_NavigationStore`，并在 `Helpers_InputGate` 之后导出 `AppSessions_NavigationOverlayCoordinator`）
  - `tests/navigation-store.test.mjs`（新增，先验证核心 Store 逻辑）
  - `tests/navigation-overlay-coordinator.test.mjs`（新增）
- **注**：由于删除 `SceneStore.ts` 会让 M3 文件产生编译引用错误，**实际编码提交时建议将 M2 的删除动作与 M3 源码切流合并验证，或在 M2 末立即进入 M3 再跑 `npm run check`**。
- **核心验收点**：
  - `mainStack` 超过 `MAX_MAIN_STACK_DEPTH = 32` 时保留 `mainStack[0]` 并移除 `mainStack[1]`；
  - 打开/关闭/弹出 `overlays` 仅递增 `overlayRevision` 与 `revision`，`sceneRevision` 保持不变；
  - `NavigationOverlayCoordinator` 在 `InputGate.pushModalBlocker()` 生效（`KbManager` 已被阻断）期间仍能通过 DOM capture `keydown` 正确处理 Escape 关闭顶层或阻止穿透。
- **验证命令**：
  - `node --experimental-vm-modules --test tests/navigation-store.test.mjs tests/navigation-overlay-coordinator.test.mjs`

### M3 — 宿主、控制器、流程与旧面板同步层全量切流
- **修改文件**：
  - `src/stages/BoardHost.ts`
  - `src/appSessions/WarSessionController.ts`
  - `src/helpers/GameFlow.ts`
  - `src/appSessions/AppCore.ts`
  - `src/uiBridges/LegacyScenePanelSync.ts`
- **核心验收点**：
  - 全仓库 `src/` 内零残留 `AppSessions_SceneStore` / `SceneStore.ts` 引用；
  - `BoardHost` 与 `WarSessionController` 仅订阅 `AppSessions_ActiveWarStore`，彻底脱离导航层；
  - `GameFlow` 严格先更新 `ActiveWarStore` 再更新 `NavigationStore`；`LobbyShell` 重复进入仍触发 `closeAllPanelsExcept`；大厅子场景走 `push(..., { onSameTop: "refresh" })`；
  - `AppCore` 在导航离开 `MfrCreateSettings` 或登出时自动回收 `SessionDraftStore` 中的 `MfrRoomCreator`；
  - `LegacyScenePanelSync` 忽略纯 `overlayRevision` 变化，仅在 `sceneRevision` 变化时映射旧面板。
- **验证命令**：
  - `npm run check`

### M4 — 测试套件全量迁移与 AST 边界守卫收口
- **修改 / 删除文件**：
  - 删除 `tests/app-scene-store.test.mjs`
  - 更新 `tests/app-core-bootstrap.test.mjs`、`tests/board-host.test.mjs`、`tests/board-camera-bridge.test.mjs`、`tests/war-session-controller.test.mjs`、`tests/infra-egret-boundary.test.mjs`
- **全量验收命令（所有里程碑完成后执行）**：
```powershell
npm run check
npm test
```

---

## 6. 风险与后续演进衔接

### 6.1 主要风险与缓解

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| 打开/关闭 `overlays` 误触 `LegacyScenePanelSync` | 共存期打开一个 React 弹窗导致底层 Legacy 主面板被意外重开或执行 `closeAllPanelsExcept` | 快照强制拆分 `sceneRevision` 与 `overlayRevision`；`LegacyScenePanelSync` 仅响应 `sceneRevision` 变化并有专门单测守卫 |
| `Helpers_InputGate.pushModalBlocker()` 阻断 `Keyboard_KbManager` | 若将 Escape 退栈挂在 `KbManager` 上，阻塞型模态打开后按 Escape 永远无法触发关闭 | `NavigationOverlayCoordinator` 直接经适配器监听 DOM `keydown`（capture phase），完全绕开 `KbManager` blocker，并同时保护 IME 组合键与长按连发 |
| 先写 `NavigationStore` 后写 `ActiveWarStore` | 订阅方收到战局场景通知时 `ActiveWarStore` 仍为空或旧战局，造成棋盘/HUD 错配 | `Helpers_GameFlow` 严格遵守「先 `ActiveWarStore`、后 `NavigationStore`」；`LegacyScenePanelSync` 读取时校验 `entry?.kind === scene.type` 并在异常时显式 `Logger.warn` |
| Legacy 面板绕过 `NavigationStore` 自行回退导致 `mainStack` 无限增长 | 玩家反复进入/退出大厅子场景时历史栈堆积并滞留 `MfrCreateSettings` 草稿 | `push` 强制 `MAX_MAIN_STACK_DEPTH = 32`（保根裁旧），且 `AppCore` 监听 `NavigationStore` 自动执行 `SessionDraftStore.retainOnly(...)` |
| 测试中遗留未清理的 Store 状态 | 跨用例污染导致 `BoardHost`、`LegacyScenePanelSync` 或 `InputGate` 断言偶发失败 | 全部 4 个新模块提供幂等 `resetForTest()`，并由 `AppCore.resetForTest()` 统一串联复位 |

### 6.2 与后续阶段工作的衔接

1. **衔接 `WarHudStore`（战局 HUD 快照层）**：后续新增 `WarHudStore` 只需订阅 `AppSessions_ActiveWarStore`，即可在任意战局挂载/卸载时自动绑定/释放内部通知监听与快照投影，完全无需关心 `NavigationStore`。
2. **衔接未来 `ReactUiShell`**：未来引入 React + Tailwind 后，新的 `ReactUiShell` 可直接：
   - 用 `useSyncExternalStore(NavigationStore.subscribe, NavigationStore.getSnapshot)` 驱动顶层页面渲染（`mainStack[mainStack.length - 1]`）与弹层 Portal（`overlays`）；
   - 启动时调用 `AppSessions_NavigationOverlayCoordinator.install()`，零样板代码获得「阻塞模态自动锁棋盘/快捷键 + Escape 栈顶退栈」；
   - 随业务模块迁入 React 页面，按需向 `AppScene` / `NavOverlayPayload` 增量扩充联合分支，TypeScript 穷尽检查自动标出待补映射点；
   - 全部 Legacy 面板退役时，只需删除 `LegacyScenePanelSync` 与 `ReplayFilter.fromPlainData` 旧适配调用即可。
