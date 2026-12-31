# Phase 0E-4g：React-First 快照稳定性、默认 `"viewport"` 适配、地图预览防穿透、`WarHudStore` 常驻文本、状态卫生与视口预备设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4g**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` / **零** `CommonProto.proto` / **零** `langTextGenerator` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** 三份 Barrel 改动 / **零** Legacy 业务面板改动 / **零** `package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、`GamePanels_Manager.ts`、根 `README.md` 改动）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-31 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（`TinyWarsClientInVite` `refactor_for_ui_2`：`d9f40b15` + `8e242dd4` + `ff843db5` + `83f26820` + `e9725648` + 本次 Phase 4 验收回写；`TinyWarsGameServerCs` `refactor_for_ui`：`50328c55` 零改动；`TinyWarsExternals` `refactor_for_ui`：`4ec80997e` 零改动；详见 §9）。
>
> **前置基线**：`0A`～`0E-4f`、`0D-1`～`0D-6d` 已全部完成（三仓工作区均干净）：
> - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`4a24b8ef`
> - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`
> - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`
>
> **后续关联路线**：完成本单 Phase 1–4 并通过全部门禁与真机 E2E 验收后，即可直接执行 `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react` 启动 React-First 最小壳与首批垂直切片迁移；双仓零 Proto 的 `Phase 0D-6e`（`DisabledReactSlices`/`MinClientVersion` 运行期热重载、`/api/bootstrap` 维护态公告、长连接 Session 滑动续期、`lastLoginIp VARCHAR(45)`、`/api/client-error` `reactSlice` 与 `ComponentStack` 告警、错位/缺失错误码与校验 Bug 修复、剩余高频限流放宽、ATW/房间 Push Bug 修复）可并行或紧邻首批 React 切片上线灰度前完成。`Helpers_Clipboard` 延续 [phase0e4f §1.2](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e4f-mobile-viewport-soft-keyboard-and-legacy-input-hygiene.md#L22) 取舍，延后至首个需要剪贴板的 React 垂直切片按需抽离。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（7 项）

基于 `TinyWarsClientInVite`（`4a24b8ef`）当前源码实测，在执行 `npm install react` 前仍存在以下 7 项确定性前端缺口（涵盖渲染死循环、架构错配、输入穿透、状态缺失、登出/红点/跨 Tab 卫生、精灵裁切几何与视口/Preflight 保护）：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **`useSyncExternalStore` 无限重渲染地雷（2 处快照引用不稳定）** | [BoardCameraBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L126-L137), [L264-L270](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L264-L270)：`_lastPublishedSnapshot == null`（`BoardHost.install()` 之前或 `resetForTest()` 之后）或状态漂移尚未 `notifyCameraChanged()` 时，`getCameraSnapshot()` 每次分配全新 `Object.freeze(...)`；[UserSettingsController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/UserSettingsController.ts#L314-L340)：`getEffectiveSettings()` 在 `pendingPatch` 非空时每次分配新对象 | React 接入 `useSyncExternalStore` 时 `Object.is(getSnapshot(), getSnapshot()) === false`，直接抛 *"The result of getSnapshot should be cached to avoid an infinite loop"* 崩溃。 |
| 2 | **React-First 启动路径默认 `ScreenAdapterMode` 错配为 `"legacyScaled"`** | [StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L30) 默认 `_screenAdapterMode = "legacyScaled"`；[EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts#L429-L529) 的 `ensureBoardReady()` 无参调用 `boot()`，且 Core 层无预设默认模式入口 | React-First 壳在不加载 Legacy 的路径下首次进入战局或打开全屏地图预览时会误以 `"legacyScaled"` 启动；若改成在 React 入口动态 `import("./internalBoard.ts")` 手动设模式，则会破坏 516KB `board` chunk 懒加载。 |
| 3 | **`MapPreviewHost` 覆盖活跃战局时存在右键、键盘快捷键与触控板捏合穿透** | [PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L211-L249) 的 `wheel` 监听未设为 `{ passive: false }` 且未拦截 `e.ctrlKey` 触控板捏合；[L307-L310](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L307-L310) 在 Egret 显示列表命中测试**之前**即派发 `MouseRightButtonClicked`，绕过 `MapPreviewBackdrop` 的 `stopPropagation()`；[MapPreviewHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L448-L460) 打开时未持有 `Keyboard_KbManager.pushBlocker()` | 在战局内打开全屏地图预览时，右键会取消底层战局 `ActionPlanner`，战局快捷键（`WASD`/`J`/`K`/`Q`/`E`/`Space` 等）保持活跃，macOS/笔记本触控板捏合会误触发浏览器整页缩放。 |
| 4 | **`WarHudStore` 缺少战争事件常驻文本 `persistentTextLines`** | [WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L491-L505), [L581-L598](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L581-L598) 仍保留本地 `extractPersistentTextLines(war)` 并注明 `// Local until M5 moves this helper into WarHudStore as the single source of truth.`；[WarHudStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts#L1-L160) 无对应字段 | `Stages_BoardHost.setLegacyPersistentTextVisible(false)` 虽可隐藏 Egret 常驻文本，但 React 战局 HUD 尚无单一数据源渲染战争事件常驻文本。 |
| 5 | **聊天未读屏蔽用户与 `WarAndSelf` 漏判、登出残留、跨 Tab `IsAutoTourneyNotified` 缺失** | [Chat/Store.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Store.ts#L177-L214), [L646-L700](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Store.ts#L646-L700) 未排除屏蔽用户（[ChatPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L637-L685), [L1113](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L1113) 在视图层屏蔽）且 `MainCategoryId.War` 漏查 `WarAndSelf`；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1254-L1262) `_resetToLogin()` 未清理 `SessionDraftStore`（`pinned: true` 草稿会跨账号残留）、`Chat_Provider._timestampForNextSetAllMessages` 与 `AuthController._lastPasswordResetCodeRequestTimestamp`；[CrossTabSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/CrossTabSync.ts#L523-L735) 未同步 [Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L369-L374) 的 `IsAutoTourneyNotified` | 被屏蔽用户发私聊或群聊刷屏会在大厅红点上留下消不掉的假未读；登出换号可能串用草稿或冷却时间；一个标签页消掉自动锦标赛报名红点后另一个标签页不同步。 |
| 6 | **全仓 70.0% 精灵帧为 TexturePacker 裁切帧，缺乏统一 CSS 几何纯计算 Helper** | 全仓 116 份图集中有 **52,379 / 74,882 帧（70.0%）** 含非零 `offX`/`offY` 或 `w < sourceW`/`h < sourceH`；[SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts#L6-L22) 已解析完整 `x, y, w, h, offX, offY, sourceW, sourceH, sheetW, sheetH`，但尚无标准裁切帧 CSS 布局计算函数 | React `<SpriteIcon>` 若直接用朴素 `background-position` 会出现裁切错位与缩放偏移。 |
| 7 | **`index.html` 缺少 `env(safe-area-inset-*)` 变量、统一字体栈与 PC Legacy `UiTextInput` Preflight 保护** | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L7-L8) 已含 `viewport-fit=cover`，但 `:root`（[L19-L29](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L19-L29)）无 `--tw-safe-*` 与 `--tw-font-sans`；[UiTextInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L935-L940) 在 PC 端将不带 `.tw-mobile-input-field` 的裸 `<input>`/`<textarea>` 直接挂载为 `#TextInputContainer` 的直系子节点，未纳入 `index.html` Preflight 豁免 | 刘海屏设备缺乏统一安全区 CSS 变量基线；混跑期一旦静态引入 Tailwind Preflight，PC 旧输入框的 padding/border/font/box-sizing 会被重置走样。 |

### 1.2 已锁定决策表（2026-12-31，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：React-First 默认 `"viewport"` 适配模式** | **方案 A** | 在 Core [BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts) 新增 `setPreferredScreenAdapterMode("legacyScaled" \| "viewport")` / `getPreferredScreenAdapterMode()`（默认 `"legacyScaled"`）；[EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts) 在 `boot()` 内解析有效启动模式（`options?.screenAdapterMode ?? _pendingBootScreenAdapterMode ?? UiBridges_BoardViewFactory.getPreferredScreenAdapterMode()`），同时覆盖 board-first 与 legacy-modal-first 两种启动顺序，完美保留 `board` chunk 懒加载与既有 Legacy 零回归。 |
| **决策 2：`MapPreviewHost` 覆盖战局输入防穿透** | **方案 A** | `MapPreviewHost` 打开时自动持有 `Keyboard_KbManager.pushBlocker()`（不阻塞 `Helpers_InputGate` 指针、不阻挡 DOM `handleDomEscape`）；`WarInputController._onNotifyMouseRightButtonClicked()` 在 `MapPreviewBridge.isOpen()` 为真时直接返回；`PointerInput` 的 `wheel` 监听改 `{ passive: false }`，未阻塞且 `e.ctrlKey && e.cancelable` 时 `preventDefault()` 阻止触控板捏合触发整页缩放。 |
| **决策 3：`WarHudStore.persistentTextLines` 数据源与刷新机制** | **方案 A** | 将 `extractPersistentTextLines(war)` 提升至 [BwHudHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/BwHudHelpers.ts)；新增通知 `BwPersistentTextChanged: { war: BaseWar_Model_War.War }` 并在 `War.ts` / `RwWarBase.ts` / `SystemCallWarEvent.ts` 全部 3 处 Core 变动点派发；`WarHudStore` 顶层新增 `persistentTextLines: readonly string[]`（值相等复用引用）并监听 `BwPersistentTextChanged` + `LanguageChanged`；`WarView.ts` 改为复用 Core helper。 |
| **决策 4：`Chat_Store` 屏蔽过滤、登出清理与 `CrossTabSync` 补缺** | **方案 A** | `Chat_Store` 保持零反向依赖，新增 `selectHasAnyUnread(snapshot, blockingUserIdSet?)`，并为 `selectHasUnreadForTarget` / `selectHasUnreadForMainCategory` 增可选 `blockingUserIdSet?`（排除 `Private` 屏蔽对象与群聊屏蔽发言者，并补 `WarAndSelf`；空集走 O(1) 快路径）；`LobbyBadgeStore` 与 `Chat_Provider` 传入屏蔽集；`AppCore._resetToLogin()` 清理 `SessionDraftStore.clearAll()`（含 `pinned`）、`Chat_Provider.resetRefreshCooldown()` 与 `AuthController.handleUserLogout()`；`CrossTabSync` 保持 `v=1` 兼容同步 `IsAutoTourneyNotified`。 |
| **决策 5：Sprite 裁切几何 Helper 落位、`index.html` 预备与交付边界** | **方案 A（仅落盘文档）** | `computeSpriteFrameCssLayout()` 直接作为纯函数落位 [SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts)（零新文件、零 Barrel 改动、保持 `SyntheticModule` 零新增依赖）；`index.html` 补 `--tw-safe-*`、`--tw-font-sans` 与 `#TextInputContainer > input, #TextInputContainer > textarea` Preflight 保护；本轮仅落盘本施工文档，不修改任何业务源码或测试文件。 |

### 1.3 明确非目标与红线

- **不包含 `Helpers_Clipboard`**：延续 `0E-4f` 决策，7 个 Legacy 面板的 `navigator.clipboard` 收口延后至首个需要剪贴板的 React 切片按需抽离。
- **不拆分文档 / 不做 `MapPreviewHost` 嵌入式 `viewportRect` 重构**：维持 `0E-2b` / `0E-4d` ADR（卡片/列表静态缩略图走 `MapThumbnailRenderer`，交互预览走全屏 `MapPreviewHost` + `#tw-modal-root`）。
- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、`CommonProto.dll`、`src/proto/schema/`、`langTextGenerator`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、`src/gamePanels/Manager.ts`、根 `README.md` 改动。
- **零**三份 Barrel 改动（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序完全不变）。
- **零** Legacy 业务面板改动（`ChatPanel.ts`、`UserSetEmailPanel.ts`、`UserPanel.ts`、`CommonShowMapPanel.ts` 等均不动；`WarView.ts` 属 Board 层，非 Legacy 面板）。
- **严格保持**：
  - `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**；
  - `KnownPanelOpenDataMap` = **`134` 项**；
  - 客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**；
  - `CommonBlockPanel` AST 白名单 = **`8` 文件**；
  - `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` AST 引用；
  - `scene-navigation-boundary.test.mjs` 的 `DIRECT_SCENE_PANEL_ALLOWLIST`（4 文件）与 **`40`** 个活跃 `Scene` 面板断言不变；
  - `utils/publisher/index.js` 依赖的 3 处 `index.html` 替换标记与 `tests/internal-modules.test.mjs` 全部既有 `dist/index.html` 标记保持不变。
- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm 包，不新增 `src/react/**`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 核验、目标架构图与关键时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Core | 16 | [src/uiBridges/BoardCameraBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L126-L137), [L242-L270](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L242-L270), [L658-L666](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L658-L666) | `_EMPTY_SNAPSHOT` 单例 + `_lastReadSnapshot` 读缓存，保证 `getCameraSnapshot()` 全状态引用稳定 |
| | | [src/appSessions/UserSettingsController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/UserSettingsController.ts#L314-L340) | 按 `(authSettings, pendingPatch)` 引用记忆化 `getEffectiveSettings()`，在登出/断线/`resetForTest()` 清除缓存 |
| | | [src/uiBridges/BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L150-L185), [L360-L374](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L360-L374) | 新增 `PreferredScreenAdapterMode`、`setPreferredScreenAdapterMode`、`getPreferredScreenAdapterMode`（默认 `"legacyScaled"`） |
| | | [src/appSessions/WarInputController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts#L35-L85), [L143-L157](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts#L143-L157) | Adapter 增 `isMapPreviewOpen`；`_onNotifyMouseRightButtonClicked()` 在地图预览打开时早退 |
| | | [src/baseWar/model/BwHudHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/BwHudHelpers.ts#L1-L20) | 提升并导出 `extractPersistentTextLines(war)`（零依赖 `WarView`） |
| | | [src/notifications/Mapping.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/notifications/Mapping.ts#L420) | 新增 `BwPersistentTextChanged: { war: BaseWar_Model_War.War };` |
| | | [src/baseWar/model/War.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L212) | `fastInit()` 紧随 `warView?.updatePersistentText()` 派发 `BwPersistentTextChanged` |
| | | [src/replayWar/model/RwWarBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWarBase.ts#L446), [L472](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWarBase.ts#L472) | `loadPreviousAction()` 与 `loadNextAction()` 紧随 `updatePersistentText()` 派发 `BwPersistentTextChanged` |
| | | [src/warOperations/executors/utils/SystemCallWarEvent.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/warOperations/executors/utils/SystemCallWarEvent.ts#L1-L82) | 导入 `Notifications_Dispatcher`；在 `executeAsOuterWar()`（L28）与 `executeAsUnifiedWar()`（L80）派发 `BwPersistentTextChanged` |
| | | [src/appSessions/WarHudStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts#L145-L200), [L800-L870](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts#L800-L870), [L1065-L1145](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts#L1065-L1145) | 顶层新增 `persistentTextLines: readonly string[]`（值相等复用引用），监听 `BwPersistentTextChanged` 与 `LanguageChanged` |
| | | [src/chat/Store.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Store.ts#L646-L700) | 新增 `selectHasAnyUnread(snapshot, blockingUserIdSet?)`；扩展 `selectHasUnreadForTarget` / `selectHasUnreadForMainCategory` 支持可选 `blockingUserIdSet?`（空集 O(1) 快路径）；补 `WarAndSelf` |
| | | [src/chat/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Provider.ts#L140-L148), [L200-L212](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Provider.ts#L200-L212) | 3 个未读查询函数透传屏蔽集；新增导出 `resetRefreshCooldown()` |
| | | [src/lobby/model/LobbyBadgeStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/model/LobbyBadgeStore.ts#L258-L270) | `_buildSnapshot()` 改用 `Chat_Store.selectHasAnyUnread(chatSnap, blockingSet)` |
| | | [src/appSessions/SessionDraftStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/SessionDraftStore.ts#L106-L114) | 新增导出 `clearAll()`（清空全部草稿含 `pinned: true`，保留 `_nextSeq` 与订阅者） |
| | | [src/appSessions/AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L101), [L229-L242](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L229-L242) | 新增导出 `handleUserLogout()`（清零 `_lastPasswordResetCodeRequestTimestamp = 0` 并同步快照） |
| | | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L30-L35), [L1254-L1262](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1254-L1262) | 导入 `Chat_Provider`；`_resetToLogin()` 补调 `SessionDraftStore.clearAll()`、`Chat_Provider.resetRefreshCooldown()`、`AuthController.handleUserLogout()` |
| 修改 Core（续，存储/同步/视觉） | 3 | [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L54), [L67](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L67) | 导出 `AUTO_TOURNEY_NOTIFICATION_SYNC_KEY_PREFIX = KEY_AUTO_TOURNEY_NOTIFICATION` |
| | | [src/appSessions/CrossTabSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/CrossTabSync.ts#L1-L25), [L167](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/CrossTabSync.ts#L167), [L523-L735](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/CrossTabSync.ts#L523-L735) | 保持 `v=1` 兼容，新增 `"autoTourneyNotifiedChanged"` 消息与微任务合并，派发 `AutoTourneyRegistrationNotifiedChanged` |
| | | [src/visualAssets/SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts#L6-L23), [L660-L671](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts#L660-L671) | 导出 `SpriteFrameCssLayoutOptions`、`SpriteFrameCssLayout`、`computeSpriteFrameCssLayout()` 纯函数 |
| 修改 Board | 4 | [src/stages/EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts#L1-L15), [L429-L488](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts#L429-L488) | `boot()` 解析有效启动模式（优先显式参数 → `_pendingBootScreenAdapterMode` → `UiBridges_BoardViewFactory.getPreferredScreenAdapterMode()`） |
| | | [src/stages/MapPreviewHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L1-L36), [L230-L248](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L230-L248), [L355-L373](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L355-L373), [L448-L460](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L448-L460) | Adapter 增 `pushKeyboardBlocker`（默认 `Keyboard_KbManager.pushBlocker()`）；`_openAsync()` 持有、`_resetToClosed()` / `resetForTest()` 对称释放 |
| | | [src/helpers/PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L211-L249) | `wheel` 监听改 `{ passive: false }`；未阻塞且 `e.ctrlKey && e.cancelable` 时 `e.preventDefault()` |
| | | [src/baseWar/view/WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L1-L30), [L491-L505](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L491-L505), [L581-L598](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L581-L598) | 删除本地 `extractPersistentTextLines`，改调 `BaseWar_Model_BwHudHelpers.extractPersistentTextLines(war)` |
| 修改入口 HTML | 1 | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L19-L29), [L131-L148](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L131-L148) | `:root` 增 `--tw-safe-{top,right,bottom,left}` 与 `--tw-font-sans`；新增 `#TextInputContainer > input, #TextInputContainer > textarea` Preflight 保护 |
| 扩展测试 | 14 | 见 §8.2 精确测试矩阵（含 `board-camera-bridge`、`user-settings-controller`、`egret-host`、`stage-screen-adapter`、`map-preview-host`、`war-input-controller`、`pointer-input`、`war-hud-store`、`chat-store`、`lobby-badge-store`、`app-core-bootstrap`、`cross-tab-sync`、`visual-assets-sprite-manifest`、`internal-modules`） | 按需补齐合成 mock、边界用例与 `dist/index.html` 标记断言 |

> [!NOTE]
> 上述 Core 文件合计 **19 个**、Board 文件 **4 个**、HTML **1 个**，全部单文件改动极小且职责高度正交；三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）、`src/users/Model.ts`、`src/uiBridges/LegacyUiShell.ts`、`src/gamePanels/Manager.ts`、全部 Legacy 业务面板、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts` 均**零改动**。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下导出行号均已在基线 `4a24b8ef` 仓内实测确认：

- [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts)：
  - L7：`export * as Logger from "./Logger.ts";`
  - L12：`export * as UiBridges_BoardCameraBridge from "./uiBridges/BoardCameraBridge.ts";`
  - L13：`export * as UiBridges_BoardViewFactory from "./uiBridges/BoardViewFactory.ts";`
  - L15：`export * as UiBridges_MapPreviewBridge from "./uiBridges/MapPreviewBridge.ts";`
  - L23：`export * as AppSessions_SessionDraftStore from "./appSessions/SessionDraftStore.ts";`
  - L27：`export * as AppSessions_AuthUserStore from "./appSessions/AuthUserStore.ts";`
  - L183：`export * as Chat_Store from "./chat/Store.ts";`
  - L184：`export * as Chat_Provider from "./chat/Provider.ts";`
  - L252：`export * as Lang_Constants from "./lang/Constants.ts";`
  - L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
  - L380：`export * as VisualAssets_SpriteManifest from "./visualAssets/SpriteManifest.ts";`
  - L389：`export * as Keyboard_KbManager from "./keyboard/KbManager.ts";`
  - L397：`export * as Lang_Utils from "./lang/Utils.ts";`
  - L403：`export * as LocalData_Storage from "./localData/Storage.ts";`
  - L455：`export * as Notifications_Dispatcher from "./notifications/Dispatcher.ts";`
  - L456：`export * as Lobby_BadgeStore from "./lobby/model/LobbyBadgeStore.ts";`
  - L457：`export * as Notifications_Mapping from "./notifications/Mapping.ts";`
  - L495：`export * as AppSessions_WarInputController from "./appSessions/WarInputController.ts";`
  - L574：`export * as Users_Model from "./users/Model.ts";`
  - L578：`export * as AppSessions_AuthController from "./appSessions/AuthController.ts";`
  - L579：`export * as AppSessions_CrossTabSync from "./appSessions/CrossTabSync.ts";`
  - L709：`export * as WarOperations_Executors_Utils_SystemCallWarEvent from "./warOperations/executors/utils/SystemCallWarEvent.ts";`
  - L785：`export * as Lobby_BadgeController from "./lobby/model/LobbyBadgeController.ts";`
  - L789：`export * as BaseWar_Model_BwHudHelpers from "./baseWar/model/BwHudHelpers.ts";`
  - L790：`export * as AppSessions_WarHudStore from "./appSessions/WarHudStore.ts";`
  - L795：`export * as AppSessions_UserSettingsController from "./appSessions/UserSettingsController.ts";`
- [src/internalBoard.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalBoard.ts)（首行 `export * from "./internal.ts";`）：
  - L16：`export * as Stages_EgretHost from "./stages/EgretHost.ts";`
  - L21：`export * as BaseWar_View_WarView from "./baseWar/view/WarView.ts";`
  - L24：`export * as Helpers_PointerInput from "./helpers/PointerInput.ts";`
  - L29：`export * as Stages_BoardHost from "./stages/BoardHost.ts";`
  - L40：`export * as Stages_MapPreviewHost from "./stages/MapPreviewHost.ts";`
  - L75：`export * as Stages_BoardRuntime from "./stages/BoardRuntime.ts";`

**零 TDZ 与边界守卫证明**：
- `UiBridges_BoardViewFactory`（L13）与 `UiBridges_BoardCameraBridge`（L12）：**零新增模块导入**。
- `VisualAssets_SpriteManifest`（L380）：**零新增模块导入**，继续兼容 `SyntheticModule(['Helpers_AssetLoader', 'Logger'])` 单测。
- `Chat_Store`（L183）：**零新增模块导入**，绝不反向依赖 `AuthUserStore` / `Users_Model`。
- `AppSessions_WarInputController`（L495）：晚于 `UiBridges_MapPreviewBridge`（L15），零 TDZ。
- `WarOperations_Executors_Utils_SystemCallWarEvent`（L709）：晚于 `Notifications_Dispatcher`（L455），零 TDZ。
- `BaseWar_Model_BwHudHelpers`（L789）：晚于 `Lang_Constants`（L252）与 `Lang_Utils`（L397），零 TDZ。
- `AppSessions_CrossTabSync`（L579）：晚于 `Notifications_Dispatcher`（L455），零 TDZ。
- `AppSessions_AppCore`（L376）：新增导入 `Chat_Provider`（L184 < L376），且 `AppSessions_AuthController`（L578）仅在函数体内运行时调用，零 TDZ。
- `Stages_EgretHost`、`Stages_MapPreviewHost`、`BaseWar_View_WarView` 位于 `internalBoard.ts`，合法读取已由 `internal.ts` 导出的 `UiBridges_BoardViewFactory`（L13）、`Keyboard_KbManager`（L389）、`BaseWar_Model_BwHudHelpers`（L789），零循环与零 AST 边界冲突。

### 2.3 目标架构拓扑图与关键时序图

```mermaid
flowchart TD
    subgraph ReactFirst["未来 React-First 壳 (src/react/**)"]
        Entry["启动入口 (零 board chunk 依赖)"]
        Hud["React War HUD / 聊天红点 / SpriteIcon"]
    end

    subgraph Core["Core 层 (internal.ts, 零 Barrel 改动)"]
        BVF["UiBridges_BoardViewFactory\n(preferredScreenAdapterMode)"]
        BCB["UiBridges_BoardCameraBridge\n(_EMPTY_SNAPSHOT + _lastReadSnapshot)"]
        USC["UserSettingsController\n(getEffectiveSettings 记忆化)"]
        WIC["WarInputController\n(右键避让 MapPreviewBridge.isOpen)"]
        BHH["BwHudHelpers\n(extractPersistentTextLines)"]
        WHS["WarHudStore\n(persistentTextLines[])"]
        CS["Chat_Store\n(纯屏蔽过滤 Selector + WarAndSelf)"]
        LBS["LobbyBadgeStore"]
        CTS["CrossTabSync (v=1)\n(autoTourneyNotifiedChanged)"]
        AC["AppCore._resetToLogin()\n(clearAll 草稿 + 清冷却)"]
        SM["SpriteManifest\n(computeSpriteFrameCssLayout)"]
    end

    subgraph Board["Board 层 (internalBoard.ts)"]
        EH["Stages_EgretHost.boot()\n(读取 preferredScreenAdapterMode)"]
        MPH["Stages_MapPreviewHost\n(KbManager.pushBlocker)"]
        PI["Helpers_PointerInput\n(wheel passive:false + ctrlKey)"]
        WV["WarView\n(复用 BwHudHelpers)"]
    end

    subgraph HTML["入口样式 (index.html)"]
        CSS["--tw-safe-* / --tw-font-sans\n#TextInputContainer > input/textarea 保护"]
    end

    Entry -.->|"setPreferredScreenAdapterMode('viewport')"| BVF
    BVF --> EH
    MPH -->|"pushBlocker (不挡 InputGate/Esc)"| WIC
    BHH --> WHS
    BHH --> WV
    CS --> LBS
    AC --> CS
    CTS -->|"AutoTourneyRegistrationNotifiedChanged"| LBS
    BCB -.-> Hud
    USC -.-> Hud
    WHS -.-> Hud
    SM -.-> Hud
    CSS -.-> Hud
```

```mermaid
sequenceDiagram
    participant React as "未来 React-First 启动"
    participant BVF as "BoardViewFactory"
    participant LUS as "LegacyUiShell (hybrid)"
    participant EH as "EgretHost.boot()"
    participant MPH as "MapPreviewHost"
    participant WIC as "WarInputController"

    React->>BVF: "setPreferredScreenAdapterMode('viewport') (零 board 下载)"
    alt "路径 A：先打开战局或地图预览"
        React->>EH: "ensureBoardReady() -> boot()"
        EH->>BVF: "getPreferredScreenAdapterMode() -> 'viewport'"
        EH-->>EH: "initStageManager(stage, { screenAdapterMode: 'viewport' })"
    else "路径 B：先打开未迁移 Legacy 弹窗"
        React->>LUS: "ensureLegacyEmbeddedReady() -> ensureLegacyUiReady() -> boot()"
        EH->>BVF: "getPreferredScreenAdapterMode() -> 'viewport'"
        EH-->>LUS: "以 'viewport' 启动"
        LUS->>LUS: "保存 'viewport' -> 临时切 'legacyScaled' -> 关窗恢复 'viewport'"
    end
    Note over MPH,WIC: "活跃战局上打开全屏地图预览"
    MPH->>MPH: "持有 KbManager.pushBlocker() (不阻 InputGate 指针)"
    MPH-->>WIC: "用户右键 -> WarInputController 查 MapPreviewBridge.isOpen() == true -> 早退"
    MPH-->>MPH: "用户按 Esc -> handleDomEscape() 正常关闭并释放 blocker"
```

```mermaid
sequenceDiagram
    participant WarEvt as "War / RwWarBase / SystemCallWarEvent"
    participant Bus as "Notifications_Dispatcher"
    participant WHS as "WarHudStore"
    participant WV as "WarView"
    participant TabA as "Tab A"
    participant CTS as "CrossTabSync (v=1)"
    participant TabB as "Tab B (LobbyBadgeStore)"

    WarEvt->>WV: "warView?.updatePersistentText()"
    WV->>WV: "调用 BwHudHelpers.extractPersistentTextLines(war)"
    WarEvt->>Bus: "dispatch('BwPersistentTextChanged', { war })"
    Bus->>WHS: "按 _isForeignWarEvent 过滤 -> 重算并值相等复用数组引用"
    TabA->>CTS: "setIsAutoTourneyNotified(id, true)"
    CTS->>CTS: "微任务合并 -> postEnvelope({ kind: 'autoTourneyNotifiedChanged' })"
    CTS-->>TabB: "派发 AutoTourneyRegistrationNotifiedChanged -> recomputeDerived()"
```

---

## 3. 改造项 1：快照引用稳定性（`BoardCameraBridge` & `UserSettingsController`）

### 3.1 [src/uiBridges/BoardCameraBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts)

1. 将 `_buildEmptySnapshot()`（[L126-L137](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L126-L137)）替换为模块级冻结单例 `_EMPTY_SNAPSHOT: BoardCameraSnapshot`：
   ```ts
   const _EMPTY_SNAPSHOT: BoardCameraSnapshot = Object.freeze({
       isReady       : false,
       stageWidth    : 0,
       stageHeight   : 0,
       contentScale  : 1,
       contentX      : 0,
       contentY      : 0,
       transformId   : Geometries_Constants.BoardViewTransformId.Identity,
       safeAreaStage : _ZERO_PADDING,
   });
   ```
   `_computeSnapshot()` 在 `adapter == null || !adapter.isReady()` 时直接返回 `_EMPTY_SNAPSHOT`。
2. 新增模块读缓存变量：
   ```ts
   let _lastReadSnapshot: BoardCameraSnapshot = _EMPTY_SNAPSHOT;
   ```
3. 更新 `notifyCameraChanged()`（[L242-L262](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L242-L262)）：
   - `previousSnapshot = _lastPublishedSnapshot ?? _EMPTY_SNAPSHOT;`
   - 在发布 `_lastPublishedSnapshot = nextSnapshot;` 时同步 `_lastReadSnapshot = nextSnapshot;`。
4. 更新 `getCameraSnapshot()`（[L264-L270](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L264-L270)）：
   ```ts
   export function getCameraSnapshot(): BoardCameraSnapshot {
       const current = _computeSnapshot();
       if (_isSnapshotEqual(_lastReadSnapshot, current)) {
           return _lastReadSnapshot;
       }
       _lastReadSnapshot = current;
       return current;
   }
   ```
   - **语义保证**：无论在 `BoardHost.install()` 之前、`resetForTest()` 之后，还是两次 `notifyCameraChanged()` 之间，连续调用 `getCameraSnapshot()` 且底层状态未变化时**始终**返回 `Object.is` 相等的同一冻结对象；若外部直接改写适配器状态使快照发生变化，亦会更新并返回新冻结对象（并同步缓存）。
5. `resetForTest()`（[L658-L666](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts#L658-L666)）：补复位 `_lastReadSnapshot = _EMPTY_SNAPSHOT;`。

### 3.2 [src/appSessions/UserSettingsController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/UserSettingsController.ts)

1. 新增模块级记忆化缓存（按输入引用键控）：
   ```ts
   let _cachedEffectiveAuthSettings : AppSessions_AuthUserStore.AuthUserSettingsSlice | null = null;
   let _cachedEffectivePendingPatch : Readonly<UserSettingsScalarPatch> | null = null;
   let _cachedEffectiveSettings     : AppSessions_AuthUserStore.AuthUserSettingsSlice | null = null;

   function _clearEffectiveSettingsCache(): void {
       _cachedEffectiveAuthSettings = null;
       _cachedEffectivePendingPatch = null;
       _cachedEffectiveSettings     = null;
   }
   ```
2. 更新 `getEffectiveSettings()`（[L314-L340](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/UserSettingsController.ts#L314-L340)）：
   - 读取 `authSettings` 与 `pending = _store.getSnapshot().pendingPatch`；
   - 若 `(pending === _EMPTY_PATCH) || (!_hasKeys(pending))`，直接返回 `authSettings`（并清理缓存或跳过缓存）；
   - 若 `(authSettings === _cachedEffectiveAuthSettings) && (pending === _cachedEffectivePendingPatch) && (_cachedEffectiveSettings != null)`，直接返回 `_cachedEffectiveSettings`；
   - 否则构造新的 `Object.freeze({ ... })`，写入三个缓存变量后返回。
3. 在 `handleNetworkDisconnected()`、`handleUserLogout()`、`resetForTest()` 中调用 `_clearEffectiveSettingsCache()`。

---

## 4. 改造项 2：React-First 默认 `"viewport"` 适配模式（决策 1A）

### 4.1 [src/uiBridges/BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts)

1. **零新增模块导入**，新增导出类型与模块状态：
   ```ts
   export type PreferredScreenAdapterMode = "legacyScaled" | "viewport";

   let _preferredScreenAdapterMode: PreferredScreenAdapterMode = "legacyScaled";
   ```
2. 新增导出函数：
   ```ts
   export function setPreferredScreenAdapterMode(mode: PreferredScreenAdapterMode): void {
       _preferredScreenAdapterMode = mode;
   }

   export function getPreferredScreenAdapterMode(): PreferredScreenAdapterMode {
       return _preferredScreenAdapterMode;
   }
   ```
3. 在 `resetForTest()`（[L362-L374](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L362-L374)）复位 `_preferredScreenAdapterMode = "legacyScaled";`。

### 4.2 [src/stages/EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts)

1. 顶部 `../internalBoard.ts` 导入追加 `UiBridges_BoardViewFactory`（`internal.ts` L13，早于 `internalBoard.ts` L16，零 TDZ）。
2. 在 `boot(options?: EgretHostBootOptions)`（[L429-L488](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts#L429-L488)）中：
   - 仅当 `options?.screenAdapterMode != null` 时覆盖 `_pendingBootScreenAdapterMode`（避免无参 `boot()` 冲掉先前通过 `setScreenAdapterMode()` 预设的值）；
   - 构建 `initOptions` 时解析有效启动模式：
     ```ts
     const resolvedScreenAdapterMode = _pendingBootScreenAdapterMode
         ?? UiBridges_BoardViewFactory?.getPreferredScreenAdapterMode?.()
         ?? "legacyScaled";
     const initOptions: EgretHostBootOptions = {
         screenAdapterMode : resolvedScreenAdapterMode,
     };
     ```
     > **兼容性提示**：既有 `tests/egret-host.test.mjs` 若断言无参 `boot()` 时传给 `adapter.initStageManager` 的 `initOptions` 为 `undefined`（当且仅当 `_pendingBootScreenAdapterMode == null` 且 `preferredMode === "legacyScaled"`），则可写成：
     > ```ts
     > const preferredMode = UiBridges_BoardViewFactory?.getPreferredScreenAdapterMode?.() ?? "legacyScaled";
     > const resolvedScreenAdapterMode = _pendingBootScreenAdapterMode
     >     ?? (preferredMode !== "legacyScaled" ? preferredMode : undefined);
     > const initOptions = (resolvedScreenAdapterMode != null)
     >     ? { screenAdapterMode : resolvedScreenAdapterMode }
     >     : undefined;
     > ```
     > 这样在默认 `"legacyScaled"` 下与原行为 **100% 字节级一致**，仅在预设 `"viewport"`（或显式传参）时传入 `{ screenAdapterMode : "viewport" }`！
3. **双启动顺序验证说明**：
   - **Board-First**（React 先打开战局/预览 → `ensureBoardReady()` → `boot()`）：直接以 `"viewport"` 启动。
   - **Legacy-Modal-First**（React 先打开未迁移 Legacy 弹窗 → `LegacyUiShell.ensureLegacyEmbeddedReady()` → `ensureLegacyUiReady()` → `ensureBoardReady()` → `boot()`）：先以 `"viewport"` 启动；随后 [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L123-L144) `_syncHybridRuntimeState(activeLegacyPanelCount > 0)` 看到 `currentMode === "viewport"`，自动保存 `"viewport"`、切换 `"legacyScaled"`，并在弹窗关闭时对称还原 `"viewport"`。
4. **未来 React-First 启动契约**：在 `src/react/` 启动阶段直接调用 `UiBridges_BoardViewFactory.setPreferredScreenAdapterMode("viewport")`，**不**静态或提前动态导入 `internalBoard.ts`。

---

## 5. 改造项 3：`MapPreviewHost` 覆盖活跃战局防穿透（决策 2A）

### 5.1 [src/stages/MapPreviewHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts)

1. 顶部 `../internalBoard.ts` 导入追加 `Keyboard_KbManager`（`internal.ts` L389，零 TDZ）。
2. `MapPreviewHostRuntimeAdapter`（[L27-L36](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L27-L36)）新增：
   ```ts
   pushKeyboardBlocker : () => () => void;
   ```
   `_defaultRuntimeAdapter` 实现为 `pushKeyboardBlocker : () => Keyboard_KbManager.pushBlocker()`。
3. 模块状态（[L246](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L246) 旁）新增：
   ```ts
   let _releaseKeyboardBlocker : (() => void) | null = null;
   ```
4. 新增对称释放函数 `_releaseKeyboardBlockerIfHeld()`（与 `_releaseLeaseIfHeld()` 完全一致）：
   ```ts
   function _releaseKeyboardBlockerIfHeld(): void {
       const release = _releaseKeyboardBlocker;
       _releaseKeyboardBlocker = null;
       release?.();
   }
   ```
5. 在 `_openAsync()`（[L448-L453](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L448-L453)）紧随 `_releaseRenderLease` 申请：
   ```ts
   if (_releaseKeyboardBlocker == null) {
       _releaseKeyboardBlocker = _runtimeAdapter.pushKeyboardBlocker();
   }
   ```
   - **关键不变量**：仅阻塞 `Keyboard_KbManager`，**绝不**调用 `Helpers_InputGate.pushPointerBlocker()` 或 `pushModalBlocker()`（否则地图预览自身无法拖拽缩放）；且 DOM 级 `NavigationBackController.handleDomEscape()` 不受 `KbManager.pushBlocker()` 影响，按 `Escape` 仍可正常关闭预览。
6. 在 `_resetToClosed()`（[L355-L373](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L355-L373)）与 `_close()` 早退守卫（[L575](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts#L575) 加入 `(_releaseKeyboardBlocker == null)`）中对称释放；`resetForTest()` 通过 `_resetToClosed` 自动清理。

### 5.2 [src/appSessions/WarInputController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts)

1. 顶部 `../internal.ts` 导入追加 `UiBridges_MapPreviewBridge`（`internal.ts` L15 < L495，零 TDZ）。
2. `WarInputControllerRuntimeAdapter`（[L35-L60](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts#L35-L60)）新增：
   ```ts
   isMapPreviewOpen : () => boolean;
   ```
   `_defaultRuntimeAdapter` 实现为 `isMapPreviewOpen : () => UiBridges_MapPreviewBridge.isOpen()`。
3. `_onNotifyMouseRightButtonClicked()`（[L143-L157](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts#L143-L157)）开头增加早退守卫：
   ```ts
   if (_runtimeAdapter.isMapPreviewOpen()) {
       return;
   }
   ```

### 5.3 [src/helpers/PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts)

1. 在 `onCanvasWheel`（[L211-L216](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L211-L216)）内，`Helpers_InputGate.isPointerBlocked()` 放行之后立即阻止触控板双指捏合触发浏览器整页缩放：
   ```ts
   if (e.ctrlKey && e.cancelable) {
       e.preventDefault();
   }
   ```
2. 将 [L247-L250](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L247-L250) 监听注册改为非被动监听（移除时保持 `false` 匹配 capture 标志）：
   ```ts
   canvas.addEventListener("wheel", onCanvasWheel, { passive : false });
   _cleanupCallbacks.push(() => {
       canvas.removeEventListener("wheel", onCanvasWheel, false);
   });
   ```

---

## 6. 改造项 4：`WarHudStore.persistentTextLines` 单一数据源（决策 3A）

### 6.1 [src/baseWar/model/BwHudHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/BwHudHelpers.ts)

1. 顶部 `../../internal.ts` 导入追加 `Lang_Constants`（L252）与 `Lang_Utils`（L397）（均远早于 L789，零 TDZ）。
2. 新增冻结空数组与纯导出函数（精确迁移自 [WarView.ts L582-L598](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L582-L598)）：
   ```ts
   const _EMPTY_STRING_ARRAY: readonly string[] = Object.freeze([]);

   export function extractPersistentTextLines(
       war: BaseWar_Model_War.War | null | undefined,
   ): readonly string[] {
       if (!war?.getIsRunning()) {
           return _EMPTY_STRING_ARRAY;
       }

       const warEventManager = war.getWarEventManager();
       const textArray       : string[] = [];
       for (const actionId of warEventManager.getOpaIdArray()) {
           const action = warEventManager.getWarEventAction(actionId).getWeaPersistentShowText();
           if (action) {
               textArray.push(warEventManager.handleEscapeText(
                   Lang_Utils.getLanguageText({ textArray : action.getTextArray() }) ?? Lang_Constants.UndefinedError,
               ));
           }
       }
       return textArray.length === 0 ? _EMPTY_STRING_ARRAY : Object.freeze(textArray);
   }
   ```

### 6.2 [src/notifications/Mapping.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/notifications/Mapping.ts) 与 3 处派发点

1. 在 `Mapping.ts`（对齐 L379 `BwOverridingSkinIdChanged`、L380 `BwBoardViewTransformChanged`、L420 `BwDamagePreviewSettingsChanged`）新增：
   ```ts
   BwPersistentTextChanged: { war: BaseWar_Model_War.War };
   ```
2. 在全部 **3 处 Core 变动点** 紧随 `updatePersistentText()` 同步派发（`War.ts` 与 `RwWarBase.ts` 已导入 `Notifications_Dispatcher`；`SystemCallWarEvent.ts` 需新增导入 `Notifications_Dispatcher`，L455 < L709 零 TDZ）：
   - [src/baseWar/model/War.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L212)（`fastInit`）：`Notifications_Dispatcher.dispatch("BwPersistentTextChanged", { war : this });`
   - [src/replayWar/model/RwWarBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWarBase.ts#L446)（`loadPreviousAction`）与 [L472](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWarBase.ts#L472)（`loadNextAction`）：`Notifications_Dispatcher.dispatch("BwPersistentTextChanged", { war : this });`
   - [src/warOperations/executors/utils/SystemCallWarEvent.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/warOperations/executors/utils/SystemCallWarEvent.ts#L28)（`executeAsOuterWar`）与 [L80](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/warOperations/executors/utils/SystemCallWarEvent.ts#L80)（`executeAsUnifiedWar`）：`Notifications_Dispatcher.dispatch("BwPersistentTextChanged", { war : war });`（均保留在 `if (!isFast)` 分支内；若需支持快进批处理后终态刷新，`War.fastInit` 与 `RwWarBase` 已在批处理结束派发）。

### 6.3 [src/appSessions/WarHudStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts)

1. `WarHudSnapshot` 顶层新增：
   ```ts
   readonly persistentTextLines : readonly string[];
   ```
   `_INITIAL_SNAPSHOT` 默认赋值 `_EMPTY_STRING_ARRAY`（`Object.freeze([])`）。
2. `DirtySlices` 新增 `persistentText?: boolean;`；新增 `_isSameStringArray(a: readonly string[], b: readonly string[]): boolean`（引用相等或逐项 `===` 相等返回 `true`）。
3. `_applyDirtySlices()`（[L807-L864](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts#L807-L864)）：
   - 当 `dirty.persistentText` 为真时调用 `BaseWar_Model_BwHudHelpers.extractPersistentTextLines(entry.war)`，相等则保留 `prev.persistentTextLines` 原引用；
   - 比较与输出对象均包含 `persistentTextLines`。
4. `_syncActiveWar()`（[L1107-L1140](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts#L1107-L1140)）：`nextEntry == null` 时复位为 `_EMPTY_STRING_ARRAY`；新战局初始化 `DirtySlices` 包含 `persistentText : true`。
5. `_NOTIFY_EVENTS`（[L1069-L1105](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarHudStore.ts#L1069-L1105)）新增 2 条监听：
   - `{ type : "BwPersistentTextChanged", callback : _onNotifyBwPersistentTextChanged }`（使用 `_isForeignWarEvent(data)` 过滤非当前战局事件）；
   - `{ type : "LanguageChanged", callback : _onNotifyLanguageChanged }`（当前有活跃战局时标 `dirty.persistentText = true`）。

### 6.4 [src/baseWar/view/WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts)

1. 顶部 `../../internalBoard.ts` 导入追加 `BaseWar_Model_BwHudHelpers`（`internal.ts` L789，零 TDZ）；移除仅被 `extractPersistentTextLines` 使用的 `Lang_Constants`、`Lang_Utils` 导入（若其余代码未引用）。
2. 删除本地 `extractPersistentTextLines`（[L581-L598](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L581-L598)）。
3. `updatePersistentText()`（[L491-L504](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L491-L504)）改为调用 `BaseWar_Model_BwHudHelpers.extractPersistentTextLines(war).join("\n")`。

---

## 7. 改造项 5：`Chat_Store` 屏蔽过滤、登出清理、`CrossTabSync` 与视觉/视口预备（决策 4A & 5A）

### 7.1 `Chat_Store` 纯屏蔽过滤 Selector 与 `WarAndSelf` 修复

- **[src/chat/Store.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Store.ts)**（**零新增模块导入**）：
  1. 新增内部未读判定辅助：
     ```ts
     function _hasUnreadForTargetWithBlocking(
         snapshot          : ChatStoreSnapshot,
         toCategory        : Chat_Constants.ToCategoryId,
         toTarget          : number,
         blockingUserIdSet : ReadonlySet<number> | null | undefined,
     ): boolean {
         if ((blockingUserIdSet == null) || (blockingUserIdSet.size === 0)) {
             return !!snapshot.unreadByCategory.get(toCategory)?.get(toTarget);
         }
         if ((toCategory === Chat_Constants.ToCategoryId.Private) && blockingUserIdSet.has(toTarget)) {
             return false;
         }
         const messages = snapshot.messagesByCategory.get(toCategory)?.get(toTarget);
         if ((messages == null) || (messages.length === 0)) {
             return false;
         }
         const readTimestamp = snapshot.readProgressByCategory.get(toCategory)?.get(toTarget) ?? 0;
         for (let i = messages.length - 1; i >= 0; --i) {
             const msg = messages[i];
             if (blockingUserIdSet.has(msg.fromUserId)) {
                 continue;
             }
             return readTimestamp < msg.timestamp;
         }
         return false;
     }
     ```
     - **性能说明**：空屏蔽集走 O(1) 预计算表；非空屏蔽集从尾向前扫，命中首条非屏蔽消息即刻返回（`messages` 已按 `timestamp` 升序排列）。
  2. 新增导出函数：
     ```ts
     export function selectHasAnyUnread(
         snapshot           : ChatStoreSnapshot,
         blockingUserIdSet? : ReadonlySet<number> | null,
     ): boolean
     ```
     - 空集直接返回 `snapshot.hasAnyUnread`；非空时遍历 `snapshot.unreadByCategory`（**仅检查**预计算中 `isUnread === true` 的目标桶，避免扫描已读桶），调用 `_hasUnreadForTargetWithBlocking(...)`。
  3. 向后兼容扩充既有 2 个函数：
     - `selectHasUnreadForTarget(snapshot, toCategory, toTarget, blockingUserIdSet?)`
     - `selectHasUnreadForMainCategory(snapshot, followingUserIdSet, mainCategory, blockingUserIdSet?)`
     - 并在 `MainCategoryId.War` 分支（[L675-L676](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Store.ts#L675-L676)）修复漏检：
       ```ts
       } else if (mainCategory === Chat_Constants.MainCategoryId.War) {
           return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.WarAndTeam, null, blockingUserIdSet)
               || _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.WarAndSelf, null, blockingUserIdSet);
       ```
- **[src/lobby/model/LobbyBadgeStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/model/LobbyBadgeStore.ts#L258-L270)**：
  - 在 `_buildSnapshot()` 中读取 `authSnap = AppSessions_AuthUserStore.getSnapshot()`；若 `authSnap.relations.blockingUserIdArray.length > 0` 则构建 `new Set(authSnap.relations.blockingUserIdArray)`（否则传 `null` 走快路径），改为 `const hasUnreadChat = Chat_Store.selectHasAnyUnread(Chat_Store.getSnapshot(), blockingSet);`。
  - 注：[LobbyBadgeController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/model/LobbyBadgeController.ts#L183-L185) 已订阅 `AppSessions_AuthUserStore`，拉黑/取消拉黑即时触发重算。
- **[src/chat/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Provider.ts#L140-L148), [L200-L212](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Provider.ts#L200-L212)**：
  - 新增私有辅助 `_getBlockingUserIdSet(): ReadonlySet<number> | null`（读取 `Users_Model.getSelfInfo()?.getUserRelationInfo()?.getBlockingUserIdArray()`，空数组返回 `null`）。
  - `checkHasUnreadMessage()`、`checkHasUnreadMessageForTarget()`、`checkHasUnreadMessageForMainCategory()` 全部透传 `_getBlockingUserIdSet()`。
  - 新增导出 `resetRefreshCooldown(): void { _timestampForNextSetAllMessages = 0; }`（零改 `Users_Model.ts`）。

### 7.2 `AppCore._resetToLogin()` 登出残留清理

- **[src/appSessions/SessionDraftStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/SessionDraftStore.ts#L106-L114)**：新增导出 `clearAll(): void`：
  ```ts
  export function clearAll(): void {
      if (_drafts.size === 0) {
          return;
      }
      _drafts.clear();
      _syncSnapshot();
  }
  ```
  与 `resetForTest()` 严格区分：`clearAll()` 清除含 `pinned: true` 在内的全部草稿并通知订阅者，但**保留** `_nextSeq` 与既有订阅者。
- **[src/appSessions/AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L101), [L229-L242](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L229-L242)**：新增导出 `handleUserLogout(): void`（清零 `_lastPasswordResetCodeRequestTimestamp = 0;` 并调用 `_syncSnapshot();`）。
- **[src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L30-L35), [L1254-L1262](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1254-L1262)**：导入 `Chat_Provider`（L184 < L376），在 `_resetToLogin()` 中追加：
  ```ts
  AppSessions_SessionDraftStore.clearAll();
  Chat_Provider.resetRefreshCooldown();
  AppSessions_AuthController.handleUserLogout();
  ```

### 7.3 `CrossTabSync` 同步 `IsAutoTourneyNotified`（保持 `v=1` 兼容）

- **[src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L54), [L67](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L67)**：新增导出：
  ```ts
  export const AUTO_TOURNEY_NOTIFICATION_SYNC_KEY_PREFIX = KEY_AUTO_TOURNEY_NOTIFICATION;
  ```
- **[src/appSessions/CrossTabSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/CrossTabSync.ts)**（导入 `Notifications_Dispatcher`，L455 < L579 零 TDZ）：
  1. 保持 `CROSS_TAB_PROTOCOL_VERSION = 1` 不变；`CrossTabMessagePayload` 联合类型追加 `{ readonly kind : "autoTourneyNotifiedChanged" }`。
  2. 新增 `_pendingAutoTourneyNotifiedChanged = false;`，并在 `_clearPendingBroadcasts()`（L167）对称复位。
  3. `_parseEnvelope()`（L523）：支持 `kind === "autoTourneyNotifiedChanged"` 解析。
  4. `_flushPendingBroadcasts()`（L585）：若 `autoTourneyNotifiedChanged` 为真，发送 `_postEnvelope({ kind : "autoTourneyNotifiedChanged" })`。
  5. `_handleLocalKeyWrite()`（L624）：追加匹配 `event.key.startsWith(LocalData_Storage.AUTO_TOURNEY_NOTIFICATION_SYNC_KEY_PREFIX)` → 置 `_pendingAutoTourneyNotifiedChanged = true; _scheduleFlush();`。
  6. `_handleChannelMessage()`（L665）：`case "autoTourneyNotifiedChanged": Notifications_Dispatcher.dispatch("AutoTourneyRegistrationNotifiedChanged"); break;`（位于 `_runWithRemoteGuard` 内）。
  7. `_handleStorageEvent()`（L694）：在 `event.key === null`（`localStorage.clear()`）与 `logicalKey.startsWith(LocalData_Storage.AUTO_TOURNEY_NOTIFICATION_SYNC_KEY_PREFIX)` 两条分支内均派发 `Notifications_Dispatcher.dispatch("AutoTourneyRegistrationNotifiedChanged")`（位于 `_runWithRemoteGuard` 内）。

### 7.4 `SpriteManifest.computeSpriteFrameCssLayout()` 纯函数

- **[src/visualAssets/SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts)**（**零新增模块导入**）：
  ```ts
  export interface SpriteFrameCssLayoutOptions {
      readonly scale?        : number;
      readonly targetWidth?  : number;
      readonly targetHeight? : number;
      readonly fit?          : "contain" | "cover" | "stretch";
      readonly pixelated?    : boolean;
  }

  export type SpriteFrameCssLayout = Readonly<{
      outerWidth           : number;
      outerHeight          : number;
      innerLeft            : number;
      innerTop             : number;
      innerWidth           : number;
      innerHeight          : number;
      backgroundImage      : string;
      backgroundPositionX  : number;
      backgroundPositionY  : number;
      backgroundSizeWidth  : number | null;
      backgroundSizeHeight : number | null;
      scaleX               : number;
      scaleY               : number;
      imageRendering       : "pixelated" | "auto";
  }>;

  export function computeSpriteFrameCssLayout(
      frame    : SpriteSheetFrameDescriptor,
      options? : SpriteFrameCssLayoutOptions,
  ): SpriteFrameCssLayout
  ```
  - **精确计算与异常防护规则**：
    - 规范化 `sourceW = (Number.isFinite(frame.sourceW) && frame.sourceW > 0) ? frame.sourceW : Math.max(0, frame.w)`（`sourceH` 同理）。
    - 计算 `(scaleX, scaleY)`：
      - 若提供合法正有限 `targetWidth` 与 `targetHeight`：按 `fit`（默认 `"contain"`）计算——`"stretch"` 独立缩放；`"contain"` 取 `Math.min(tw / sourceW, th / sourceH)`；`"cover"` 取 `Math.max(tw / sourceW, th / sourceH)`（`sourceW`/`sourceH === 0` 时安全回退 `1`）。
      - 若仅提供合法 `targetWidth`：等比 `scale = tw / sourceW`。
      - 若仅提供合法 `targetHeight`：等比 `scale = th / sourceH`。
      - 否则取 `(Number.isFinite(options?.scale) && (options.scale > 0)) ? options.scale : 1`。
    - 输出：`outerWidth = sourceW * scaleX`、`outerHeight = sourceH * scaleY`、`innerLeft = offX * scaleX`、`innerTop = offY * scaleY`、`innerWidth = w * scaleX`、`innerHeight = h * scaleY`、`backgroundImage = "url(\"" + frame.imageUrl + "\")"`、`backgroundPositionX = -x * scaleX`、`backgroundPositionY = -y * scaleY`、`backgroundSizeWidth = (frame.sheetW != null && frame.sheetW > 0) ? frame.sheetW * scaleX : null`、`backgroundSizeHeight = (frame.sheetH != null && frame.sheetH > 0) ? frame.sheetH * scaleY : null`、`imageRendering = options?.pixelated === true ? "pixelated" : "auto"`，全部 `Object.freeze(...)` 返回。
    - 负零归一化（`v === 0 ? 0 : v`），确保 `-0` 不污染 CSS 字符串与 `Object.is` 断言。

### 7.5 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) 安全区、字体栈与 PC `UiTextInput` Preflight 保护

1. 在 `:root`（[L19-L29](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L19-L29)）末尾追加：
   ```css
      --tw-safe-top: env(safe-area-inset-top, 0px);
      --tw-safe-right: env(safe-area-inset-right, 0px);
      --tw-safe-bottom: env(safe-area-inset-bottom, 0px);
      --tw-safe-left: env(safe-area-inset-left, 0px);
      --tw-font-sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
   ```
2. 在 `#TextInputContainer.tw-mobile-input-active` 附近追加（精确保护 PC 直系裸 `<input>`/`<textarea>`，与移动端 `.tw-mobile-input-card > .tw-mobile-input-field` 完全不相交）：
   ```css
    #TextInputContainer > input,
    #TextInputContainer > textarea {
      padding: 0;
      margin: 0;
      border: 0;
      background: transparent;
      outline: none;
      box-sizing: content-box;
      font: inherit;
      appearance: none;
      -webkit-appearance: none;
    }
   ```
3. **严格保留**：`interactive-widget=resizes-visual`、全部 `--tw-z-*`、`.egret-player canvas`、`#outLoadingLayer a.clickme`、`#outLoadingLayer button`、`.tw-mobile-input-field` 以及 3 处 `utils/publisher/index.js` 替换标记。

---

## 8. 分阶段施工计划、测试矩阵、关键陷阱清单与真实 Chrome E2E 验收方案

### 8.1 4 个 Phase 实施清单

- **Phase 1（快照稳定性 + `"viewport"` 默认模式 + `MapPreviewHost` 防穿透）**：
  1. 检查三仓 `git status --short`，确认工作区干净。
  2. 修改 `BoardCameraBridge.ts`、`UserSettingsController.ts`。
  3. 修改 `BoardViewFactory.ts`、`EgretHost.ts`。
  4. 修改 `MapPreviewHost.ts`、`WarInputController.ts`、`PointerInput.ts`。
- **Phase 2（`WarHudStore` 常驻文本 + 状态卫生 + Sprite 几何 + `index.html`）**：
  1. 修改 `BwHudHelpers.ts`、`Mapping.ts`、`War.ts`、`RwWarBase.ts`、`SystemCallWarEvent.ts`、`WarHudStore.ts`、`WarView.ts`。
  2. 修改 `Chat/Store.ts`、`Chat/Provider.ts`、`LobbyBadgeStore.ts`、`SessionDraftStore.ts`、`AuthController.ts`、`AppCore.ts`、`Storage.ts`、`CrossTabSync.ts`。
  3. 修改 `SpriteManifest.ts`、`index.html`。
- **Phase 3（完整测试矩阵与 `dist/index.html` 守卫）**：
  1. 按 §8.2 扩展 14 份测试文件并适配合成 mock。
  2. 检查 `npm run check`、`npx eslint`（变动文件 diff 零新增报错）与 `npm run testEgretCircleRef`。
- **Phase 4（全量门禁、产物核验、真机 E2E 与验收回写）**：
  1. 执行：`npm run check`、`npm run testEgretCircleRef`、定向测试矩阵、全量 `npm test`、`npm run build`。
  2. 核验 `dist/index.html` 新 CSS 变量与 `#TextInputContainer > input` 保护未被压缩误删（注意压缩后冒号/空格变化）且 3 处 `publisher` 标记完好。
  3. 使用 `chrome-devtools-local` MCP 在 `vite preview` 下执行 §8.4 4 场景验收。
  4. 回写本文档 §9 验收记录，复核三仓 `git status --short`。

### 8.2 精确测试矩阵

| 性质 | 测试文件 | 核心断言内容 |
| :-: | :--- | :--- |
| 扩展 | [tests/board-camera-bridge.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-camera-bridge.test.mjs) | `BoardHost.install()` 前、`resetForTest()` 后、两次 `notifyCameraChanged()` 间未通知漂移时连续调用 `getCameraSnapshot()` 满足 `Object.is` 相等；状态变化时返回新冻结对象 |
| 扩展 | [tests/user-settings-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/user-settings-controller.test.mjs) | `pendingPatch` 非空时连续调用 `getEffectiveSettings()` 引用稳定；`authSettings` 或 `pendingPatch` 更新时返回新引用；`handleUserLogout` / `handleNetworkDisconnected` / `resetForTest` 后清除缓存 |
| 扩展 | [tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs)<br>[tests/stage-screen-adapter.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/stage-screen-adapter.test.mjs) | 默认 `"legacyScaled"` 下无参 `boot()` 行为 100% 不变；预设 `BoardViewFactory.setPreferredScreenAdapterMode("viewport")` 后 `ensureBoardReady()` 与 `ensureLegacyUiReady()` 均以 `"viewport"` 启动；显式传参优先级高于预设与 `_pendingBootScreenAdapterMode`；`resetForTest()` 恢复 `"legacyScaled"` |
| 扩展 | [tests/map-preview-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/map-preview-host.test.mjs) | 打开预览申请 `pushKeyboardBlocker`（不调用 `InputGate` 指针阻塞）；重复打开幂等；关闭/加载失败/卸载/`resetForTest` 对称释放 blocker |
| 扩展 | [tests/war-input-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/war-input-controller.test.mjs) | `isMapPreviewOpen() === true` 时右键回调早退，不调用 `applyIdleState`；为 `false` 时照常取消 |
| 扩展 | [tests/pointer-input.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/pointer-input.test.mjs) | `wheel` 以 `{ passive: false }` 注册；`ctrlKey: true` 且 `cancelable: true`（未阻塞）调用 `preventDefault()`；普通滚轮不调 `preventDefault()` |
| 扩展 | [tests/war-hud-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/war-hud-store.test.mjs) | 初始与无活跃战局时 `persistentTextLines` 为冻结空数组；`BwPersistentTextChanged` 与 `LanguageChanged` 触发重算；相同文本行复用原数组引用；异局事件被 `_isForeignWarEvent` 过滤 |
| 扩展 | [tests/chat-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/chat-store.test.mjs)<br>[tests/lobby-badge-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/lobby-badge-store.test.mjs) | `selectHasAnyUnread` / `selectHasUnreadForTarget` / `selectHasUnreadForMainCategory`：空屏蔽集 O(1) 快路径；屏蔽 `Private` 对端后返回 `false`；群聊最后消息来自屏蔽者时按最新可见消息时间戳比较；`MainCategoryId.War` 覆盖 `WarAndSelf`；`LobbyBadgeStore` 拉黑/取消拉黑即时更新 `hasUnreadChat` |
| 扩展 | [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | 登出 `_resetToLogin()` 后 `SessionDraftStore`（含 `pinned: true`）清空、`Chat_Provider.resetRefreshCooldown()` 与 `AuthController.handleUserLogout()` 被调用 |
| 扩展 | [tests/cross-tab-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/cross-tab-sync.test.mjs) | `setIsAutoTourneyNotified` 经 `BroadcastChannel`（`v=1`）微任务合并发送 `"autoTourneyNotifiedChanged"`，远端派发 `AutoTourneyRegistrationNotifiedChanged` 且不回环；`storage` 兜底监听（含前缀键与 `key === null`）同步派发 |
| 扩展 | [tests/visual-assets-sprite-manifest.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs) | `computeSpriteFrameCssLayout()`：裁切帧 `offX`/`offY`/`w < sourceW` 几何精确、`contain`/`cover`/`stretch`/单边缩放/`scale`/`pixelated`、缺失 `sheetW`/`sheetH` 返回 `null` 安全降级、非法值不抛错、无 `-0`、保持 `SyntheticModule(['Helpers_AssetLoader', 'Logger'])` 兼容 |
| 扩展 | [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs) | 校验源 `index.html` 与压缩后 `dist/index.html` 均保留 `--tw-safe-top`、`--tw-font-sans` 与 `#TextInputContainer>input` / `#TextInputContainer > input`（按压缩兼容性断言）及既有全部标记 |
| 零回归复跑 | `tests/infra-egret-boundary.test.mjs`、`tests/egret-modules.test.mjs`、`tests/publisher.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`、`tests/ws-rpc-manager.test.mjs` | 确认 `84` ReadResource、`97` Push、`134` PanelOpenDataMap、`8` CommonBlockPanel 白名单与 `LegacyUiShell` AST 边界不变 |

### 8.3 关键陷阱清单

1. **压缩后 `dist/index.html` CSS 选择器与变量格式变化**：Vite/LightningCSS 可能去除空格将 `#TextInputContainer > input` 压缩为 `#TextInputContainer>input`、将 `--tw-safe-top: env(...)` 去空格；`tests/internal-modules.test.mjs` 断言应匹配压缩形态或使用允许可选空白的正则。
2. **`EgretHost.boot()` 不得覆盖预存 `_pendingBootScreenAdapterMode`**：无参 `boot()` 时绝不能把 `_pendingBootScreenAdapterMode` 写回 `undefined`，应保留其值并在默认 `"legacyScaled"` 下仍维持 `initOptions = undefined` 以兼容既有单测。
3. **`LegacyUiShell` 混合模式保存/恢复 `"viewport"`**：Legacy-modal-first 启动时，由于 `boot()` 直接以 `"viewport"` 启动，`_syncHybridRuntimeState` 会自动保存 `"viewport"` 并在关窗后还原；不要在 `LegacyUiShell` 里硬编码写死模式。
4. **`Chat_Store` 零反向依赖与快路径**：严禁在 `Chat_Store` 内导入 `AuthUserStore` 或 `Users_Model`；屏蔽集为空时直接走 O(1) 预计算表，确保现有高频无屏蔽用户性能不受影响。
5. **`PointerInput` 的 `{ passive: false }`**：浏览器默认将 `wheel` 监听视为 passive，不传 `{ passive: false }` 时 `e.preventDefault()` 会静默失效并刷控制台警告。
6. **`MapPreviewHost` 绝不可阻塞 `InputGate` 指针**：只能调用 `Keyboard_KbManager.pushBlocker()`，否则预览画面无法拖动缩放。
7. **`WarHudStore` 异局事件过滤与引用复用**：`BwPersistentTextChanged` 必须走 `_isForeignWarEvent(data)`；文本内容不变时必须复用原冻结数组引用。
8. **`CrossTabSync` 保持 `v=1` 兼容**：旧标签页收到未知 `kind` 会被 `_parseEnvelope` 安全忽略而不崩溃；发/收均须处于 `_applyingRemoteDepth` 防回环保护内。
9. **`SpriteManifest` 保持零额外依赖**：`computeSpriteFrameCssLayout()` 为纯数学函数，确保既有 `SyntheticModule(['Helpers_AssetLoader', 'Logger'])` 单测夹具无需改动。

### 8.4 真实 Chrome（`chrome-devtools-local` MCP，`vite preview`）4 场景 E2E 验收方案

1. **场景 1（`dist/index.html` 与 CSS 变量 / Preflight 核验）**：启动 `npm run preview`，验证 `getComputedStyle(document.documentElement)` 存在 `--tw-safe-top/right/bottom/left` 与 `--tw-font-sans`；确认 PC `#TextInputContainer > input` 保持 `padding: 0px; border: 0px none; box-sizing: content-box;` 且移动端 `.tw-mobile-input-field` 样式未受影响；控制台零报错。
2. **场景 2（快照稳定性与 `"viewport"` 启动核验）**：验证登录进入大厅及战局/地图预览后，连续读取相机快照引用稳定，未触发异常重渲染；确认常规 Legacy 启动仍保持 `"legacyScaled"` 无回归。
3. **场景 3（战局中打开地图预览防穿透与滚轮防整页缩放）**：进入任意战局或试玩场景，在页面上触发预览打开/关闭或检查 `wheel` 监听属性（`ctrlKey: true` 触发 `defaultPrevented === true`）；验证右键与键盘快捷键不取消底层操作，按 `Escape` 可正常关闭。
4. **场景 4（聊天未读屏蔽与登出清理冒烟）**：登录游客账号进入大厅，验证聊天、红点、登出返回登录页流程正常，零 console 错误与零失败请求。

---

## 9. Phase 4 验收结果记录（2026-12-31）

- [x] Phase 1：快照引用稳定 + 默认 `"viewport"` 适配 + `MapPreviewHost`（经 `8e242dd4` 新增的 `Helpers_InputGate.pushKeyboardBlocker()` 委托 `Keyboard_KbManager.pushBlocker()`）/`WarInputController`/`PointerInput` 防穿透（Client `8e242dd4`）
- [x] Phase 2：`WarHudStore.persistentTextLines` + `Chat_Store`/`LobbyBadgeStore`/`Chat_Provider` 屏蔽过滤 + `AppCore` 登出清理 + `CrossTabSync` `IsAutoTourneyNotified` + `SpriteManifest.computeSpriteFrameCssLayout` + `index.html` 预备（Client `ff843db5`；`83f26820` 移除 `tests/board-host.test.mjs` 重复 stub）
- [x] Phase 3：14 份测试扩展与合成 mock 适配、AST/`dist` 守卫（Client `e9725648`）
- [x] Phase 4 门禁：`npx eslint`（变动文件 diff 零新增报错，详见下述既有报错说明）、`npm run check`、`npm run testEgretCircleRef`、定向 29 文件测试矩阵、全量 `npm test`、`npm run build` 全绿
- [x] `dist/index.html` 新变量 / PC 输入保护 / 3 处 `publisher` 标记及 4 份 V3 hidden `.js.map` 核验通过
- [x] 真实 Chrome（`chrome-devtools-local` MCP，`vite preview` + `vite dev` / 本地 `Twgs.MainServer`）4 场景 E2E 验收通过
- [x] 三仓 `git status --short` 核验（仅 Client 含预期文档改动，Server / Externals 零改动）

### 实测明细

- **单仓提交基线（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / `CommonProto.proto` / 根 `README.md` 改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`d9f40b15`（设计文档落盘）、`8e242dd4`（Phase 1，同时在 `src/helpers/InputGate.ts` 新增 `pushKeyboardBlocker()` 委托 `Keyboard_KbManager.pushBlocker()`）、`ff843db5`（Phase 2）、`83f26820`（清理 `tests/board-host.test.mjs` 重复 `BaseWar_Model_BwHudHelpers` stub）、`e9725648`（Phase 3）及本次 Phase 4 验收回写。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`（工作区干净，零改动）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（工作区干净，零改动）。
- **自动化门禁与测试结果（`TinyWarsClientInVite`）**：
  - `npx eslint`（`d9f40b15..HEAD` 全部 `47` 个变动 JS/TS 文件）：`44 / 47` 文件 clean（`0` errors，`0` warnings）；其余 `3` 文件仅含 Phase 0E-4g 未触碰的既有未使用 `Lang_Constants` 导入报错（`src/baseWar/model/War.ts:15`、`src/replayWar/model/RwWarBase.ts:9`、`src/warOperations/executors/utils/SystemCallWarEvent.ts:2`，共 `3` 处、`0` warnings）；对照 `git diff d9f40b15..HEAD`，全部新增/修改行均 **`0` errors、`0` warnings**。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` errors）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`0` 失败，`0` 取消，`0` 跳过，`9985.4957 ms`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3237` modules transformed，`2.68s`；仅含既有 `chunkSizeWarningLimit` 提示，**`0`** 条 Vite / Rolldown sourcemap 警告）。
  - 定向 29 文件测试矩阵（14 份 §8.2 扩展 + 9 份 Phase 1–2 触达测试 + 6 份零回归守卫）：exit `0`，**332 / 332** 通过（`0` 失败，`0` 取消，`0` 跳过，`70820.6189 ms`）。
  - 全量 `npm test`：exit `0`，**1146 / 1146** 通过（`0` 失败，`0` 取消，`0` 跳过，`218771.3368 ms`）；关键不变量确认：`DomainReadModelRegistry` = **`84`**（79 ReadResources + 4 list stores + 1 controller）、`KnownPanelOpenDataMap` = **`134`**、客户端 Push 监听器 = **`97`** 条唯一消息、`CommonBlockPanel` AST 白名单 = **`8`** 文件、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` / 无顶层 TDZ、`Dict.ts` 活跃 `Scene` 面板 = **`40`**。
- **`dist/` 产物、Hidden SourceMap 与 `utils/publisher/index.js` 核验**：
  - `dist/index.html`（`7494 B`）：`<meta name="viewport">` 同时保留 `viewport-fit=cover` 与 `interactive-widget=resizes-visual`；`--tw-safe-{top,right,bottom,left}`、`--tw-font-sans` 与 `#TextInputContainer > input, #TextInputContainer > textarea` Preflight 保护规则（`padding:0`、`margin:0`、`border:0`、`background:transparent`/`0 0`、`outline:none`、`box-sizing:content-box`、`font:inherit`、`appearance:none`）完好；3 处 `utils/publisher/index.js` 替换标记（`window.CLIENT_VERSION = "DEVELOP";`、`window.GAME_VERSION = "Legacy";`、`<title>TinyWars</title>`）各精确出现 `1` 次；内存调用 `publisher.patchIndexHtml`（`clientVersion: "26.1231.1330"`、`gameVersion: "Legacy"`、`gameName: "TinyWars Test"`）成功且保留全部 meta/CSS 保护；`0` 处 `.js.map` 引用；`<link>` 仅含 2 条 `favicon.ico`（`0` 个 `board-` / `legacy-` / `AllSkins-` 预载）。
  - `dist/assets/*.js`（5 份，均 `0` 处 `sourceMappingURL=`）：
    - `rolldown-runtime-XKyaHtl9.js`（`726 B`，`hashedAllSkins: []`，`literalAllSkins: 0`）
    - `index-CCL1g0X0.js`（`5,095 B`，`hashedAllSkins: []`，`literalAllSkins: 0`）
    - `core-fM-bA4tK.js`（`5,031,594 B`，`hashedAllSkins: []`，`literalAllSkins: 0`）
    - `board-xytqpmuO.js`（`516,366 B`，`hashedAllSkins: []`，`literalAllSkins: 1`）
    - `legacy-BMgjpuPy.js`（`2,714,998 B`，唯一引用哈希资源 `/assets/AllSkins-BTNAzpvL.json`）
  - `dist/assets/*.js.map`（4 份，均通过 JSON 解析且 `version === 3`、`sources > 0`、`mappingsLen > 0`）：
    - `index-CCL1g0X0.js.map`（`10,202 B`，`2` sources，`mappingsLen: 2478`）
    - `board-xytqpmuO.js.map`（`2,124,443 B`，`52` sources，`mappingsLen: 564050`）
    - `legacy-BMgjpuPy.js.map`（`10,523,565 B`，`417` sources，`mappingsLen: 2482790`）
    - `core-fM-bA4tK.js.map`（`23,124,400 B`，`2710` sources，`mappingsLen: 5676500`）
- **真实 Chrome（`chrome-devtools-local` MCP）双阶段 4 场景 E2E 验收**：
  - **Stage A — `vite preview` 生产包**（`http://127.0.0.1:4173/`）：
    - **场景 1（PC 端 `isolatedContext: "phase0e4g-preview-pc"`，tab `91`）**：`#outLoadingLayer` 正常退出、`<canvas>` `1280×720`；`--tw-safe-{top,right,bottom,left}` 均解析为 `0px`，`--tw-font-sans` 完整生效；点击真实登录账号输入框挂载 `#TextInputContainer > input` 后确认 computed `padding: 0px`、`margin: 0px`、`borderTopWidth: 0px`（`borderTopStyle: none`）、`boxSizing: content-box`、`outlineStyle: none`、`appearance: none`、`backgroundColor: rgba(0, 0, 0, 0)`；canvas `wheel` 监听在 `ctrlKey: true` 时 `defaultPrevented === true`、`ctrlKey: false` 时 `defaultPrevented === false`；`AllSkins-BTNAzpvL.json`（`reqid=12`）在 `legacy-BMgjpuPy.js`（`reqid=8`）之后加载；`0` 个 `.map` 请求、`0` 个失败本地资源请求、`0` 个 JS 运行时错误（仅生产 `ws_legacy.tinywars.online` 跨域 `/api/bootstrap` CORS 与 `wss://` 握手预期报错）。
    - **场景 1（移动端 `isolatedContext: "phase0e4g-preview-mobile"`，tab `92`，Android Pixel 7 UA + `390×844@2x, mobile, touch`）**：`<canvas>` `780×1688`（`matrix(0.5, 0, 0, 0.5, 0, 0)`）；点击账号输入框打开真实移动浮卡（`.tw-mobile-input-active: true`、`pointerEvents: "auto"`、`cardDisplay: "flex"`），`.tw-mobile-input-field` 保留完整移动端样式（`padding: 7px 10px`、`border: 1px solid rgb(143, 179, 240)`、`borderRadius: 6px`、`boxSizing: border-box`、`backgroundColor: rgb(54, 69, 96)`、`color: rgb(255, 255, 255)`），截图核验未受直系子选择器保护规则影响。
  - **Stage B — `vite dev`（`http://127.0.0.1:5180/`）+ 本地 `Twgs.MainServer`（`ws://127.0.0.1:4000`）**（`isolatedContext: "phase0e4g-dev"`，tab `93`，通过 `VITE_DEV_SERVER_URL` 环境变量连接，零仓内改动）：
    - **场景 2（快照稳定性与 `"viewport"` / `"legacyScaled"` 模式）**：常规 Legacy 启动保持 `Stages_StageManager.getScreenAdapterMode() === "legacyScaled"` 与 `UiBridges_BoardViewFactory.getPreferredScreenAdapterMode() === "legacyScaled"`；`setPreferredScreenAdapterMode("viewport")` 切换与恢复正常；连续调用 `BoardCameraBridge.getCameraSnapshot()`（启动前及战局内）与 `UserSettingsController.getEffectiveSettings()` 均满足 `Object.is` 引用相等且 `Object.isFrozen === true`。
    - **场景 3（活跃战局 + `MapPreviewHost` 防穿透 + 滚轮捏合保护 + `Escape` 关闭）**：游客登录（`selfUserId: 1000046`，`authenticated`）后加载配置 `A0000000` 与地图 `1`，经 `ScrWarCreator` + `reqSpmCreateScw` 创建并进入真实 `SinglePlayerWar`；确认 `WarHudStore.getSnapshot().persistentTextLines` 为冻结数组且引用稳定，`BoardCameraBridge` `isReady === true`（`960×540`，`scale: 1.1111...`）且连续读取引用稳定；将 `ActionPlanner` 置为真实非空闲态 `StateId.ChoosingCoActiveSkillTarget (2)` 后打开全屏 `MapPreviewBridge.open(...)`（截图核验覆盖活跃战局），确认 `isOpen === true`、`isReady === true`、`Keyboard_KbManager.isBlocked() === true`、`Helpers_InputGate.isPointerBlocked() === false`、派发 `MouseRightButtonClicked` 及 canvas 右键后 `planner.getStateId()` 维持 `2`（未穿透取消）、派发 `KeyD` 未移动光标、canvas `wheel` `ctrlKey: true` `defaultPrevented === true` 而 `ctrlKey: false` `defaultPrevented === false`；按下真实 `Escape` 后确认 `isOpen === false`、`Keyboard_KbManager.isBlocked() === false`，再次派发 `MouseRightButtonClicked` 正常将 `planner.getStateId()` 从 `2` 取消至 `0`（`Idle`）。
    - **场景 4（聊天未读屏蔽过滤、`WarAndSelf` 覆盖与登出残留清理）**：在已登录会话验证 `Chat_Store.selectHasAnyUnread` 对 `Private` 屏蔽对端从 `true` 过滤为 `false`，`selectHasUnreadForMainCategory(..., MainCategoryId.War, ...)` 正确覆盖 `WarAndSelf` 且对屏蔽发言者返回 `false`（随后恢复清空并确认 `Lobby_BadgeStore.hasUnreadChat === false`）；植入 `pinned: true` 草稿（`e2e-pinned-1`，`size: 1`）与未来聊天刷新冷却时间后执行真实 `AuthController.logout()`，返回登录态（`isLoggedIn: false`、`phase: "idle"`），确认 `SessionDraftStore.getSize() === 0`、`Chat_Provider.getTimestampForNextReqAllMessages() === 0`。
    - **Stage B 控制台/网络备注**：全程业务请求与 JS 运行时 `0` 报错；唯一出现的 `404`（`msgid=45`，`GET http://127.0.0.1:4000/api/config/[object%20Promise].bin`）系本次探针脚本一次误传未 `await` 的 `Promise` 给 `getGameConfig()` 所致，非应用缺陷。
- **红线与清理确认**：
  - `git diff --stat d9f40b15..HEAD -- src/internal.ts src/internalBoard.ts src/internalLegacy.ts src/gamePanels/Manager.ts package.json tsconfig.json eslint.config.ts vite.config.ts README.md src/proto/schema src/lang/TextType.ts src/assets/resource/AllSkins.json src/assets/resource/default.res.json` 完全为空。
  - 已关闭临时 Chrome 标签页 `91`、`92`、`93`（保留预存标签页 `4`），已停止本次临时启动的 `vite preview`（`4173`）、`Twgs.MainServer`（`4000`）与 `vite dev`（`5180`）后台任务；`manage_task(list)` 为空，三仓均无临时文件残留。
