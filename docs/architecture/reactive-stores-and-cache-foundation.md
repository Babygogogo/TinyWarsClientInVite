# TinyWars 响应式 Store 原语、缓存订阅升级与基础全局状态技术规格书

> **文档用途**：本文档为 TinyWars **引入 React + Tailwind 之前（P0-3）**「通用同步 `ExternalStore` 原语与 `SceneStore` 统一、`CachedDataAccessor` SWR 响应式订阅升级与防挂起释放、`NetworkStore` / `LangStore` / `AuthUserStore` 三个基础全局 Store 落地」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 [AGENTS.md](../../AGENTS.md) 与本文档，即可按里程碑 **M1–M4** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：
> - **纳入范围（M1–M4）**：
>   1. **M1 — 通用 Store 原语与 `SceneStore` 统一**：新增 `src/auxiliaryTypes/ExternalStore.ts`（零业务依赖、纯同步 `getSnapshot / subscribe / setState / update / reset`、冻结快照、自定义 `equals` 防无效通知、重入安全、含 `subscribeSelector` 轻量派生订阅辅助），并重构 `src/appSessions/SceneStore.ts` 复用之（保持现有对外 API 与每次 `setScene` 递增 `revision` 的语义 100% 兼容）。
>   2. **M2 — `CachedDataAccessor` SWR 响应式升级与防挂起**：升级 `src/auxiliaryTypes/CachedDataAccessor.ts`（保持 `getData / setData / getHasKey / updateOnRequestFailed` 对全站 87 处实例与 55 处失败回调 100% 向后兼容），补齐：
>      - SWR 友好条目快照 `CachedEntrySnapshot<DataType>`（`status` / `data` / `hasData` / `isFetching` / `isStale` / `error` / `updatedAt` / `revision`），未访问 key 返回共享冻结空单例；
>      - 订阅 API：`subscribe(key, listener)`、`subscribeAll(listener)`；
>      - 失效 API：`invalidate(key, options?)`、`invalidateAll(options?)`（默认仅标 `isStale: true` 并保留旧 `data`，支持可选 `{ clearData?: boolean; refetch?: boolean }`）；
>      - 失败超限与挂起释放：超过最大重试次数（默认 5 次，可构造配置）后清理 `_requestDict` 并将快照置为 `status: "error"`（支持可选参数 `updateOnRequestFailed(key, error?)`），旧 `getData()` 保持向后兼容 `resolve(null)` 不抛异常；同时提供显式 `abortPending(key?)` 释放进行中请求。保持 `CachedDataAccessor` 纯粹不依赖 `Notifications_Dispatcher`，暂不加内置全局超时定时器。
>   3. **M3 — `NetworkStore` 与 `LangStore` 落地 + 语言切换统一收口**：
>      - 新增 `src/appSessions/NetworkStore.ts`（单向写入，由 `src/networks/Manager.ts` 同步连接状态机）；
>      - 新增 `src/appSessions/LangStore.ts`（单向写入，由 `src/lang/CommonText.ts` 与 `src/lang/Utils.ts` 同步）；
>      - 在 `src/lang/Utils.ts` 新增统一入口 `changeLanguageType(language)`，并将 `src/users/views/UserLoginBackgroundPanel.ts`（L339–L343）与 `src/users/views/UserMiscSettingsPanel.ts`（L123–L126）两处重复 3 行逻辑改为调用 `Lang_Utils.changeLanguageType(...)`。
>   4. **M4 — `AuthUserStore` 纯值不可变切片投影与 `Users_Model` 示范接入**：
>      - 新增 `src/appSessions/AuthUserStore.ts`（单向写入，不反向依赖 `Users_Model`，不暴露可变 `UserSelfInfo` Protobuf 实例）；
>      - 采用 4 个独立冻结切片（`auth`、`profile`、`privileges`、`settings`）+ 全局 `revision`，未变更切片结构共享复用旧引用；
>      - 接入 `src/users/Model.ts` 全部写入触发点，并在 `_onNotifyNetworkDisconnected()` / `updateOnMsgUserLogout()` 中示范接入 `_userPublicInfoAccessor`、`_userBriefInfoAccessor`、`_userOnlineStateAccessor` 的 `abortPending()`；同步在 `src/appSessions/AppCore.ts` 的 `resetForTest()` 中复位新增 Store。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件，不改动 `vite.config.ts` 或 `package.json`；
>   - 不触碰后端 `TinyWarsGameServerCs`、`CommonProto.proto`、`requestId` RPC 改造或 `TinyWarsExternals`；
>   - 不顺带实现 `WarHudStore`、`BroadcastStore`、`TimerStore`；
>   - 不批量改造其余 21 个 Model/Provider 接入 `abortPending()` 或重写为独立 Store；
>   - 不在 `CachedDataAccessor` 内部新增全局超时定时器或耦合 `Notifications_Dispatcher`。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 8 条不变量已在方案对齐阶段确认，实现期间必须严格遵守：

1. **零 React / 零 Egret / 零宿主 UI 边界**：
   - 新增与改造的 `ExternalStore.ts`、`CachedDataAccessor.ts`、`NetworkStore.ts`、`LangStore.ts`、`AuthUserStore.ts` 均不得引用 React、Tailwind、`Egret_*`、`Ui_*`、`GamePanels_*`、`Stages_*`、`ResManager`、`FloatText` 或视图模块。
   - 物理路径分别位于 `src/auxiliaryTypes/` 与 `src/appSessions/`，自动落入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_PREFIXES` AST 守卫范围。
2. **`useSyncExternalStore` 快照引用稳定性**：
   - 所有 Store 的 `getSnapshot()` 与 `CachedDataAccessor.getEntrySnapshot(key)` 必须同步返回冻结的不可变对象；当底层状态未发生语义变更时，重复调用必须返回**严格相等（`Object.is`）的同一个引用**。
   - 查询 `CachedDataAccessor` 中从未请求/写入过的 key 时，必须返回共享冻结空单例，不得向内部 Map 写入占位条目。
3. **`CachedDataAccessor` 旧行为 100% 向后兼容（绝不随意 `reject`）**：
   - 保持 `getData(key, forceNew?)`、`setData(key, data)`、`getHasKey(key)`、`updateOnRequestFailed(key, error?)` 的现有调用签名兼容。
   - 全站大量旧调用方未包裹 `try/catch`，若将超限失败改为 `reject(error)` 会直接触发 `AppCore` 的 `unhandledrejection` 全局报错弹窗并上报管理员私信。因此失败超过最大重试次数或被 `abortPending()` 释放时，旧 `getData()` **必须**清理等待队列并 `resolve(null)`，同时将条目快照的 `status` 置为 `"error"`（或按 `abortPending` 规则回落）。
4. **`CachedDataAccessor` 保持纯净无事件总线依赖与无内置全局超时**：
   - 不在 `CachedDataAccessor` 内部订阅 `Notifications_Dispatcher`（如 `NetworkDisconnected`），避免临时/测试实例泄漏全局监听；只暴露显式 `abortPending(key?)` / `invalidate(key, options?)` / `invalidateAll(options?)`。
   - 不在 `CachedDataAccessor` 内部新增全局请求超时定时器；服务端静默无回包的超时治理留待后续 P0-1（`MessageContainer.requestId` RPC 层）统一实现。
5. **`AuthUserStore` 严禁暴露可变 Protobuf 引用**：
   - `AuthUserStore` 的所有快照字段必须为纯值、冻结对象或冻结只读数组，**严禁**在快照中暴露可被原地 mutate 的 `UserSelfInfo`、`UserSettings`、`UserPrivilege`、`UserOpacitySettings` 或 `UserDiscordInfo` 实例。
   - 4 个切片（`auth` / `profile` / `privileges` / `settings`）各自做浅比较，未变化切片必须复用旧冻结对象引用。
6. **单向依赖与 `src/internal.ts` 零 TDZ**：
   - `AppSessions_NetworkStore`、`AppSessions_LangStore`、`AppSessions_AuthUserStore` 只依赖 `AuxiliaryTypes_ExternalStore` 与纯常量/类型，**绝不反向依赖** `Networks_Manager`、`Lang_CommonText`、`Lang_Utils` 或 `Users_Model`。
   - 所有新增模块通过 `src/internal.ts` 以 PascalCase 下划线命名空间导出，并严格满足依赖前置顺序（详见第 4 节）。
7. **订阅回调的重入与异常安全**：
   - 所有通知广播在迭代前对监听器集合做快照（`Array.from(listeners)`），并在每次调用前校验 `listeners.has(listener)`，确保监听回调内部同步 `unsubscribe` 或新增 `subscribe` 不会跳项、重复触发或触发已退订回调。
   - `subscribe()` 返回的退订函数必须幂等（重复调用安全无副作用）。
8. **测试可复位性**：
   - `ExternalStore` 暴露 `reset()`；`NetworkStore`、`LangStore`、`AuthUserStore` 均暴露 `reset()`；`AppCore.resetForTest()` 统一复位测试过程中可能被写入的基础 Store，保证跨测试用例无状态污染。

---

## 2. 总体架构与依赖流图

```mermaid
flowchart LR
    ExternalStore["AuxiliaryTypes_ExternalStore"]
    SceneStore["AppSessions_SceneStore"]
    NetworkStore["AppSessions_NetworkStore"]
    LangStore["AppSessions_LangStore"]
    AuthUserStore["AppSessions_AuthUserStore"]
    CachedAccessor["AuxiliaryTypes_CachedDataAccessor"]

    NetMgr["Networks_Manager"]
    CommonText["Lang_CommonText"]
    LangUtils["Lang_Utils"]
    UsersModel["Users_Model"]
    AppCore["AppSessions_AppCore"]

    LoginBgPanel["UserLoginBackgroundPanel"]
    MiscSettingsPanel["UserMiscSettingsPanel"]
    FutureReact["Future React UI (useSyncExternalStore)"]

    ExternalStore --> SceneStore
    ExternalStore --> NetworkStore
    ExternalStore --> LangStore
    ExternalStore --> AuthUserStore

    NetMgr -- "单向同步连接态" --> NetworkStore
    CommonText -- "标记文本加载完成" --> LangStore
    LangUtils -- "同步当前语言" --> LangStore
    UsersModel -- "不可变切片投影" --> AuthUserStore
    UsersModel -- "拥有 3 个实例 + 断线/登出 abortPending" --> CachedAccessor

    LoginBgPanel -- "changeLanguageType()" --> LangUtils
    MiscSettingsPanel -- "changeLanguageType()" --> LangUtils

    AppCore -. "resetForTest() 统一复位" .-> SceneStore
    AppCore -. "resetForTest() 统一复位" .-> NetworkStore
    AppCore -. "resetForTest() 统一复位" .-> LangStore
    AppCore -. "resetForTest() 统一复位" .-> AuthUserStore

    SceneStore -. "getSnapshot / subscribe" .-> FutureReact
    NetworkStore -. "getSnapshot / subscribe" .-> FutureReact
    LangStore -. "getSnapshot / subscribe" .-> FutureReact
    AuthUserStore -. "getSnapshot / subscribe" .-> FutureReact
    CachedAccessor -. "getEntrySnapshot / subscribe" .-> FutureReact
```

---

## 3. 详细模块设计（M1–M4）

### 3.1 M1：`src/auxiliaryTypes/ExternalStore.ts` 与 `SceneStore.ts` 统一

#### 3.1.1 `ExternalStore.ts` 类型签名与行为契约

零业务依赖，仅使用 TypeScript 标准能力。核心 API：

```ts
export type StoreListener<T> = (snapshot: T) => void;
export type SelectorListener<S> = (selected: S, prevSelected: S) => void;
export type EqualityFn<T> = (a: T, b: T) => boolean;

export interface ExternalStoreOptions<T> {
    /** 默认 Object.is；用于 setState/update 判定是否跳过通知。 */
    equals?         : EqualityFn<T>;
    /** 默认 true；为 true 时对初始状态与每次写入后的快照执行 Object.freeze。 */
    freezeSnapshot? : boolean;
}

export interface ExternalStore<T> {
    getSnapshot : () => T;
    setState    : (nextState: T) => T;
    update      : (updater: (prevState: T) => T) => T;
    subscribe   : (listener: StoreListener<T>) => () => void;
    reset       : (clearListeners?: boolean) => T;
}

export function createExternalStore<T>(
    initialState : T,
    options?     : ExternalStoreOptions<T>,
): ExternalStore<T>;

export function subscribeSelector<T, S>(
    store    : Pick<ExternalStore<T>, "getSnapshot" | "subscribe">,
    selector : (snapshot: T) => S,
    listener : SelectorListener<S>,
    equals?  : EqualityFn<S>,
): () => void;

export function shallowEqual<T extends Record<string, unknown>>(a: T, b: T): boolean;
```

关键行为规则：
- **冻结语义**：`freezeSnapshot` 默认为 `true`。仅冻结快照对象本身（避免深递归遍历大对象或意外冻结外部传入实例）；嵌套切片由各自 Store 在构造时冻结。
- **防无效通知**：`setState(next)` 若 `equals(currentSnapshot, next)` 为 `true`，直接返回 `currentSnapshot`，不触发监听器。`update(updater)` 仅调用 `setState(updater(currentSnapshot))`。
- **重入安全**：广播前执行 `const snapshotListeners = Array.from(_listeners)`；遍历时若 `!_listeners.has(listener)` 则跳过，保证监听回调中同步退订后续监听器立即生效。
- **`subscribeSelector`**：订阅时先用 `selector(store.getSnapshot())` 记录 `prevSelected`；每次快照变化重新计算 `nextSelected`，仅当 `!equals(prevSelected, nextSelected)`（默认 `Object.is`）时更新 `prevSelected` 并回调 `listener(nextSelected, prevSelected)`。返回幂等退订函数。
- **`reset(clearListeners = true)`**：将状态恢复为冻结后的 `initialState`；默认清空监听器（匹配现有 `SceneStore.reset()` 语义）。若传入 `clearListeners = false` 且状态发生变更，则照常通知订阅者。

#### 3.1.2 `src/appSessions/SceneStore.ts` 重构

- 内部改用 `AuxiliaryTypes_ExternalStore.createExternalStore<AppSceneSnapshot>(_INITIAL_SNAPSHOT)`，保留 `getSnapshot`、`getCurrentScene`、`setScene`、`subscribe`、`reset` 全部原有导出名与签名。
- **兼容性重点**：`setScene(scene)` 每次调用仍必须构造新的 `{ scene: Object.freeze({ ...scene }), revision: prev.revision + 1 }` 快照（即便 `scene.type` 与上次相同也递增 `revision` 并同步广播），`reset()` 仍恢复为 `{ scene: Boot, revision: 0 }` 并清空监听器。
- **已知测试踩坑点**：[tests/app-scene-store.test.mjs](../../tests/app-scene-store.test.mjs) 中的 `createIsolatedSceneSync()` 手工在独立 VM 中仅加载了 `appSessions/SceneStore.ts` 与 `uiBridges/LegacyScenePanelSync.ts` 并注入模拟 `internal`。M1 重构 `SceneStore.ts` 后，**必须**同步在 `createIsolatedSceneSync()` 中预先加载 `auxiliaryTypes/ExternalStore.ts` 并挂到 `internal.AuxiliaryTypes_ExternalStore`。

---

### 3.2 M2：`src/auxiliaryTypes/CachedDataAccessor.ts` SWR 响应式升级与防挂起

#### 3.2.1 新增类型定义与构造函数扩展

保持构造参数对象形式不变，新增可选配置项（全部有默认值，零破坏现有 87 处实例）：

```ts
export type CachedEntryStatus = "idle" | "loading" | "ready" | "error";

export interface CachedEntrySnapshot<DataType> {
    readonly status     : CachedEntryStatus;
    readonly data       : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
    readonly hasData    : boolean;
    readonly isFetching : boolean;
    readonly isStale    : boolean;
    readonly error      : unknown;
    readonly updatedAt  : number | null;
    readonly revision   : number;
}

export interface CachedInvalidateOptions {
    /** 默认 false：保留旧 data 并标 isStale=true（SWR）；为 true 时清空 data 并置 hasData=false。 */
    clearData? : boolean;
    /** 默认 false：为 true 时立即触发重新请求（若当前无进行中请求）。 */
    refetch?   : boolean;
}

export interface CachedDataAccessorOptions<KeyType> {
    dataExpireTime?     : number;
    maxRetryCount?      : number; // 默认 5，与现有 `failCount > 5` 保持一致
    retryDelayMs?       : number; // 默认 1000
    reqData             : (key: KeyType) => void;
}
```

共享冻结空快照单例（未访问 key 直接返回此引用，不污染内部 Map）：

```ts
const _IDLE_ENTRY_SNAPSHOT = Object.freeze<CachedEntrySnapshot<unknown>>({
    status     : "idle",
    data       : null,
    hasData    : false,
    isFetching : false,
    isStale    : false,
    error      : null,
    updatedAt  : null,
    revision   : 0,
});
```

#### 3.2.2 状态机与转换表

| 当前状态 | 触发动作 | 下一状态与字段变化 | 挂起 Promise 队列处理 | 备注 |
| :--- | :--- | :--- | :--- | :--- |
| `idle`（无记录） | `getData(key)` | `status: "loading"`, `hasData: false`, `isFetching: true`, `isStale: false`, `error: null`, `revision + 1` | 新建队列并调用 `_reqData(key)` | 通知 key + all 订阅者 |
| `loading` | `getData(key)` | 保持 `loading`；若距上次发起 `> 10s` 则重置重试并再次调用 `_reqData(key)` | 将新 caller 追加到原队列 | 与旧语义完全一致 |
| `ready`（未过期且 `!isStale`） | `getData(key, false)` | 无变化，不发请求，不通知 | 直接 `Promise.resolve(data ?? null)` | 保持引用不变 |
| `ready`（已过期 / `isStale` / `forceNew=true`） | `getData(key, forceNew)` | **`status` 保持 `"ready"`**，`data` 保留旧值，`hasData: true`，`isFetching: true`，`error: null`，`revision + 1` | 新建队列并调用 `_reqData(key)` | SWR 无闪屏刷新 |
| `error` | `getData(key)` | 若 `hasData === true` 则保持 `"ready"` 且 `isFetching: true`；否则切回 `"loading"` 且 `isFetching: true`；`error: null`，`revision + 1` | 新建队列并调用 `_reqData(key)` | 允许用户点击重试 |
| 任意 | `setData(key, data)` | 取消重试定时器并重置重试计数；`status: "ready"`, `data: data ?? null`, `hasData: true`, `isFetching: false`, `isStale: false`, `error: null`, `updatedAt: serverTimestamp`, `revision + 1` | 全部 `resolve(data ?? null)` 并删除 `_requestDict` 条目 | **`data` 为 `null` 时同样 `hasData: true`**，区分“查无此数据”与“未加载” |
| 任意（有挂起或重试） | `updateOnRequestFailed(key, error?)` 且 `nextFailCount <= maxRetryCount` | 保持原 `data` / `hasData`，记录最新 `error`（不改 `status` 为 `"error"`），安排 `retryDelayMs` 后重发；`revision + 1` | 保持队列继续等待重试 | 注意同步重试内若立即 `setData`，取消并重置逻辑与旧单测一致 |
| 任意（有挂起或重试） | `updateOnRequestFailed(key, error?)` 且 `nextFailCount > maxRetryCount` | 取消重试定时器；`status: "error"`, `isFetching: false`, `error: error ?? new Error("CachedDataAccessor request failed after retries")`, `revision + 1` | **清理 `_requestDict` 并全部 `resolve(null)`** | 修复原注释 `// requestDict.delete(key)` 导致的永久 pending；绝不 `reject` |
| `loading` / `isFetching=true` | `abortPending(key?, reason?)` | 取消重试定时器并重置重试计数；若 `hasData` 则保持 `status: "ready"` 且 `isFetching: false`（若指定 `reason` 可保留到 `error`）；否则回到 `status: "idle"`（或指定 `reason` 时 `"error"`）且 `isFetching: false`；`revision + 1` | **清理 `_requestDict` 并全部 `resolve(null)`** | 断线 / 登出时释放挂起请求；无参数时释放全部 key |
| 任意 | `invalidate(key, options?)` | 默认 `{ clearData: false, refetch: false }`：若存在条目且 `!clearData`，设 `isStale: true`, `revision + 1`；若 `clearData: true`，清空 `_dataDict` 与 `_dataTimestampDict`，`data: null, hasData: false, isStale: false, updatedAt: null`，若非 `isFetching` 则 `status: "idle"`，递增 `revision`。若 `refetch: true` 且当前未在请求中，立即发起一次 `getData(key, true)`（不 await） | 保留当前进行中队列（不主动 abort） | `invalidateAll(options?)` 对全部已知 key 执行同样语义 |

> **关键兼容约束（`getHasKey`）**：
> `getHasKey(key)` 保持现有语义：仅反映 `_dataDict.has(key)`（即 `snapshot.hasData`）；`invalidate(key)` 默认 `clearData: false` 时仍保留旧数据，`getHasKey(key)` 为 `true`，但下次 `getData(key)` 会因为 `isStale === true` 重新发包。
>
> **关键兼容约束（`_requestRetryCountDict` / `_requestRetryTimeoutDict`）**：
> 现有 [tests/cached-data-accessor.test.mjs](../../tests/cached-data-accessor.test.mjs) 第 93–94 行直接断言了 `accessor._requestRetryCountDict.get('key') === 0` 与 `accessor._requestRetryTimeoutDict.has('key') === false`。重构时**必须保留这两个内部字段名与结构**，保证现有单测零修改通过。
>
> **防重发与超时约定**：
> 发起新请求时，即使旧 `requestDict` 中尚有并发等待者，若距 `_requestTimestampDict.get(key)` 已超过 `10` 秒仍沿用旧重发逻辑；但本次**不**引入额外请求超时 `setTimeout`。

#### 3.2.3 新增公开方法签名

- `public getEntrySnapshot(key: KeyType): CachedEntrySnapshot<DataType>`
- `public subscribe(key: KeyType, listener: () => void): () => void`
- `public subscribeAll(listener: (key: KeyType) => void): () => void`
- `public invalidate(key: KeyType, options?: CachedInvalidateOptions): void`
- `public invalidateAll(options?: CachedInvalidateOptions): void`
- `public abortPending(key?: KeyType, reason?: unknown): void`

---

### 3.3 M3：`NetworkStore` 与 `LangStore` + 语言切换统一收口

#### 3.3.1 `src/appSessions/NetworkStore.ts`

快照类型（全部冻结纯值，零业务依赖）：

```ts
export type NetworkStatus =
    | "idle"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "disconnected";

export type NetworkSnapshot = Readonly<{
    status                : NetworkStatus;
    isConnected           : boolean;
    canAutoReconnect      : boolean;
    reconnectAttemptCount : number;
    nextRetryDelayMs      : number | null;
    hasEverConnected      : boolean;
    revision              : number;
}>;
```

对外导出：
- 只读消费方：`getSnapshot()`、`subscribe(listener)`
- 写入方（供 `Networks_Manager` 调用）：`updateState(patch: Partial<Omit<NetworkSnapshot, "revision">>)`（内部校验任一字段变化才更新快照并递增 `revision`）
- 测试复位：`reset()`（恢复为 `status: "idle"`, `isConnected: false`, `canAutoReconnect: true`, `reconnectAttemptCount: 0`, `nextRetryDelayMs: null`, `hasEverConnected: false`, `revision: 0` 并清空监听）

`src/networks/Manager.ts` 全部写入钩子矩阵：

| `Networks_Manager` 位置 | 写入 `NetworkStore` 的状态 patch |
| :--- | :--- |
| `init()` / `initConnection()`（发起连接） | 若 `hasEverConnected === false`：`{ status: "connecting", isConnected: false, canAutoReconnect: true, nextRetryDelayMs: null }`；若处于重连中（`reconnectAttemptCount > 0` 或 `hasEverConnected === true`）：`{ status: "reconnecting", isConnected: false, canAutoReconnect: true, nextRetryDelayMs: null }` |
| `_onConnectionOpened(connection)` | `{ status: "connected", isConnected: true, reconnectAttemptCount: 0, nextRetryDelayMs: null, hasEverConnected: true }` |
| `_onConnectionClosed(connection)`（若 `!checkCanAutoReconnect()`） | `{ status: "disconnected", isConnected: false, canAutoReconnect: false, nextRetryDelayMs: null }` |
| `_onConnectionClosed(connection)`（若 `checkCanAutoReconnect()`） | 由 `_scheduleReconnect()` 紧接着写入 `{ status: "reconnecting", isConnected: false, canAutoReconnect: true, reconnectAttemptCount: nextCount, nextRetryDelayMs: delayMs }` |
| `_onConnectionErrored(connection)` | 同 `_onConnectionClosed`：允许重连时交由 `_scheduleReconnect()` 写 `reconnecting` 与 `nextRetryDelayMs`；不允许重连时写 `{ status: "disconnected", isConnected: false, canAutoReconnect: false, nextRetryDelayMs: null }` |
| `_onConnectionData` 收到 `MsgCommonServerDisconnect` | 先 `setCanAutoReconnect(false)`，再写 `{ canAutoReconnect: false, nextRetryDelayMs: null }`（随后连接关闭时进入 `status: "disconnected"`） |
| 若新增 `resetForTest()` 或断线清理函数 | 调用 `AppSessions_NetworkStore.reset()`（注意 `_scheduleReconnect` 写入的 `reconnectAttemptCount` 应取递增前的本次尝试对应的延迟与递增后的计数，确保 UI 展示准确） |

#### 3.3.2 `src/appSessions/LangStore.ts`

快照类型：

```ts
export type LangSnapshot = Readonly<{
    languageType : Lang_Constants.LanguageType;
    isTextLoaded : boolean;
    revision     : number;
}>;
```

对外导出：
- 只读消费方：`getSnapshot()`、`subscribe(listener)`
- 写入方：`setLanguageType(languageType)`、`setTextLoaded(isLoaded)`（字段值实际变化时才递增 `revision` 并广播）
- 测试复位：`reset()`（恢复为 `{ languageType: Lang_Constants.LanguageType.Chinese, isTextLoaded: false, revision: 0 }` 并清空监听）

写入与收口清单：
1. `src/lang/CommonText.ts`：`_load()` 成功填完 `CommonText` 字典后调用 `AppSessions_LangStore.setTextLoaded(true)`。
2. `src/lang/Utils.ts`：
   - `setCurrentLanguageType(language)` 内在更新 `_languageType` 后调用 `AppSessions_LangStore.setLanguageType(language)`；
   - 新增统一入口函数：
     ```ts
     export function changeLanguageType(language: Lang_Constants.LanguageType): void {
         if (getCurrentLanguageType() === language) {
             return;
         }
         setCurrentLanguageType(language);
         LocalData_Storage.setLanguageType(language);
         Notifications_Dispatcher.dispatch("LanguageChanged");
     }
     ```
     （注意：`Lang_Utils.ts` 中需通过 `import` 引入 `Notifications_Dispatcher` 与 `AppSessions_LangStore`；请核对 `src/internal.ts` 顺序无 TDZ。）
3. 顺手收口两处 Legacy 面板的重复代码：
   - `src/users/views/UserLoginBackgroundPanel.ts`（L339–L343）：将手动三步改为 `Lang_Utils.changeLanguageType(languageType);`
   - `src/users/views/UserMiscSettingsPanel.ts`（L123–L126）：将手动三步改为 `Lang_Utils.changeLanguageType(num);`
   - （行为差异确认：`UserMiscSettingsPanel` 原先选相同语言也会派发 `LanguageChanged`；改调 `changeLanguageType` 后相同语言短路返回，符合语义且无副作用。）

---

### 3.4 M4：`AuthUserStore` 纯值不可变切片投影与 `Users_Model` 示范接入

#### 3.4.1 `src/appSessions/AuthUserStore.ts` 快照与结构共享设计

全部为纯值、冻结对象与冻结只读数组，**不引用任何 `proto/schema` 类型或可变 Protobuf 类实例**：

```ts
export type AuthUserAuthSlice = Readonly<{
    isLoggedIn      : boolean;
    userId          : number | null;
    account         : string | null;
    isSilentAccount : boolean;
}>;

export type AuthUserDiscordInfoSnapshot = Readonly<{
    discordId                   : string | null;
    ignoreRankPhaseNotification : boolean;
    ignoreTurnNotification      : boolean;
    ignoreRoomNotification      : boolean;
}>;

export type AuthUserProfileSlice = Readonly<{
    nickname                      : string | null;
    avatarId                      : number | null;
    emailAddress                  : string | null;
    unverifiedEmailAddress        : string | null;
    emailVerificationEndTimestamp : number | null;
    showMedalIdArray              : readonly number[];
    discordInfo                   : AuthUserDiscordInfoSnapshot | null;
}>;

export type AuthUserPrivilegesSlice = Readonly<{
    isAdmin                : boolean;
    isMapCommittee         : boolean;
    isChangeLogEditor      : boolean;
    isChatManager          : boolean;
    isAutoTourneyCommittee : boolean;
    isCampaignManager      : boolean;
    isRogueLikeManager     : boolean;
}>;

export type AuthUserOpacitySettingsSnapshot = Readonly<{
    tileBaseOpacity       : number | null;
    tileDecorationOpacity : number | null;
    tileObjectOpacity     : number | null;
    unitOpacity           : number | null;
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
}>;

export type AuthUserSnapshot = Readonly<{
    auth       : AuthUserAuthSlice;
    profile    : AuthUserProfileSlice;
    privileges : AuthUserPrivilegesSlice;
    settings   : AuthUserSettingsSlice;
    revision   : number;
}>;
```

结构共享更新 API：
- `getSnapshot(): AuthUserSnapshot`
- `subscribe(listener)`
- `applyProjection(next: { auth: AuthUserAuthSlice; profile: AuthUserProfileSlice; privileges: AuthUserPrivilegesSlice; settings: AuthUserSettingsSlice; forceBumpRevision?: boolean }): AuthUserSnapshot`
  - 逐切片比较：
    - `auth`、`privileges`：使用 `shallowEqual`；
    - `profile`：浅比较标量 + `showMedalIdArray` 逐项比较 + `discordInfo` 浅比较（均为 `null` 则相等）；
    - `settings`：浅比较标量 + `opacitySettings` 浅比较（均为 `null` 则相等）。
  - 若某切片未变更，直接复用旧快照中的该切片对象引用。
  - 若 4 个切片均未变更且 `!forceBumpRevision`，直接返回原 `AuthUserSnapshot`，**不递增 `revision`、不触发订阅者**。
  - 若任一切片变化或 `forceBumpRevision === true`（用于好友/黑名单/收藏回放/地图评分/战役最高分/CO BGM 等冷门字段变动），构造新冻结 `AuthUserSnapshot` 并 `revision + 1`。
- `reset(): AuthUserSnapshot`（恢复未登录初始切片与 `revision: 0`，清空监听）。

#### 3.4.2 `src/users/Model.ts` 全部写入触发点矩阵

在 `Users_Model.ts` 内实现私有辅助函数 `_syncAuthUserStore(forceBumpRevision = false)`，从当前内存状态构造纯值切片并调用 `AppSessions_AuthUserStore.applyProjection(...)`：

| `Users_Model.ts` 函数 / 回调 | 动作类别 | `forceBumpRevision` | 说明 |
| :--- | :--- | :--- | :--- |
| `setSelfAccount` | 切片重投影 | `false` | 若登录前后修改 `account`，同步更新 `auth.account` |
| `updateOnMsgUserLogin` | 切片重投影 | `false` | 登录后 `auth/profile/privileges/settings` 全量投影 |
| `updateOnMsgUserSilentLogin` | 切片重投影 | `false` | 静默登录（`isSilentAccount: true`）全量投影 |
| `updateOnMsgUserLogout` | `abortPending()` + 切片重投影 | `false` | 清空 `_selfInfo` 后对 3 个 accessor 调用 `abortPending()`，再同步未登录快照 |
| `updateOnMsgUserCompleteAccount` | 切片重投影 | `false` | 更新 `isSilentAccount`、`account`、`nickname` |
| `updateOnMsgUserSetNickname` | 切片重投影 | `false` | 更新 `profile.nickname` |
| `updateOnMsgUserSetAvatarId` | 切片重投影 | `false` | 更新 `profile.avatarId` |
| `updateOnMsgUserSetDiscordInfo` | 切片重投影 | `false` | 更新 `profile.discordInfo` |
| `updateOnMsgGmSetUserPrivilege` | 切片重投影 | `false` | 仅当 `userId === getSelfUserId()` 时更新 `privileges` |
| `updateOnMsgUserSetSettings` | 切片重投影 | `false` | 更新 `settings`（含纹理版本、开关、动画速度、透明度等） |
| `setSelfSettingsOpacitySettings` | 切片重投影 | `false` | 更新 `settings.opacitySettings` |
| `mergeSelfSettingsOpacitySettings` | 切片重投影 | `false` | 更新 `settings.opacitySettings`（若由 `updateOnMsgUserSetSettings` 调用，可仅在最终同步一次避免双倍通知） |
| `updateOnMsgUserSetMapEditorAutoSaveTime` | 切片重投影 | `false` | 更新 `settings.mapEditorAutoSaveTime` |
| `updateOnMsgUserSetSceneBgmSettings` | 切片重投影 | `false` | 更新 `settings.lobbyBgmCode` / `mapEditorBgmCode` |
| `updateOnMsgUserSetShowMedalIdArray` | 切片重投影 | `false` | 更新 `profile.showMedalIdArray` |
| `updateOnMsgUserRequestEmailVerificationCode` | 切片重投影 | `false` | 更新 `profile.unverifiedEmailAddress` / `emailVerificationEndTimestamp` |
| `updateOnMsgUserVerifyEmail` | 切片重投影 | `false` | 更新 `profile.emailAddress` |
| `updateOnMsgUserSetCoBgmSettings` | 仅递增 revision | `true` | 冷门切片外字段变更 |
| `updateOnMsgUserSetMapRating` | 仅递增 revision | `true` | 冷门切片外字段变更 |
| `updateOnMsgUserSetRelation` | 仅递增 revision | `true` | 好友/黑名单变更 |
| `updateOnMsgUserModifyFavoriteReplayIdArray` | 仅递增 revision | `true` | 收藏回放列表变更 |
| `updateOnMsgCampaignValidateWar` | 仅递增 revision | `true` | 战役记录变更 |
| `updateOnMsgCampaignGetScore` | 仅递增 revision | `true` | 战役最高分变更 |
| `_onNotifyNetworkDisconnected` | `abortPending()` + 切片重投影 | `false` | 示范接入：对 `_userPublicInfoAccessor`、`_userBriefInfoAccessor`、`_userOnlineStateAccessor` 调用 `abortPending()`，并置 `isLoggedIn = false` |
| `_onNotifyMsgUserLogout` | 切片重投影 | `false` | 置 `isLoggedIn = false` 后同步 |

> **注意：`textureVersion` 的计算来源**：
> `Users_Model.getSelfSettingsTextureVersion()` 在 `Trilogy` 版本下强制返回 `V1`，其余情况取 `getSelfSettings()?.getUnitAndTileTextureVersion() ?? V0`。`_syncAuthUserStore()` 直接复用 `getSelfSettingsTextureVersion()`、`getSelfSettingsBgmCodeForLobby()` 等现有 getter，保证投影结果与 Legacy 逻辑 100% 一致。
>
> **`AppCore.resetForTest()` 联动**：
> 在 `src/appSessions/AppCore.ts` 的 `resetForTest()` 末尾同步调用：
> - `AppSessions_NetworkStore.reset()`
> - `AppSessions_LangStore.reset()`
> - `AppSessions_AuthUserStore.reset()`
> （保留原有 `AppSessions_WarSessionController.resetForTest()` 行为不变；`SceneStore.reset()` 保持由各场景测试按需调用，避免影响依赖现有 `AppCore` 行为的测试。）

---

## 4. `src/internal.ts` 导出顺序与 AST 边界守卫

### 4.1 `src/internal.ts` 导出位置约束

遵循 `src/internal.ts` “eager dependencies must precede their consumers” 规则：

| 新增导出别名 | 目标路径 | 必须排在以下模块之前 |
| :--- | :--- | :--- |
| `AuxiliaryTypes_ExternalStore` | `./auxiliaryTypes/ExternalStore.ts` | `AppSessions_SceneStore`、`AppSessions_NetworkStore`、`AppSessions_LangStore`、`AppSessions_AuthUserStore` |
| `AppSessions_NetworkStore` | `./appSessions/NetworkStore.ts` | `Networks_Manager`、`AppSessions_AppCore` |
| `AppSessions_LangStore` | `./appSessions/LangStore.ts` | `Lang_CommonText`、`Lang_Utils`、`AppSessions_AppCore` |
| `AppSessions_AuthUserStore` | `./appSessions/AuthUserStore.ts` | `Users_Model`、`AppSessions_AppCore`（需确保 `Graphics_Constants` 在 `AuthUserStore` 前或仅用 `import type`） |

> **零 TDZ 建议**：`AuthUserStore.ts` 的默认 `settings.textureVersion` 若需要引用 `Graphics_Constants.TextureVersionId.V0`，而 `Graphics_Constants` 在 `internal.ts` 中导出顺序较晚（注意当前 `Graphics_Constants` 依赖 `FloatText`），则 `AuthUserStore.ts` 应使用 `import type { Graphics_Constants }` 并在初始默认值里直接写字面量 `0 as Graphics_Constants.TextureVersionId`（或先在实现时检查 `Graphics_Constants` 在 `internal.ts` 中的行号与依赖），确保绝不触发 TDZ 或把 `FloatText` 拉入 `AppSessions` 的 eager 初始化链！

### 4.2 AST 边界守卫覆盖

检查 [tests/infra-egret-boundary.test.mjs](../../tests/infra-egret-boundary.test.mjs) 可知：
- `src/auxiliaryTypes/` 与 `src/appSessions/` 均已在 `BOUNDARY_PREFIXES` 中。
- 因此 `ExternalStore.ts`、`CachedDataAccessor.ts`、`NetworkStore.ts`、`LangStore.ts`、`AuthUserStore.ts` 自动受到零 `Egret_*`、零 forbidden UI/host 标识符 AST 校验保护，无需额外修改 `BOUNDARY_EXACT`。

---

## 5. 分里程碑实施与验收清单（M1–M4）

### M1 — 通用 `ExternalStore` 原语与 `SceneStore` 统一
- **新增文件**：`src/auxiliaryTypes/ExternalStore.ts`、`tests/external-store.test.mjs`
- **修改文件**：`src/appSessions/SceneStore.ts`、`src/internal.ts`、`tests/app-scene-store.test.mjs`（更新 `createIsolatedSceneSync()` 注入 `ExternalStore`）
- **必测场景**：
  - 冻结快照与 `equals` 短路跳过通知；
  - `update` 基于最新快照计算；
  - 回调内重入 `unsubscribe` / `subscribe` 安全无跳项；
  - `subscribeSelector` 仅在派生值变化时触发，支持自定义 `equals` 与 `shallowEqual`；
  - `reset(true/false)` 语义；
  - `SceneStore` 全量既有测试回归通过。

### M2 — `CachedDataAccessor` SWR 升级与防挂起
- **修改文件**：`src/auxiliaryTypes/CachedDataAccessor.ts`、`tests/cached-data-accessor.test.mjs`
- **必测场景**：
  - 既有 3 条重试/取消单测原样通过；
  - 未访问 key 的 `getEntrySnapshot(key)` 返回同一共享冻结单例且不写入内部 Map；
  - `setData(key, null)` 标 `hasData: true, status: "ready", data: null`；
  - `forceNew` 刷新已有数据时保持 `status: "ready"`, `data` 为旧值且 `isFetching: true`；
  - `invalidate(key)` 默认仅标 `isStale: true` 并保留旧数据，下次 `getData` 强制重拉；`clearData: true` 清空数据；`refetch: true` 立即触发请求；
  - 超过 `maxRetryCount` 后清理 `_requestDict`、快照进入 `status: "error"` 且保留 `error`、等待中的 `getData()` 全部 `resolve(null)`（不 `reject`）；
  - `abortPending(key?)` 释放单 key 或全量挂起请求并按 `hasData` 正确回落状态；
  - `subscribe(key, listener)` 与 `subscribeAll(listener)` 的退订幂等与重入安全。

### M3 — `NetworkStore` & `LangStore` + 语言切换收口
- **新增文件**：`src/appSessions/NetworkStore.ts`、`src/appSessions/LangStore.ts`、`tests/network-lang-store.test.mjs`
- **修改文件**：`src/networks/Manager.ts`、`src/lang/CommonText.ts`、`src/lang/Utils.ts`、`src/users/views/UserLoginBackgroundPanel.ts`、`src/users/views/UserMiscSettingsPanel.ts`、`src/internal.ts`
- **必测场景**：
  - `NetworkStore` 状态转移覆盖 `idle -> connecting -> connected -> reconnecting (含 nextRetryDelayMs 指数退避) -> disconnected`；
  - `NetworkStore` 字段未变不递增 `revision`；
  - `LangStore` 跟踪 `isTextLoaded` 与 `languageType`；
  - `Lang_Utils.changeLanguageType()` 同语言短路、异语言一次性完成内存更新 + 持久化 + `LanguageChanged` 派发。

### M4 — `AuthUserStore` 纯值不可变投影与 `Users_Model` 示范接入
- **新增文件**：`src/appSessions/AuthUserStore.ts`、`tests/auth-user-store.test.mjs`
- **修改文件**：`src/users/Model.ts`、`src/appSessions/AppCore.ts`（`resetForTest()` 复位新增 Store）、`src/internal.ts`
- **必测场景**：
  - 4 个切片均冻结且不含任何 Protobuf 类实例；
  - 仅改 `nickname` 时，`profile` 更新，而 `auth` / `privileges` / `settings` 保持原引用（结构共享）；
  - 仅改冷门字段（如 `updateOnMsgUserSetRelation` / `updateOnMsgUserSetMapRating`）时，4 个切片均复用原引用且 `revision` 递增；
  - 无实质变化的重复投影不递增 `revision`、不触发订阅者；
  - 登录 -> 修改资料/权限/设置 -> 断线（3 个 accessor 的 pending 请求被 `abortPending()` 释放且 `isLoggedIn` 置 `false`）-> 登出重置完整链路验证。

### 全量验收命令（所有里程碑完成后执行）

```powershell
npm run check
node --experimental-vm-modules --test tests/external-store.test.mjs tests/app-scene-store.test.mjs tests/cached-data-accessor.test.mjs tests/network-lang-store.test.mjs tests/auth-user-store.test.mjs tests/app-core-bootstrap.test.mjs tests/internal-modules.test.mjs tests/infra-egret-boundary.test.mjs
```

---

## 6. 风险与后续演进衔接

1. **与 P0-1（`MessageContainer.requestId` RPC）的衔接**：P0-1 落地后，网络层超时/断线 reject 可统一收口到 `Networks_Manager.request()`；届时 `CachedDataAccessor` 无需再改动公开快照模型，只需在上层 `reqData` 失败回调中把错误对象透传给 `updateOnRequestFailed(key, error)` 即可。
2. **与 React `useSyncExternalStore` 的衔接**：引入 React 后，仅需新增一个 ~30 行的薄 Hook 适配层（如 `useExternalStore(store, selector)`、`useCachedEntry(accessor, key)`），本规格书交付的所有 Store 与 `CachedDataAccessor` 均无需再次修改。
3. **与 P1 `WarHudStore` 的衔接**：未来构建 `WarHudStore` 时，可继续沿用 `src/appSessions/` 落位与“冻结切片 + 结构共享”规范，并在其内部单独增加 `queueMicrotask` dirty 切片合批调度（不污染基础 `ExternalStore` 原语）。
