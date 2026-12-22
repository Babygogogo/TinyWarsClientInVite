# TinyWars 应用内导航栈、弹层协调器与活跃战局解耦技术规格书

> **文档用途**：本文档为 TinyWars **引入 React + Tailwind 之前（P0 第 2 点）**「纯值 `NavigationStore` 双栈真相源（替代 `SceneStore`）、`ActiveWarStore` 活跃战局外观、`SessionDraftStore` 临时草稿回收、`PanelOverrideRegistry` 桥接辅助封装以及 `NavigationOverlayCoordinator` 动态让位与 `Escape` 仲裁」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖、不做 URL 路由）。后续任意开发会话只需结合仓库根目录 [AGENTS.md](../../AGENTS.md) 与本文档，即可按里程碑 **M1–M4** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：
> - **纳入范围（M1–M4）**：
>   1. **M1 — 纯值类型契约、`ActiveWarStore` 与 `SessionDraftStore`**：新增 `src/appSessions/NavigationTypes.ts`（完整覆盖现有 21 种 `AppScene` 路由的纯值 `MainRoute` 联合类型、弹层元数据及活跃战局类型）、`src/appSessions/ActiveWarStore.ts` 与 `src/appSessions/SessionDraftStore.ts`，均复用 `AuxiliaryTypes_ExternalStore` 并提供 `resetForTest()`。
>   2. **M2 — `NavigationStore` 双栈真相源、`PanelOverrideRegistry` 辅助封装与 `NavigationOverlayCoordinator`**：新增 `src/appSessions/NavigationStore.ts`（`mainStack` / `overlayStack` 双栈、`onDismiss` 回调外置与防重入一次结算、孤儿 `draftId` 自动回收）；在 `src/uiBridges/PanelOverrideRegistry.ts` 新增 `createOverlayBackedOverride` 辅助工厂（零破坏现有 API）；新增 `src/appSessions/NavigationOverlayCoordinator.ts`（联动 `UiBridges_CanvasSurfaceBridge` 与 `UiBridges_MapPreviewBridge`，动态控制 `Helpers_InputGate.pushModalBlocker()` 与 DOM `keydown` 的 `Escape` 仲裁）。
>   3. **M3 — 宿主、控制器、流程与旧面板同步层全量切流（删除 `SceneStore` / `SceneTypes`）**：删除 `src/appSessions/SceneStore.ts` 与 `src/appSessions/SceneTypes.ts`；全量切流 `src/helpers/GameFlow.ts`、`src/stages/BoardHost.ts`、`src/appSessions/WarSessionController.ts`、`src/appSessions/AppCore.ts` 与 `src/uiBridges/LegacyScenePanelSync.ts`；同步更新 `src/internal.ts` 导出顺序。
>   4. **M4 — 测试套件全量迁移与 AST 边界守卫收口**：删除 `tests/app-scene-store.test.mjs`，新增 4 个聚焦单测（`navigation-store`、`active-war-store`、`session-draft-store`、`navigation-overlay-coordinator`），迁移现有 5 个引用 `SceneStore` 的测试文件，扩展 `tests/panel-override-registry.test.mjs` 与 `tests/infra-egret-boundary.test.mjs`。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件，不修改 `package.json`、`vite.config.ts`、`tsconfig.json`；
>   - 不引入 URL 路由（不读写 `window.location` / `history` / hash）；
>   - 不改后端协议、`CommonProto.proto`、`TinyWarsGameServerCs` 或 `.exml` 皮肤；
>   - 不重构 6 个 War Model/Provider（`MpwModel`、`RwModel`、`HrwModel`、`ProviderForUnifiedWar`、`ProviderForDualWars`、`MeModel`）内部各自的 `_war` 字段与网络/双战局逻辑；
>   - 不迁移其余 300+ 旧 `*Panel.ts` 内部的硬编码 `GamePanels_Manager.openPanel` 跳转（留待逐页 React 化时收编进主栈）；
>   - 不把尚未迁移的旧 Egret 面板双向镜像进 `overlayStack`；
>   - 不实现 `requestId` Promise RPC（P0 第 1 点）或 War HUD Snapshot Store（P1）。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 8 条不变量已在方案对齐（`/grill-me`）阶段确认，实现期间必须严格遵守：

1. **纯值导航与双桶边界**：
   - `NavigationTypes.ts`、`NavigationStore.ts`、`ActiveWarStore.ts`、`SessionDraftStore.ts`、`NavigationOverlayCoordinator.ts` 全部位于 `src/appSessions/` 并从 `src/internal.ts` 导出，自动受 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_PREFIXES`（`'src/appSessions/'`）约束。
   - **零 `Egret_*`、零 Legacy UI/Host 引用（`Ui_*`、`GamePanels_*`、`Stages_*`、`*_View_*`、`FloatText`、`ResManager`）、零 React / Tailwind 依赖**。
   - `NavigationSnapshot` 100% 为深度冻结的纯值数据，**严禁**携带 `War` 实例、`MfrRoomCreator`、`ReplayFilter` 类实例、DOM 节点或回调函数引用。
2. **主栈能力完备、本阶段范围收敛**：
   - `NavigationStore` 维护完整主导航栈 `mainStack: readonly MainRoute[]`（支持 `pushRoute`、`replaceRoute`、`popRoute`、`resetRoute`），为不做 URL 路由下的「列表 → 详情 → 子页 → 返回」提供统一基础。
   - 本阶段纯值化覆盖现有 21 种 `AppScene` 路由并**直接删除** `SceneStore.ts` / `SceneTypes.ts`（不留僵尸兼容层）；其余大厅一二级旧菜单页跳转保持原状，待逐页 React 化时再纳入主栈。
3. **Overlay 双源分治边界**：
   - `NavigationStore.overlayStack` 仅作为 **React 弹层**与**经 `PanelOverrideRegistry` 接管的弹层**的唯一真相源。
   - 未迁移的旧 Egret 面板继续留在 `GamePanels_Manager`，**不做双向镜像**，避免异步开关动画队列与重入竞态风险。
   - `UiBridges_PanelOverrideRegistry` 提供统一辅助工厂 `createOverlayBackedOverride(...)`，自动完成 `draftId` 存取、`overlayStack` 推入/移除、以及与 `GamePanels_Manager` `context.notifyClosed()` 的严格配对，消除后续 300+ Override 面板的重复样板。
4. **Overlay 生命周期元数据与 Promise 绝不悬挂**：
   - 每条 `OverlayEntry` 显式携带元数据：
     - `blocking`（默认 `true`）：是否阻塞底层棋盘与快捷键；
     - `dismissibleByEscape`（默认 `true`）：是否允许通过 `Escape` 键关闭；
     - `scope: "route" | "global"`（默认 `"route"`）：主栈变更时是否自动清理；
     - `preserveOnLoginReset`（默认 `false`）：跳回 `Login`（`isLoginReset: true`）时是否保留（例如 `CommonErrorPanel` 可显式置 `true`）。
   - 任何主栈变更（`pushRoute` / `replaceRoute` / `popRoute` / `resetRoute` 实际改变了 `mainStack`）均自动清理所有 `scope === "route"` 的弹层；当调用带 `isLoginReset: true` 的 `resetRoute` 时，强制清空除 `preserveOnLoginReset === true` 外的全部弹层（含普通 `global` 弹层）。
   - 每个 `overlayId` 对应的 `onDismiss?: (reason: OverlayCloseReason) => void` 回调存放在 `NavigationStore` 内部非序列化 `Map` 中；一旦条目因主动关闭、Escape、路由切换或登录重置移出栈，**在不可变快照提交之后**触发且**仅触发一次** `onDismiss(reason)`，保障 `AppUiBridge.*Async` 的 Promise 绝不悬挂且不会二次结算。
5. **`InputGate` 与 `Escape` 动态让位仲裁**：
   - `NavigationOverlayCoordinator` 同时订阅 `NavigationStore` 与 `UiBridges_CanvasSurfaceBridge`（以及按需读取 `UiBridges_MapPreviewBridge`）：
     - 当 `overlayStack` 中存在至少一条 `blocking === true` 的条目，**且** `CanvasSurfaceBridge.shouldYieldOpaquePage === false` 时，协调器持有**唯一一个** `Helpers_InputGate.pushModalBlocker()` 锁；
     - 一旦 `shouldYieldOpaquePage === true`（存在未豁免的 Legacy 前景面板或 Egret `MapPreviewHost` 激活），协调器**立即释放**该锁，确保旧确认弹窗和地图预览画布可点击、可拖拽缩放、可响应旧 `Escape`；让位结束后若仍有阻塞型 React 弹层，自动重新获取锁。
   - DOM `keydown` 监听跳过 IME 组合态（`e.isComposing || e.key === "Process"`），对 `Escape` 按以下严格优先级仲裁（注意：**即使焦点在 `<input>/<textarea>/<select>` 内**，协调器也会在未让位且存在可关闭 React 弹层时正常响应 `Escape`）：
     1. 若 `activeLegacyForegroundPanelIds.length > 0`：完全让位给旧 `UiPanel` 的 `Escape` 处理，协调器不拦截；
     2. 否则若 `isMapPreviewActive === true`：检查 `overlayStack` 栈顶——若栈顶为 `blocking && !dismissibleByEscape`（如 `CommonBlockPanel`），则拦截并吞掉 `Escape`（不越级关下层）；否则 `preventDefault()` + `stopPropagation()` 并调用 `MapPreviewBridge.close()`；
     3. 否则检查 `overlayStack` 栈顶：
        - 栈空：不拦截，交由 `Keyboard_KbManager` / 棋盘（如取消 `ActionPlanner` 当前状态）；
        - 栈顶 `dismissibleByEscape === true`：`preventDefault()` + `stopPropagation()` 并关闭该栈顶条目（reason 为 `"escape"`）；
        - 栈顶 `blocking === true && dismissibleByEscape === false`：`preventDefault()` + `stopPropagation()` 并**吞掉 `Escape`**（禁止越级关闭下层弹层）；
        - 栈顶为非阻塞层且 `dismissibleByEscape === false`：向下方查找第一个 `blocking` 或可关闭条目，遇到不可关闭的 `blocking` 层立即停止并吞掉 `Escape`。
6. **`ActiveWarStore` 与 `NavigationStore` 更新时序不变量**：
   - **进入战局**（`gotoMultiPlayerWar` / `gotoSinglePlayerWar` / `gotoReplayWar` / `gotoHalfwayReplayWar` / `gotoMapEditorWar`）：
     `loadWar(...)` → 卸载其他旧 war → `ActiveWarStore.setActiveWar({ kind, war })` → `NavigationStore.resetRoute(warRoute)`。
   - **离开战局**（`gotoLogin` / `gotoLobby` / `_enterLobbySubScene`）：
     `_unloadAllWars()`（内部同时调用 `ActiveWarStore.clearActiveWar()`）→ `NavigationStore.resetRoute(nonWarRoute, { isLoginReset })`。
   - 该时序保证：`BoardHost`、`WarSessionController`、`LegacyScenePanelSync` 在任意战局路由下**不会**读到空 `ActiveWarStore`，在任意非战局路由下**不会**残留已 `dispose()` 的 war 实例。
   - 6 个 War Model/Provider 保留各自内部 `_war` 字段，`ActiveWarStore` 作为统一响应式外观。
7. **`SessionDraftStore` 自动垃圾回收不变量**：
   - 任何无法纯值化放入 `MainRoute` / `OverlayEntry` 的运行时对象（如 `MfrRoomCreator`、`ReplayListOpenData` / `ReplayFilter`、`PanelOverride` 的原始 `openData`），统一通过 `SessionDraftStore.putDraft(value)` 换取唯一字符串 `draftId` 后写入路由或弹层条目。
   - `NavigationStore` 每次提交新的 `mainStack` 或 `overlayStack` 快照后，立即收集两栈中所有仍被引用的 `draftId`（主栈路由字段 + 弹层 `draftId` 字段）并调用 `SessionDraftStore.retainOnly(referencedIds)`，自动清除孤儿草稿；若单条 `overlay` 存在外部提前写入但未进栈的草稿，可通过 `deleteDraft(draftId)` 主动释放或留待下次提交自动回收（见第 3.1.3 节保护策略）。
8. **快照引用稳定性与测试完全可复位**：
   - 所有新 Store 均复用 `AuxiliaryTypes_ExternalStore.createExternalStore`；无语义变化时必须返回旧快照引用（`Object.is`）。
   - 所有新模块与协调器均提供 `resetForTest()`，确保 Node VM 测试用例间零状态残留。

---

## 2. 总体架构与依赖流图

### 2.1 状态源、宿主、Legacy 共存与未来 React 依赖流图

```mermaid
flowchart LR
    ExternalStore["AuxiliaryTypes_ExternalStore"]
    NavTypes["AppSessions_NavigationTypes"]
    DraftStore["AppSessions_SessionDraftStore"]
    ActiveWar["AppSessions_ActiveWarStore"]
    NavStore["AppSessions_NavigationStore"]
    Coordinator["AppSessions_NavigationOverlayCoordinator"]

    CanvasSurface["UiBridges_CanvasSurfaceBridge"]
    MapPreviewBridge["UiBridges_MapPreviewBridge"]
    InputGate["Helpers_InputGate"]
    OverrideReg["UiBridges_PanelOverrideRegistry"]

    GameFlow["Helpers_GameFlow"]
    AppCore["AppSessions_AppCore"]
    BoardHost["Stages_BoardHost"]
    WarSession["AppSessions_WarSessionController"]
    LegacySync["UiBridges_LegacyScenePanelSync"]
    PanelMgr["GamePanels_Manager (Legacy)"]
    FutureReact["Future React Shell (#tw-ui-root / #tw-modal-root)"]

    ExternalStore --> DraftStore
    ExternalStore --> ActiveWar
    ExternalStore --> NavStore
    NavTypes --> ActiveWar
    NavTypes --> NavStore
    DraftStore --> NavStore

    NavStore --> Coordinator
    CanvasSurface --> Coordinator
    MapPreviewBridge --> Coordinator
    InputGate --> Coordinator

    OverrideReg --> NavStore
    OverrideReg --> DraftStore
    PanelMgr --> OverrideReg
    PanelMgr --> CanvasSurface

    GameFlow --> ActiveWar
    GameFlow --> DraftStore
    GameFlow --> NavStore
    AppCore --> Coordinator
    BoardHost --> ActiveWar
    WarSession --> ActiveWar
    LegacySync --> NavStore
    LegacySync --> ActiveWar
    LegacySync --> DraftStore

    FutureReact -. "useSyncExternalStore" .-> NavStore
    FutureReact -. "useSyncExternalStore" .-> ActiveWar
    FutureReact -. "getDraft" .-> DraftStore
    FutureReact -. "registerOverride(createOverlayBackedOverride)" .-> OverrideReg
```

### 2.2 `GameFlow` 战局切流与 `NavigationOverlayCoordinator` 仲裁时序图

```mermaid
sequenceDiagram
    participant GF as Helpers_GameFlow
    participant WM as War Models/Providers
    participant AWS as ActiveWarStore
    participant NS as NavigationStore
    participant BH as Stages_BoardHost
    participant WSC as WarSessionController
    participant LS as LegacyScenePanelSync

    Note over GF,LS: 进入战局（先就绪活对象，再切纯值路由）
    GF->>WM: loadWar(data)
    GF->>WM: unload other wars
    GF->>AWS: setActiveWar({ kind, war })
    AWS-->>BH: notify (mount warView)
    AWS-->>WSC: notify (attach listeners)
    GF->>NS: resetRoute({ type: "MultiPlayerWar", warId })
    NS-->>NS: dismiss "route" overlays & GC orphan drafts
    NS-->>LS: notify (open MpwTopPanel / ActionPlannerPanel)
    LS->>AWS: getActiveWar()

    Note over GF,LS: 离开战局 / 跳回登录（先清理活对象，再切非战局路由）
    GF->>WM: _unloadAllWars()
    GF->>AWS: clearActiveWar()
    AWS-->>BH: notify (unmount warView & release lease)
    AWS-->>WSC: notify (detach listeners)
    GF->>NS: resetRoute({ type: "Login" }, { isLoginReset: true })
    NS-->>NS: clear overlays except preserveOnLoginReset
    NS-->>LS: notify (open Login panels)
```

**`NavigationOverlayCoordinator` 锁与 `Escape` 状态矩阵**：

| `hasBlockingOverlay` | `activeLegacyForegroundPanelIds.length > 0` | `isMapPreviewActive` | `InputGate.pushModalBlocker()` | 按下 `Escape` 行为 |
| :---: | :---: | :---: | :---: | :--- |
| `false` | `false` | `false` | 释放 | 透传给 `KbManager` / 棋盘 |
| `false` | `true` | 任意 | 释放 | 让位给旧 `UiPanel` |
| `false` | `false` | `true` | 释放 | 拦截并调用 `MapPreviewBridge.close()` |
| `true` | `false` | `false` | **持有（唯一锁）** | 若栈顶可关闭则关闭栈顶（`"escape"`）；若遇不可关闭 `blocking` 层则吞掉；不透传 |
| `true` | `true` | 任意 | **让位释放** | 让位给旧 `UiPanel` |
| `true` | `false` | `true` | **让位释放** | 若栈顶为 `blocking && !dismissibleByEscape` 则吞掉；否则拦截并关闭地图预览 |

> **说明**：当存在 `blocking === false` 的纯悬浮层（如非模态提示条）且无阻塞层时，协调器不持有 `InputGate` 锁；若该悬浮层自身设置 `dismissibleByEscape === true`，且当前未让位，按下 `Escape` 仍可关闭该悬浮层。

---

## 3. 详细模块设计（M1–M4）

### 3.1 M1：纯值类型契约、`ActiveWarStore` 与 `SessionDraftStore`

#### 3.1.1 `src/appSessions/NavigationTypes.ts`（新增）

* 完整替换 `src/appSessions/SceneTypes.ts`，严禁引用任何运行时类实例。
* 类型定义：

```ts
export type MainRoute =
    | { readonly type : "Boot" }
    | { readonly type : "Login" }
    | { readonly type : "Lobby" }
    | { readonly type : "LobbyShell" }
    | { readonly type : "MultiPlayerWar";     readonly warId? : number | null }
    | { readonly type : "SinglePlayerWar";    readonly slotIndex? : number | null }
    | { readonly type : "ReplayWar";          readonly replayId : number }
    | { readonly type : "HalfwayReplayWar";   readonly warId? : number | null }
    | { readonly type : "MapEditorWar";       readonly slotIndex : number; readonly isReview : boolean }
    | { readonly type : "MpwMyWarList" }
    | { readonly type : "SpmWarList" }
    | { readonly type : "RwReplayList";       readonly draftId? : string | null }
    | { readonly type : "WatchWarList" }
    | { readonly type : "McrRoomInfo";        readonly roomId : number }
    | { readonly type : "CcrRoomInfo";        readonly roomId : number }
    | { readonly type : "MfrRoomInfo";        readonly roomId : number }
    | { readonly type : "MfrCreateSettings";  readonly draftId : string }
    | { readonly type : "SrrCreateMapList" }
    | { readonly type : "CampaignCreateMaps"; readonly campaignId : number }
    | { readonly type : "RlwCampaignList" }
    | { readonly type : "RlwCamp" };

export type OverlayScope = "route" | "global";

export type OverlaySource = "react" | "override";

export type OverlayCloseReason =
    | "close"
    | "escape"
    | "routeChanged"
    | "loginReset"
    | "replaced"
    | "reset";

export interface OverlayEntry {
    readonly overlayId            : string;
    readonly panelId              : string;
    readonly source               : OverlaySource;
    readonly blocking             : boolean;
    readonly dismissibleByEscape  : boolean;
    readonly scope                : OverlayScope;
    readonly preserveOnLoginReset : boolean;
    readonly layer                : number;
    readonly draftId              : string | null;
    readonly revision             : number;
}

export interface PushOverlayInput {
    readonly overlayId?            : string;
    readonly panelId               : string;
    readonly source?               : OverlaySource;
    readonly blocking?             : boolean;
    readonly dismissibleByEscape?  : boolean;
    readonly scope?                : OverlayScope;
    readonly preserveOnLoginReset? : boolean;
    readonly layer?                : number;
    readonly draftId?              : string | null;
    readonly onDismiss?            : (reason: OverlayCloseReason) => void;
}

export interface RouteTransitionOptions {
    readonly isLoginReset? : boolean;
    readonly force?        : boolean;
}

export type NavigationSnapshot = Readonly<{
    mainStack    : readonly MainRoute[];
    currentRoute : MainRoute;
    overlayStack : readonly OverlayEntry[];
    revision     : number;
}>;

export type ActiveWarKind =
    | "MultiPlayerWar"
    | "SinglePlayerWar"
    | "ReplayWar"
    | "HalfwayReplayWar"
    | "MapEditorWar";
```

* `ActiveWarEntry` / `ActiveWarSnapshot` 与现有 `WarSessionController` 的 `ActiveWarScene` 一一对应（使用 `import type` 引入 `BaseWar_Model_War` 及 5 个具体 War 类型）：
  ```ts
  export type ActiveWarEntry =
      | { readonly kind : "MultiPlayerWar";   readonly war : MultiPlayerWar_Model_MpwWar.MpwWar }
      | { readonly kind : "SinglePlayerWar";  readonly war : SinglePlayerWars_War.War }
      | { readonly kind : "ReplayWar";        readonly war : ReplayWar_Model_RwWar.RwWar }
      | { readonly kind : "HalfwayReplayWar"; readonly war : HalfwayReplayWar_Model_HrwWar.HrwWar }
      | { readonly kind : "MapEditorWar";     readonly war : MapEditor_Models_MeWar.MeWar };

  export type ActiveWarSnapshot = Readonly<{
      activeWar : ActiveWarEntry | null;
      revision  : number;
  }>;
  ```
* `MainRoute` 判别式说明：
  * `RwReplayList` 可省略 `draftId`（表示默认筛选/沿用上次状态），也可在 `openMapReplays` 等带 `ReplayFilter` 跳转时传入 `draftId`；
  * `MfrCreateSettings` 通过必选 `draftId` 指向 `SessionDraftStore` 中的 `MfrRoomCreator` 实例；
  * 全部 5 种战局路由只保存轻量 ID/索引（`warId`、`slotIndex`、`replayId`、`isReview`），活跃实例统一由 `ActiveWarStore` 持有。

#### 3.1.2 `src/appSessions/ActiveWarStore.ts`（新增）

* 职责：活跃战局活对象引用的唯一响应式外观，供 `Stages_BoardHost`、`AppSessions_WarSessionController`、`UiBridges_LegacyScenePanelSync` 以及未来 P1 War HUD Snapshot Store 订阅。
* 导出 API：
  * `getSnapshot(): ActiveWarSnapshot`
  * `getActiveWar(): ActiveWarEntry | null`
  * `getWarInstance(): BaseWar_Model_War.War | null`
  * `setActiveWar(entry: ActiveWarEntry | null): ActiveWarSnapshot`（当 `prev.activeWar?.kind === entry?.kind && prev.activeWar?.war === entry?.war` 时返回 `prev`，不 bump `revision`）
  * `clearActiveWar(): ActiveWarSnapshot`（等价 `setActiveWar(null)`）
  * `subscribe(listener: StoreListener<ActiveWarSnapshot>): () => void`
  * `reset(): ActiveWarSnapshot`（与其它 `AppSessions_*Store` 命名保持一致，同时导出 `resetForTest = reset` 或直接由 `AppCore.resetForTest()` 调用 `reset()`）

#### 3.1.3 `src/appSessions/SessionDraftStore.ts`（新增）

* 职责：托管无法纯值化放入 `NavigationStore` 的临时运行时草稿对象（如 `MfrRoomCreator`、`ReplayListOpenData`、`PanelOverride` 的 `openData`），并通过引用集合回收孤儿草稿。
* 设计细节：
  * 内部使用 `Map<string, { readonly value: unknown; readonly createdAtSeq: number; pinned: boolean }>` + 递增 ID 计数器生成稳定 `draftId`（例如 `draft-1`, `draft-2`）。
  * `retainOnly(activeIds: ReadonlySet<string>)` 仅删除 `(!activeIds.has(id)) && (!entry.pinned)` 的条目；对于「先 `putDraft` 后同步调用 `NavigationStore` 入栈」的标准场景，默认立即受控；若异步流程需要跨越 await 持有临时草稿，可提供 `pin` 选项并在入栈或 `finally` 中释放。
* 导出 API：
  * `putDraft<T>(value: T, options?: { prefix?: string; pinned?: boolean }): string`
  * `getDraft<T>(draftId: string | null | undefined): T | undefined`
  * `hasDraft(draftId: string): boolean`
  * `unpinDraft(draftId: string): void`
  * `deleteDraft(draftId: string): boolean`
  * `retainOnly(activeIds: ReadonlySet<string>): number`（返回被清理条目数，便于单测断言）
  * `getSize(): number`
  * `resetForTest(): void`

---

### 3.2 M2：`NavigationStore`、`PanelOverrideRegistry` 辅助封装与 `NavigationOverlayCoordinator`

#### 3.2.1 `src/appSessions/NavigationStore.ts`（新增）

* 初始快照：`mainStack = Object.freeze([Object.freeze({ type: "Boot" })])`、`currentRoute = mainStack[0]`、`overlayStack = Object.freeze([])`、`revision = 0`。
* **纯值相等性 helper**：`_areRoutesEqual(a, b)` 对 21 种路由逐字段 `Object.is` 比较；`replaceRoute` / `resetRoute` 若目标路由与当前单元素栈完全相等且无须清理弹层（无 `isLoginReset` 且无待清理 `route` 弹层），默认直接返回 `prev` 不触发订阅者。`resetRoute` 支持 `{ force: true }`：即使路由相等也始终分配新的冻结 `mainStack` / `currentRoute` 引用并递增 `revision`（供 `GameFlow` 在同路由下强制重置旧面板或重载同 `warId` / `slotIndex` 战局）。
* **主栈操作 API**：
  * `getSnapshot(): NavigationSnapshot`
  * `getCurrentRoute(): MainRoute`
  * `getMainStack(): readonly MainRoute[]`
  * `pushRoute(route: MainRoute): NavigationSnapshot`
  * `replaceRoute(route: MainRoute): NavigationSnapshot`
  * `popRoute(): NavigationSnapshot`（`mainStack.length <= 1` 时保持栈底不变，直接返回 `prev`）
  * `resetRoute(route: MainRoute, options?: RouteTransitionOptions): NavigationSnapshot`
* **弹层栈操作 API**：
  * `getOverlayStack(): readonly OverlayEntry[]`
  * `hasBlockingOverlay(): boolean`
  * `pushOverlay(input: PushOverlayInput): string`（返回 `overlayId`；若传入相同 `overlayId` 且已存在，则视作原地更新/置顶并按 `"replaced"` 处理旧 `onDismiss`，确保同一弹窗不会重复堆叠且旧 Promise 立即收敛）
  * `updateOverlay(overlayId: string, patch: Partial<Pick<OverlayEntry, "blocking" | "dismissibleByEscape" | "scope" | "preserveOnLoginReset" | "layer" | "draftId">>): boolean`
  * `closeOverlay(overlayId: string, reason?: OverlayCloseReason): boolean`（默认 `reason = "close"`）
  * `closeTopOverlay(reason?: OverlayCloseReason): boolean`
  * `closeTopDismissibleOverlay(reason?: OverlayCloseReason): boolean`（供协调器 `Escape` 处理调用：遵循第 1 节第 5 条，遇到 `blocking && !dismissibleByEscape` 立即返回 `false` 并不越级关闭）
  * `clearOverlays(options?: { includeGlobal?: boolean; preserveLoginResetEntries?: boolean; reason?: OverlayCloseReason }): number`
  * `subscribe(listener: StoreListener<NavigationSnapshot>): () => void`
  * `resetForTest(): void`（先快照并清空状态、按 `"reset"` 结算未决 `onDismiss`、清理内部回调表，并复位 `overlayId` 计数）
* **关键实现细节（防重入与 GC 顺序）**：
  1. 任何移除弹层的操作，严格遵循三步：**先提取待通知的 `{ overlayId, onDismiss, reason }` 并从 `_dismissHandlers` 删除 → 更新外部 Store 并执行 `SessionDraftStore.retainOnly(collectActiveDraftIds(nextSnapshot))` → 最后逐个 `try/catch` 调用 `onDismiss(reason)`**。
  2. 如此一来，即使 `onDismiss` 回调内部重入调用了 `pushOverlay` / `closeOverlay` / `resetRoute`，也能看到已提交的最新快照，不会重复触发同一回调，也不会误删新推入的草稿。
  3. 仅在 `draftId` 清理阶段收集 `mainStack` 中的 `RwReplayList.draftId`、`MfrCreateSettings.draftId` 与 `overlayStack` 中每条 `entry.draftId`。
  4. `_collectActiveDraftIds` 在 `mainStack` 变更（即使没有弹层）和 `overlayStack` 变更时都执行，保证 `MfrCreateSettings` / `RwReplayList` 切走后草稿立即回收。

#### 3.2.2 `src/uiBridges/PanelOverrideRegistry.ts`（扩展）

* 保留所有现有导出与语义，新增纯函数工厂 `createOverlayBackedOverride`：
  * **依赖注意**：为避免 `internal.ts` 顺序冲突，`createOverlayBackedOverride` 可通过参数注入或将工厂放到 `src/appSessions/NavigationStore.ts` / 置于 `NavigationStore` 之后导出；推荐**保留 `PanelOverrideRegistry.ts` 为零依赖纯注册表**，在 `src/appSessions/NavigationOverlayCoordinator.ts`（或独立的 `src/uiBridges/OverlayPanelOverride.ts`）中导出 `createOverlayBackedOverride`——这样 `PanelOverrideRegistry.ts` 无需反向依赖 `AppSessions_*`。
  * 规格约定（无论放在 `NavigationOverlayCoordinator.ts` 还是独立 helper，对外行为一致；**本规格明确放在 `src/appSessions/NavigationOverlayCoordinator.ts` 中导出**，避免再增加零碎文件）：

```ts
export interface OverlayBackedOverrideOptions<T> {
    readonly panelId?              : string;
    readonly blocking?             : boolean;
    readonly dismissibleByEscape?  : boolean;
    readonly scope?                : AppSessions_NavigationTypes.OverlayScope;
    readonly preserveOnLoginReset? : boolean;
    readonly onOpen?               : (openData: T, overlayId: string) => void | Promise<void>;
    readonly onClose?              : (reason: AppSessions_NavigationTypes.OverlayCloseReason) => void | Promise<void>;
}

export function createOverlayBackedOverride<T = unknown>(
    options: OverlayBackedOverrideOptions<T> = {},
): UiBridges_PanelOverrideRegistry.PanelOverrideHandler<T>;
```

* 生命周期配对契约：
  1. `open(openData, context)` 被 `GamePanels_Manager` 调用时：
     * 若当前 Override 已有存活的 `overlayId`，先替换/更新该 `overlayId` 的 `draftId`（复用同一 `overlayId`，避免重复入栈）；
     * 否则用 `SessionDraftStore.putDraft(openData)` 存入参数并调用 `NavigationStore.pushOverlay({ panelId: options.panelId ?? context.panelId, source: "override", layer: context.layer, draftId, ... })`；
     * 在 `onDismiss(reason)` 回调中：若此次关闭并非来自 `GamePanels_Manager.doClose`（即由 Escape、路由切换、登录重置或 React 关闭按钮触发），**主动调用 `context.notifyClosed()`**，并触发 `options.onClose?.(reason)`，防止 `GamePanels_Manager._runningEntryDict` 残留僵尸条目；
     * 若 `options.onOpen` 抛出异常，回滚关闭该 `overlayId` 后继续向上抛出异常。
  2. `close()` 被 `GamePanels_Manager` 调用时：
     * 标记当前关闭来源为 `"manager"`，调用 `NavigationStore.closeOverlay(overlayId, "close")` 并等待 `options.onClose?.("close")`。

#### 3.2.3 `src/appSessions/NavigationOverlayCoordinator.ts`（新增）

* 导出可注入测试适配器（沿用 `BoardHost` / `DomHost` 风格）：

```ts
export interface NavigationOverlayCoordinatorRuntimeAdapter {
    getNavigationSnapshot    : () => AppSessions_NavigationTypes.NavigationSnapshot;
    subscribeNavigation      : (listener: (snapshot: AppSessions_NavigationTypes.NavigationSnapshot) => void) => () => void;
    getCanvasSurfaceSnapshot : () => UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot;
    subscribeCanvasSurface   : (listener: (snapshot: UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot) => void) => () => void;
    closeMapPreview          : () => void;
    pushModalBlocker         : () => () => void;
    addDomKeydownListener    : (listener: (event: KeyboardEvent) => void) => () => void;
}
```

* 默认实现：
  * `addDomKeydownListener` 在 `typeof document !== "undefined"` 时绑定 `document.addEventListener("keydown", listener, true)`（capture 阶段优先仲裁 `Escape`，防止焦点在表单控件内被局部拦截或被 `KbManager` 跳过；无 DOM 环境返回空函数）。
  * `closeMapPreview` 调用 `UiBridges_MapPreviewBridge.close()`。
  * `pushModalBlocker` 调用 `Helpers_InputGate.pushModalBlocker()`。
* 导出 API：
  * `install(): () => void`（幂等；卸载时必须释放当前持有的 `_releaseModalBlocker`、解绑全部订阅与 DOM `keydown`）
  * `isModalBlockerHeld(): boolean`（便于调试与单测断言）
  * `createOverlayBackedOverride<T>(options?: OverlayBackedOverrideOptions<T>): UiBridges_PanelOverrideRegistry.PanelOverrideHandler<T>`
  * `setRuntimeAdapterForTest(adapter: Partial<NavigationOverlayCoordinatorRuntimeAdapter> | null): void`
  * `resetForTest(): void`
* `Escape` 仲裁细节：
  * 仅处理 `event.key === "Escape"`；
  * 跳过 `event.isComposing === true || event.key === "Process"` 与 `event.defaultPrevented === true`；
  * 按第 2.2 节决策表执行：
    * `surface.activeLegacyForegroundPanelIds.length > 0` → 直接 return（完全让位）；
    * 否则若 `surface.isMapPreviewActive`:
      * 若 `overlayStack` 栈顶存在 `blocking && !dismissibleByEscape` → `event.preventDefault()` + `event.stopPropagation()` 并 return（不关预览）；
      * 否则 → `event.preventDefault()` + `event.stopPropagation()` + `adapter.closeMapPreview()`；
    * 否则：
      * 遍历 `overlayStack` 从栈顶到栈底：
        * 若 `!entry.dismissibleByEscape` 且 `entry.blocking` → `event.preventDefault()` + `event.stopPropagation()` 并 return（吞掉 Escape，不越级）；
        * 若 `entry.dismissibleByEscape` → `event.preventDefault()` + `event.stopPropagation()` + `NavigationStore.closeOverlay(entry.overlayId, "escape")` 并 return；
      * 全部遍历完无匹配（栈空或仅含不可关闭的非阻塞浮层）→ 透传。
* **锁同步细节**：
  * `shouldHoldModalBlocker = hasBlockingOverlay && !surface.shouldYieldOpaquePage`。
  * 仅在 `shouldHoldModalBlocker` 与当前是否持有锁不一致时调用 `pushModalBlocker()` / `release()`，避免每次无关快照更新都重复 push/release。

---

### 3.3 M3：宿主、控制器、流程与旧面板同步层全量切流

1. **删除旧模块**：
   * 删除 `src/appSessions/SceneTypes.ts`；
   * 删除 `src/appSessions/SceneStore.ts`。
2. **`src/helpers/GameFlow.ts`**：
   * 替换 `AppSessions_SceneStore` / `AppSessions_SceneTypes` 引用为 `AppSessions_NavigationStore` / `AppSessions_NavigationTypes` / `AppSessions_ActiveWarStore` / `AppSessions_SessionDraftStore`；
   * `gotoLogin()`：`_unloadAllWars()`（同步 `ActiveWarStore.clearActiveWar()`）→ `NavigationStore.resetRoute({ type: "Login" }, { isLoginReset: true, force: true })`；
   * `gotoLobby()`：`_unloadAllWars()` → `NavigationStore.resetRoute({ type: "Lobby" }, { force: true })`；
   * 5 个战局入口（严格遵守先 `ActiveWarStore.setActiveWar` 再 `NavigationStore.resetRoute(..., { force: true })`）：
     * `gotoMultiPlayerWar` → `ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war })` → `NavigationStore.resetRoute({ type: "MultiPlayerWar", warId: war.getWarId() ?? null }, { force: true })`；
     * `gotoSinglePlayerWar` → `ActiveWarStore.setActiveWar({ kind: "SinglePlayerWar", war })` → `NavigationStore.resetRoute({ type: "SinglePlayerWar", slotIndex }, { force: true })`；
     * `gotoReplayWar` → `ActiveWarStore.setActiveWar({ kind: "ReplayWar", war })` → `NavigationStore.resetRoute({ type: "ReplayWar", replayId }, { force: true })`；
     * `gotoHalfwayReplayWar` → `ActiveWarStore.setActiveWar({ kind: "HalfwayReplayWar", war })` → `NavigationStore.resetRoute({ type: "HalfwayReplayWar", warId: war.getWarId() ?? null }, { force: true })`；
     * `gotoMapEditorWar` → `ActiveWarStore.setActiveWar({ kind: "MapEditorWar", war })` → `NavigationStore.resetRoute({ type: "MapEditorWar", slotIndex, isReview }, { force: true })`；
   * `gotoRwReplayListPanel(openData?)`：若传入 `openData`，则 `const draftId = SessionDraftStore.putDraft(openData, { prefix: "rw-replay-list" })`，再进入 `{ type: "RwReplayList", draftId }`；未传则 `{ type: "RwReplayList", draftId: null }`；
   * `gotoMfrCreateSettingsPanel(warData)`：`const draftId = SessionDraftStore.putDraft(roomCreator, { prefix: "mfr-create" })`，再进入 `{ type: "MfrCreateSettings", draftId }`；
   * `_enterLobbySubScene(route)`：`_unloadAllWars()` → `NavigationStore.resetRoute(route, { force: true })`；
   * `_unloadAllWars()`：在卸载 6 个 War Model/Provider 后调用 `ActiveWarStore.clearActiveWar()`；
   * `getOngoingWar()`：保持兼容签名，优先返回 `ActiveWarStore.getWarInstance()` 或继续按原回退顺序查询（推荐直接 `return AppSessions_ActiveWarStore.getWarInstance() ?? ...`，避免极少数绕过 `GameFlow` 直接 `loadWar` 的测试路径失配；待后续统一）。
3. **`src/stages/BoardHost.ts`**：
   * 改为订阅 `AppSessions_ActiveWarStore`（不再依赖 `SceneStore`）；
   * `_syncActiveWar(entry: ActiveWarEntry | null)` 直接从 `entry?.war ?? null` 获取战局实例；挂载/卸载与 Render Lease 逻辑保持不变。
4. **`src/appSessions/WarSessionController.ts`**：
   * 删除本地重复定义的 `ActiveWarScene` 类型，直接复用 `AppSessions_NavigationTypes.ActiveWarEntry`；
   * 改为订阅 `AppSessions_ActiveWarStore`；
   * `getActiveWar()` 返回 `AppSessions_ActiveWarStore.getWarInstance()`（或保留 `_activeEntry?.war ?? null`）。
5. **`src/appSessions/AppCore.ts`**：
   * `bootstrap()` 中在安装 `WarSessionController` 附近安装 `NavigationOverlayCoordinator.install()`（幂等，保存 `_uninstallOverlayCoordinator`）；
   * `resetForTest()` 中卸载 `_uninstallOverlayCoordinator` 并依次调用：
     * `AppSessions_NavigationOverlayCoordinator.resetForTest()`；
     * `AppSessions_NavigationStore.resetForTest()`；
     * `AppSessions_ActiveWarStore.reset()`；
     * `AppSessions_SessionDraftStore.resetForTest()`。
6. **`src/uiBridges/LegacyScenePanelSync.ts`**：
   * 改为订阅 `AppSessions_NavigationStore`（消费 `snapshot.currentRoute`），并记录 `_lastSyncedRoute`：仅当 `route !== _lastSyncedRoute` 时同步面板，忽略仅变更 `overlayStack` 的通知；当 `GameFlow` 调用 `resetRoute(..., { force: true })` 时会分配新的 `currentRoute` 引用，从而正常触发同路由旧面板重置与同 `warId` / `slotIndex` 战局重载；
   * 5 个战局路由分支从 `AppSessions_ActiveWarStore.getActiveWar()` 获取并校验 `entry.kind === route.type` 后打开对应旧面板（不匹配时仅安全跳过，避免打开空 `war` 面板）；
   * `RwReplayList` 分支：若 `route.draftId` 存在，从 `SessionDraftStore.getDraft<ReplayWar_Types.ReplayListOpenData>(route.draftId)` 还原；否则使用默认 `{ filter: null, usePreviousFilter: true, usePreviousPageIndex: true }`；
   * `MfrCreateSettings` 分支：从 `SessionDraftStore.getDraft<MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator>(route.draftId)` 还原 `roomCreator`；缺失时安全跳过并打 `Logger.warn`。

---

### 3.4 M4：测试迁移与新增测试清单

| 动作 | 文件路径 | 覆盖重点 |
| :--- | :--- | :--- |
| 删除 | `tests/app-scene-store.test.mjs` | 由 `navigation-store.test.mjs` + `active-war-store.test.mjs` 替代 |
| 新增 | `tests/session-draft-store.test.mjs` | `putDraft` / `getDraft` / `deleteDraft` / `pin` 与 `unpin` / `retainOnly` 回收计数与 `resetForTest` |
| 新增 | `tests/active-war-store.test.mjs` | 5 种战局写入、相同引用幂等不 bump `revision`、`clearActiveWar`、订阅/取消订阅、`reset` |
| 新增 | `tests/navigation-store.test.mjs` | 21 种路由纯值校验、`push/replace/pop/reset`、栈底保护、相同路由幂等、`resetRoute({ force: true })`、`overlay` 元数据默认值、重复 `overlayId` 替换结算、主栈变更自动清 `route` 弹层、`isLoginReset` 清 `global` 保留 `preserveOnLoginReset`、`onDismiss` 仅触发一次且防重入、孤儿 `draftId` 自动 GC、`LegacyScenePanelSync`（`force: true` 同路由重同步与仅改 `overlayStack` 忽略） |
| 新增 | `tests/navigation-overlay-coordinator.test.mjs` | `InputGate` 动态让位与恢复矩阵、IME 组合态跳过、输入框聚焦时 `Escape` 关闭 React 弹层、不可关闭 `blocking` 层吞掉 `Escape` 不越级、`activeLegacyForegroundPanelIds` 让位、`isMapPreviewActive` 关闭地图预览、`createOverlayBackedOverride` 的 `open/replace/close/notifyClosed/onOpen throw` 全生命周期 |
| 迁移 | `tests/app-core-bootstrap.test.mjs` | 切换 `SceneStore` → `NavigationStore` + 校验 `NavigationOverlayCoordinator` 安装与 `resetForTest` 清理 |
| 迁移 | `tests/board-camera-bridge.test.mjs` | 切换场景驱动 → `ActiveWarStore` |
| 迁移 | `tests/board-host.test.mjs` | 切换订阅断言 → `ActiveWarStore` |
| 迁移 | `tests/war-session-controller.test.mjs` | 切换驱动源 → `ActiveWarStore` |
| 迁移 | `tests/roguelike-m6-regression.test.mjs` | 切换 `SceneStore` 断言 → `NavigationStore` / `ActiveWarStore` |
| 扩展 | `tests/panel-override-registry.test.mjs` | 验证现有契约不变（可选补充与 `createOverlayBackedOverride` 联动回归） |
| 扩展 | `tests/infra-egret-boundary.test.mjs` | 在非空覆盖断言中显式检查 5 个新文件均被 AST 扫描且零 `Egret_*` / 零 Legacy UI/Host 引用 |

---

## 4. `src/internal.ts` 导出顺序与 AST 边界守卫

### 4.1 `src/internal.ts` 导出位置约束（严防 TDZ）

当前 `src/internal.ts` 第 30–31 行为：

```ts
export * as AppSessions_SceneTypes from "./appSessions/SceneTypes.ts";
export * as AppSessions_SceneStore from "./appSessions/SceneStore.ts";
```

替换为（严格按依赖拓扑排序）：

1. **原第 30–31 行位置**（位于 `AuxiliaryTypes_ExternalStore` 与 `UiBridges_CanvasSurfaceBridge` 之后，仅依赖 `ExternalStore` 或 `import type`）：
   ```ts
   export * as AppSessions_NavigationTypes from "./appSessions/NavigationTypes.ts";
   export * as AppSessions_SessionDraftStore from "./appSessions/SessionDraftStore.ts";
   export * as AppSessions_ActiveWarStore from "./appSessions/ActiveWarStore.ts";
   export * as AppSessions_NavigationStore from "./appSessions/NavigationStore.ts";
   ```
2. **`AppSessions_NavigationOverlayCoordinator` 导出位置**：
   * 该模块默认适配器引用 `Helpers_InputGate`、`UiBridges_CanvasSurfaceBridge`、`UiBridges_MapPreviewBridge`、`UiBridges_PanelOverrideRegistry`、`AppSessions_NavigationStore`、`AppSessions_SessionDraftStore`。
   * 注意 `Helpers_InputGate` 位于 `src/internal.ts` 较靠后位置（在 `Keyboard_KbManager` 之后），因此**必须**将：
     ```ts
     export * as AppSessions_NavigationOverlayCoordinator from "./appSessions/NavigationOverlayCoordinator.ts";
     ```
     放置在 `export * as Helpers_InputGate from "./helpers/InputGate.ts";` **之后**且在 `AppSessions_AppCore` / `Helpers_GameFlow` 之前（或在默认适配器内使用函数体惰性读取并在 `src/internal.ts` 中仍置于 `Helpers_InputGate` 之后双保险）。
3. **验证要求**：每个里程碑修改 `src/internal.ts` 后均须执行 `node --experimental-vm-modules --test tests/internal-modules.test.mjs`，确认双桶无重叠、无缺漏、无反向依赖 Legacy、无 TDZ。

### 4.2 AST 边界守卫覆盖（`tests/infra-egret-boundary.test.mjs`）

* `BOUNDARY_PREFIXES` 已包含 `'src/appSessions/'`，因此以下 5 个新文件自动纳入零 `Egret_*` 与零 Forbidden UI/Host 标识符扫描：
  * `src/appSessions/NavigationTypes.ts`
  * `src/appSessions/SessionDraftStore.ts`
  * `src/appSessions/ActiveWarStore.ts`
  * `src/appSessions/NavigationStore.ts`
  * `src/appSessions/NavigationOverlayCoordinator.ts`
* 在 `tests/infra-egret-boundary.test.mjs` 的非空断言列表中显式添加 `matchedFiles.has(...)` 检查，防止后续重命名/移目录导致静默漏检。

---

## 5. 分里程碑实施与验收清单（M1–M4）

### M1 — 纯值类型契约、`ActiveWarStore` 与 `SessionDraftStore`

* **涉及文件**：
  * 新增 `src/appSessions/NavigationTypes.ts`
  * 新增 `src/appSessions/SessionDraftStore.ts`
  * 新增 `src/appSessions/ActiveWarStore.ts`
  * 修改 `src/internal.ts`（追加导出）
  * 新增 `tests/session-draft-store.test.mjs`、`tests/active-war-store.test.mjs`
* **验收命令**：
  * `npm run check`
  * `node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/session-draft-store.test.mjs tests/active-war-store.test.mjs`

### M2 — `NavigationStore` 双栈真相源与 `NavigationOverlayCoordinator`

* **涉及文件**：
  * 新增 `src/appSessions/NavigationStore.ts`
  * 新增 `src/appSessions/NavigationOverlayCoordinator.ts`
  * 修改 `src/internal.ts`（按第 4.1 节顺序导出）
  * 新增 `tests/navigation-store.test.mjs`、`tests/navigation-overlay-coordinator.test.mjs`
* **验收命令**：
  * `npm run check`
  * `node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/navigation-store.test.mjs tests/navigation-overlay-coordinator.test.mjs`

### M3 — 宿主、控制器、流程与旧面板同步层全量切流

* **涉及文件**：
  * 删除 `src/appSessions/SceneTypes.ts`、`src/appSessions/SceneStore.ts`
  * 修改 `src/internal.ts`（移除 `AppSessions_SceneTypes` / `AppSessions_SceneStore`）
  * 修改 `src/helpers/GameFlow.ts`
  * 修改 `src/stages/BoardHost.ts`
  * 修改 `src/appSessions/WarSessionController.ts`
  * 修改 `src/appSessions/AppCore.ts`
  * 修改 `src/uiBridges/LegacyScenePanelSync.ts`
* **验收命令**：
  * `npm run check`
  * 全仓检索 `SceneStore` / `SceneTypes` 确认 `src/` 下零残留引用。

### M4 — 测试套件全量迁移与 AST 边界守卫收口

* **涉及文件**：
  * 删除 `tests/app-scene-store.test.mjs`
  * 迁移 `tests/app-core-bootstrap.test.mjs`、`tests/board-camera-bridge.test.mjs`、`tests/board-host.test.mjs`、`tests/war-session-controller.test.mjs`、`tests/roguelike-m6-regression.test.mjs`
  * 扩展 `tests/infra-egret-boundary.test.mjs`（可选补充 `tests/panel-override-registry.test.mjs`）
* **全量验收命令（所有里程碑完成后执行）**：
  * `npm run check`
  * `node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/infra-egret-boundary.test.mjs tests/session-draft-store.test.mjs tests/active-war-store.test.mjs tests/navigation-store.test.mjs tests/navigation-overlay-coordinator.test.mjs tests/app-core-bootstrap.test.mjs tests/board-camera-bridge.test.mjs tests/board-host.test.mjs tests/war-session-controller.test.mjs tests/roguelike-m6-regression.test.mjs tests/panel-override-registry.test.mjs`
  * `npm test`
  * `npm run testEgretCircleRef`

---

## 6. 风险与后续演进衔接

### 6.1 主要风险与缓解

| 风险 | 影响 | 缓解措施 |
| :--- | :--- | :--- |
| `GameFlow` 切流瞬态不一致 | 战局路由下读到空 `ActiveWarStore`，或非战局路由下残留已销毁 war | 强制固定更新顺序（进入：先 `setActiveWar` 再 `resetRoute`；离开：先 `_unloadAllWars` + `clearActiveWar` 再 `resetRoute`），且 `LegacyScenePanelSync` 对 `kind` 与 `route.type` 做匹配守卫 |
| `onDismiss` 回调重入或重复结算 | `AppUiBridge.*Async` Promise 状态异常，或新推入弹窗被误删 | 严格执行「先移出 `_dismissHandlers` → 提交快照 & GC 草稿 → 最后 `try/catch` 触发一次 `onDismiss`」三步提交 |
| 混合期 React 弹层打开未迁移 Legacy 弹窗 / MapPreview | `InputGate` 锁死旧确认弹窗或地图预览画布，点不动也按不了 Esc | `NavigationOverlayCoordinator` 实时联动 `CanvasSurfaceBridge.shouldYieldOpaquePage`，触发让位立即释放锁并按优先级让位 `Escape` |
| IME 中文输入法按 `Escape` 取消候选词误关弹窗 | 用户在输入框内打字时误触关闭整个弹窗 | DOM `keydown` 优先跳过 `event.isComposing \|\| event.key === "Process"` |
| `AppCore.bootstrap()` 未与 `NavigationOverlayCoordinator` 成对复位 | 单测间残留 DOM `keydown` 监听器或 `InputGate` 锁 | `install()` 幂等返回 `uninstall`，`AppCore.resetForTest()` 强制卸载并调用 4 个新模块的 `resetForTest()` |
| `src/internal.ts` 模块求值顺序 TDZ | 启动或 Node VM 测试加载抛 `ReferenceError` | `NavigationOverlayCoordinator` 放在 `Helpers_InputGate` 之后，且每个里程碑立即跑 `tests/internal-modules.test.mjs` |
| 跨 `await` 异步创建草稿期间恰好发生其它导航 GC | `draftId` 在入栈前被提前回收 | `SessionDraftStore.putDraft` 支持 `pinned: true` 保护，入栈后或 `finally` 中 `unpinDraft` |

### 6.2 与后续阶段工作的衔接

* **衔接 P0 第 1 点（`requestId` Promise RPC）**：表单提交与异步动作收敛为 `await request(...)` 后，可直接配合 `overlayStack` 的 `blocking: true, dismissibleByEscape: false` 轻量提交态或局部按钮 `isPending`，无需额外全局弹窗状态。
* **衔接 P1（War HUD Snapshot Store）**：未来战局 HUD 响应式快照层直接订阅 `AppSessions_ActiveWarStore`，无需感知 `GameFlow` 或 6 个 War Model/Provider 的差异。
* **衔接 P1（Pure Core / Board Runtime 拆分）**：`NavigationTypes`、`NavigationStore`、`SessionDraftStore` 零 Egret 依赖，可直接归入未来 Pure Core 包；`ActiveWarStore` 的类型仅用 `import type`，拆分时几乎零迁移成本。
* **衔接 React 引入与首批迁移**：引入 React 后，顶层 AppShell 通过 `useSyncExternalStore(NavigationStore.subscribe, NavigationStore.getSnapshot)` 驱动 `#tw-ui-root` 页面与 `#tw-modal-root` 弹层；迁移旧面板时直接用 `createOverlayBackedOverride(...)` 注册到 `PanelOverrideRegistry`，即可自动获得双栈管理、`InputGate` 动态让位、`Escape` 仲裁与草稿自动回收。
