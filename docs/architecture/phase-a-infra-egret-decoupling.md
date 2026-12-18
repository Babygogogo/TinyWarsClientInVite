# 阶段 A 实施规格：前端基础层去 Egret 化

> **文档定位**：本文档为后续新会话提供可直接照单落地的技术规格与分批验收清单。所有设计决策已对齐，执行时严格按本文档边界推进，无需重复探索基础需求。

---

## 1. 背景与目标

### 1.1 远期背景
`TinyWarsClientInVite` 计划逐步将 UI 重构为 **React + Tailwind**，并最终彻底摆脱 Egret 渲染依赖。为了避免在重构 UI 时连带重写海量业务与战棋逻辑，需要先将非视图层的**核心基础运行时**从 Egret 中剥离出来，形成干净的纯 TypeScript / Web 标准基础层。

### 1.2 本阶段（阶段 A）目标
**仅修改 `TinyWarsClientInVite` 前端基础层**，完成以下能力去 Egret 化：
1. WebSocket 传输层改用浏览器原生 `WebSocket`，实现传输与提示解耦（`src/networks/` 彻底 Headless）；
2. 定时器、帧循环（`startTick` / `callLater`）、本地存储（`localStorage`）、移动端日志判定改用标准 Web API；
3. 非纹理二进制资源加载（`.bin` 游戏配置、音频资源）脱离 `Egret_Res`，改走共享 Vite 资源 URL 解析 + 原生 `fetch`；
4. 全局通知总线（`Notifications_Dispatcher`）与网络分发器（`Networks_Manager`）脱离 `Egret_Egret.EventDispatcher` / `Egret_Egret.Event`，全库事件回调统一迁移为裸 payload `(data: T) => void`；
5. 新增自动化防回流守卫测试，防止已清理的基础层与 `Gateway` / `Proxy` 模块重新引入 `Egret_*`。

### 1.3 明确不做（Non-Goals）
- **不动后端与协议**：不修改 `../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`、`../TinyWarsExternals/` 任意文件及后端 `../TinyWarsGameServerCs`（本阶段不加 `requestId`，不做 RPC）。
- **不动 Egret 画布与旧 UI 桥接层**：以下模块本阶段保持现状，留待后续阶段处理：
  - `src/helpers/PointerInput.ts`
  - `src/stages/StageManager.ts`
  - `src/ui/`（包括 `UiEventAgent` 内的指针事件、输入事件与 UI 通用事件）
  - `src/egret/`
  - `src/ResManager.ts` 中的 `default.res.json`、纹理组加载（`loadGroup("main")`）与 `AllSkins.json` 加载逻辑
- **`CachedDataAccessor` 仅做最小替换**：`src/auxiliaryTypes/CachedDataAccessor.ts` 仅替换 2 处 `Egret_Egret.setTimeout` / `clearTimeout`，**不改动**其缓存、重试次数或订阅机制（未来由 RPC + Query 层整体替代）。
- **不做阶段 B 工作**：不改动 `ActionPlanner`、战棋执行器（`warOperations/`）、`War` / `Tile` / `Unit` 与 `*View` / `GamePanels_Manager` 的解耦（除第 1 批明确指定剥离 `src/networks/Manager.ts` 中 4 处 `FloatText.show` 之外）。

---

## 2. 全局约束与已知坑点（新会话必读）

1. **`src/internal.ts` 单入口规范**：
   - 遵循 `AGENTS.md` 与 `tests/internal-modules.test.mjs` 的强制约束：应用模块之间**必须通过 `src/internal.ts` 导入**（禁止直接互相相对导入，生成目录下的 `src/proto/` 除外），且所有 `src/` 业务 `.ts` 文件（除 `Main.ts`、`.d.ts`、`src/proto/`）都必须在 `src/internal.ts` 中以 `export * as Namespace_Name from "./path/File.ts";` 导出。
   - **`src/internal.ts` 导出顺序敏感**：被依赖模块必须排在消费者模块之前。若在第 1 批新增共享资源工具（如 `src/helpers/AssetLoader.ts`），必须在 `src/internal.ts` 中导出，且位于 `ResManager`、`GameConfigs_Provider`、`Sounds_SoundPlayer` 之前。
2. **Node VM 测试沙箱兼容（`tests/helpers/load-modules.mjs`）**：
   - 当前 `tests/helpers/load-modules.mjs` 通过 `vm.createContext(...)` 运行 ESM 测试，默认仅注入了 `console`、`window: { URL, Number }`、`navigator: { userAgent: '', language: 'en-US' }`、`DOMParser` 等，**未注入** `setTimeout`、`clearTimeout`、`setInterval`、`clearInterval`、`requestAnimationFrame`、`cancelAnimationFrame`、`performance`、`localStorage`。
   - 替换为标准 Web API 时：
     - 必须做好环境判空/降级兜底（例如：`typeof localStorage !== "undefined"`、`typeof navigator !== "undefined"`、`typeof requestAnimationFrame === "function"`，无 rAF 时降级 `setTimeout(..., 16)`、时间戳兜底 `Date.now()`）；
     - 如测试需要用到定时器或动画帧，可在 `tests/helpers/load-modules.mjs` 的默认 globals 中补齐标准定时器/时钟 API，并务必确保测试结束时清理未释放的句柄（避免 `node --test` 进程挂起）。
   - 注意 `meta.glob = () => ({})`：VM 沙箱中 `import.meta.glob` 返回空对象，资源 URL 解析函数在未命中条目时应有安全兜底或清晰提示，避免在纯模块加载测试阶段抛错。
3. **Git 与文件规范**：
   - 严禁修改根 `README.md`。
   - 严禁私自执行 `git add` / `git commit` / `git push`。
   - 不在仓库内遗留临时脚本或临时文件；测试辅助逻辑放入 `tests/` 正式测试结构中。

---

## 3. 分批实施计划

阶段 A 分为 **2 个独立批次** 执行。**第 1 批**先完成约 15 个核心基础文件并人工冒烟确认；确认无误后，再开启**第 2 批**完成全库 300+ 文件的事件总线裸 payload 改造与防回流守卫。

---

### 第 1 批：基础运行时、WebSocket 传输层与非纹理资源加载（约 15 个文件）

> **边界提醒**：第 1 批**不要**提前修改 `Notifications_Dispatcher` 的事件签名，也**不要**把 `NetMessageDispatcher` 改成裸 payload（留到第 2 批统一全库迁移），避免混合两类 diff。

#### 3.1 WebSocket 传输层彻底 Headless
- **`src/networks/WebsocketConnection.ts`**：
  - 不再继承 `Egret_Egret.WebSocket`，移除 `Egret_Egret.ByteArray` 与所有 `Egret_Egret` 引用。
  - 内部封装浏览器原生 `WebSocket` 实例，设置 `binaryType = "arraybuffer"`。
  - 收发二进制数据统一使用 `Uint8Array` / `ArrayBuffer`：
    - 发送：`sendBytes(data: Uint8Array): void`（或保持清晰封装方法），检查 `readyState === WebSocket.OPEN`。
    - 接收：将 `event.data`（`ArrayBuffer`）包装为 `new Uint8Array(event.data)`，调用 `MessageContainer.decode(...)` 解码并触发 `callbackOnConnectionData`。
  - 暴露清晰的连接状态（如 `get isConnected(): boolean`）与主动关闭清理方法 `destroy(): void`（移除监听、`close()` 并防止销毁后残留事件触发回调）。
  - **原生 `error` / `close` 双事件幂等去重**：原生 `WebSocket` 在建连失败或异常断线时常先触发 `onerror` 再触发 `onclose`。需保证单次连接生命周期内，一旦进入关闭或失败处理并销毁当前 socket，后续同生命周期的重复事件不再重复触发上层重连逻辑。
- **`src/networks/Manager.ts`**：
  - 对接新的原生 `WebsocketConnection`（替代 `connectByUrl`、`writeBytes`、`flush`、`connected`）。
  - **增加温和的指数退避重连**：
    - 当需要自动重连（`checkCanAutoReconnect()` 为 `true`）时，不再同步死循环 `resetConnection()`，改为使用原生 `setTimeout` 调度退避重连（例如起步 `1000ms`，每次失败翻倍至上限 `8000ms` 或 `10000ms`）。
    - 当连接成功打开（`_onConnectionOpened`）时，重置重连尝试次数并清理重连定时器。
    - 当 `destroyConnection()` 被调用、或收到 `MsgCommonServerDisconnect` 将 `_canAutoReconnect` 置为 `false` 时，必须同步取消已排队的重连定时器，防止旧连接/被踢下线后幽灵重连。
  - **剥离全部 4 处 `FloatText.show(...)` 直接调用**，让 `src/networks/` 彻底脱离 UI 依赖：
    1. 未连接状态下调用 `send(...)` 时（原提示 `Lang_TextType.TextType.A0014`）；
    2. `_onConnectionOpened` 连接成功时（原提示 `Lang_TextType.TextType.A0007`）；
    3. `_onConnectionClosed` 触发自动重连时（原提示 `Lang_TextType.TextType.A0008`）；
    4. `NetMessageDispatcher.dispatchWithContainer` 收到非 `MsgMpwCommonHandleBoot` 且非 `Common_RequestTooFrequent_0001` 的服务端 `errorCode` 时。
  - **承接方案**：在 `Networks_Manager` 中通过通知事件或上层注册的提示/错误回调（例如在 `src/helpers/GameFlow.ts` 初始化阶段注册监听/回调），在保持原有文案与弹出时机 **100% 一致** 的前提下，把 `FloatText`、`Lang_TextType`、`Lang_Utils` 从 `src/networks/Manager.ts` 中移除。

#### 3.2 定时器、帧循环、本地存储与日志改用标准 Web API
1. **定时器替换为 `globalThis.setTimeout / clearTimeout / setInterval / clearInterval`**（注意保存返回值类型为 `ReturnType<typeof setTimeout>` / `number`，使用 `globalThis.*` 兼容浏览器与 Node）：
   - `src/timer/TimerModel.ts`：替换 L28 `setInterval`、L58 `setTimeout`、L89/L90/L98 `clearInterval` / `setInterval`。
   - `src/common/model/CommonModel.ts`：替换 L59/L64/L75 `setInterval`、L83 `clearInterval`。
   - `src/auxiliaryTypes/CachedDataAccessor.ts`：**仅做最小替换** L100 `setTimeout` 与 L115 `clearTimeout`，保持现有重试次数与缓存逻辑不变。
   - `src/sounds/SoundPlayer.ts`：替换 L541/L605 `clearTimeout` 与 L608 `setTimeout`。
   - `src/replayWar/model/RwWarBase.ts`：替换 L523 `setTimeout`。
   - `src/warEvents/actions/utils/SetViewpointExpr.ts`：替换 L186/L200 `setTimeout`。
2. **帧循环与分帧让出（`requestAnimationFrame` + Node 环境降级）**：
   - 统一约定帧调度辅助逻辑（可放在 `TimerModel` 内部或轻量的公共 helper 中）：优先使用 `globalThis.requestAnimationFrame` / `globalThis.cancelAnimationFrame`；当处于无 `requestAnimationFrame` 的环境（如 Node VM 测试）时，自动降级为 `globalThis.setTimeout(cb, 16)` / `clearTimeout`，回调入参时间戳优先取 rAF 参数或 `performance?.now?.() ?? Date.now()`。
   - `src/timer/TimerModel.ts`：
     - `addTickCallback` / `mainTick`：将 `Egret_Egret.startTick(mainTick, undefined)` 改为上述原生帧循环，确保按 `priority` 排序与持续触发语义不变。
     - `checkAndCallLater`：将 `Egret_Egret.callLater(...)` 改为下一帧/下一宏任务让出（优先 rAF，无 rAF 环境降级 `setTimeout(0)`），执行前更新 `_frameBeginTime = Date.now()`。
   - `src/common/model/CommonModel.ts`：
     - `startUnitAnimationTick` / `stopUnitAnimationTick`：将 `Egret_Egret.startTick` / `stopTick` 改为原生帧循环（需保留启停幂等性：`stopUnitAnimationTick` 能正确取消当前 rAF/timer，避免重复启动多条循环），保证 `tickUnitImageSources()`、`UnitAnimationTick` 与 `UnitFlashTick` 频率与原逻辑一致（原逻辑通过 `Math.floor(time / UNIT_ANIMATION_INTERVAL_MS)` 计算）。
   - 完成上述替换后，`TimerModel.ts`、`CommonModel.ts`、`CachedDataAccessor.ts`、`RwWarBase.ts`、`SetViewpointExpr.ts` 应全部移除 `Egret_Egret` 导入。
3. **本地存储**：
   - `src/localData/Storage.ts`（L453–L498）：移除 `Egret_LocalStorage` 导入，改用原生 `globalThis.localStorage`（需先判断 `typeof globalThis.localStorage !== "undefined"` 并保留 `try/catch` 包裹；写入/读取异常或无 `localStorage` 时沿用原有 `Helpers_Cookies` 降级分支）。
4. **日志移动端检测**：
   - `src/Logger.ts`：移除 `Egret_Egret` 导入，用原生浏览器能力检测替换 `Egret_Egret.Capabilities.isMobile`（例如在 `typeof navigator !== "undefined"` 时结合 `navigator.userAgent` 移动设备正则与 `navigator.maxTouchPoints` 判断；Node 环境下安全返回 `false`）。

#### 3.3 非纹理资源加载脱离 `Egret_Res`
- **新增共享资源 URL 解析与二进制读取模块**：建议新增 `src/helpers/AssetLoader.ts`（在 `src/internal.ts` 中导出为 `Helpers_AssetLoader`，顺序放在 `ResManager` 之前）：
  - 将原 `src/ResManager.ts` 中的 `import.meta.glob("./assets/**/*.*", { query: "?url", eager: true })` 迁移至此模块（注意相对路径从 `./assets/**/*.*` 调整为 `../assets/**/*.*`）。
  - 提供 `getAssetUrl(virtualPath: string): string`（根据 `virtualPath` 匹配对应的 Vite 静态资源 URL；未找到时安全返回 `""`）。
  - 提供 `fetchBinary(virtualPath: string): Promise<ArrayBuffer | null>`：通过 `getAssetUrl(virtualPath)` 获取 URL，若为空返回 `null`；否则调用原生 `fetch(url)`，校验 `response.ok` 后返回 `await response.arrayBuffer()`，异常时记录日志或返回 `null`。
- **`src/ResManager.ts` 复用映射**：
  - `VersionController.getVirtualUrl(url: string)` 直接调用 `Helpers_AssetLoader.getAssetUrl(url)`，避免在代码中维护两份重复的 `import.meta.glob`。
  - 保留 `ResManager` 中 `Egret_Res` 对 `default.res.json`、`loadGroup("main")` 和 `AllSkins.json` 的加载逻辑不变。
- **业务加载方迁移**：
  - `src/gameConfigs/Provider.ts`：移除 `Egret_Res` 导入，将加载 `resource/config/FullConfig${version}.bin` 改为调用 `Helpers_AssetLoader.fetchBinary(...)`（注意虚拟路径前缀映射关系：原 `ResManager.VersionController.getVirtualUrl` 接收的 `"resource/config/..."` 还是去掉 `"resource/"` 后的 `"config/..."`，需与 `Egret_Res` 传入 `getVirtualUrl` 时的路径规则严格核对一致，确保能命中 `./assets/resource/config/...`！）。
  - `src/sounds/SoundPlayer.ts`：移除 `Egret_Res` 导入，将 `loadAudioBuffer(fullName)` 改为调用 `Helpers_AssetLoader.fetchBinary(fullName)`（同样需严格核对 `_SOUND_PATH` `"resource/assets/sound/"` 与 glob key 的路径匹配规则）。

#### 3.4 第 1 批验收标准
- 运行静态检查与构建全部通过：
  - `npm run check`
  - `npm run build`
  - `npm test`（全量测试通过，且无残留未清理定时器导致的挂起）
- 人工浏览器实机冒烟建议：
  1. 启动开发服务器打开客户端，确认资源与配置版本正常加载（`.bin` 配置无 404/解析报错）；
  2. 正常登录、接收心跳、进入大厅；
  3. 手工断开服务端或断网，确认客户端能触发退避重连与对应断线/重连提示 Toast，恢复后可重连成功；
  4. 进一局单人/回放战局，验证地图与单位待机动画、单位移动音效与淡出、BGM 播放、回放自动播放、本地设置持久化（如静音/动画开关刷新后保留）均正常。

---

### 第 2 批：事件总线彻底去 Egret + 裸 payload 改造 + 防回归守卫（约 300+ 文件）

> **前置条件**：第 1 批已完成并通过 `npm run check` / `npm run build` / `npm test` 及浏览器冒烟。

#### 3.5 纯 TS 事件总线与裸 payload 签名
- **`src/notifications/Dispatcher.ts` & `src/notifications/Types.ts`**：
  - 彻底移除 `Egret_Egret.EventDispatcher` 与 `Egret_Egret.Event`。
  - 实现纯 TypeScript 强类型事件分发器：
    - `dispatch<T extends keyof Notifications_Mapping.Mapping>(t: T, ...args)`：保持无 payload 事件可省略第二参数、有 payload 事件必传的精确类型约束。
    - 回调签名一步到位改为**裸 payload**：
      - 当 `undefined extends Notifications_Mapping.Mapping[T]`（无数据事件）时，回调接受 `() => void`（或 `(data: Notifications_Mapping.Mapping[T]) => void` 兼容可选）；
      - 有数据事件为 `(data: Notifications_Mapping.Mapping[T]) => void`。
    - 保留 `thisObject` 绑定（兼容类组件把方法当作监听器且不额外 `.bind` 的写法）以及 `priority` 排序支持；移除未使用的 `useCapture` 参数。
    - 去重规则：同一事件类型下 `(callback, thisObject)` 相同时不重复注册（与原 Egret 行为一致）。
    - **派发快照安全**：`dispatch` 遍历当前事件监听列表的浅拷贝快照，防止某个回调内部调用 `removeEventListener` 或 `addEventListener` 导致后续监听器被跳过或重复触发。
    - **返回清理函数**：`addEventListener` 返回 `() => void`（调用即等效 `removeEventListener`），同时保留 `removeEventListener`、`addEventListeners`、`removeEventListeners` 以兼容现有生命周期管理。
- **`src/networks/Manager.ts`**：
  - 将内部 `NetMessageDispatcher` 彻底替换为纯 TS 实现，移除 `Egret_Egret.EventDispatcher` 与 `Egret_Egret.Event`（改完后 `src/networks/` 应彻底无任何 `Egret_*` 引用）。
  - `MsgListener<K>` 中的 `callback` 签名改为 `(data: ResponseMapping[K]) => void`。
  - `addListeners` 保留 `thisObject` 兼容并按 `(msgCode, callback, thisObject)` 去重，支持返回批量解绑函数（同时保留 `removeListeners`）。
  - `dispatchWithContainer` 在校验与分发 `errorCode`（通过第 1 批剥离出的回调/事件）后，直接将 `sData` 传给已注册监听回调（若 `sData == null` 需按原语义做好安全防御）。

#### 3.6 全库监听器迁移
1. **网络层与业务网关/代理（约 25+ 个 `*Gateway.ts` / `*Proxy.ts`）**：
   - 将所有 `Networks_Manager.addListeners` 回调参数从 `(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["..."]>)` + `e.data` 迁移为 `(data: Networks_Manager.ResponseMapping["..."])`（注意清理不再需要的 `type Egret_Egret` 导入）。
2. **非视图模块与 300+ 个旧 View/Panel/Page/Renderer**：
   - 将所有 `Notifications_Dispatcher` 监听回调从 `(e: Egret_Egret.Event<Notifications_Mapping.Mapping["..."]>)`（或无泛型/内联类型）+ `e.data` 迁移为裸 payload 参数（无数据事件直接写 `(): void` 或省略参数，有数据事件写 `(data: Notifications_Mapping.Mapping["..."]): void`）。
   - 若函数体原来写了 `const data = e.data;` 或直接读取 `e.data?.xxx`，统一改为直接读取参数 `data` / `data?.xxx`。
   - 清理各文件中不再使用的 `type Egret_Egret` 导入（仅当该文件其他地方也完全不用 `Egret_Egret` 时删除，避免破坏仍使用 `Egret_Egret` 的 View 代码）。
3. **保留不变的部分**：
   - `Ui_Utils_UiEventAgent`、`Helpers_PointerInput`、各 Panel 中注册的 `UiInputEvent` / `UiPointerEvent` / `UiCommonEvent` / `ENTER_FRAME` 监听器继续保留 `Egret_Egret.Event<...>` 签名，不在本批改动范围内。

#### 3.7 测试更新与防回归守卫
- **更新 `tests/helpers/collect-event-listeners.mjs` 与 `tests/notifications-dispatcher.test.mjs`**：
  - 将 `'notification'` 与 `'network'` 两类监听器的 AST 静态校验升级为**强制校验裸 payload 签名**：
    - 禁止这两类回调继续声明 `Egret_Egret.Event<...>`；
    - 无数据通知回调参数可为 0 个，有数据通知回调首参类型必须精确匹配 `Notifications_Mapping.Mapping[K]`；
    - 网络回调首参类型必须精确匹配 `Networks_Manager.ResponseMapping[P]`；
    - 继续禁止回调内部对 payload 做多余类型断言。
  - `'other'`（UI / 指针 / 输入 / `ENTER_FRAME`）监听器保持原有 `Egret_Egret.Event<T>` AST 校验不变。
  - 更新 `notifications-dispatcher.test.mjs` 中的类型单测与运行期测试，新增覆盖：
    - `addEventListener` 返回的 `unsubscribe()` 清理函数；
    - 在 `dispatch` 回调内动态移除自身或后续监听器时的快照安全性；
    - 去 Egret 后的 `Networks_Manager` 注册、分发与解绑行为。
- **新增防回流守卫测试（建议 `tests/infra-egret-boundary.test.mjs`）**：
  - 利用 TypeScript AST 或导入扫描静态断言以下已清理模块**禁止引入或引用任何 `Egret_*`**（包括值导入与 `import type`）：
    - `src/networks/**`
    - `src/notifications/**`
    - `src/localData/**`
    - `src/timer/**`
    - `src/sounds/**`
    - `src/gameConfigs/**`
    - `src/Logger.ts`
    - `src/auxiliaryTypes/CachedDataAccessor.ts`
    - `src/common/model/CommonModel.ts`
    - `src/replayWar/model/RwWarBase.ts`
    - `src/warEvents/actions/utils/SetViewpointExpr.ts`
    - 全库所有 `*Gateway.ts` 与 `*Proxy.ts`
  - 静态断言 `src/networks/**` **禁止引入或引用 `FloatText`、`Ui_*`、`GamePanels_*`**。

#### 3.8 第 2 批验收标准
- `npm run check`（`tsc --noEmit`）零报错；
- `npm run build` 成功；
- `npm test` 全量通过（包含更新后的 `tests/notifications-dispatcher.test.mjs`、新增的 `tests/infra-egret-boundary.test.mjs` 及所有现有单测）。

---

## 4. 新会话开箱即用提示语（Prompt 模板）

### Prompt 1：启动第 1 批（基础运行时、WebSocket 与非纹理加载）

```text
请阅读 AGENTS.md 与 docs/architecture/phase-a-infra-egret-decoupling.md，严格按照文档执行【阶段 A - 第 1 批】（3.1 ~ 3.4 节）。

约束要求：
1. 本次只做第 1 批（约 15 个基础层文件），不要改动第 2 批的事件总线裸 payload 改造，也不要改动 CommonProto.proto、TinyWarsExternals、后端 TinyWarsGameServerCs 或阶段 B 内容。
2. 所有 src/ 模块导出与导入必须符合 src/internal.ts 规范（注意依赖顺序），注意兼容 tests/helpers/load-modules.mjs 的 Node VM 测试沙箱。
3. 请先快速核对文档中提到的实际文件行号与路径（特别是 ResManager 虚拟路径格式与 Assets glob 的匹配关系），确认无误后再编辑。
4. 完成后运行 npm run check、npm run build 和 npm test 全部通过，并汇报修改文件清单、验证结果以及需要我人工在浏览器里冒烟确认的要点。
```

### Prompt 2：启动第 2 批（事件总线裸 payload 改造 + 防回归守卫）

```text
第 1 批已验收通过。请阅读 AGENTS.md 与 docs/architecture/phase-a-infra-egret-decoupling.md，严格按照文档执行【阶段 A - 第 2 批】（3.5 ~ 3.8 节）。

约束要求：
1. 彻底移除 Notifications_Dispatcher、Notifications_Types 与 Networks_Manager 对 Egret_Egret.EventDispatcher / Egret_Egret.Event 的依赖，将全库通知与网络监听回调统一迁移为裸 payload 签名，同时保留 UiEventAgent 相关的 UI/指针/输入 Egret 事件不动。
2. 同步更新 tests/helpers/collect-event-listeners.mjs 与 tests/notifications-dispatcher.test.mjs 的 AST 类型校验，并新增防 Egret 回流守卫测试（如 tests/infra-egret-boundary.test.mjs）。
3. 清理不再使用的 type Egret_Egret 导入，但注意不要误删仍然使用 Egret_Egret 的视图或 UI 代码中的导入。
4. 完成后运行 npm run check、npm run build 和全量 npm test，确保零错误、无挂起通过后汇报结果。
```
