# TinyWars 领域读模型（`ReadResource`）、列表 Store 与全站生命周期编排技术规格书

> **文档用途**：本文档为 TinyWars **引入 React + Tailwind 之前**「将全站 22 个含 `CachedDataAccessor` 的 Model/Provider（共 86 个静态 accessor 实例：79 个公开读模型 + 7 个内部批量同步屏障）统一包装为响应式 `ReadResource`，将 `Chat` / `Mail` / `Broadcasts` / `ChangeLogs` 升级为不可变列表 Store，扩展 `AuthUserStore.relations` 切片，并由 `AppCore` 统一编排 `public` / `user` 生命周期」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 [AGENTS.md](../../AGENTS.md) 与本文档，即可按里程碑 **M1–M6** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **前置基线**：已落地的 [ExternalStore.ts](../../src/auxiliaryTypes/ExternalStore.ts)、[CachedDataAccessor.ts](../../src/auxiliaryTypes/CachedDataAccessor.ts)（已具备 SWR 条目快照、`subscribe`、`subscribeAll`、`invalidate`、`invalidateAll`、`abortPending`）、[AuthUserStore.ts](../../src/appSessions/AuthUserStore.ts)、[AppCore.ts](../../src/appSessions/AppCore.ts) 与 AST 边界守卫 [infra-egret-boundary.test.mjs](../../tests/infra-egret-boundary.test.mjs)。
>
> **范围边界**：
> - **纳入范围（M1–M6）**：
>   1. **M1 — 通用分层读模型原语与生命周期注册表**：新增 `src/auxiliaryTypes/ReadResource.ts`（组合 `CachedDataAccessor`，保持后者纯粹无修改）与 `src/appSessions/DomainReadModelRegistry.ts`（区分 `public` / `user` 作用域），并在 `src/appSessions/AppCore.ts` 中统一接入断线 `abortPending`、登出清理与 `resetForTest()`。
>   2. **M2 — 4 个列表型 Domain Store 与 `AuthUserStore.relations` 切片**：新增 `src/chat/Store.ts`、`src/mail/model/MailStore.ts`、`src/broadcasts/Store.ts`、`src/changeLogs/Store.ts`（并将 `Broadcasts_Provider` 唯一 accessor 纳入 `MessageDataResource`），同步扩展 `src/appSessions/AuthUserStore.ts` 增加第 5 个冻结切片 `relations`（`followingUserIdArray`、`blockingUserIdArray`、`favoriteReplayIdArray`）以彻底解耦 `Chat_Store` 对 `Users_Model` 的隐式依赖。
>   3. **M3 — 基础、对战、观战、地图与录像域接入**（7 个文件，29 个 accessor：27 个公开 `ReadResource` + 2 个内部屏障）：`Users_Model`、`GameConfigs_Provider`、`CommonModel`、`NormalMapModel`、`MpwModel`、`WwModel`、`RwModel`（含修复 `RwModel.addReplayId` 原地修改 `Set` 的缺陷）。
>   4. **M4 — 全量房间、单人与地图编辑器域接入**（8 个文件，26 个 accessor：24 个公开 `ReadResource` + 2 个内部屏障）：`McrModel`、`CcrModel`、`MfrModel`、`MmrModel`、`MrrModel`、`AutoTourneys_Rooms_Provider`、`SpmModel`、`MeModel`。
>   5. **M5 — 战役、肉鸽、自动赛事与排行榜域接入**（6 个文件，30 个 accessor：27 个公开 `ReadResource` + 3 个内部屏障）：`Campaigns_Mains_Provider`、`Campaigns_Managements_Provider`、`RogueLike_Mains_Provider`、`RogueLike_Managements_Provider`、`AutoTourneys_Mains_Provider`、`LeaderboardModel`（覆盖复合双键 `normalizeKey` 与批量水合）。
>   6. **M6 — 全站边界守卫与生命周期集成验收**：扩展 `tests/infra-egret-boundary.test.mjs` 显式覆盖全部新增文件；新增 `tests/domain-read-models-lifecycle.test.mjs` 断言全量注册条目在断线、登出、`resetForTest()` 下的状态语义；通过 `npm run check`、`npm test`、`npm run build`。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件，不改动 `vite.config.ts` 或 `package.json`；
>   - 不修改 `src/auxiliaryTypes/CachedDataAccessor.ts` 的既有实现与行为；
>   - 不触碰后端 `TinyWarsGameServerCs`、`CommonProto.proto`、`requestId` RPC 改造、分页/批处理协议或 `TinyWarsExternals`；
>   - 不实现 `WarHudStore` / `MeHudStore`，不改动 377 个遗留 `*Panel.ts` / `*Page.ts` 的视图渲染逻辑（仅确保既有 `getXxx()` 调用完全兼容）；
>   - 不在 `ReadResource` 内添加全局请求超时定时器或耦合 `Notifications_Dispatcher`。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

1. **零 React / 零 Egret / 零宿主 UI 边界**：
   - 新增与改造的 `ReadResource.ts`、`DomainReadModelRegistry.ts`、4 个领域 `Store.ts`、以及全部 22 个 Model/Provider 均不得引用 React、Tailwind、`Egret_*`、`Ui_*`、`GamePanels_*`、`ResManager`、`Stages_*`、`FloatText` 或任何 `*_View_*` / `*_Views_*` 模块。
2. **既有 API 100% 向后兼容**：
   - 全站所有现有 `getXxx(...)` / `async getXxx(...)` 函数签名、返回类型与错误容忍语义必须保持兼容，内部改为委托对应 `XxxResource.load(...)` 或 `XxxStore.getSnapshot()`。
   - 失败超限或被 `abortPending()` 释放时，`load(key)` 与既有 `getXxx()` **必须** `resolve(null)` 而非 `reject`，严禁触发 `AppCore` 的 `unhandledrejection` 全局报错弹窗。
3. **`ReadResource` 纯组合设计，保持 `CachedDataAccessor` 纯粹**：
   - 不将异步版本查询、IndexedDB 读写或复合键序列化塞进 `CachedDataAccessor.ts`。
   - `ReadResource` 作为上层组合原语，统一封装「内存快照 + 可选异步版本号校验 + 可选 IndexedDB 本地存储 + 并发去重 + 代次防竞态」。
   - 每个 Model/Provider 仅向外导出只读 `ReadResource<Key, Data>`；写入控制句柄 `ReadResourceController<Key, Data>`（`setData`、`updateOnRequestFailed`、`abortPending`、`clearMemory` 等）必须保持模块私有。
4. **分层不可变性策略（避免 Protobuf 镜像债务）**：
   - **22 个 `ReadResource` 模块**：外层条目快照（`CachedEntrySnapshot`）必须冻结；**顶层集合（`Array` / `Set` / `Map`）严禁原地 mutate**，更新时必须替换为新引用（如修复 `RwModel.addReplayId` 原地 `set.add()`）；40+ 种大体积只读 Protobuf 消息（`MapRawData`、`SerialWar`、`GameConfig`、`MpwWarProgressInfo` 等）保留只读引用，不做镜像 DTO 转换。
   - **4 个列表型 Domain Store**：
     - `Chat_Store`、`Broadcasts_Store`、`ChangeLogs_Store` 全部采用纯值不可变投影（冻结快照对象 + 冻结只读数组/映射），Store 内部零副作用（Toast 通知等副作用继续留在 `Chat_Provider` 等上层）；
     - `Mail_Model_MailStore` 将可变字段 `isNew` 提升为不可变记录 `MailItemSnapshot`（`setIsNew` 替换整条记录与数组引用，彻底隔离旧 `MailData.setIsNew()` 原地修改），内部 10 种子类型的 `MailContainer` 保留解码后的只读引用。
   - **`AuthUserStore.relations` 切片**：纯值冻结数组 `readonly number[]`，与其他 4 个切片一样做引用复用（结构共享）。
5. **并发去重与代次防脏写（Generation Guard）**：
   - 分层 `ReadResource` 对同一 `normalizeKey(key)` 正在执行的 `getVersion()` / `readLocal()` 管线必须去重，且在进入异步校验时立即将快照迁移至 `isFetching: true`（无有效数据时 `status: "loading"`）。
   - 每次 `abortPending()`、`clearMemory()`、或发生更新鲜的 `setData()` 时递增该 key 的代次（generation）；任何已过期的异步 `getVersion()` / `readLocal()` 返回后，必须丢弃结果，严禁覆盖当前状态或回退已写入的新数据。
   - `await load(key)` **始终**等待并返回最新鲜的数据（当 IDB 过期且 `hydrateStaleLocal: true` 时，虽然同步快照会先水合旧数据供 UI 占位，但 `load(key)` 返回的 Promise 必须等网络回包完成后再 resolve）。
6. **`public` vs `user` 作用域严格隔离（防断线死挂与切号串数据）**：
   - 全部 79 个公开 `ReadResource`、7 个内部批量同步屏障（barrier）、4 个列表 Store（含 `Broadcasts_Provider.MessageDataResource`）必须注册到 `DomainReadModelRegistry`：
     - `scope: "public"`：断线 -> `abortPending()`；登出 -> `abortPending()`（保留已加载公共缓存，减少重登流量）；`resetForTest()` -> `abortPending()` + `clearMemory()` / `reset()`。
     - `scope: "user"`：断线 -> `abortPending()`；登出 -> `abortPending()` + `clearMemory()` / `reset()`（彻底杜绝跨账号闪现上一用户内存数据）；`resetForTest()` -> `abortPending()` + `clearMemory()` / `reset()`。
7. **单向依赖与 `src/internal.ts` 零 TDZ**：
   - `AuxiliaryTypes_ReadResource` 仅依赖 `AuxiliaryTypes_CachedDataAccessor`、`AuxiliaryTypes_ExternalStore` 与标准 JS 类型；
   - `AppSessions_DomainReadModelRegistry` 不得反向依赖任何具体业务 Model/Provider 或 Store；
   - 4 个领域 Store 不得反向依赖各自的 `Provider` / `Gateway` / `Model` / `Proxy` 或 `Users_Model`；
   - 全部新增模块必须在 `src/internal.ts` 中按依赖前置顺序导出。
8. **重入安全、幂等退订与全量测试可复位性**：
   - 所有 `subscribe` / `subscribeAll` 回调通知前均须快照监听器集合并在每次触发前校验仍在集合内；退订函数必须幂等；
   - `AppCore.resetForTest()` 统一调用 `DomainReadModelRegistry.resetAllForTest()`，确保跨测试用例零残留状态。

---

## 2. 总体架构与依赖流图

### 2.1 核心模块与单向依赖关系

```mermaid
flowchart LR
    ExternalStore["AuxiliaryTypes_ExternalStore"]
    CachedAccessor["AuxiliaryTypes_CachedDataAccessor"]
    ReadResource["AuxiliaryTypes_ReadResource"]
    Registry["AppSessions_DomainReadModelRegistry"]
    AppCore["AppSessions_AppCore"]
    AuthUserStore["AppSessions_AuthUserStore"]

    ChatStore["Chat_Store"]
    MailStore["Mail_Model_MailStore"]
    BroadcastStore["Broadcasts_Store"]
    ChangeLogStore["ChangeLogs_Store"]

    Models["22 Domain Models and Providers (79 Resources + 7 Barriers)"]
    IDB["LocalData_Storage (IndexedDB)"]
    FutureReact["Future React UI (useSyncExternalStore)"]

    ExternalStore --> AuthUserStore
    ExternalStore --> ChatStore
    ExternalStore --> MailStore
    ExternalStore --> BroadcastStore
    ExternalStore --> ChangeLogStore
    ExternalStore --> ReadResource
    CachedAccessor --> ReadResource

    ReadResource --> Models
    IDB -. "optional readLocal / writeLocal" .-> Models
    Models -- "register(public / user)" --> Registry
    ChatStore -- "register(user)" --> Registry
    MailStore -- "register(user)" --> Registry
    BroadcastStore -- "register(public)" --> Registry
    ChangeLogStore -- "register(public)" --> Registry

    AppCore -- "disconnect / logout / resetForTest" --> Registry
    Models -. "read-only XxxResource" .-> FutureReact
    ChatStore -. "getSnapshot / subscribe" .-> FutureReact
    MailStore -. "getSnapshot / subscribe" .-> FutureReact
    BroadcastStore -. "getSnapshot / subscribe" .-> FutureReact
    ChangeLogStore -. "getSnapshot / subscribe" .-> FutureReact
    AuthUserStore -. "relations slice" .-> FutureReact
```

### 2.2 分层 `ReadResource`（IndexedDB + 版本校验）加载时序

```mermaid
sequenceDiagram
    participant Caller as "Caller / Future React"
    participant RR as "ReadResource (Layered)"
    participant Mem as "Memory Snapshot + CachedDataAccessor"
    participant IDB as "LocalData_Storage (IndexedDB)"
    participant Net as "Proxy / Gateway (WebSocket)"

    Caller->>RR: "load(key, forceNew?)"
    RR->>RR: "normalizeKey(key) -> cacheKey"
    alt "idb-immutable & memory ready & !isStale & !forceNew"
        RR-->>Caller: "resolve(memory.data) (0 IDB / 0 net)"
    else "in-flight pipeline exists"
        RR-->>Caller: "reuse existing Promise (upgrade forceNetwork if forceNew)"
    else "start new pipeline (gen = nextGen)"
        opt "idb-versioned & memory ready & !isStale & !forceNew"
            RR->>RR: "getVersion(key) & isLocalFresh(memory.data, version)"
            Note over RR,Caller: "Fresh hit -> resolve(memory.data) with 0 IDB / 0 net / 0 notify"
        end
        RR->>Mem: "mark isFetching=true (status=loading if no data; clear stale if hydrateStaleLocal=false)"
        opt "idb-versioned & version not yet checked"
            RR->>RR: "getVersion(key) (missing version -> resolve(null))"
        end
        RR->>IDB: "readLocal(key) (skipped if forceNetwork)"
        alt "gen invalidated by abort/clear/newer setData"
            RR-->>Caller: "discard stale read & resolve(null or current)"
        else "IDB hit & fresh (or immutable store with no getVersion)"
            RR->>Mem: "hydrate ready snapshot (isFetching=false, isStale=false)"
            RR-->>Caller: "resolve(localData)"
        else "IDB hit & stale"
            opt "hydrateStaleLocal === true (default)"
                RR->>Mem: "hydrate SWR snapshot (status=ready, data=localData, isFetching=true, isStale=true)"
            end
            RR->>Net: "accessor.getData(cacheKey, true)"
            Net-->>Mem: "setData(key, freshData)"
            Mem->>IDB: "writeLocal(key, freshData)"
            RR-->>Caller: "resolve(freshData)"
        else "IDB miss (or readLocal error)"
            RR->>Net: "accessor.getData(cacheKey, forceNew)"
            Net-->>Mem: "setData(key, freshData)"
            Mem->>IDB: "writeLocal(key, freshData)"
            RR-->>Caller: "resolve(freshData)"
        end
    end
```

---

## 3. 详细模块设计（M1–M6）

### 3.1 M1：通用原语与统一生命周期编排

#### 3.1.1 `src/auxiliaryTypes/ReadResource.ts`（新增）

对外核心接口与工厂签名：

```ts
import type { AuxiliaryTypes_AuxiliaryTypes, AuxiliaryTypes_CachedDataAccessor } from "../internal.ts";

export type ReadResourceKey = string | number | null;
export type ReadResourceListener = () => void;
export type ReadResourceSnapshot<DataType> = AuxiliaryTypes_CachedDataAccessor.CachedEntrySnapshot<DataType>;

/** 对外暴露的只读响应式读模型接口（未来 React 仅需 1 个 useReadResource(resource, key)）。 */
export interface ReadResource<KeyType, DataType> {
    readonly getSnapshot : (key: KeyType) => ReadResourceSnapshot<DataType>;
    readonly subscribe   : (key: KeyType, listener: ReadResourceListener) => () => void;
    readonly subscribeAll: (listener: (cacheKey: ReadResourceKey) => void) => () => void;
    /** 始终等待最新鲜数据；失败或被中止时 resolve(null)，保持旧调用方 100% 兼容。 */
    readonly load        : (key: KeyType, forceNew?: boolean) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
    /** 面向 UI 挂载的语义化预热入口；若当前无有效缓存且未在请求中则触发 load，内部吞掉异常不产生未捕获 Promise 拒绝。 */
    readonly ensureLoaded: (key: KeyType) => void;
    readonly invalidate  : (key: KeyType, options?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions) => void;
    readonly invalidateAll: (options?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions) => void;
}

/** 仅留在 Model/Provider 内部私有的写控制器。 */
export interface ReadResourceController<KeyType, DataType, CacheKey extends ReadResourceKey = ReadResourceKey> {
    readonly resource              : ReadResource<KeyType, DataType>;
    readonly setData               : (
        key      : KeyType,
        data     : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
        options? : { readonly persist?: boolean },
    ) => void;
    readonly setDataAndPersist?    : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => Promise<void>;
    readonly updateOnRequestFailed : (key: KeyType, error?: unknown) => void;
    readonly abortPending          : (key?: KeyType, reason?: unknown) => void;
    readonly clearMemory           : (options?: { notify?: boolean }) => void;
    readonly hasKey                : (key: KeyType) => boolean;
    readonly getCachedAccessor     : () => AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<CacheKey, DataType>;
}

export interface MemoryReadResourceOptions<KeyType, DataType, CacheKey extends ReadResourceKey = ReadResourceKey> {
    readonly accessor      : AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<CacheKey, DataType>;
    readonly normalizeKey? : (key: KeyType) => CacheKey;
    /** 可选：写入内存快照前执行不可变归一化（如 Array/Set/Map 复制并冻结）。 */
    readonly normalizeData?: (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
}

export interface LayeredReadResourceOptions<
    KeyType,
    DataType,
    VersionType = unknown,
    CacheKey extends ReadResourceKey = ReadResourceKey,
> {
    readonly accessor          : AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<CacheKey, DataType>;
    readonly normalizeKey?     : (key: KeyType) => CacheKey;
    readonly normalizeData?    : (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
    /** 若省略，则视为不可变（write-once）本地存储：只要 readLocal 返回非 null/undefined 即判定为新鲜命中。 */
    readonly getVersion?       : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<VersionType>>;
    /** 若返回 true 表示本地数据满足最新 version；否则视为过期。当 getVersion 省略时不调用。 */
    readonly isLocalFresh?     : (localData: DataType, version: VersionType, key: KeyType) => boolean;
    /** 若返回 null/undefined 表示本地未命中（例如尚未登录无 userId 时可直接返回 null）。 */
    readonly readLocal         : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
    /** 写入本地 IndexedDB；失败时仅 Logger.warn，不阻断内存快照更新。 */
    readonly writeLocal        : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => Promise<void>;
    /**
     * 当 IDB 命中但版本已过期时，是否先用旧数据水合快照（status:"ready", isStale:true, isFetching:true）。
     * 默认 true（适合摘要/地图/录像信息等 SWR 占位场景）；
     * 对 SerialWar / 存档 / 编辑器草稿等严禁展示旧状态的资源必须显式传 false。
     */
    readonly hydrateStaleLocal?: boolean;
    /**
     * 当 getVersion() 返回 null/undefined 时是否直接短路返回 null（不查 IDB 与网络）。
     * 默认 true（匹配 NormalMap/Mpw/Rw/Spm/Me/Campaigns/RogueLike 既有语义）。
     */
    readonly returnNullOnMissingVersion?: boolean;
}

export function createMemoryReadResource<
    KeyType,
    DataType,
    CacheKey extends ReadResourceKey = KeyType extends ReadResourceKey ? KeyType : ReadResourceKey,
>(
    options: MemoryReadResourceOptions<KeyType, DataType, CacheKey>,
): ReadResourceController<KeyType, DataType, CacheKey>;

export function createLayeredReadResource<
    KeyType,
    DataType,
    VersionType = unknown,
    CacheKey extends ReadResourceKey = KeyType extends ReadResourceKey ? KeyType : ReadResourceKey,
>(
    options: LayeredReadResourceOptions<KeyType, DataType, VersionType, CacheKey>,
): ReadResourceController<KeyType, DataType, CacheKey>;
```

关键状态转换与边界约束：

| 场景 | 同步快照（`getSnapshot(key)`） | `load(key)` 返回值 | 关键约束 |
| :--- | :--- | :--- | :--- |
| 未访问过的 `key` | 共享冻结空单例 `{ status:"idle", data:null, hasData:false, isFetching:false, isStale:false, error:null, updatedAt:null, revision:0 }` | N/A | 必须保证引用稳定，不随每次读取创建新对象 |
| 发起 `load(key)` 且内存无数据 | 立即置为 `{ status:"loading", data:null, hasData:false, isFetching:true, isStale:false, ... }` | 等待管线完成 | 并发相同 `cacheKey` 复用同一 Promise，只查 1 次版本/IDB |
| 内存中已有 `ready` 且 `!isStale && !forceNew` | `idb-immutable` 不变；`idb-versioned` 命中新鲜版本时不变（零通知）；版本过期或未命中时按 `hydrateStaleLocal` 进入 `isFetching:true` | 命中新鲜数据时 `resolve(memData)`；否则等待 IDB / 网络回包 | 纯内存资源受底层 `CachedDataAccessor` 自身 `dataExpireTime` 约束；`idb-immutable` 零 IDB/网络直至 `invalidate` / `clearMemory`；`idb-versioned` 仍先校验 `getVersion` + `isLocalFresh`（见实施提示 2） |
| `getVersion()` 返回 `null`/`undefined`（且 `returnNullOnMissingVersion !== false`） | 若原本无数据则置回 `idle`（`isFetching:false`）；若原本有旧数据则保留并置 `isFetching:false` | `resolve(null)` | 不发起 IDB 与网络请求 |
| IDB 命中且新鲜（或不可变库命中） | `setData` 写入内存 -> `{ status:"ready", data:localData, hasData:true, isFetching:false, isStale:false }` | `resolve(localData)` | 零网络请求；通知 `subscribe(key)` 与 `subscribeAll` |
| IDB 命中但过期，`hydrateStaleLocal: true` | 先水合 `{ status:"ready", data:localData, hasData:true, isFetching:true, isStale:true }` -> 网络回包后更新为新鲜 `ready` | **等待网络回包**后 `resolve(freshData)` | 若网络期间 `setData` 已先到达，不得被过期 IDB 覆盖 |
| IDB 命中但过期，`hydrateStaleLocal: false` | 保持 `{ status:"loading", data:null, hasData:false, isFetching:true, isStale:false }` -> 网络回包后更新为 `ready` | 等待网络回包后 `resolve(freshData)` | 严防战局存档/草稿短暂闪现旧状态 |
| `readLocal()` 抛错 | `Logger.warn` 记录并降级为未命中，继续走网络请求 | 等待网络回包 | 不因浏览器隐私模式/IDB 配额异常导致页面瘫痪 |
| `writeLocal()` 抛错 | `Logger.warn` 记录，**不影响**已更新的内存快照 | 不影响 | 内存快照为 UI 唯一同步真相源 |
| `getVersion()` / `readLocal()` await 期间触发 `abortPending()` / `clearMemory()` / 新 `setData()` | generation 不匹配，丢弃过期异步结果 | 若为 `abortPending`/`clearMemory` 则 `resolve(null)`；若已有新 `setData` 则不覆盖新快照 | 防止晚到的 IDB 旧数据覆写刚收到的服务端推送 |
| `clearMemory()` | 清除全部 `_overlaySnapshots`、递增所有 key generation、中止全部在飞管线、调用底层 `accessor.abortPending()` 并清空内部缓存（注意：`CachedDataAccessor` 目前无 `clearData` 全清方法，可通过 `invalidateAll({ clearData: true })` 实现全清） | 在飞 Promise `resolve(null)` | 保证 `user` 域登出与 `resetForTest()` 后 `getSnapshot(key)` 回到共享空单例（或 `idle`） |
| `invalidate(key, { clearData, refetch })` | 委托 `accessor.invalidate(...)`；若 `clearData: true` 同步清理对应 overlay 态；若 `refetch: true` 走 `load(key, true)` | N/A | 保持与 `CachedDataAccessor` SWR 语义一致 |

> **实施提示**：由于 `CachedDataAccessor.invalidateAll({ clearData: true })` 会保留 `revision` 而将 `status` 重置为 `"idle"`、`data: null`、`hasData: false`、`isFetching: false`、`isStale: false`，这对 `useSyncExternalStore` 反而是最安全的——因为 `revision` 递增能确保已挂载订阅者一定会收到清空通知，不会漏刷旧 UI。若 `CachedDataAccessor` 仍有 `setData` 时写入的旧 `_dataDict` 或重试定时器，`clearMemory()` 必须**先** `abortPending()` 再 `invalidateAll({ clearData: true })`。
>
> **实施提示 2（`dataExpireTime` 同步）**：对于纯内存且配置了 `dataExpireTime` 的资源（例如 `Users_Model._userOnlineStateAccessor` 的 `5` 秒、`NormalMapModel._reviewingMapsAccessor` 的 `60` 秒、`MpwModel._warTimestampAccessor` 的 `30` 秒），`ReadResource.load(key, forceNew)` 直接委托给 `accessor.getData(cacheKey, forceNew)` 即可保留原有过期判断。对于分层 `LayeredReadResource`：`idb-immutable`（省略 `getVersion`）在内存已有 `ready && !isStale` 时直接同步返回，零 IDB 读取、零网络请求；`idb-versioned`（配置了 `getVersion`）在 `load(key, false)` 时仍会先执行 `getVersion(key)` 并用 `isLocalFresh(memData, version, key)` 校验内存数据，确保版本号变化或 `MpwModel._warTimestampAccessor` 的 `30` 秒过期不会被漏检——命中新鲜内存时直接返回且零 IDB 读取、零网络请求、零快照通知，仅当版本变化或内存缺失/过期时才过渡到 `isFetching: true` 并继续校验 IDB / 拉取网络。

#### 3.1.2 `src/appSessions/DomainReadModelRegistry.ts`（新增）

轻量级无业务依赖生命周期注册表，供全站 79 个公开 `ReadResource`、7 个内部批量同步屏障及 4 个列表 Store 统一注册：

```ts
export type DomainReadModelScope = "public" | "user";

export interface DomainReadModelLifecycleEntry {
    readonly id                    : string;
    readonly scope                 : DomainReadModelScope;
    readonly onNetworkDisconnected : () => void;
    readonly onUserLogout          : () => void;
    readonly onResetForTest        : () => void;
}

export function register(entry: DomainReadModelLifecycleEntry): () => void;
export function registerReadResource(
    id         : string,
    scope      : DomainReadModelScope,
    controller : {
        readonly abortPending : () => void;
        readonly clearMemory  : () => void;
    },
): () => void;
export function registerBarrierAccessor(
    id       : string,
    scope    : DomainReadModelScope,
    accessor : {
        readonly abortPending  : () => void;
        readonly invalidateAll : (options?: { clearData?: boolean }) => void;
    },
): () => void;
export function getRegisteredEntries(): readonly Readonly<{ id: string; scope: DomainReadModelScope }>[];
export function handleNetworkDisconnected(): void;
export function handleUserLogout(): void;
export function resetAllForTest(): void;
export function clearRegistryForTest(): void;
```

生命周期调度矩阵：

| 作用域 (`scope`) | `handleNetworkDisconnected()` | `handleUserLogout()` | `resetAllForTest()` |
| :--- | :--- | :--- | :--- |
| `"public"` | `abortPending()` | `abortPending()`（保留已加载公共缓存） | `abortPending()` + `clearMemory()` / `reset()` |
| `"user"` | `abortPending()` | `abortPending()` + `clearMemory()` / `reset()`（防切号串数据） | `abortPending()` + `clearMemory()` / `reset()` |

> **幂等与异常隔离**：
> - `register(entry)` 按 `id` 去重（若同 `id` 重复注册则抛错或覆盖——**规定**：模块顶层静态注册只需 1 次，重复 `id` 直接 `throw new Error(...)` 以便测试尽早发现冲突；返回值可用于单测注销）。
> - `handleNetworkDisconnected()` / `handleUserLogout()` / `resetAllForTest()` 遍历条目快照并独立 `try/catch`（仅 `Logger.warn`），确保单个模块异常不会阻断其余模块清理。
> - 注意：`resetAllForTest()` **不清空注册表本身**（模块顶层注册只执行一次），只调用每个条目的 `onResetForTest()`；仅 `clearRegistryForTest()` 供 `domain-read-model-registry.test.mjs` 测试注册表自身使用。

#### 3.1.3 `src/appSessions/AppCore.ts` 接入点

1. 在 `_NOTIFY_EVENTS` 中新增：
   ```ts
   { type : "NetworkDisconnected", callback : _onNotifyNetworkDisconnected },
   ```
   回调调用 `AppSessions_DomainReadModelRegistry.handleNetworkDisconnected()`。
2. 在 `_resetToLogin()` 中调用 `AppSessions_DomainReadModelRegistry.handleUserLogout()`（放在 `Users_Model.updateOnMsgUserLogout()` 之后或之前均可，确保不误清公共缓存且立刻释放旧用户内存态）。
3. 在 `AppCore.resetForTest()` 末尾调用 `AppSessions_DomainReadModelRegistry.resetAllForTest()`。
4. M3 接入 `Users_Model` 时，移除 `Users_Model.init()` 中重复的 `_onNotifyNetworkDisconnected` / `_onNotifyMsgUserLogout` 对 3 个 user accessor 的手动 `abortPending` 监听（统一交由 `DomainReadModelRegistry` 调度，保留 `Users_Model` 必要的状态同步逻辑）。

---

### 3.2 M2：4 个列表型 Domain Store 与 `AuthUserStore.relations` 切片

#### 3.2.1 `src/appSessions/AuthUserStore.ts`（扩展第 5 切片 `relations`）

新增类型与字段（保持现有 `auth`、`profile`、`privileges`、`settings` 完全向后兼容）：

```ts
export type AuthUserRelationsSlice = Readonly<{
    followingUserIdArray  : readonly number[];
    blockingUserIdArray   : readonly number[];
    favoriteReplayIdArray : readonly number[];
}>;

export type AuthUserSnapshot = Readonly<{
    auth       : AuthUserAuthSlice;
    profile    : AuthUserProfileSlice;
    privileges : AuthUserPrivilegesSlice;
    settings   : AuthUserSettingsSlice;
    relations  : AuthUserRelationsSlice;
    revision   : number;
}>;
```

- `AuthUserProjectionInput` 中 `relations` 设为可选（`relations?: AuthUserRelationsSlice`），缺省时保持上一切片引用不破坏既有单测；若传入则按 `_areNumberArraysEqual` 做结构共享，未变更时复用旧冻结引用。
- `Users_Model._syncAuthUserStore()` 传入：
  - `followingUserIdArray  : getFollowingUserIdArray() ?? []`
  - `blockingUserIdArray   : getSelfInfo()?.getUserRelationInfo()?.getBlockingUserIdArray() ?? []`
  - `favoriteReplayIdArray : getFavoriteReplayIdArray() ?? []`
- 同时检查 `Users_Model.updateOnMsgUserSetRelation` 与 `updateOnMsgUserModifyFavoriteReplayIdArray`，确保两处均触发 `_syncAuthUserStore()`。

#### 3.2.2 4 个领域 Store 清单与契约

| 模块 | 新增 Store 文件与导出别名 | 原有入口保留/委托 | 快照结构（全不可变冻结） | 生命周期作用域 |
| :--- | :--- | :--- | :--- | :--- |
| Chat | `src/chat/Store.ts` (`Chat_Store`) | `Chat_Provider` 保留全部导出与 Toast 副作用，读写委托 `Chat_Store` | `messagesByCategory: ReadonlyMap<ToCategoryId, ReadonlyMap<number, readonly ChatMessageSnapshot[]>>`、`readProgressByCategory: ReadonlyMap<ToCategoryId, ReadonlyMap<number, number>>`、`unreadByCategory: ...`、`hasAnyUnread: boolean`、`revision: number` | `user` |
| Mail | `src/mail/model/MailStore.ts` (`Mail_Model_MailStore`) | `Mail_Model_MailModel` 保留全部导出并委托 `MailStore`（兼容旧 `MailData` 返回或同步状态） | `isLoaded: boolean`、`mailList: readonly MailItemSnapshot[]`（按 `mailId` 降序）、`mailById: ReadonlyMap<number, MailItemSnapshot>`、`unreadCount: number`、`hasUnread: boolean`、`revision: number` | `user` |
| Broadcasts | `src/broadcasts/Store.ts` (`Broadcasts_Store`) | `Broadcasts_Provider` 保留全部导出，并将 `_messageDataAccessor` 包装为 `MessageDataResource` | `allMessageIdArray: readonly number[]`、`isLoaded: boolean`、`revision: number`；另由 `Broadcasts_Provider` 导出 `MessageDataResource: ReadResource<number, BroadcastMessage>` | `public` |
| ChangeLogs | `src/changeLogs/Store.ts` (`ChangeLogs_Store`) | `ChangeLogs_Provider` 保留全部导出并委托 `ChangeLogs_Store` | `isLoaded: boolean`、`messageList: readonly ChangeLogMessageSnapshot[]`（按 `messageId` 降序）、`revision: number` | `public` |

各 Store 的纯值投影类型：

```ts
// src/chat/Store.ts
export type ChatMessageSnapshot = Readonly<{
    messageId  : number;
    fromUserId : number;
    toCategory : Chat_Constants.ToCategoryId;
    toTarget   : number;
    content    : string;
    timestamp  : number;
}>;
// 提供纯函数派生选择器（零依赖 Users_Model）：
export function selectHasUnreadForMainCategory(
    snapshot            : ChatStoreSnapshot,
    followingUserIdSet  : ReadonlySet<number>,
    mainCategory        : Chat_Constants.MainCategoryId,
): boolean;

// src/mail/model/MailStore.ts
export type MailItemSnapshot = Readonly<{
    mailId          : number;
    createTimestamp : number;
    isNew           : boolean;
    mailContainer   : MailContainer; // 解码后的只读引用，严禁 mutate
}>;

// src/changeLogs/Store.ts
export type ChangeLogLanguageTextSnapshot = Readonly<{
    languageType : number;
    text         : string;
}>;
export type ChangeLogMessageSnapshot = Readonly<{
    messageId       : number;
    createTimestamp : number;
    textList        : readonly ChangeLogLanguageTextSnapshot[];
}>;
```

> **Broadcasts 设计说明**：`Broadcasts_Store` 维护公告 ID 列表（`allMessageIdArray` / `isLoaded` / `revision`），而单条公告详情继续走 `Broadcasts_Provider.MessageDataResource`（`memory`，`public`），避免双份真相源；若未来 React 组件同时需要标题文本，直接组合 `Broadcasts_Store` 与 `useReadResource(Broadcasts_Provider.MessageDataResource, id)` 即可。
>
> **MailData 兼容约束**：旧 Legacy 面板 `MailPanel.ts` 仍调用 `MailModel.getAllMailDataArray()` / `getMail(mailId)` 获取 `MailData` 实例。因此 `MailModel` 内部继续同步维护兼容 `MailData[]` 给 Legacy 使用，同时**单向镜像**不可变 `MailItemSnapshot` 到 `Mail_Model_MailStore`（并在 `setIsNew` 时替换 `MailItemSnapshot` 对象引用与 `mailList` 数组引用）；待未来 Legacy 下线后可直接移除旧 `MailData`。
>
> **Chat 副作用分离**：`Chat_Provider.updateOnAddMessage(msg, showFloatText)` 中的 `UiBridges_AppUiBridge.showToast(...)` 保留在 `Chat_Provider`，绝不放进 `Chat_Store`。

---

### 3.3 M3：基础、对战、观战、地图与录像域（7 个文件，27 公开 + 2 屏障）

| 模块（文件） | 导出 `ReadResource` / 屏障 | Key 类型 / `normalizeKey` | Data 类型 | 策略 & IndexedDB Store | `hydrateStaleLocal` | Scope |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Users_Model` (`src/users/Model.ts`) | `UserPublicInfoResource` | `number` | `UserPublicInfo` | `memory` | n/a | `public` |
| `Users_Model` | `UserBriefInfoResource` | `number` | `UserBriefInfo` | `memory` | n/a | `public` |
| `Users_Model` | `UserOnlineStateResource` | `number` | `UserOnlineState` | `memory` (`dataExpireTime: 5`) | n/a | `public` |
| `GameConfigs_Provider` (`src/gameConfigs/Provider.ts`) | `LatestVersionResource` | `null` | `string` | `memory` | n/a | `public` |
| `GameConfigs_Provider` | `GameConfigResource` | `string` | `GameConfig` | `memory` | n/a | `public` |
| `CommonModel` (`src/common/model/CommonModel.ts`) | `CoStatisticsResource` | `null` | `CommonGetCoStatisticsResponse` | `memory` | n/a | `public` |
| `NormalMapModel` (`src/normalMap/model/NormalMapModel.ts`) | `MapTagResource` | `null` | `MapTag` | `memory` | n/a | `public` |
| `NormalMapModel` | `ReviewingMapsResource` | `null` | `readonly MapEditorData[]` | `memory` (`dataExpireTime: 60`) | n/a | `user` |
| `NormalMapModel` | `EnabledNormalMapIdSetResource` | `null` | `ReadonlySet<number>` | `memory` | n/a | `public` |
| `NormalMapModel` | `BriefDataVersionResource` | `number` | `number` | `memory` | n/a | `public` |
| `NormalMapModel` | `BriefDataResource` | `number` | `NormalMapBriefData` | `idb-versioned` (`StoreNormalMapBriefData`, `getVersion=getBriefDataVersion`) | `true` | `public` |
| `NormalMapModel` | `RawDataResource` | `number` | `MapRawData` | `idb-versioned` (`StoreNormalMapRawData`, `getVersion=brief.getMapModifiedTime()`) | `true` | `public` |
| `NormalMapModel` | *(内部屏障)* `_briefDataArrayAccessor` | `null` | `boolean` | `barrier` | n/a | `public` |
| `MpwModel` (`src/multiPlayerWar/model/MpwModel.ts`) | `JoinedMpwIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `MpwModel` | `WarTimestampResource` | `number` | `number` | `memory` (`dataExpireTime: 30`) | n/a | `public` |
| `MpwModel` | `WarProgressInfoResource` | `number` | `MpwWarProgressInfo` | `idb-versioned` (`StoreMpwWarProgressInfo`, `getVersion=getWarTimestamp`) | `true` | `public` |
| `MpwModel` | `OngoingWarDataResource` | `number` | `SerialWar` | `idb-versioned` (`StoreMpwOngoingWarData`, key `(userId, warId)`) | `false` | `user` |
| `MpwModel` | `HalfwayReplayDataResource` | `number` | `SerialWar` | `idb-versioned` (`StoreMpwHalfwayReplayData`, key `(userId, warId)`) | `false` | `user` |
| `MpwModel` | `UnitStatisticsResource` | `number` | `MpwCommonGetUnitStatisticsResponse` | `idb-versioned` (`StoreMpwUnitStatistics`, key `(userId, warId)`) | `true` | `user` |
| `MpwModel` | `WarSettingsResource` | `number` | `MpwWarSettings` | `idb-immutable` (`StoreMpwWarSettings`) | n/a | `public` |
| `WwModel` (`src/watchWar/model/WwModel.ts`) | `WatchWarDataResource` | `number` | `SerialWar` | `idb-versioned` (`StoreMpwWatchWarData`, key `(userId, warId)`) | `false` | `user` |
| `WwModel` | `WatchIncomingInfoResource` | `number` | `MpwWatchIncomingInfo` | `memory` | n/a | `user` |
| `WwModel` | `WatchOutgoingInfoResource` | `number` | `MpwWatchOutgoingInfo` | `memory` | n/a | `user` |
| `RwModel` (`src/replayWar/model/RwModel.ts`) | `ReplaySelfRatingResource` | `number` | `number` | `memory` | n/a | `user` |
| `RwModel` | `ReplayIdSetResource` | `null` | `ReadonlySet<number>` | `memory` | n/a | `public` |
| `RwModel` | `InfoVersionResource` | `number` | `number` | `memory` | n/a | `public` |
| `RwModel` | `ReplayInfoResource` | `number` | `ReplayInfo` | `idb-versioned` (`StoreMpmFullReplayInfo`, `getVersion=getInfoVersion`) | `true` | `public` |
| `RwModel` | `ReplayDataResource` | `number` | `SerialWar` | `idb-immutable` (`StoreMpmFullReplayData`) | n/a | `public` |
| `RwModel` | *(内部屏障)* `_replayInfoArrayAccessor` | `null` | `boolean` | `barrier` | n/a | `public` |

> **M3 关键修复与实现细节**：
> 1. **`RwModel.addReplayId` 不可变修复**：当前 [RwModel.ts](../../src/replayWar/model/RwModel.ts) 第 55–57 行原地调用 `(await getReplayIdSet()).add(replayId)`，不会触发 `Object.is` 变化通知。必须改为读取旧集合后创建 `new Set(prev)`，加入 `replayId` 后再通过 `setData(null, nextSet)` 替换引用并通知订阅者（同时为 `RwModel` 的 `getReplayIdSet()` 保留兼容）。
> 2. **`NormalMapModel.ReviewingMapsResource` 权限域说明**：审核列表仅地图委员会成员可见，切号后必须清空，故设为 `scope: "user"`。
> 3. **`MpwModel.HalfwayReplayDataResource` 备注**：经核对服务端 `TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs` 的 `exeMpwCommonGetHalfwayReplayData`，中途回放数据按 `requesterUserId` 所属 `teamIndexes` 做迷雾视角过滤（且本地 IndexedDB `StoreMpwHalfwayReplayData` 按 `(userId, warId)` 存储），跨账号保留内存缓存会泄露视角可见性，故已修正为 `scope: "user"`，且 `readLocal` / `writeLocal` 在 `userId == null` 时安全返回 `null` / 跳过写入。
> 4. **批量水合一致性**：`NormalMapModel.updateOnMsgNormalMapGetAllEnabledBriefDataVersions` 与 `RwModel.updateOnMsgReplayGetAllInfoVersions` 在批量写入 `BriefData`/`ReplayInfo` 时，须走对应 `Controller.setData`（而非仅写 IndexedDB），确保内存快照同步新鲜。

---

### 3.4 M4：全量房间、单人与地图编辑器域（8 个文件，24 公开 + 2 屏障）

| 模块（文件） | 导出 `ReadResource` / 屏障 | Key 类型 | Data 类型 | 策略 & IndexedDB Store | `hydrateStaleLocal` | Scope |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `McrModel` (`src/multiCustomRoom/model/McrModel.ts`) | `RoomStaticInfoResource` | `number` | `McrRoomStaticInfo` | `idb-immutable` (`StoreMcrRoomStaticInfo`) | n/a | `public` |
| `McrModel` | `RoomPlayerInfoResource` | `number` | `McrRoomPlayerInfo` | `memory` | n/a | `public` |
| `McrModel` | `JoinableRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `public` |
| `McrModel` | `JoinedRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `CcrModel` (`src/coopCustomRoom/model/CcrModel.ts`) | `RoomStaticInfoResource` | `number` | `CcrRoomStaticInfo` | `idb-immutable` (`StoreCcrRoomStaticInfo`) | n/a | `public` |
| `CcrModel` | `RoomPlayerInfoResource` | `number` | `CcrRoomPlayerInfo` | `memory` | n/a | `public` |
| `CcrModel` | `JoinableRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `public` |
| `CcrModel` | `JoinedRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `MfrModel` (`src/multiFreeRoom/model/MfrModel.ts`) | `RoomStaticInfoResource` | `number` | `MfrRoomStaticInfo` | `idb-immutable` (`StoreMfrRoomStaticInfo`) | n/a | `public` |
| `MfrModel` | `RoomPlayerInfoResource` | `number` | `MfrRoomPlayerInfo` | `memory` | n/a | `public` |
| `MfrModel` | `JoinableRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `public` |
| `MfrModel` | `JoinedRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `MmrModel` (`src/multiMatchRoom/model/MmrModel.ts`) | `RoomInfoResource` | `number` | `MmrRoomInfo` | `memory` | n/a | `public` |
| `MmrModel` | `JoinedRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `MrrModel` (`src/multiRankRoom/model/MrrModel.ts`) | `RoomInfoResource` | `number` | `MrrRoomInfo` | `memory` | n/a | `public` |
| `MrrModel` | `JoinedRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `AutoTourneys_Rooms_Provider` (`src/autoTourneys/rooms/Provider.ts`) | `RoomInfoResource` | `number` | `AtrRoomInfo` | `memory` | n/a | `public` |
| `AutoTourneys_Rooms_Provider` | `JoinedRoomIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `SpmModel` (`src/singlePlayerMode/model/SpmModel.ts`) | `AllSlotTimestampsResource` | `null` | `ReadonlyMap<number, number>` | `memory` | n/a | `user` |
| `SpmModel` | `WarSaveSlotFullDataResource` | `number` | `DecodedSpmWarSaveSlotData` | `idb-versioned` (`StoreSpmWarSaveSlotFullData`, key `(userId, slotIndex)`) | `false` | `user` |
| `SpmModel` | `RankDataResource` | `number` | `readonly SpmRankInfoForRule[]` | `memory` | n/a | `public` |
| `SpmModel` | `ReplayDataResource` | `number` | `SerialWar` | `idb-immutable` (`StoreSpmReplayData`) | n/a | `public` |
| `SpmModel` | *(内部屏障)* `_dataArrayAccessor` | `null` | `boolean` | `barrier` | n/a | `user` |
| `MeModel` (`src/mapEditors/models/MeModel.ts`) | `AllDataTimestampsResource` | `null` | `ReadonlyMap<number, number \| null>` | `memory` | n/a | `user` |
| `MeModel` | `MapEditorDataResource` | `number` | `DecodedMapEditorData \| null` | `idb-versioned` (`StoreMeFullData`, key `(userId, slotIndex)`) | `false` | `user` |
| `MeModel` | *(内部屏障)* `_dataArrayAccessor` | `null` | `boolean` | `barrier` | n/a | `user` |

> **M4 实施约束**：
> - `McrModel` / `CcrModel` / `MfrModel` 三个房间模型的 `JoinedRoomIdArray`、`JoinableRoomIdArray`、`RoomStaticInfo`、`RoomPlayerInfo` 结构完全同构；`RoomStaticInfoResource` 省略 `getVersion` 按 write-once 处理。
> - `SpmModel` 与 `MeModel` 在删除/保存槽位时，若原地修改了 `Map<number, number>`，必须替换为 `new Map(...)` 后再 `setData`，确保顶层引用变化可被 `Object.is` 感知。
> - `WwModel` 中 `_requestableWarIdArray` / `_ongoingWarIdArray` / `_requestedWarIdArray` / `_watchedWarIdArray` 非 `CachedDataAccessor`，不在本次重命名范围内，但可在 `WwModel` 对应 `user` 注销钩子中一并顺手清空，避免切号残留。

---

### 3.5 M5：战役、肉鸽、自动赛事与排行榜域（6 个文件，27 公开 + 3 屏障）

| 模块（文件） | 导出 `ReadResource` / 屏障 | Key 类型 / `normalizeKey` | Data 类型 | 策略 & IndexedDB Store | `hydrateStaleLocal` | Scope |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Campaigns_Mains_Provider` (`src/campaigns/mains/Provider.ts`) | `CampaignInfoResource` | `number` | `CampaignInfo` | `memory` | n/a | `public` |
| `Campaigns_Mains_Provider` | `EnabledCampaignIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `public` |
| `Campaigns_Mains_Provider` | `CampaignLeaderboardResource` | `number` | `readonly LeaderboardLbCampaignSingleData[]` | `memory` | n/a | `public` |
| `Campaigns_Mains_Provider` | `CampaignMapLeaderboardResource` | `{ campaignId: number; campaignMapId: number }` -> `` `${k.campaignId}:${k.campaignMapId}` `` | `readonly LeaderboardLbCampaignMapSingleData[]` | `memory`（收敛原动态数组） | n/a | `public` |
| `Campaigns_Mains_Provider` | `CampaignMapTimestampDictResource` | `number` | `ReadonlyMap<number, Undefinable<number>>` | `memory` | n/a | `public` |
| `Campaigns_Mains_Provider` | `CampaignMapRawDataResource` | `{ campaignId: number; campaignMapId: number }` -> `` `${k.campaignId}:${k.campaignMapId}` `` | `MapRawData` | `idb-versioned` (`StoreCampaignMapRawData`, 收敛原动态数组) | `true` | `public` |
| `Campaigns_Mains_Provider` | *(内部屏障)* `_campaignMapRawDataArrayAccessor` | `number` | `boolean` | `barrier` | n/a | `public` |
| `Campaigns_Managements_Provider` (`src/campaigns/managements/Provider.ts`) | `AllCampaignIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `public` |
| `Campaigns_Managements_Provider` | `DesigningCampaignIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `RogueLike_Mains_Provider` (`src/rogueLike/mains/Provider.ts`) | `CampaignInfoResource` | `number` | `RlwCampaignInfo` | `memory` | n/a | `public` |
| `RogueLike_Mains_Provider` | `EnabledCampaignIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `public` |
| `RogueLike_Mains_Provider` | `LeaderboardResource` | `number` | `LbRlwCampaign` | `memory` | n/a | `public` |
| `RogueLike_Mains_Provider` | `LevelMapTimestampDictResource` | `number` | `ReadonlyMap<number, Undefinable<number>>` | `memory` | n/a | `public` |
| `RogueLike_Mains_Provider` | `LevelMapRawDataResource` | `{ rlwCampaignId: number; levelId: number }` -> `` `${k.rlwCampaignId}:${k.levelId}` `` | `MapRawData` | `idb-versioned` (`StoreRlwMapRawData`, 收敛原嵌套 `Map`) | `true` | `public` |
| `RogueLike_Mains_Provider` | `UserSaveResource` | `null` | `DecodedRlwUserSave` | `idb-versioned` (`StoreRlwUserSave`, key `userId`) | `false` | `user` |
| `RogueLike_Mains_Provider` | *(内部屏障)* `_levelMapRawDataArrayAccessor` | `number` | `boolean` | `barrier` | n/a | `public` |
| `RogueLike_Mains_Provider` | *(内部屏障)* `_userSaveFullDataBarrierAccessor` | `null` | `boolean` | `barrier` | n/a | `user` |
| `RogueLike_Managements_Provider` (`src/rogueLike/managements/Provider.ts`) | `AllCampaignIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `public` |
| `RogueLike_Managements_Provider` | `DesigningCampaignIdArrayResource` | `null` | `readonly number[]` | `memory` | n/a | `user` |
| `AutoTourneys_Mains_Provider` (`src/autoTourneys/mains/Provider.ts`) | `GlobalSettingsResource` | `null` | `GlobalSettings` | `memory` | n/a | `public` |
| `AutoTourneys_Mains_Provider` | `PhaseInfoResource` | `null` | `PhaseInfo` | `memory` | n/a | `public` |
| `AutoTourneys_Mains_Provider` | `RegistrationInfoResource` | `number` | `RegistrationInfo` | `memory` | n/a | `user` |
| `AutoTourneys_Mains_Provider` | `TourneyInfoResource` | `number` | `TourneyInfo` | `memory` | n/a | `public` |
| `AutoTourneys_Mains_Provider` | `FullMapInfoResource` | `number` | `FullMapInfo` | `memory` | n/a | `public` |
| `AutoTourneys_Mains_Provider` | `FullBracketInfoResource` | `number` | `FullBracketInfo` | `memory` | n/a | `public` |
| `AutoTourneys_Mains_Provider` | `UserArrayResource` | `number` | `readonly number[]` | `memory` | n/a | `public` |
| `LeaderboardModel` (`src/leaderboard/model/LeaderboardModel.ts`) | `SpmOverallTopDataArrayResource` | `string` (`configVersion`) | `LbSpmOverall` | `memory` | n/a | `public` |
| `LeaderboardModel` | `SpmOverallRankInfoResource` | `number` (`userId`) | `SpmOverallRankInfo` | `memory` | n/a | `public` |
| `LeaderboardModel` | `MrwStdRankIndexResource` | `number` (`userId`) | `number` | `memory` | n/a | `public` |
| `LeaderboardModel` | `MrwFogRankIndexResource` | `number` (`userId`) | `number` | `memory` | n/a | `public` |

> **M5 复合双键收敛规范**：
> - `Campaigns_Mains_Provider` 原先维护 `_campaignMapLeaderboardAccessorArray[campaignId]` 与 `_campaignMapRawDataAccessorArray[campaignId]` 两个稀疏数组；`RogueLike_Mains_Provider` 原先维护 `_levelMapRawDataAccessorMap.get(rlwCampaignId)` 嵌套 `Map`。
> - 改用单一 `ReadResource` + 字符串 `normalizeKey`（`${id1}:${id2}`）后，**单张 `CachedDataAccessor<string, T>`** 即可统一管理所有子项，其 `reqData` 反向解析 `cacheKey`（或通过闭包/小型 `split(":")` 解析器）发起请求。这样 React 订阅任何关卡地图/排行榜时只需固定传入同一个 `Resource` 引用，彻底消除动态创建 accessor 无法稳定订阅与漏注册 `abortPending()` 的问题。
> - `RogueLike_Mains_Provider.UserSaveResource` 仍保留既有 `resetUserSaveCache()` 与 `recoverOnReconnect()` 的多阶段时间戳合并协议，确保 `persistUserSave` 同时更新 `_cachedUserSave`、`_cachedUserSaveOwnerUserId`、`UserSaveResource` 控制器与 `StoreRlwUserSave`。
> - `AutoTourneys_Mains_Provider.RegistrationInfoResource` 的 `RegistrationInfo.isRegistered` 属于当前账号个人报名状态，因此使用 `scope: "user"`，防止登出切换账号后残留上一账号的报名态。

> **全量盘点校验**：M2（1）+ M3（29）+ M4（26）+ M5（30）= **86 个静态 `CachedDataAccessor` 实例**，分布于 **22 个文件**；其中 **79 个公开 `ReadResource`** + **7 个内部批量同步屏障**，另加 **4 个列表 Store**（`Chat_Store`、`Mail_Model_MailStore`、`Broadcasts_Store`、`ChangeLogs_Store`）。

---

## 4. `src/internal.ts` 导出顺序与 AST 边界守卫

### 4.1 `src/internal.ts` 导出位置约束（严防 TDZ）

`src/internal.ts` 的导出顺序即模块求值顺序，新增导出必须放在各自消费方之前：

1. **`AuxiliaryTypes_ReadResource`**：紧跟在 `AuxiliaryTypes_CachedDataAccessor`（约第 91 行）之后（且位于 `AuxiliaryTypes_ExternalStore` 第 28 行之后）。
2. **`AppSessions_DomainReadModelRegistry`**：紧跟在 `AppSessions_AuthUserStore`（约第 35 行）之后、所有业务 Model/Provider 与 `AppSessions_AppCore`（约第 383 行）之前。
3. **`Broadcasts_Store`**：紧跟在 `Broadcasts_Constants`（约第 175 行）之后、`Broadcasts_Provider`（约第 177 行）之前。
4. **`ChangeLogs_Store`**：紧跟在 `ChangeLogs_Constants`（约第 186 行）之后、`ChangeLogs_Provider`（约第 188 行）之前。
5. **`Chat_Store`**：紧跟在 `Chat_Constants`（约第 189 行）之后、`Chat_Provider`（约第 190 行）之前。
6. **`Mail_Model_MailStore`**：紧跟在 `Mail_Model_MailData`（约第 417 行）之后、`Mail_Model_MailModel`（约第 418 行）之前。

> **零遗留污染**：以上全部为 Core / Domain 模块，**严禁**将任何新增文件放入 `src/internalLegacy.ts`。

### 4.2 AST 边界守卫覆盖（`tests/infra-egret-boundary.test.mjs`）

现有规则已按前缀 `src/auxiliaryTypes/`、`src/appSessions/` 及后缀 `*Model.ts` / `*Provider.ts` 自动扫描。M6 必须补充显式断言，确保以下新增核心文件实际进入 TS Program 并被扫描（防路径拼写错误或未导出导致的空转）：
- `src/auxiliaryTypes/ReadResource.ts`
- `src/appSessions/DomainReadModelRegistry.ts`
- `src/chat/Store.ts`
- `src/mail/model/MailStore.ts`
- `src/broadcasts/Store.ts`
- `src/changeLogs/Store.ts`

同时建议将 `src/chat/`、`src/mail/model/`、`src/broadcasts/`、`src/changeLogs/` 中的 `*Store.ts`（或直接匹配 `rel.endsWith('Store.ts')`）纳入 `infra-egret-boundary.test.mjs` 自动扫描集合。

---

## 5. 分里程碑实施与验收清单（M1–M6）

每个里程碑完成后应独立运行 `npm run check` 与对应单测，确保可独立编译、通过与提交。

### M1 — `ReadResource` 原语、`DomainReadModelRegistry` 与 `AppCore` 调度
- [ ] 新增 `src/auxiliaryTypes/ReadResource.ts`（`createMemoryReadResource`、`createLayeredReadResource`、`ReadResource`、`ReadResourceController`）
- [ ] 新增 `src/appSessions/DomainReadModelRegistry.ts`（`public`/`user` 作用域注册与隔离调度）
- [ ] 在 `src/appSessions/AppCore.ts` 接入 `NetworkDisconnected`、`_resetToLogin()`、`resetForTest()`
- [ ] 按第 4.1 节更新 `src/internal.ts`
- [ ] 新增 `tests/read-resource.test.mjs`（覆盖：纯内存转发、复合键 `normalizeKey`、IDB 新鲜命中零网络、过期 SWR 水合 vs `hydrateStaleLocal:false`、并发管线去重、generation 防脏写、`readLocal`/`writeLocal` 异常降级、`load()` 永不 reject、`clearMemory()` 语义、`ensureLoaded()` 不触发未捕获拒绝）
- [ ] 新增 `tests/domain-read-model-registry.test.mjs` 与更新 `tests/app-core-bootstrap.test.mjs`

### M2 — 4 个列表 Domain Store 与 `AuthUserStore.relations` 切片
- [ ] 扩展 `src/appSessions/AuthUserStore.ts` 增加 `relations` 切片，更新 `src/users/Model.ts` 的 `_syncAuthUserStore()`
- [ ] 新增 `src/chat/Store.ts` 并改造 `src/chat/Provider.ts`（Toast 副作用保留在 Provider；Store 提供 `selectHasUnreadForMainCategory`）
- [ ] 新增 `src/mail/model/MailStore.ts` 并改造 `src/mail/model/MailModel.ts`（`MailItemSnapshot` 不可变替换，`MailData` 仅作 Legacy 兼容镜像）
- [ ] 新增 `src/broadcasts/Store.ts` 并改造 `src/broadcasts/Provider.ts`（导出 `MessageDataResource`）
- [ ] 新增 `src/changeLogs/Store.ts` 并改造 `src/changeLogs/Provider.ts`
- [ ] 全部 4 个 Store 与 `Broadcasts_Provider.MessageDataResource` 注册到 `DomainReadModelRegistry`
- [ ] 按第 4.1 节更新 `src/internal.ts`
- [ ] 新增 `tests/chat-store.test.mjs`、`tests/mail-store.test.mjs`、`tests/broadcast-changelog-store.test.mjs`，更新 `tests/auth-user-store.test.mjs`

### M3 — 基础、对战、观战、地图与录像域（7 个文件，27 公开 + 2 屏障）
- [ ] 接入 `Users_Model`（并移除 `Users_Model.init()` 中重复的断线/登出 abort 监听）
- [ ] 接入 `GameConfigs_Provider`、`CommonModel`
- [ ] 接入 `NormalMapModel`（6 公开 + 1 屏障）
- [ ] 接入 `MpwModel`（7 公开，核对 `HalfwayReplayDataResource` 的 `userId` 键与作用域）
- [ ] 接入 `WwModel`（3 公开，注销钩子同步清理 `_requestableWarIdArray` 等遗留数组）
- [ ] 接入 `RwModel`（5 公开 + 1 屏障，**修复 `addReplayId` 原地 mutate `Set`**）
- [ ] 全部注册至 `DomainReadModelRegistry`
- [ ] 补充/更新 M3 聚焦单测（重点验证 `NormalMapModel`/`MpwModel`/`RwModel` 分层 IDB 水合、`RwModel.addReplayId` 引用替换、`OngoingWarDataResource` / `WatchWarDataResource` `hydrateStaleLocal:false`）

### M4 — 全量房间、单人与地图编辑器域（8 个文件，24 公开 + 2 屏障）
- [ ] 接入 `McrModel`、`CcrModel`、`MfrModel`（各 4 公开，`RoomStaticInfoResource` 不可变 IDB）
- [ ] 接入 `MmrModel`、`MrrModel`、`AutoTourneys_Rooms_Provider`（各 2 公开）
- [ ] 接入 `SpmModel`（4 公开 + 1 屏障，`WarSaveSlotFullDataResource` `hydrateStaleLocal:false`）
- [ ] 接入 `MeModel`（2 公开 + 1 屏障，`MapEditorDataResource` `hydrateStaleLocal:false`）
- [ ] 全部注册至 `DomainReadModelRegistry`
- [ ] 补充/更新 M4 聚焦单测（重点验证房间 `Joined` vs `Joinable` 登出隔离、`Spm`/`Me` `Map` 更新引用替换及 `hydrateStaleLocal:false`）

### M5 — 战役、肉鸽、自动赛事与排行榜域（6 个文件，27 公开 + 3 屏障）
- [ ] 接入 `Campaigns_Mains_Provider`（6 公开 + 1 屏障，双键 `normalizeKey` 收敛动态数组）
- [ ] 接入 `Campaigns_Managements_Provider`（2 公开）
- [ ] 接入 `RogueLike_Mains_Provider`（6 公开 + 2 屏障，双键 `normalizeKey` 收敛嵌套 `Map`，`UserSaveResource` `hydrateStaleLocal:false`）
- [ ] 接入 `RogueLike_Managements_Provider`（2 公开）
- [ ] 接入 `AutoTourneys_Mains_Provider`（7 公开）
- [ ] 接入 `LeaderboardModel`（4 公开）
- [ ] 全部注册至 `DomainReadModelRegistry`
- [ ] 补充/更新 M5 聚焦单测（覆盖双键独立订阅与隔离、`Campaigns`/`RogueLike` 批量水合、与现有 `roguelike-*` 单测回归）

### M6 — 全站守卫与集成验收
- [ ] 更新 `tests/infra-egret-boundary.test.mjs`（加入 `rel.endsWith('Store.ts')` 及 6 个核心新增文件的非空断言）
- [ ] 新增 `tests/domain-read-models-lifecycle.test.mjs`：验证全量注册表（79 个公开 `ReadResource` + 7 个屏障 + 4 个列表 Store）的唯一 `id`、断线 `abortPending`、登出时 `user` 全清且 `public` 保留、`AppCore.resetForTest()` 全量复位
- [ ] 跑通全量验收命令

### 全量验收命令（所有里程碑完成后执行）

```powershell
npm run check
npm test
npm run build
```

---

## 6. 风险与后续演进衔接

### 6.1 主要风险与缓解

| 风险 | 影响 | 缓解策略 |
| :--- | :--- | :--- |
| 复合双键 `normalizeKey` 反向解析出错 | `Campaigns` / `RogueLike` 请求发错 ID | 对 `campaignId`、`mapId`、`levelId` 统一使用 `Number` 且单测断言 `normalizeKey` 编解码与负/零边界 |
| `CachedDataAccessor` 批量水合路径漏写内存 | UI 订阅者看到 `idle` 而 IDB 已有数据 | 在 M3/M4/M5 的所有 `updateOnMsg*Array` 分支中统一调用 `Controller.setData`（同时更新内存与 IDB） |
| 登出瞬间 `user` 域与 `AuthUserStore` 清空顺序不一致 | 订阅者短暂看到 `isLoggedIn=false` 但旧聊天/邮件仍在 | 在 `AppCore._resetToLogin()` 中同步执行 `Users_Model.updateOnMsgUserLogout()` 与 `DomainReadModelRegistry.handleUserLogout()`，在同一事件循环 tick 内完成收敛 |
| `src/internal.ts` 导出顺序触发 TDZ | 启动或 Node VM 测试 loader 报 `Cannot access before initialization` | 严格遵守第 4.1 节位置约束，并在每个里程碑执行 `tests/internal-modules.test.mjs` |
| `MailModel` 兼容 `MailData` 与 `MailStore` 状态漂移 | 旧 `MailPanel` 与新 `MailStore` 已读态不一致 | `MailModel` 作为唯一写入入口，每次变更先改内部态再同步投影 `MailStore`，禁止外部直接修改 `MailItemSnapshot` 或 `MailData.setIsNew()` |

### 6.2 与后续阶段工作的衔接

- **引入 React 后的极薄适配层**：未来只需新增约 25 行通用 Hook：
  - `useReadResource(resource, key)`：内部基于 `useSyncExternalStore` 绑定 `resource.subscribe(key, cb)` 与 `resource.getSnapshot(key)`，并在 `useEffect` 中触发 `resource.ensureLoaded(key)`；
  - `useExternalStore(store)`：直接绑定 `Chat_Store`、`Mail_Model_MailStore`、`Broadcasts_Store`、`ChangeLogs_Store`、`AuthUserStore`。
- **与 `requestId` RPC 改造（P0-1）的衔接**：未来 `CommonProto.proto` 顶层增加 `requestId` 后，只需替换各 Model 内部的 `reqData` / `updateOnRequestFailed` 路径（由 `Networks_Manager.invoke()` 直接驱动 `controller.setData` 或 `controller.updateOnRequestFailed(key, error)`），**对外 `ReadResource` 契约与 React 组件零改动**。
- **与服务端分页/批量聚合接口的衔接**：未来为房间、地图、录像等列表引入服务端分页时，新增分页 `ReadResource`（Key 为规范化筛选+页码签名）即可；本文档落地的实体级 `ReadResource`（`BriefData`、`RawData`、`RoomStaticInfo`、`ReplayInfo`、`UserPublicInfo` 等）依然作为详情页与缓存层长期复用。
