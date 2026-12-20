# TinyWars GamePanels 接管注册表与 AppUiBridge 扩展技术规格书

> **文档用途**：本文档为 TinyWars **无 React 前置阶段** UI 解耦工作的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 `AGENTS.md` 与 `.agents/skills/tinywars-local-dev` 阅读本文档，即可按里程碑 **M1–M5** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端、`CommonProto.proto` 或 `TinyWarsExternals` 生成管线改动）。
>
> **范围边界**：本文档**仅**规范 `PanelOverrideRegistry`、`GamePanels_Manager` 双通道调度、`getRunningPanel` 清理、`CommonInputPanel` 契约清洗、`AppUiBridge` 扩展（含 `patchHandler`、取消/关闭闭环、`*Async` Promise API）及 AST 边界测试扩充。**不**引入 React/Tailwind，**不**批量迁移现有业务 View 中的 `openPanel(dict.Common*)` 调用点。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

在动手编码前，以下 6 条核心不变量必须全程严格遵守：

1. **分层互补定位**：
   - **`UiBridges_PanelOverrideRegistry`（过渡期双跑适配层）**：负责全仓 **364 个** `GamePanels_Dict` 面板按强类型 `PanelId` 透明接管，确保现有 **327 个** 直接调用 `GamePanels_Manager` 的旧视图文件**一行不改**即可逐个灰度切换到未来新 UI。
   - **`UiBridges_AppUiBridge`（长期保留的语义化 UI 能力门面）**：面向无 UI 核心层（Model / Provider / Headless Controller）与未来新 React 页面，收口高频通用交互与精选游戏领域选择器（共 **30 个**方法，**不含** WarEvent 编辑器专属面板）。
2. **零 Egret 依赖的注册表边界**：
   - `PanelOverrideRegistry` 位于 `src/uiBridges/PanelOverrideRegistry.ts`，按强类型字符串 `PanelId`（由 `DictType` 自动推导，无需手工维护第二份清单）索引，**运行时零 `GamePanels_Dict` / `ResManager` / `Egret_*` 依赖**。
   - 必须通过 `tests/infra-egret-boundary.test.mjs` 的 AST 守卫。由于该测试会扫描源码中**全部** `ts.isIdentifier`（包括 `import type` 中的标识符），因此**不得**在 `src/uiBridges/PanelOverrideRegistry.ts` 内直接出现 `GamePanels_*` 标识符。推荐做法：将 `PanelId` / `PanelOpenDataMap` 的纯类型隔离至 `src/uiBridges/PanelIdTypes.ts`（或借助 `Dict.ts` 反向做类型断言校验），详见 §3.1 与 §8.2。
3. **统一生命周期协同与零 `UiPanel` 实例外泄**：
   - 被接管面板与旧 `UiPanel` 共享 `GamePanels_Manager` 的同一套 `_queueDict` 串行队列、同 `layer` 的 `isExclusive` 互斥关闭、以及 `closeAllPanelsExcept` 切场景清场逻辑。
   - 新增 `GamePanels_Manager.checkIsPanelOpen(config): boolean`，统一反映旧面板与被接管面板的打开状态。
   - 全仓现有 **7 处** `getRunningPanel(...) != null` / `== null` 判空全部迁移到 `checkIsPanelOpen`；最后 **1 处**跨面板实例方法调用（`WeEventNameListPanel.ts:245` → `WeMainPanel.setAndReviseSelectedEventId`）解耦为 `Notifications_Dispatcher` 事件；外部代码不再依赖 `getRunningPanel`。
4. **严格防冲突与运行中切换自动清场**：
   - `registerOverride(panelId, handler)` 若检测到该 `panelId` 已存在接管器，**直接抛出明确错误**（必须先注销旧接管器，禁止静默覆盖）；返回值是一个**幂等、带 token 校验**的 `unregister: () => void`（旧 token 不会误删后续新注册的接管器）。同时提供 `unregisterOverride(panelId)` 与 `resetForTest()`。
   - 当某 `panelId` 正处于运行状态时发生 `registerOverride` 或 `unregisterOverride`，通过 `subscribeChange` 通知 `GamePanels_Manager` 自动排队关闭当前运行中的实例。关闭操作**严格按本次打开时记录的归属通道**执行（legacy 走 `panel.close()`，override 走原 `handler.close()`），杜绝“旧面板关不掉”或“新旧双实例残留”。
5. **彻底清洗 `CommonInputPanel` 实例泄露**：
   - 将 `CommonInputPanel.OpenData.callback` 从 `(panel: Panel) => any` 清洗为纯数据回调 `(text: string, closePanel: () => void) => unknown`（并补 `callbackOnCancel?`），同步迁移全仓 **19 个文件共 31 处**调用点（其中 **9 处** `isAutoClose: false` 调用改用第二个参数 `closePanel()`）。
6. **`AppUiBridge` 增量覆写 + 防泄漏取消闭环 + `*Async` 封装**：
   - 保留 `setHandler(partial | null)` 整表替换语义与 `resetHandler()` 与现有测试 100% 兼容；新增 `patchHandler(partial)` 返回可撤销闭包，支持局部叠加覆写（例如过渡期单独接管 `showToast` / `showToastLang`）。
   - 为涉及 `*Async` 封装的 **18 个**旧 `Common*Panel` 补齐一次性防重复结算的取消/关闭回调机制：
     - `CommonConfirmPanel` 保留 `callbackOnCancel` 仅由取消按钮 / `K` 触发，并**新增 `callbackOnClose`** 处理右上角关闭 / `Escape` / 强制清场；
     - 其余输入/选择面板补 `callbackOnCancel`；
     - `CommonAlertPanel` 补 `callbackOnClose`；
     - `CommonChooseSingleCoIdPanel` 区分 `selected` / `setNull` / `cancelled`。
   - 所有 `*Async` 方法在无 UI handler（headless 默认模式）下必须**立即 resolve 默认取消值**（`void` / `false` / `"dismiss"` / `null` / `{ confirmed: false }` / `{ type: "cancelled" }`），**绝不挂起**。

---

## 2. 总体架构与模块依赖图

### 2.1 模块关系与控制流

```mermaid
flowchart LR
    subgraph Callers["调用方"]
        LegacyViews["现有旧视图\n(327 个文件)"]
        CoreLogic["无 UI 核心层\nModel / Provider / Controller"]
        FutureReact["未来 React Shell\n(独立目录, 不进 internal.ts)"]
    end

    subgraph Bridges["src/uiBridges/ (零 Egret 依赖)"]
        AppBridge["AppUiBridge\n(30 方法 + patchHandler + 19 *Async)"]
        WarBridge["WarUiBridge\n(既有战内动画/对话桥)"]
        Registry["PanelOverrideRegistry\n(按 PanelId 注册/订阅)"]
    end

    subgraph Adapter["旧 UI 适配与调度层"]
        LegacyAdapter["LegacyUiBridgeAdapter"]
        PanelMgr["GamePanels_Manager\n(双通道队列 / 互斥 / 清场)"]
        PanelDict["GamePanels_Dict\n(自动注入 panelId)"]
        LegacyPanel["传统 UiPanel\n(StageManager / ResManager)"]
        FloatTxt["FloatText\n(Toast)"]
    end

    OverrideHandler["外部接管实现\n(未来 React 弹窗/页面)"]

    LegacyViews -->|"openPanel / closePanel / checkIsPanelOpen"| PanelMgr
    CoreLogic -->|"语义化调用 / *Async"| AppBridge
    CoreLogic -->|"战内过场"| WarBridge
    FutureReact -->|"registerOverride(panelId, handler)"| Registry
    FutureReact -->|"patchHandler({ showToast })"| AppBridge

    AppBridge --> LegacyAdapter
    WarBridge --> LegacyAdapter
    LegacyAdapter -->|"showToast / showToastLang"| FloatTxt
    LegacyAdapter -->|"其余弹窗"| PanelMgr

    PanelDict -->|"提供 PanelConfig (含 panelId)"| PanelMgr
    PanelMgr -->|"getOverride(panelId)"| Registry
    Registry -.->|"subscribeChange (依赖反转)"| PanelMgr
    PanelMgr -->|"kind: legacy"| LegacyPanel
    PanelMgr -->|"kind: override"| OverrideHandler
```

**关键依赖反转说明**：
- `PanelOverrideRegistry` **绝不** import `GamePanels_Manager`、`GamePanels_Dict` 或 `ResManager`。
- 由 `GamePanels_Manager` 单向订阅 `PanelOverrideRegistry.subscribeChange(...)`，从而在启动早期（`ResManager.init()` 尚未完成时）即可安全调用 `registerOverride(...)`。
- 未来通过 `PanelOverrideRegistry` 注册一个接管器（例如 `"CommonConfirmPanel"`）后，**旧 View 调用与 `AppUiBridge` 调用会自动统一路由到同一个外部接管器**（唯一例外是 `showToast` / `showToastLang`，它们走 `FloatText`，未来直接用 `AppUiBridge.patchHandler` 单独替换即可）。

### 2.2 `src/internal.ts` 导出顺序约定

`src/internal.ts` 严格依赖导出顺序（急切依赖在消费者之前）：

- **约 L18–L20**（早期无 UI 桥接层）：
  ```ts
  export * as UiBridges_AppUiBridge from "./uiBridges/AppUiBridge.ts";
  export * as UiBridges_WarUiBridge from "./uiBridges/WarUiBridge.ts";
  export * as UiBridges_PanelOverrideRegistry from "./uiBridges/PanelOverrideRegistry.ts";
  ```
- **约 L494–L500**（面板与旧壳适配层，保持原有位置）：
  ```ts
  export * as GamePanels_Dict from "./gamePanels/Dict.ts";
  export * as GamePanels_Manager from "./gamePanels/Manager.ts";
  export * as UiBridges_LegacyUiBridgeAdapter from "./uiBridges/LegacyUiBridgeAdapter.ts";
  export * as UiBridges_LegacyScenePanelSync from "./uiBridges/LegacyScenePanelSync.ts";
  export * as UiBridges_LegacyUiShell from "./uiBridges/LegacyUiShell.ts";
  export * as GamePanels_Types from "./gamePanels/Types.ts";
  ```
- 若新增纯类型文件 `src/uiBridges/PanelIdTypes.ts`，仅在类型层面被引用，可放在 `UiBridges_PanelOverrideRegistry` 之前导出（或仅由 `import type` 引入）。

---

## 3. `PanelOverrideRegistry` 与 `GamePanels_Manager` 详细设计

### 3.1 `PanelId` 自动推导与零 `GamePanels_*` 标识符隔离

1. **`src/gamePanels/Types.ts`** 中为 `PanelConfig<T>` 增加可选字段 `panelId`：
   ```ts
   export interface PanelConfig<T> {
       panelId?        : string;
       cls             : new () => Ui_Interfaces_IUiPanel.IUiPanel<T>;
       skinName        : string;
       layer           : Graphics_Constants.DisplayLayerId;
       isExclusive?    : boolean;
       needCache?      : boolean;
   }
   ```
   > 说明：`panelId` 类型在 `PanelConfig` 上为 `string`（具体字面量联合 `PanelId` 由 `DictType` 推导），兼容测试文件中手写的简化 mock `PanelConfig` 对象。

2. **`src/gamePanels/Dict.ts`** 导出 `PanelId` / `PanelOpenDataMap` 类型，并在 `getDict()` 初始化末尾自动为全部 364 个条目写入 `panelId`（无需手工维护第二份清单）：
   ```ts
   export type PanelId = keyof DictType;
   export type PanelOpenDataMap = {
       [K in PanelId]: DictType[K] extends GamePanels_Types.PanelConfig<infer T> ? T : never;
   };

   // 在 getDict() 完成 _dict 初始化后（与 resTypeId 后缀修正同级）：
   for (const key in _dict) {
       const panelId = key as PanelId;
       _dict[panelId].panelId = panelId;
   }
   ```

3. **与 `tests/infra-egret-boundary.test.mjs` 的兼容方案（推荐）**：
   - `tests/infra-egret-boundary.test.mjs` 对边界文件内所有 `ts.isIdentifier` 执行扫描，**会拦截包含 `GamePanels_Dict` 在内的 `import type`**。
   - **推荐做法**：在 `src/uiBridges/PanelOverrideRegistry.ts` 中将自身公开 API 定义为泛型 `<T = unknown>`（仅使用 `string` 作为运行期键，不出现任何 `GamePanels_*` 标识符），使其 100% 原生通过 `infra-egret-boundary.test.mjs`；同时在 `src/gamePanels/Dict.ts` 或独立的 `src/uiBridges/PanelOverrideTyped.ts`（或直接由 `PanelOverrideRegistry` 提供可选泛型约束，不绑定 `GamePanels_Dict` 运行时）中导出强类型绑定辅助函数：
     - **零 Egret 边界文件**：`src/uiBridges/PanelOverrideRegistry.ts`（纯运行时注册表，键类型为 `string`，值类型为 `PanelOverrideHandler<any>`，完全零 `GamePanels_*` 标识符）；
     - **强类型约束导出**（位于 `src/gamePanels/OverrideTypes.ts` 或 `src/gamePanels/Dict.ts`）：基于 `PanelId` 与 `PanelOpenDataMap` 对 `registerOverride` 提供 `TypedRegisterOverride` 包装函数（仅类型收窄，运行期直通 `UiBridges_PanelOverrideRegistry.registerOverride`）。
   - 若希望 `PanelOverrideRegistry.ts` 本身直接带强类型 `PanelId`：也可在 `tests/infra-egret-boundary.test.mjs` 中为 `ImportTypeNode` / 仅类型 `ImportDeclaration` 放行 `GamePanels_Dict`（但需同步加单测断言无 runtime 值导入）。**本文档推荐前一种方案**，因为无需削弱现有 AST 守卫规则。

### 3.2 `src/uiBridges/PanelOverrideRegistry.ts` 接口契约

```ts
export interface PanelOverrideContext {
    panelId      : string;
    layer        : number;
    notifyClosed : () => void;
}

export interface PanelOverrideHandler<T = unknown> {
    open  : (openData: T, context: PanelOverrideContext) => void | Promise<void>;
    close : () => void | Promise<void>;
}

export type PanelOverrideChangeEvent =
    | { readonly type : "registered";   readonly panelId : string }
    | { readonly type : "unregistered"; readonly panelId : string }
    | { readonly type : "reset" };

export type PanelOverrideChangeListener = (event: PanelOverrideChangeEvent) => void;

export function registerOverride<T = unknown>(
    panelId : string,
    handler : PanelOverrideHandler<T>,
): () => void;

export function unregisterOverride(panelId: string): boolean;

export function getOverride(panelId: string): PanelOverrideHandler<any> | null;

export function hasOverride(panelId: string): boolean;

export function getRegisteredPanelIds(): string[];

export function subscribeChange(listener: PanelOverrideChangeListener): () => void;

export function resetForTest(): void;
```

**关键行为规范**：
- **重复注册直接抛错**：若 `_overrideMap.has(panelId)` 为真，`registerOverride` 抛出 `Error(\`PanelOverrideRegistry.registerOverride() duplicate override for panelId: ${panelId}.\`)`。
- **token 保护的注销函数**：内部为每次 `registerOverride` 分配递增 `token`。返回的 `() => void` 仅在当前记录存在且 `entry.token === token` 时才删除并派发 `{ type: "unregistered", panelId }`；重复调用幂等无副作用。
- **`unregisterOverride(panelId)`**：若存在则删除并派发 `{ type: "unregistered", panelId }`，返回 `true`；否则返回 `false`。
- **`resetForTest()`**：清空 `_overrideMap` 并派发 `{ type: "reset" }`；**注意不要清空 `_changeListeners`**（否则会断开 `GamePanels_Manager` 的永久订阅！若需清理测试订阅者，测试方应使用 `subscribeChange` 返回的取消订阅函数）。
- 派发通知前对 `_changeListeners` 做 `Array.from(...)` 快照，避免监听器内部增删订阅导致迭代异常。

### 3.3 `src/gamePanels/Manager.ts` 双通道状态机

#### 内部状态结构

将原有的 `_runningPanelDict` 替换为统一的有标签联合体 Map，并维护已见 `panelId -> PanelConfig` 索引：

```ts
type RunningPanelEntry =
    | {
        readonly kind  : "legacy";
        readonly panel : Ui_Interfaces_IUiPanel.IUiPanel<any>;
    }
    | {
        readonly kind    : "override";
        readonly panelId : string;
        readonly handler : UiBridges_PanelOverrideRegistry.PanelOverrideHandler<any>;
        readonly token   : number;
    };

const _runningEntryDict = new Map<GamePanels_Types.PanelConfig<any>, RunningPanelEntry>();
const _configByPanelId  = new Map<string, GamePanels_Types.PanelConfig<any>>();
let _nextOverrideToken  = 0;
```

> 说明：`_configByPanelId` 在 `addToQueue` 时按 `if (config.panelId) _configByPanelId.set(config.panelId, config)` 自动登记，因此即使 `registerOverride` 在 `GamePanels_Dict.getDict()` 尚未初始化之前被调用，也不会触发任何字典初始化或空指针异常。

#### 状态流转规则（全部在 `addToQueue(config, ...)` 串行执行）

1. **`openPanel<T>(config, openData): Promise<Ui_Interfaces_IUiPanel.IUiPanel<T> | null>`**
   - 检查全仓结果确认：`openPanel` 返回值目前**全仓零处消费**，将返回类型放宽为 `Promise<IUiPanel<T> | null>`（override 通道返回 `null`）零破坏。
   - 在 `doOpen(config, openData)` 内：
     1. 查询当前接管器：`const overrideHandler = config.panelId ? UiBridges_PanelOverrideRegistry.getOverride(config.panelId) : null`。
     2. 读取运行中条目：`const running = _runningEntryDict.get(config)`。
     3. **若已运行且通道一致**：
        - `running.kind === "legacy" && overrideHandler == null`：走既有 `openViaRunningPanel`（`setOpenData` + `applyOpenData`）。
        - `running.kind === "override" && overrideHandler === running.handler`：直接调用 `await overrideHandler.open(openData, { panelId, layer: config.layer, notifyClosed })`（复用原 `running.token`），返回 `null`。
     4. **若已运行但通道不一致（或 handler 对象引用已变）**：
        - 先调用 `await doClose(config)`（严格按 `running` 记录的旧通道关闭），再继续按新通道打开。
     5. **互斥处理**：
        - 若 `!_runningEntryDict.has(config) && config.isExclusive`，调用 `closeAllPanelsInLayerExcept(config.layer, [config])`（**保持与现有代码一致的同步入队行为，不要在此处引入意外的异步时序倒挂**，详见 §8.2 陷阱 7）。
     6. **新开 override 通道**：
        - 分配 `const token = ++_nextOverrideToken`；
        - 先写入 `_runningEntryDict.set(config, { kind: "override", panelId, handler: overrideHandler, token })`（确保 `open()` 内部同步调用 `notifyClosed()` 或 `checkIsPanelOpen()` 时状态正确）；
        - 执行 `await overrideHandler.open(openData, { panelId, layer: config.layer, notifyClosed: () => _onOverrideSelfClosed(config, token) })`；
        - 若 `overrideHandler.open` **抛出异常**：仅当当前 `_runningEntryDict.get(config)` 仍是该 `token` 时删除该条目，然后继续 rethrow。
        - 返回 `null`。
     7. **新开 legacy 通道**：
        - 保持既有 `openViaCachedPanel` / `openViaCreatePanel` 逻辑，写入 `_runningEntryDict.set(config, { kind: "legacy", panel })`。

2. **`doClose(config)`**
   - 读取 `const entry = _runningEntryDict.get(config)`；不存在则直接返回。
   - 若 `entry.kind === "legacy"`：`await entry.panel.close()` → `Stages_StageManager.getLayer(config.layer).removeUiChild(entry.panel)` → 仅当 `_runningEntryDict.get(config) === entry` 时删除。
   - 若 `entry.kind === "override"`：先删除 `_runningEntryDict.delete(config)`（避免 `handler.close()` 内部再触发 `notifyClosed()` 时重入），再 `await entry.handler.close()`。

3. **`_onOverrideSelfClosed(config, token)`**
   - 仅当 `entry?.kind === "override" && entry.token === token` 时执行 `_runningEntryDict.delete(config)`。
   - **防止陈旧回调误伤**：若旧实例触发延迟的 `notifyClosed` 时面板已经被新一轮 `openPanel` 重新打开（拥有新 `token`），该回调被安全忽略。

4. **响应 `PanelOverrideRegistry.subscribeChange(event)`**（在 `GamePanels_Manager` 模块初始化时订阅一次）
   - `event.type === "registered"` 或 `"unregistered"`：
     - 查找 `const config = _configByPanelId.get(event.panelId)`；
     - 若 `config != null && checkIsPanelOpen(config)`（或者 `_queueDict.get(config)?.length` 大于 0），立即调用 `void closePanel(config)` 排队关闭当前运行中实例。
   - `event.type === "reset"`：
     - 遍历 `_runningEntryDict`，对所有 `entry.kind === "override"` 的 `config` 调用 `void closePanel(config)`。

5. **统一查询与清场**
   - 新增 `export function checkIsPanelOpen<T>(config: GamePanels_Types.PanelConfig<T>): boolean { return _runningEntryDict.has(config); }`
   - 保留 `export function getRunningPanel<T>(config: GamePanels_Types.PanelConfig<T>): Ui_Interfaces_IUiPanel.IUiPanel<T> | null` 并标记 `@deprecated`：仅在 `entry?.kind === "legacy"` 时返回 `entry.panel`，否则返回 `null`。
   - `closeAllPanelsExcept` 与 `closeAllPanelsInLayerExcept`（原 L120–L144）内的判断条件从：
     `((queue.length) || (getRunningPanel(config)))`
     统一改为：
     `((queue.length) || (checkIsPanelOpen(config)))`。
   - 同时检查并确保：即便某个 `config` 是以某种路径进入 `_runningEntryDict` 而 `_queueDict` 尚无条目，也被正确覆盖。

---

## 4. `getRunningPanel` 清理与 `WeMainPanel` 解耦精确清单

### 4.1 迁移为 `GamePanels_Manager.checkIsPanelOpen(...)` 的 7 处判空

| # | 文件路径 | 行号 | 说明 |
| :---: | :--- | :---: | :--- |
| 1 | `src/baseWar/view/BwProduceUnitPanel.ts` | L448 | `!getRunningPanel(...BwProduceUnitPanel)` → `!checkIsPanelOpen(...)` |
| 2 | `src/lobby/view/LobbyBottomPanel.ts` | L154 | `!getRunningPanel(...ChatPanel)` → `!checkIsPanelOpen(...)` |
| 3 | `src/lobby/view/LobbyBottomPanel.ts` | L184 | `!getRunningPanel(...LobbyStartPanel)` → `!checkIsPanelOpen(...)` |
| 4 | `src/rogueLike/views/RlwCampPanel.ts` | L148 | `getRunningPanel(...RlwTalentRewardPanel) != null` → `checkIsPanelOpen(...)` |
| 5 | `src/rogueLike/views/RlwCampPanel.ts` | L577 | `getRunningPanel(...RlwPostBattleConfirmPanel) == null` → `!checkIsPanelOpen(...)` |
| 6 | `src/rogueLike/views/RlwCampPanel.ts` | L581 | `getRunningPanel(...RlwTalentRewardPanel) == null` → `!checkIsPanelOpen(...)` |
| 7 | `src/uiBridges/LegacyUiBridgeAdapter.ts` | L21 | `isChatPanelOpen: () => GamePanels_Manager.checkIsPanelOpen(GamePanels_Dict.getDict().ChatPanel)` |

### 4.2 解耦全仓最后 1 处跨面板实例方法调用

| 文件 | 改动内容 |
| :--- | :--- |
| `src/notifications/Mapping.ts` | 新增通知类型：`WeSelectEvent: { eventId: number; needScroll: boolean }` |
| `src/warEvent/view/WeMainPanel.ts` | 在 `_setNotifyListenerArray`（L63–L66）中订阅 `"WeSelectEvent"`，回调中执行 `this.setAndReviseSelectedEventId(data.eventId, data.needScroll)` |
| `src/warEvent/view/WeEventNameListPanel.ts` | L245 替换为 `Notifications_Dispatcher.dispatch("WeSelectEvent", { eventId: openData.eventId, needScroll: true })`，并清理不再使用的 `GamePanels_Manager` / `GamePanels_Dict` / `WarEvent_View_WeMainPanel` 导入（若该文件别处仍使用则保留） |

### 4.3 需同步更新 mock 的现有测试文件

以下测试手动 mock 了 `GamePanels_Manager`，需同步补齐/切换 `checkIsPanelOpen`：
- `tests/ui-bridges.test.mjs:144`
- `tests/roguelike-m6-regression.test.mjs:114`
- `tests/roguelike-stage-branching.test.mjs:138`

---

## 5. `CommonInputPanel` 契约清洗与全仓 31 处调用点清单

### 5.1 新 `OpenData` 契约（`src/common/view/CommonInputPanel.ts`）

```ts
export type OpenData = {
    title               : string;
    currentValue        : string;
    tips                : string | null;
    minLength?          : number;
    maxChars            : number | null;
    charRestrict        : string | null;
    canBeEmpty?         : boolean;
    isMultiLine?        : boolean;
    isAutoClose?        : boolean;          // 留空=true
    callback            : (text: string, closePanel: () => void) => unknown;
    callbackOnCancel?   : () => unknown;
};
```

**核心结算语义**：
- 当 `isAutoClose !== false`（默认自动关闭）：点击确认并通过长度校验后，先置 `_isHandled = true`、调用 `this.closePanel()`，再执行 `callback(text, () => this.closePanel())`。
- 当 `isAutoClose === false`（外部自行校验并决定是否关闭）：点击确认并通过内置长度校验后，**不提前将 `_isHandled` 置为 `true`**；传入一个受当前打开实例 token 保护的 `closeThis()` 闭包，只有当调用方实际执行 `closeThis()` 时才置 `_isHandled = true` 并调用 `this.closePanel()`。这样如果外部校验失败弹出 Toast 并留在输入框内，用户随后点击取消/关闭/`Escape`，`callbackOnCancel` 依然会正确触发！

### 5.2 全仓 19 个文件共 31 处调用点迁移清单

| # | 文件路径 | 行号 | `isAutoClose: false` | 迁移方式 |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `src/baseWar/view/BwTileBuffListPanel.ts` | L113, L280 | 否 (2) | `panel => ... panel.getInputText()` → `text => ... text` |
| 2 | `src/baseWar/view/BwUnitBuffListPanel.ts` | L107, L260 | 否 (2) | 同上 |
| 3 | `src/campaigns/managements/views/CmCampaignCommandsPanel.ts` | L156 | **是 (1)** | `panel => ... panel.getInputText() ... panel.closePanel()` → `(text, closePanel) => ... text ... closePanel()` |
| 4 | `src/common/view/CommonChooseSingleSpmSaveSlotPanel.ts` | L269 | 否 (1) | `text => ...` |
| 5 | `src/common/view/CommonMapFilterPanel.ts` | L138, L158 | 否 (2) | `text => ...` |
| 6 | `src/common/view/CommonRoomFilterPanel.ts` | L177 | 否 (1) | `text => ...` |
| 7 | `src/common/view/CommonWarBasicSettingsPage.ts` | L374, L396, L418, L624 | 否 (4) | `text => ...` |
| 8 | `src/mapEditors/views/MeMapInfoPanel.ts` | L574 | 否 (1) | `text => ...` |
| 9 | `src/mapEditors/views/MeRlwMapDataPanel.ts` | L523, L566 | **是 (2)** | `(text, closePanel) => ...`（注：若原本未在回调内调 `closePanel()`，迁移时核查其后续关闭逻辑并保持行为一致） |
| 10 | `src/multiPlayerWar/view/MpwJoinRoomListPanel.ts` | L236, L266, L296 | **是 (3)** | `(text, closePanel) => ... closePanel()` |
| 11 | `src/rogueLike/managements/views/RmCampaignCfgPanel.ts` | L140 | **是 (1)** | `(text, closePanel) => ... closePanel()` |
| 12 | `src/rogueLike/managements/views/RmCampaignCommandsPanel.ts` | L162 | **是 (1)** | `(text, closePanel) => ... closePanel()` |
| 13 | `src/users/views/UserProfileSettingsPanel.ts` | L97 | 否 (1) | `text => ...` |
| 14 | `src/warEvent/view/WeaAddPlayerTalentDrawSimplePanel.ts` | L457 | **是 (1)** | `(text, closePanel) => ...`（核查原有手动关闭方式并保持行为一致） |
| 15 | `src/warEvent/view/WeaBigDialogueSimplePanel.ts` | L513, L576 | 否 (2) | `text => ...` |
| 16 | `src/warEvent/view/WeaPersistentShowTextPanel.ts` | L105, L146 | 否 (2) | `text => ...` |
| 17 | `src/warEvent/view/WeaSmallDialogueSimplePanel.ts` | L441, L504 | 否 (2) | `text => ...` |
| 18 | `src/warEvent/view/WeCustomCounterNameListPanel.ts` | L164 | 否 (1) | `text => ...` |
| 19 | `src/watchWar/view/WwSearchWarPanel.ts` | L211 | 否 (1) | `text => ...` |

> **合计**：19 个文件、31 处调用点（其中 9 处 `isAutoClose: false`）。迁移后执行 `npm run check` 可通过 TypeScript 静态检查保证无遗漏。

---

## 6. `AppUiBridge` 扩展规格

### 6.1 完整方法清单（既有 14 + 新增 16 = 30 个基础方法）

#### 既有 14 个方法（保持向后兼容）

| # | 方法 | 对应旧实现 / 面板 | 本次补充可选字段 |
| :---: | :--- | :--- | :--- |
| 1 | `showToast(text)` | `FloatText.show` | — |
| 2 | `showToastLang(textType)` | `FloatText.showLang` | — |
| 3 | `showAlert(options)` | `CommonAlertPanel` | `AlertOptions.callbackOnClose?: () => unknown` |
| 4 | `showConfirm(options)` | `CommonConfirmPanel` | `ConfirmOptions.callbackOnClose?: () => unknown` |
| 5 | `showError(content)` | `CommonErrorPanel` | — |
| 6 | `openBlock(options)` | `CommonBlockPanel` | — |
| 7 | `closeBlock()` | `CommonBlockPanel` | — |
| 8 | `chooseSingleNumber(options)` | `CommonChooseSingleNumberPanel` | `callbackOnCancel?: () => unknown` |
| 9 | `chooseCoAndColor(options)` | `CommonChooseCoAndColorPanel` | `callbackOnCancel?: () => unknown` |
| 10 | `chooseSingleMapEditorSlot(options)` | `CommonChooseSingleMapEditorSlotPanel` | `callbackOnCancel?: () => unknown` |
| 11 | `isChatPanelOpen()` | `GamePanels_Manager.checkIsPanelOpen(ChatPanel)` | 底层切 `checkIsPanelOpen` |
| 12 | `openRlwPostBattleConfirm()` | `RlwPostBattleConfirmPanel` | — |
| 13 | `openRlwTalentReward()` | `RlwTalentRewardPanel` | — |
| 14 | `openRlwRunSummary(options?)` | `RlwRunSummaryPanel` | — |

#### 第一梯队：新增 9 个纯通用能力

| # | 方法 | Options 类型 | 对应旧面板 | 说明 |
| :---: | :--- | :--- | :--- | :--- |
| 15 | `showHelp(options)` | `HelpOptions` | `CommonHelpPanel` | `{ getTitle?: () => string; getContent: () => string }` |
| 16 | `inputText(options)` | `InputTextOptions` | `CommonInputPanel` | 与 §5.1 清洗后的 `CommonInputPanel.OpenData` 完全对齐 |
| 17 | `inputInteger(options)` | `InputIntegerOptions` | `CommonInputIntegerPanel` | 补 `callbackOnCancel?: () => unknown` |
| 18 | `inputNullableInteger(options)` | `InputNullableIntegerOptions` | `CommonInputNullableIntegerPanel` | 补 `callbackOnCancel?: () => unknown` |
| 19 | `inputShortLangText(options)` | `InputShortLangTextOptions` | `CommonInputShortLangTextPanel` | 补 `callbackOnCancel?: () => unknown`（`LanguageText` 仅 `import type`） |
| 20 | `inputLanguageText(options)` | `InputLanguageTextOptions` | `CommonInputLanguageTextPanel` | 补 `callbackOnCancel?: () => unknown` |
| 21 | `inputDuration(options)` | `InputDurationOptions` | `CommonInputDurationPanel` | 补 `callbackOnCancel?: () => unknown` |
| 22 | `chooseMultiNumber(options)` | `ChooseMultiNumberOptions` | `CommonChooseMultiNumberPanel` | 补 `callbackOnCancel?: () => unknown` |
| 23 | `chooseMultiInteger(options)` | `ChooseMultiIntegerOptions` | `CommonChooseMultiIntegerPanel` | 补 `callbackOnCancel?: () => unknown` |

#### 第二梯队：新增 7 个精选游戏领域通用选择器（不含 WarEvent 专属）

| # | 方法 | Options 类型 | 对应旧面板 | 说明 |
| :---: | :--- | :--- | :--- | :--- |
| 24 | `chooseSingleSkinId(options)` | `ChooseSingleSkinIdOptions` | `CommonChooseSingleSkinIdPanel` | 补 `callbackOnCancel?: () => unknown` |
| 25 | `chooseSingleCoId(options)` | `ChooseSingleCoIdOptions` | `CommonChooseSingleCoIdPanel` | 补 `callbackOnCancel?: () => unknown` |
| 26 | `chooseMultiUnitType(options)` | `ChooseMultiUnitTypeOptions` | `CommonChooseMultiUnitTypePanel` | 补 `callbackOnCancel?: () => unknown` |
| 27 | `chooseSingleNormalMapId(options)` | `ChooseSingleNormalMapIdOptions` | `CommonChooseSingleNormalMapIdPanel` | 补 `callbackOnCancel?: () => unknown` |
| 28 | `chooseSingleSpmSaveSlot(options)` | `ChooseSingleSpmSaveSlotOptions` | `CommonChooseSingleSpmSaveSlotPanel` | 补 `callbackOnCancel?: () => unknown` |
| 29 | `showMap(options)` | `ShowMapOptions` | `CommonShowMapPanel` | 仅展示（`warInfo?` / `mapInfo?`） |
| 30 | `showCoInfo(options)` | `ShowCoInfoOptions` | `CommonCoInfoPanel` | 仅展示（`gameConfig` / `coId`） |

> **类型依赖检查**：所有 proto 类型（`LanguageText`、`SerialWar`、`SerialPlayer`、`MapRawData`、`WorldSave`）与 `GameConfigs_GameConfig` 均使用 `import type`，保证 `AppUiBridge.ts` 运行时零额外依赖且通过 `infra-egret-boundary.test.mjs`。

### 6.2 `patchHandler` 分层覆写机制

在 `AppUiBridge.ts` 内部维护：

```ts
let _baseHandler: AppUiBridgeHandler = { ..._DEFAULT_HANDLER };
let _handler: AppUiBridgeHandler     = { ..._DEFAULT_HANDLER };
const _patchStack: Array<{ token: number; patch: Partial<AppUiBridgeHandler> }> = [];
let _nextPatchToken = 0;

function _recomputeHandler(): void {
    const next: AppUiBridgeHandler = { ..._baseHandler };
    for (const entry of _patchStack) {
        for (const key in entry.patch) {
            const k = key as keyof AppUiBridgeHandler;
            const fn = entry.patch[k];
            if (fn !== undefined) {
                (next as Record<string, unknown>)[k] = fn;
            }
        }
    }
    _handler = next;
}
```

**API 语义**：
- `setHandler(handler | null)`：更新 `_baseHandler`，**清空 `_patchStack`**，重新计算 `_handler`（100% 保持既有 `tests/ui-bridges.test.mjs` 中的整表替换与清空语义）。
- `resetHandler()`：等同于 `setHandler(null)`。
- `patchHandler(patch: Partial<AppUiBridgeHandler>): () => void`：将 `{ token, patch }` 压入 `_patchStack`，重新计算 `_handler`；返回的撤销函数幂等地按 `token` 移除对应 patch 并重新计算 `_handler`（若多个 patch 先后覆写同一字段，按栈序后者生效；撤销上层后自动回退到下层 patch 或 `_baseHandler`）。
- 内部辅助 `_hasCustomHandler<K extends keyof AppUiBridgeHandler>(key: K): boolean`：返回 `_handler[key] !== _DEFAULT_HANDLER[key]`，供 `*Async` 方法判断当前是否处于无 UI（headless）默认态。

### 6.3 18 个旧 `Common*Panel` 的防漏结算（Settlement Latch）规则

涉及面板清单：`CommonAlertPanel`、`CommonConfirmPanel`，以及 16 个可回调的输入/选择面板（3 个既有 `ChooseSingleNumber` / `ChooseCoAndColor` / `ChooseSingleMapEditorSlot` + 13 个新增输入/选择面板）。

#### 通用标准模板（适用于 16 个输入/选择面板）

```ts
private _activeOpenData : OpenData | null = null;
private _isHandled      = false;
private _openToken      = 0;

protected override async _doApplyOpenData(): Promise<void> {
    // 1. 若面板处于运行中被再次 openPanel（openViaRunningPanel），先以取消结算上一轮回调
    const prevOpenData = this._activeOpenData;
    const prevHandled  = this._isHandled;
    this._activeOpenData = this.getOpenData() ?? null;
    this._isHandled      = false;
    ++this._openToken;

    if ((prevOpenData != null) && (!prevHandled)) {
        prevOpenData.callbackOnCancel?.();
    }

    // 2. 正常刷新视图...
}

// 点击确认（或 setNull）时：
private _settleConfirmed(action: () => void): void {
    this._isHandled = true;
    action();
}

protected override async _onClosed(): Promise<void> {
    const prevOpenData = this._activeOpenData;
    const prevHandled  = this._isHandled;
    this._activeOpenData = null;
    this._isHandled      = true;

    await super._onClosed();

    if ((prevOpenData != null) && (!prevHandled)) {
        prevOpenData.callbackOnCancel?.();
    }
}
```

#### 4 个特殊面板的细化规则

1. **`CommonInputPanel`（支持 `isAutoClose: false`）**：
   - 仅在 `isAutoClose !== false` 时点击确认直接置 `_isHandled = true` 并关闭。
   - 当 `isAutoClose === false` 时，传给 `callback(text, closePanel)` 的 `closePanel` 闭包绑定当前 `token = this._openToken`：仅当 `this._openToken === token` 时才置 `_isHandled = true` 并调用 `this.closePanel()`。
2. **`CommonConfirmPanel`（保留 `callbackOnCancel` 原语义）**：
   - `_btnConfirm1` / `_btnConfirm2` / `J` → 置 `_isHandled = true`，关闭，调 `callback()`。
   - `_btnCancel` / `K` → 置 `_isHandled = true`，关闭，调 `callbackOnCancel?.()`。
   - `_btnClose` / `Escape` / 强制清场 / 被新 `openData` 顶替 → 在 `!_isHandled` 时调 **`callbackOnClose?.()`**（**不**误触发 `callbackOnCancel`，避免破坏既有调用方语义）。
3. **`CommonAlertPanel`**：
   - 点击确认按钮时置 `_isHandled = true`、关闭、调 `callback?.()`。
   - 若被强制清场 / 被新 `openData` 顶替且 `!_isHandled`，调 `callbackOnClose?.()`（使 `alertAsync` 绝不挂起）。
4. **`CommonChooseSingleCoIdPanel`（`keepOpenOnConfirm: true`）与 `CommonChooseSingleNormalMapIdPanel`（`isAutoClose: false`）**：
   - 当 `keepOpenOnConfirm === true` 或 `isAutoClose === false` 时，确认选择**不**置 `_isHandled = true`（因为面板保持打开，用户之后关闭时仍需触发 `callbackOnCancel`）；
   - 对应的 `*Async` 封装强制覆盖为自动关闭（`keepOpenOnConfirm: false`、`isAutoClose: true`），需要连选/自定义关闭的场景继续使用 callback API。

### 6.4 19 个 `*Async` Promise 封装 API 规范

所有 `*Async` 方法均使用一次性 `settled` 闩锁，且在 `!_hasCustomHandler(...)` 时**同步立即 resolve 默认取消值**：

| # | Async 方法 | 参数差异（相比回调版） | 返回类型 | Headless 默认返回值 |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `alertAsync` | `Omit<AlertOptions, "callback" \| "callbackOnClose">` | `Promise<void>` | `undefined` |
| 2 | `confirmAsync` | `Omit<ConfirmOptions, "callback" \| "callbackOnCancel" \| "callbackOnClose">` | `Promise<boolean>`（确认=`true`，取消/关闭=`false`） | `false` |
| 3 | `confirmChoiceAsync` | 同上 | `Promise<"confirm" \| "cancel" \| "dismiss">` | `"dismiss"` |
| 4 | `inputTextAsync` | `Omit<InputTextOptions, "callback" \| "callbackOnCancel" \| "isAutoClose">` | `Promise<string \| null>`（强制自动关闭） | `null` |
| 5 | `inputIntegerAsync` | `Omit<InputIntegerOptions, "callback" \| "callbackOnCancel">` | `Promise<number \| null>` | `null` |
| 6 | `inputNullableIntegerAsync` | `Omit<InputNullableIntegerOptions, "callback" \| "callbackOnCancel">` | `Promise<{ confirmed: true; value: number \| null } \| { confirmed: false }>` | `{ confirmed: false }` |
| 7 | `inputShortLangTextAsync` | `Omit<InputShortLangTextOptions, "callback" \| "callbackOnCancel">` | `Promise<LanguageText[] \| null>` | `null` |
| 8 | `inputLanguageTextAsync` | `Omit<InputLanguageTextOptions, "callback" \| "callbackOnCancel">` | `Promise<LanguageText[] \| null>` | `null` |
| 9 | `inputDurationAsync` | `Omit<InputDurationOptions, "callback" \| "callbackOnCancel">` | `Promise<number \| null>` | `null` |
| 10 | `chooseSingleNumberAsync` | `Omit<ChooseSingleNumberOptions, "callbackOnConfirm" \| "callbackOnCancel">` | `Promise<number \| null>` | `null` |
| 11 | `chooseMultiNumberAsync` | `Omit<ChooseMultiNumberOptions, "callbackOnConfirm" \| "callbackOnCancel">` | `Promise<number[] \| null>` | `null` |
| 12 | `chooseMultiIntegerAsync` | `Omit<ChooseMultiIntegerOptions, "callbackOnConfirm" \| "callbackOnCancel">` | `Promise<number[] \| null>` | `null` |
| 13 | `chooseCoAndColorAsync` | `Omit<ChooseCoAndColorOptions, "callback" \| "callbackOnCancel">` | `Promise<{ coId: number; unitAndTileSkinId: number } \| null>` | `null` |
| 14 | `chooseSingleMapEditorSlotAsync` | `Omit<ChooseSingleMapEditorSlotOptions, "callback" \| "callbackOnCancel">` | `Promise<number \| null>` | `null` |
| 15 | `chooseSingleSkinIdAsync` | `Omit<ChooseSingleSkinIdOptions, "callback" \| "callbackOnCancel">` | `Promise<number \| null>` | `null` |
| 16 | `chooseSingleCoIdAsync` | `Omit<ChooseSingleCoIdOptions, "callbackOnConfirm" \| "callbackOnSetNull" \| "callbackOnCancel" \| "keepOpenOnConfirm">` | `Promise<{ type: "selected"; coId: number } \| { type: "setNull" } \| { type: "cancelled" }>` | `{ type: "cancelled" }` |
| 17 | `chooseMultiUnitTypeAsync` | `Omit<ChooseMultiUnitTypeOptions, "callbackOnConfirm" \| "callbackOnCancel">` | `Promise<number[] \| null>` | `null` |
| 18 | `chooseSingleNormalMapIdAsync` | `Omit<ChooseSingleNormalMapIdOptions, "callback" \| "callbackOnCancel" \| "isAutoClose">` | `Promise<number \| null>`（强制自动关闭） | `null` |
| 19 | `chooseSingleSpmSaveSlotAsync` | `Omit<ChooseSingleSpmSaveSlotOptions, "callback" \| "callbackOnCancel">` | `Promise<{ slotIndex: number; comment: string \| null } \| null>` | `null` |

> **关键设计说明**：
> - `inputNullableIntegerAsync` 显式区分“用户确认清空（`{ confirmed: true, value: null }`）”与“用户取消（`{ confirmed: false }`）”。
> - `chooseSingleCoIdAsync` 显式区分“选中某 CO”、“点击置空（`setNull`）”与“取消关闭（`cancelled`）”。
> - 无论外部 handler（或未来 React 接管器）是否多次触发回调，Promise 内部 `settled` 布尔闩锁确保仅首次结算有效。

---

## 7. 分里程碑实施计划（M1–M5）

| 里程碑 | 核心工作 | 主要改动文件 | 完成标准 |
| :---: | :--- | :--- | :--- |
| **M1** | 建立 `PanelOverrideRegistry`、`PanelConfig.panelId` 自动注入、`GamePanels_Manager` 双通道调度/互斥/清场/冲突自关 | `src/uiBridges/PanelOverrideRegistry.ts`（新）、`src/internal.ts`、`src/gamePanels/Types.ts`、`src/gamePanels/Dict.ts`、`src/gamePanels/Manager.ts`、`tests/panel-override-registry.test.mjs`（新） | 覆盖：重复注册抛错、token 注销幂等、legacy↔override 运行中切换自关、陈旧 `notifyClosed` 忽略、`isExclusive` 互斥与 `closeAllPanelsExcept` 统一清场、`open()` 异常回滚 |
| **M2** | 全仓 7 处 `getRunningPanel` 判空切 `checkIsPanelOpen`；`WeEventNameListPanel` → `WeMainPanel` 解耦为 `WeSelectEvent` 通知；更新测试 mock | §4.1 列出 7 文件、`src/notifications/Mapping.ts`、`src/warEvent/view/WeMainPanel.ts`、`src/warEvent/view/WeEventNameListPanel.ts`、§4.3 列出 3 测试文件 | 全仓业务代码无多余 `getRunningPanel` 调用；`npm run check` 与相关单测全绿 |
| **M3** | 清洗 `CommonInputPanel.OpenData`（移除 `panel: Panel` 泄露，改纯回调 + `callbackOnCancel?`），同步迁移 19 文件 31 处调用 | `src/common/view/CommonInputPanel.ts`、§5.2 列出 19 文件 | `CommonInputPanel.OpenData` 零 `Panel` 引用；`isAutoClose: false` 路径校验失败后取消仍触发 `callbackOnCancel`；`npm run check` 通过 |
| **M4** | 18 个 `Common*Panel` 补齐一次性取消/关闭闭环；`AppUiBridge` 扩展 +16 方法、`patchHandler`、19 个 `*Async`；`LegacyUiBridgeAdapter` 全量对接 | 18 个 `src/common/view/Common*Panel.ts`、`src/uiBridges/AppUiBridge.ts`、`src/uiBridges/LegacyUiBridgeAdapter.ts`、`tests/ui-bridges.test.mjs` | 覆盖：`patchHandler` 叠加/撤销/被 `setHandler` 清空、全部 19 个 `*Async` headless 默认 resolve、confirm/cancel/dismiss/setNull/nullable-integer 精确分流、多次回调幂等、`openViaRunningPanel` 顶替结算 |
| **M5** | 扩展 `tests/infra-egret-boundary.test.mjs` 守卫（纳入 `PanelOverrideRegistry.ts`、`AppUiBridge.ts`、`WarUiBridge.ts`）+ 全量回归验收 | `tests/infra-egret-boundary.test.mjs` | `npm run check` 与 `npm test` 全量通过；无新增 Egret 或 UI 宿主边界违规 |

---

## 8. 测试与验收矩阵 & 常见陷阱（Pitfalls）

### 8.1 验收命令

```powershell
# 1. 全量 TypeScript 类型检查
npm run check

# 2. 针对性单测（M1–M5 逐里程碑执行）
node --experimental-vm-modules --test tests/panel-override-registry.test.mjs
node --experimental-vm-modules --test tests/ui-bridges.test.mjs
node --experimental-vm-modules --test tests/infra-egret-boundary.test.mjs
node --experimental-vm-modules --test tests/app-scene-store.test.mjs

# 3. 全仓测试回归（M5 最终验收）
npm test
```

### 8.2 实施期常见陷阱（Pitfalls）

1. **`infra-egret-boundary.test.mjs` 扫描全部 AST 标识符（含 `import type`）**
   - 切勿在 `src/uiBridges/PanelOverrideRegistry.ts` 中写 `import type { GamePanels_Dict } from "../internal.ts"`，否则会直接触发 `uiOrHostViolations`。请保持 `PanelOverrideRegistry.ts` 纯粹使用 `string` + 泛型，并在 `GamePanels_Dict` 侧或类型辅助文件中收窄强类型。
2. **`CommonConfirmPanel` 的 `callbackOnCancel` vs `callbackOnClose` 语义差异**
   - 当 `showButtonClose: true` 时，点右上角关闭或按 `Escape` 既有语义**不**触发 `callbackOnCancel`。必须新增 `callbackOnClose` 承担关闭/强退路径，`confirmAsync` 同时监听两者并返回 `false`，`confirmChoiceAsync` 则分别返回 `"cancel"` 与 `"dismiss"`。
3. **`inputNullableIntegerAsync` 不得直接返回 `number | null`**
   - 因为合法确认值本身可以是 `null`（清空）。必须返回 `{ confirmed: true; value: number | null } | { confirmed: false }`。
4. **`chooseSingleCoIdAsync` 不得混淆 `setNull` 与 `cancelled`**
   - 必须返回 `{ type: "selected"; coId: number } | { type: "setNull" } | { type: "cancelled" }`。
5. **`CommonInputPanel` 在 `isAutoClose: false` 时不可提前标记 `_isHandled = true`**
   - 否则外部校验失败留在面板内、用户再点取消时将丢失 `callbackOnCancel` 回调。只有调用受 `openToken` 保护的 `closePanel()` 闭包时才标记已处理。
6. **`openViaRunningPanel` 顶替已打开弹窗时必须结算上一轮回调**
   - 当弹窗正在运行中又被新 `openData` 打开时，必须在切换 `_activeOpenData` 后对上一轮尚未处理的 `callbackOnCancel` / `callbackOnClose` 执行结算，防止旧 `*Async` Promise 永久挂起。
7. **保持 `closeAllPanelsExcept` / `closeAllPanelsInLayerExcept` 的同步入队顺序**
   - `tests/app-scene-store.test.mjs` 明确验证了 `LegacyScenePanelSync` 在重复进入 `LobbyShell` 时 `closeAllPanelsExcept` 同步入队先于后续 `openPanel` 调用。重构 `GamePanels_Manager` 时必须保持 `closePanel` 同步调用 `addToQueue` 的现有行为。
8. **`src/internal.ts` 导出顺序**
   - `UiBridges_PanelOverrideRegistry` 必须导出在 `GamePanels_Manager` 之前（建议紧跟 `UiBridges_WarUiBridge`），否则会导致模块初始化时序问题或循环引用报错。
9. **`resetForTest()` 不得清空订阅者**
   - `PanelOverrideRegistry.resetForTest()` 只清空已注册的 override 表并派发 `{ type: "reset" }`；如果误清空 `_changeListeners`，会导致 `GamePanels_Manager` 在测试间永久失联。
