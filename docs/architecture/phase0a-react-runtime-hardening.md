# Phase 0A：React 接入前运行时加固设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前全部**确定性高、无需额外架构访谈**的前端运行时加固与双仓 WebSocket 后台保活改造方案、精确文件与行号、关键不变量、分阶段实施清单、自动化测试与真实浏览器手测要点。  
> **对齐状态**：已于 2026-12-26 完成三仓核查并确认全部 4 项设计决策，可直接进入实施。  
> **实施进度**：Phase 1、Phase 2、Phase 3 及本地真机 `Twgs.MainServer` + MySQL 联调已全部完成并通过验证（2026-12-26；仅剩物理按键/物理切标签页 2 项桌面手测备注见第 8 节验收记录）。

---

## 1. 背景、目标、已确认决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端正计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。  
在引入 React 壳（以及开展 Phase 0B 架构访谈）之前，本文档聚焦清理 **5 项独立、确定的运行时隐患**：

1. **音频解锁迁出旧登录面板 + 目标 BGM 自动续播 + BGM Store + 原生 Screen Wake Lock**。
2. **`Keyboard_KbManager` 交互元素焦点过滤与 `defaultPrevented` 尊重**。
3. **`#TransparentTouchLayer`（旧剪贴板 hack）过渡期防卡死加固**。
4. **`CanvasSurfaceBridge` 正交拆分 Foreground（视觉让位）与 Modal（`InputGate` / `Escape` 让位）两套状态**。
5. **Kestrel 原生 RFC 6455 Ping/Pong 传输层保活 + 服务端未登录空闲兜底 + 客户端前后台心跳协同**。

### 1.2 已确认的 4 项关键决策（2026-12-26）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | `#TransparentTouchLayer` | **方案 A** | 保留给 3 个旧 Egret 剪贴板面板过渡，彻底修复 React 覆盖 `CommonConfirmPanel` 或异常退出时的卡死 Bug；待 3 个面板全部迁完 React 后再彻底删除。 |
| 2 | Kestrel Ping/Pong 与心跳 | **方案 A** | 启用 .NET 10 Kestrel 原生 RFC 6455 Ping/Pong（`KeepAliveInterval = 20s`、`KeepAliveTimeout = 15s`）作唯一传输层保活与死链检测；移除 20s 业务帧强制踢人，仅保留未登录空连接 `60s` 安全兜底（`AuthenticatedIdleTimeoutSeconds = 0`）；客户端后台暂停心跳超时自毁，切回前台立即同步时钟与探活。 |
| 3 | 音频解锁续播与 `NoSleep` | **方案 C** | 将音频解锁迁至 `AppCore` 全局首次手势钩子（含 `AudioContext.resume()`），记录 `init()` 前目标 BGM 并解锁后自动续播，暴露 BGM 运行时只读 `ExternalStore`；同时将 `Helpers_NoSleep.ts` 替换为原生 Screen Wake Lock API（`navigator.wakeLock`，不支持时静默降级，移除 base64 `<video>` hack）。 |
| 4 | 混跑期旧 HUD 与模态窗区分 | **方案 B** | 在 `CanvasSurfaceBridge` 拆分两套正交状态：`activeLegacyForegroundPanelIds`（驱动 `shouldYieldOpaquePage` 视觉让位）与 `activeLegacyModalPanelIds`（驱动 `shouldYieldOverlayInput`、`InputGate` 释放与 `Escape` 让位）。 |

### 1.3 显式非目标（Non-Goals）
以下事项均不属于 Phase 0A，**施工时严禁顺手改动**：
- **Phase 0B（需先 `/grill-me`）**：Session / Refresh Token 登录态恢复、密码加盐哈希（Argon2id/PBKDF2）、移除 `localStorage` 明文密码、`isAutoRelogin` 断线增量同步。
- **Phase 0B（需先 `/grill-me`）**：拆分 `src/internal.ts`（Core vs Board Barrel）、安装 React/Tailwind、`tsconfig.json` / `eslint.config.ts` `.tsx` 规则改造、`tests/internal-modules.test.mjs` `.tsx` 边界。
- **Phase 2**：`BwCursorView.ts` 战场快捷键剥离、`WarHudStore` / `MeEditorStore` 抽离、`LocalGateway` 返回值统一。
- 修改 `CommonProto.proto` 或任何生成产物（`src/proto/schema/`、`src/networks/MessageCodes.ts`、`src/assets/resource/AllSkins.json`、`ServerErrorCode.*` 等）。
- 重写 362 个旧 Egret Panel；修改根 `README.md`；未获明确指令时执行 `git stage/commit`。

---

## 2. 现状审计总览

| # | 改造项 | 仓库 | 核心文件与行号 | 现存问题 | 受影响既有测试 |
|---|--------|------|----------------|----------|----------------|
| 1 | 音频解锁、续播、BGM Store & 原生 Wake Lock | `TinyWarsClientInVite` | `src/sounds/SoundPlayer.ts:58-75, 101-156, 309-332`<br>`src/users/views/UserLoginBackgroundPanel.ts:63, 113-115`<br>`src/users/views/UserLoginPanel.ts:57, 105-140`<br>`src/helpers/NoSleep.ts:1-83`<br>`src/appSessions/AppCore.ts:74-245` | `Sounds_SoundPlayer.init()` 仅在 2 个旧登录面板触发；`playBgm()` 在未初始化前直接丢弃；`_audioContext.resume()` 无保护；无 BGM 只读 `ExternalStore`；`Helpers_NoSleep` 使用无 `.catch()` 的隐藏 base64 `<video>` hack 且含 15s 刷新页面的 `oldIOS` 逻辑。 | `tests/local-settings-store.test.mjs:353-424`<br>`tests/local-settings-controller.test.mjs:265-315`<br>`tests/app-core-bootstrap.test.mjs`<br>`tests/infra-egret-boundary.test.mjs` |
| 2 | `Keyboard_KbManager` 焦点过滤与 `defaultPrevented` | `TinyWarsClientInVite` | `src/keyboard/KbManager.ts:64-159` | 未检查 `e.defaultPrevented`；`_checkIsEditableTarget` 仅排除 `INPUT`/`TEXTAREA`/`SELECT`/`contentEditable`，未覆盖 ARIA 输入角色及聚焦的 `<button>`/`<a>`/复合控件，按 `Space`/`Enter` 会穿透触发游戏快捷键。 | `tests/kb-manager.test.mjs:1-283` |
| 3 | `#TransparentTouchLayer` 防卡死加固 | `TinyWarsClientInVite` | `index.html:226-234, 263, 291-305`<br>`src/stages/DomHost.ts:7-16, 40-165`<br>`src/users/views/UserLoginBackgroundPanel.ts:421-440`<br>`src/baseWar/view/BwMarkGridPanel.ts:176-195, 231-250`<br>`src/mapEditors/views/MeImportExportPanel.ts:110-129, 169-188, 225-244`<br>`src/common/model/CommonModel.ts:38, 462-467` | 当 `CommonConfirmPanel` 被 React 覆盖渲染在 `#tw-modal-root`（z-index 30）时，点击落不到 `#TransparentTouchLayer`（z-index 15），透明层永久卡死遮挡棋盘；旧模式下 `pointercancel`/键盘确认/面板关闭同样无法复位 `pointerEvents`。 | `tests/canvas-surface-bridge.test.mjs:66, 95`<br>`tests/compatibility.test.mjs:139`<br>`tests/dom-host.test.mjs:194` |
| 4 | `CanvasSurfaceBridge` Foreground / Modal 正交拆分 | `TinyWarsClientInVite` | `src/uiBridges/CanvasSurfaceBridge.ts:5-144`<br>`src/gamePanels/Manager.ts:32-65, 120, 132, 225, 230, 258, 329`<br>`src/uiBridges/LegacyUiShell.ts:35-76`<br>`src/appSessions/NavigationOverlayCoordinator.ts:59-108` | 视觉让位（`shouldYieldOpaquePage`）与交互让位（`InputGate` + `Escape`）耦合在同一个 `activeLegacyForegroundPanelIds` 上，战局常驻旧 HUD 打开时会释放 React 弹窗的 `InputGate` 并屏蔽 `Escape`。 | `tests/canvas-surface-bridge.test.mjs`<br>`tests/dom-host.test.mjs:464-501, 640-660`<br>`tests/navigation-overlay-coordinator.test.mjs:78-215`<br>`tests/app-core-bootstrap.test.mjs:1100-1320` |
| 5 | Kestrel Ping/Pong 保活 + 服务端空闲兜底 + 客户端前后台心跳协同 | `TinyWarsGameServerCs`<br>`TinyWarsClientInVite` | 服务端：`Twgs.MainServer/src/Net/NetEndpointExtensions.cs:7-11`、`NetServiceOptions.cs:3-14`、`NetService.cs:43, 66-85, 515-529, 589-590`、`Twgs.MainServer.Tests/LimiterAndIdleTimeoutTests.cs:55-122`、`TestInfrastructure/KestrelTestServer.cs:96-125`<br>客户端：`src/timer/TimerModel.ts:15-173`、`src/timer/TimerProxy.ts:1-19` | 服务端显式禁用原生 Ping/Pong（`KeepAliveInterval = InfiniteTimeSpan`）且按应用层二进制帧 `20s` 踢人；浏览器后台标签页节流 `setInterval` 至 `>=60s`，切后台 >20s 必断连，且前端切回前台也会因 9s 心跳超时自毁健康连接。 | `Twgs.MainServer.Tests/LimiterAndIdleTimeoutTests.cs`<br>`tests/timer-heartbeat.test.mjs:1-471` |

---

## 3. 改造项 1：音频解锁迁出、目标 BGM 续播、BGM Store 与原生 Wake Lock

### 3.1 `Sounds_SoundPlayer`（[SoundPlayer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts)）

> **Barrel 依赖核查**：`src/internal.ts` 中 `AuxiliaryTypes_ExternalStore`（L28）、`Helpers_Compatibility`（L384）、`Notifications_Dispatcher`（L471）均早于 `Sounds_SoundPlayer`（L507）导出，**无需调整 `internal.ts` 导出顺序**。

1. **新增只读播放状态 `ExternalStore`**：
   ```ts
   export type AudioPlaybackSnapshot = Readonly<{
       isInitialized  : boolean;
       isUnlocked     : boolean;
       playingBgmCode : number;
       desiredBgmCode : number;
       revision       : number;
   }>;

   export function getPlaybackSnapshot(): AudioPlaybackSnapshot;
   export function subscribePlayback(listener: AuxiliaryTypes_ExternalStore.StoreListener<AudioPlaybackSnapshot>): () => void;
   export function isAudioSupported(): boolean;
   ```
   - 保留 `Notifications_Dispatcher.dispatch("SoundManagerPlayingBgmCodeChanged")`（兼容 [ChooseSingleBgmPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/panels/ChooseSingleBgmPanel.ts) 与 [SettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/panels/SettingsPanel.ts)）。
   - 保存 `Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null)` 返回的卸载句柄，确保 `init()` 幂等且 `resetForTest()` 可完整清理。

2. **记录目标 BGM 并支持初始化后自动续播**：
   - 维护模块变量 `_desiredBgmCode = Sounds_Constants.BgmSfxCode.None`、`_desiredBgmForceRestart = false`、`_isAudioSupported = true`、`_audioContext: AudioContext | null = null`。
   - `playBgm(bgmCode: number, forcePlayFromBeginning = false)` 行为：
     - 始终先更新 `_desiredBgmCode = bgmCode || Sounds_Constants.BgmSfxCode.None`（`!bgmCode` 时清空 `_desiredBgmForceRestart = false`，否则按入参更新）并同步 PlaybackStore。
     - 若 `!_isInitialized` 或 `_audioContext == null` 或 `_audioContext.state !== "running"`：仅记录目标曲目，**不抛错、不静默丢弃**。
     - 若 `!bgmCode`：执行 `_setPlayingBgmCode(bgmCode)` + `_stopBgm()`。
     - 若已初始化且处于 `"running"`：当 `(getPlayingBgmCode() !== bgmCode) || forcePlayFromBeginning || (_bgmSourceNode == null)` 时，执行 `_setPlayingBgmCode(bgmCode)` + `_playBgmForNormal(bgmCode)`（并消费 `_desiredBgmForceRestart = false`）。
   - 注意兼容既有 `init()` 对 `AppSessions_LocalSettingsStore.updateSlices({ audio: ... })` 的同步（保护 [local-settings-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/local-settings-store.test.mjs#L353-L424) 与 [local-settings-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/local-settings-controller.test.mjs#L265-L315)）：
     - 若 `AudioContext` 构造失败（不支持或受限），置 `_isAudioSupported = false`、`_audioContext = null`，仅首次弹 `Lang_TextType.TextType.A0196`；后续音量/静音初始化仍照常同步 `LocalSettingsStore`。

3. **新增 `unlockFromUserGesture(): Promise<boolean>`**：
   ```ts
   export async function unlockFromUserGesture(): Promise<boolean> {
       if (!_isInitialized) {
           await init();
       }
       const ctx = _audioContext;
       if (ctx == null) {
           _syncPlaybackStore();
           return false;
       }
       if (ctx.state === "suspended") {
           try {
               await ctx.resume();
           } catch {
               // Ignore autoplay restriction errors; retry on next gesture.
           }
       }
       const isUnlocked = ctx.state === "running";
       _syncPlaybackStore();
       if (isUnlocked && (_desiredBgmCode !== Sounds_Constants.BgmSfxCode.None)) {
           if ((_playingBgmCode !== _desiredBgmCode) || (_bgmSourceNode == null) || _desiredBgmForceRestart) {
               const targetCode = _desiredBgmCode;
               const force      = _desiredBgmForceRestart;
               _desiredBgmForceRestart = false;
               _setPlayingBgmCode(targetCode);
               void _playBgmForNormal(targetCode);
               void force;
           }
       }
       return isUnlocked;
   }
   ```
   - `resume()` / `pause()` 必须对 `_audioContext` 判空并 `.catch(() => undefined)`，避免 `unhandledrejection`。
   - **安全防护**：`_bgmSourceNode.stop()` 在重复/未起播场景下用 `try/catch` 包裹；`resetForTest()` 重置全部状态、取消监听、清空缓冲缓存与 PlaybackStore。

### 3.2 `AppCore` 全局首次手势解锁钩子（[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)）

1. `AppCoreBootstrapOptions`（L74）新增可选字段：
   ```ts
   /**
    * 为 true 时在 document 捕获阶段安装一次性首次手势音频解锁钩子。
    * 默认为 true。
    */
   installAudioGestureUnlock? : boolean;
   ```
2. 在 `bootstrap()` 中（`LocalData_Storage.init()` 完成之后、`Helpers_GameFlow.gotoLogin()` 之前），当 `options.installAudioGestureUnlock !== false` 时安装全局手势监听：
   - 事件列表：`["pointerdown", "keydown", "touchend"]`，选项 `{ capture: true, passive: true }`。
   - 防重入标志 `_isUnlockingAudio`：若正在解锁中则跳过并发触发；回调内调用 `void Sounds_SoundPlayer.unlockFromUserGesture().then(unlocked => { if (unlocked || !Sounds_SoundPlayer.isAudioSupported()) _removeAudioGestureUnlock(); })`。
   - **不提前移除**：部分浏览器中 `keydown` 不一定能解除 `AudioContext` `suspended`，必须等 `unlocked === true` 或 `!isAudioSupported()` 后才解绑全部监听。
   - `AppCore.resetForTest()`（L245）中必须调用 `_removeAudioGestureUnlock()` 并复位 `_isUnlockingAudio = false`。
3. **清理旧登录面板冗余触发**：
   - [UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts)：移除 L63 的 `_group` -> `_onTouchedSelf` 绑定与 L113–115 的 `_onTouchedSelf()`（已核实该方法体仅调用 `Sounds_SoundPlayer.init()`），以及无用的 `Sounds_SoundPlayer` 导入（若该文件别处无引用）。
   - [UserLoginPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginPanel.ts)：移除 L57 的 `_groupLogin` -> `_onTouchedGroupLogin` 绑定与 L105–107 的 `_onTouchedGroupLogin()`（已核实该方法体仅调用 `Sounds_SoundPlayer.init()`），以及无用的 `Sounds_SoundPlayer` 导入（保留 L110/120/140 的 `Helpers_NoSleep.enable()`，待登录页迁 React 时统一迁入）。

### 3.3 `Helpers_NoSleep` 替换为原生 Screen Wake Lock API（[NoSleep.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/NoSleep.ts)）

彻底移除 `oldIOS` 15 秒 `window.location.href` 刷新 hack 与 80 行 base64 `videoData` / `<video>` DOM 逻辑，替换为极简原生 Screen Wake Lock 实现：

- **模块状态**：
  - `_isEnabled = false`
  - `_isRequesting = false`
  - `_sentinel: WakeLockSentinel | null = null`
  - `_removeGameShownListener: (() => void) | null = null`
  - `_sentinelReleaseHandler: (() => void) | null = null`
- **API 契约**：
  - `enable(): void`：置 `_isEnabled = true`；幂等订阅 `Notifications_Dispatcher.addEventListener("GameShown", _onGameShown)`；调用 `void _requestWakeLock()`。
  - `disable(): void`：置 `_isEnabled = false`；取消 `GameShown` 监听；解绑并调用 `_sentinel?.release().catch(() => undefined)`，清空 `_sentinel`。
  - `isEnabled(): boolean` / `isActive(): boolean` / `resetForTest(): void`。
- **`_requestWakeLock()` 守卫与防泄漏逻辑**：
  1. 若 `!_isEnabled || _isRequesting || (_sentinel != null) || Helpers_Compatibility.getIsGameHidden()` 直接返回。
  2. 检测 `typeof navigator !== "undefined"`、`"wakeLock" in navigator`、`typeof navigator.wakeLock?.request === "function"`；不支持则静默返回（零报错、零 `unhandledrejection`）。
  3. `try/catch` 包裹 `await navigator.wakeLock.request("screen")`（低电量模式、后台、策略限制抛 `NotAllowedError` 时静默降级）。
  4. `await` 返回后若 `!_isEnabled` 或已有新 `_sentinel`：立即 `void sentinel.release().catch(() => undefined)` 并返回。
  5. 监听 `sentinel.addEventListener("release", onRelease)`，在回调中若 `_sentinel === sentinel` 则置 `_sentinel = null`。
- **边界测试护栏**：将 `'src/helpers/NoSleep.ts'` 加入 [infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 的 `BOUNDARY_EXACT`。
- **既有测试兼容说明**：`tests/helpers/load-modules.mjs`、`tests/helpers/module-loader.mjs`、`tests/kb-manager.test.mjs` 等 5 处 mock 中对 `createElement('video' | 'source')` 的白名单是非破坏性的，Phase 0A 不必强删，避免无谓扩大改动面。
- **Barrel 核查**：`src/internal.ts` 中 `Helpers_Compatibility`（L384）早于 `Helpers_NoSleep`（L396），`Notifications_Dispatcher`（L471）晚于 `Helpers_NoSleep`——**注意 TDZ**：`NoSleep.ts` 只在函数体 `enable()` / `disable()` 内访问 `Notifications_Dispatcher`，绝不在模块顶层求值阶段访问。

---

## 4. 改造项 2：`Keyboard_KbManager` 交互元素焦点过滤与 `defaultPrevented` 尊重

修改文件：[KbManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/keyboard/KbManager.ts#L64-L159)

### 4.1 精确分级过滤规则

1. **尊重已消费事件**：`_onKeyDown(e)` 最顶部新增：
   ```ts
   if (e.defaultPrevented) {
       return;
   }
   ```
   确保 React 组件已消费并 `preventDefault()` 的按键不再穿透到游戏全局快捷键。

2. **文本输入型目标（跳过全部按键 + 跳过 `preventDefault`）**：
   - `tagName` 为 `INPUT`、`TEXTAREA`、`SELECT`（忽略大小写）；
   - `isContentEditable === true`、`parentElement?.isContentEditable === true`、`contentEditable` 为 `"true" | "" | "plaintext-only"`；
   - ARIA `role` 为 `textbox`、`searchbox`、`combobox`、`spinbutton`。

3. **非文本交互控件目标（仅跳过激活/导航键，保留棋盘快捷键 `WASD` / `Q` / `E` / `I` / `U` / `Escape`）**：
   - 匹配目标自身或（若对象提供 `typeof el.closest === "function"`）最近祖先：
     - **基础交互控件**：`BUTTON`、`A`（有 `href` 或任意可聚焦链接）、`SUMMARY`，或 ARIA `role` ∈ `{ "button", "link", "switch", "checkbox" }`；
       - 跳过激活键：`Enter`、`" "`（Space，含 `Alt+Space` 不调用 `preventDefault`）。
     - **复合/选值型控件**：ARIA `role` ∈ `{ "slider", "tab", "radio", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "listbox", "treeitem" }`；
       - 除 `Enter`、`" "` 外，额外跳过导航键：`ArrowUp`、`ArrowDown`、`ArrowLeft`、`ArrowRight`、`Home`、`End`、`PageUp`、`PageDown`。
   - **Node VM 兼容性**：纯对象 Mock 通常没有 `closest` / `getAttribute`，需安全回退读取 `tagName`、`getAttribute?.("role")`、`role`、`hasAttribute?.("href")`。

4. **`_onKeyUp(e)` 防卡键不变量**：
   - 保持现有顺序不变：**先** `_allKeys.delete(keyCode)` 与 `_newKeys.delete(keyCode)`，**再**判断目标过滤与 `isBlocked()` 提前 `return`。

---

## 5. 改造项 3：`#TransparentTouchLayer` 防卡死加固（过渡期方案 A）

### 5.1 卡死根因
1. 当 `CommonConfirmPanel` 被 React Override 渲染在 `#tw-modal-root`（z-index 30）时，点击不会落到 `#TransparentTouchLayer`（z-index 15），透明层永久停留在 `pointerEvents = "auto"` 阻塞下层 Egret Canvas（z-index 0）。
2. 即使在纯旧面板模式下，用户通过键盘确认/取消、触发 `pointercancel`、窗口失焦或面板被外部关闭，也绕过了 `index.html` 中仅挂在 `#TransparentTouchLayer` 自身 `pointerdown`+`pointerup` 上的复位逻辑。

### 5.2 `Stages_DomHost` 统一托管（[DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts)）

> **Barrel 依赖核查**：`src/internal.ts` 中 `UiBridges_PanelOverrideRegistry`（L19）远早于 `Stages_DomHost`（L514），零循环依赖。

1. 扩展 `DomHostRuntimeAdapter`（可选或带默认实现，保护既有测试的局部 `setRuntimeAdapterForTest` 调用）：
   - `getTransparentTouchLayer?: () => DomHostElementLike | null`（默认 `document.getElementById(DOM_IDS.transparentTouchLayer)`）；
   - `addWindowCaptureListener?: (type: "pointerup" | "pointercancel" | "blur" | "keydown", listener: () => void) => () => void`（默认 `window.addEventListener(type, listener, true)`）。
2. 新增导出 API：
   - `armLegacyTransparentTouchLayer(): boolean`：
     - 若 `UiBridges_PanelOverrideRegistry.hasOverride("CommonConfirmPanel")` 为 `true`，或找不到 `#TransparentTouchLayer` 元素：立即调用 `disarmLegacyTransparentTouchLayer()` 并返回 `false`；
     - 否则置 `layer.style.pointerEvents = "auto"`，幂等挂载 `window` 捕获阶段的 `pointerup` / `pointercancel` / `blur` / `keydown` 兜底监听——任意事件触发即调用 `disarmLegacyTransparentTouchLayer()`（注：为兼容首次 `pointerdown` -> `pointerup` 的完整点击释放，监听触发时直接还原 `pointerEvents = "none"` 即可；同时注意若在 `pointerup` 时仍希望当前事件先命中透明层，监听挂在 `pointerup` 捕获阶段时使用 `queueMicrotask` 或冒泡阶段复位，确保 `pointerup` 不落空；`pointercancel`/`blur`/`keydown` 则立即复位）。
   - `disarmLegacyTransparentTouchLayer(): void`：
     - 卸载全部临时兜底监听；
     - 将 `#TransparentTouchLayer` 的 `style.pointerEvents` 恢复为 `"none"`（无元素时安全 no-op）。
   - `DomHost.install()` 返回的 `uninstall` 与 `resetForTest()` 均必须调用 `disarmLegacyTransparentTouchLayer()`。

### 5.3 `index.html` 与 6 处旧调用点收口
1. **[index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L291-L305)**：
   - 保持现有 CSS z-index 变量、`#TransparentTouchLayer` DOM 元素与顺序**完全不变**（确保 [canvas-surface-bridge.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/canvas-surface-bridge.test.mjs#L66-L95)、[compatibility.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/compatibility.test.mjs#L139)、[dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L194) 零破坏）；
   - 仅在现有 inline 脚本中追加 `pointercancel` 监听复位 `isDown = false; layer.style.pointerEvents = "none";`（双保险）。
2. **收口 6 处重复逻辑**：在 [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts) 新增共享助手（位于 `internalLegacy.ts` 侧，可直接访问 `Common_Model_CommonModel`、`GamePanels_Dict`、`GamePanels_Manager`、`Stages_DomHost`、`UiBridges_PanelOverrideRegistry`）：
   ```ts
   export async function runWithLegacyClipboardGesture(
       action: () => Promise<void> | void,
   ): Promise<void> {
       if (
           Common_Model_CommonModel.getIsTransparentTouchLayerTouched()
           || UiBridges_PanelOverrideRegistry.hasOverride("CommonConfirmPanel")
       ) {
           await action();
           return;
       }

       Stages_DomHost.armLegacyTransparentTouchLayer();
       const finish = async (invokeAction: boolean): Promise<void> => {
           Stages_DomHost.disarmLegacyTransparentTouchLayer();
           Common_Model_CommonModel.setIsTransparentTouchLayerTouched(true);
           if (invokeAction) {
               await action();
           }
       };
       GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
           getContent        : () => Lang_Utils.getText(Lang_TextType.TextType.A0979),
           getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.B0026),
           getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.B0026),
           showButtonClose   : false,
           callback          : () => finish(true),
           callbackOnCancel  : () => finish(true),
           callbackOnClose   : () => {
               Stages_DomHost.disarmLegacyTransparentTouchLayer();
           },
       });
   }
   ```
   - 用该助手替换全部 **6 处**直接写 `window.TRANSPARENT_TOUCH_LAYER.style.pointerEvents = "auto"` 的调用点：
     1. [UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts#L421-L440)（1 处）
     2. [BwMarkGridPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwMarkGridPanel.ts#L176-L195) & [L231–250](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwMarkGridPanel.ts#L231-L250)（2 处）
     3. [MeImportExportPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeImportExportPanel.ts#L110-L129) & [L169–188](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeImportExportPanel.ts#L169-L188) & [L225–244](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeImportExportPanel.ts#L225-L244)（3 处）
   - 若未来某处旧代码直接调用 `arm` 后 `CommonConfirmPanel` 被热切换为 override，因为 `window` 捕获兜底与 `disarm` 已到位，也不会卡死。

---

## 6. 改造项 4：`CanvasSurfaceBridge` Foreground / Modal 正交拆分（方案 B）

### 6.1 `UiBridges_CanvasSurfaceBridge`（[CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts)）

1. 扩展 `CanvasSurfaceSnapshot`（保持原有字段语义 100% 不变）：
   ```ts
   export type CanvasSurfaceSnapshot = Readonly<{
       isCanvasActive                 : boolean;
       isBoardActive                  : boolean;
       isMapPreviewActive             : boolean;
       activeLegacyForegroundPanelIds : readonly string[];
       activeLegacyModalPanelIds      : readonly string[];
       shouldYieldOpaquePage          : boolean; // isMapPreviewActive || activeLegacyForegroundPanelIds.length > 0
       shouldYieldOverlayInput        : boolean; // isMapPreviewActive || activeLegacyModalPanelIds.length > 0
       revision                       : number;
   }>;
   ```
2. 新增导出函数：
   - `setActiveLegacyModalPanelIds(panelIds: readonly string[]): CanvasSurfaceSnapshot`
   - `setActiveLegacyPanelIds(params: { readonly foregroundPanelIds: readonly string[]; readonly modalPanelIds: readonly string[] }): CanvasSurfaceSnapshot`
   - 两者均复用现有 `_normalizePanelIds`（过滤空串、去重、字典序排序、`Object.freeze`）与 `_areStringArraysEqual`（无语义变化时不涨 `revision`、复用旧数组引用）。

### 6.2 `GamePanels_Manager`（[Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts)）

1. 新增 `_modalExemptPanelIdSet = new Set<string>()` 与 `setModalExemptPanelIds(panelIds: readonly string[]): void`（与现有 `_yieldExemptPanelIdSet` / `setYieldExemptPanelIds` 对称）。
2. 将 `_syncLegacyForegroundPanelIds()` 升级为 `_syncLegacyPanelReport()`，单次遍历同时计算两个列表并原子写入：
   - 跳过条件：`entry.kind !== "legacy"`、`config.layer === Graphics_Constants.DisplayLayerId.Bottom`、`!panelId`；
   - 若 `!_yieldExemptPanelIdSet.has(panelId)`：推入 `foregroundPanelIds`；
   - 若 `!_yieldExemptPanelIdSet.has(panelId) && !_modalExemptPanelIdSet.has(panelId)`：推入 `modalPanelIds`；
   - 调用 `UiBridges_CanvasSurfaceBridge.setActiveLegacyPanelIds({ foregroundPanelIds, modalPanelIds })`。
3. `clearLegacyForegroundPanelReport()` 内部改为调用 `UiBridges_CanvasSurfaceBridge.setActiveLegacyPanelIds({ foregroundPanelIds: [], modalPanelIds: [] })`（保留原函数名兼容既有调用与单测，并可同时导出别名 `clearLegacyPanelReports`）。

### 6.3 `UiBridges_LegacyUiShell`（[LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)）

1. `install()`：
   - 保留 `GamePanels_Manager.setYieldExemptPanelIds(["BroadcastPanel"])`；
   - 新增 `GamePanels_Manager.setModalExemptPanelIds([...])`，精确包含以下 **15 个常驻非模态旧 HUD/顶底栏**：
     - **战局常驻 HUD（11 个）**：`MpwTopPanel`、`MpwSidePanel`、`SpwTopPanel`、`SpwSidePanel`、`RwTopPanel`、`HrwTopPanel`、`MeTopPanel`、`ActionPlannerPanel`、`BwTileBriefPanel`、`BwUnitBriefPanel`、`BwDamagePreviewPanel`
     - **大厅常驻条（3 个）**：`LobbyTopPanel`、`LobbyBottomPanel`、`LobbyTopRightPanel`
     - **全局常驻（1 个）**：`BroadcastPanel`
   - **严禁加入 `modalExemptPanelIds`**：`BwUnitActionsPanel`、`BwProduceUnitPanel`、以及所有菜单/确认/输入/选择器/详情弹窗（含 322 个启用 `_enableKeyEscapeToClosePanel()` 的面板）。
2. `uninstallForTest()`：在 `clearLegacyForegroundPanelReport()` 之前同步调用 `GamePanels_Manager.setModalExemptPanelIds([])` 与 `GamePanels_Manager.setYieldExemptPanelIds([])`。

### 6.4 `AppSessions_NavigationOverlayCoordinator`（[NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts)）

1. `_syncModalBlocker()`（L61）：
   ```ts
   const shouldHold = hasBlockingOverlay && (!_runtimeAdapter.getCanvasSurfaceSnapshot().shouldYieldOverlayInput);
   ```
2. `_onDomKeydown()`（L78）：
   ```ts
   if (surface.activeLegacyModalPanelIds.length > 0) {
       return;
   }
   ```

### 6.5 混跑期 4 种场景行为对照表

| 场景 | `activeLegacyForegroundPanelIds` | `activeLegacyModalPanelIds` | `shouldYieldOpaquePage` | `shouldYieldOverlayInput` | React 弹窗 `InputGate` | 按 `Escape` 行为 |
|------|----------------------------------|-----------------------------|-------------------------|---------------------------|------------------------|------------------|
| 战局常驻旧 HUD + React 覆盖弹窗 | 非空 | `[]` | `true`（不透明全屏 React 页让位） | `false` | **持有**（防点击穿透棋盘） | **关闭 React 弹窗** |
| 战局常驻旧 HUD + `MapPreviewHost` | 非空 | `[]` | `true` | `true`（由 preview 驱动） | 释放（让地图可拖动） | **关闭地图预览** |
| 战局常驻旧 HUD + 旧模态窗（如 `CommonConfirmPanel` / `BwUnitActionsPanel`） | 非空 | 非空 | `true` | `true` | 释放（让旧弹窗接收输入） | **交由旧弹窗处理** |
| 纯 React 页面（无旧前台面板、无预览） | `[]` | `[]` | `false` | `false` | **持有** | **关闭 React 弹窗** |

---

## 7. 改造项 5：Kestrel 原生 Ping/Pong 保活 + 服务端空闲兜底 + 客户端前后台心跳协同（方案 A）

### 7.1 职责分层与时序图

- **传输层保活与死链清理（含后台标签页 & Cloudflare ~100s 代理超时）**：完全交由 .NET 10 Kestrel 原生 RFC 6455 Ping/Pong（`KeepAliveInterval = 20s`、`KeepAliveTimeout = 15s`）承担；浏览器网络线程在 JS 节流/冻结时仍会自动回 Pong，死链在 `~35s` 内自动 `Abort()` 并触发 `updateOnLogout`。
- **服务端未登录空闲兜底**：`runIdleScanLoopAsync` 仅对**未登录连接**施加 `UnauthenticatedIdleTimeoutSeconds = 60u`（正常停留在登录页的前台客户端每 10s 会发心跳不会误踢；仅清理连上后静默不发业务帧的空连接）；对**已登录连接**默认 `AuthenticatedIdleTimeoutSeconds = 0u`（不按业务帧踢人）。
- **客户端业务心跳**：前台维持 `10s` 心跳 RPC（`9s` 超时）用于同步 `_serverTimestamp` 与探测半开异常；切后台（`GameHidden`）递增代次并暂停定时与超时自毁；切回前台（`GameShown`）立刻发起一次心跳追平时间并恢复定时。

```mermaid
sequenceDiagram
    participant Tab as "Browser JS (TimerModel)"
    participant Net as "Browser WS Stack"
    participant K as "Kestrel WebSocketMiddleware"
    participant S as "NetService IdleScanLoop"

    Note over Tab,S: 用户切换至后台标签页（JS setInterval 被节流至 >=60s）
    Tab->>Tab: GameHidden -> _heartbeatGeneration++, _isHeartbeatAnswered=true, clearInterval
    loop 每 20s（后台持续生效）
        K->>Net: RFC 6455 Ping
        Net-->>K: RFC 6455 Pong (15s Timeout 内响应)
        Note over K,S: 传输层存活；_lastActivityTimestamp 不变，已登录连接不踢人
    end

    Note over Tab,S: 用户 10 分钟后切回前台
    Tab->>Tab: GameShown -> 重建 10s 定时并立即发送心跳 RPC
    Tab->>K: [reqId][MsgCommonHeartbeat.C]
    K->>S: 刷新 _lastActivityTimestamp
    S-->>Tab: [reqId][MsgCommonHeartbeat.S] (追平 _serverTimestamp)

    Note over K,S: 若客户端断网/飞行模式无法回 Pong
    K->>Net: RFC 6455 Ping
    K--xK: 15s 未收到 Pong -> Abort WebSocket -> finally updateOnLogout
```

### 7.2 服务端精确改动（`TinyWarsGameServerCs`）

1. **[NetServiceOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetServiceOptions.cs)**：
   - 移除旧字段 `KeepAliveTimeoutSeconds = 20u`；
   - 新增以下 4 个字段：
     ```csharp
     public TimeSpan WebSocketKeepAliveInterval        { get; init; } = TimeSpan.FromSeconds(20);
     public TimeSpan WebSocketKeepAliveTimeout         { get; init; } = TimeSpan.FromSeconds(15);
     public uint     UnauthenticatedIdleTimeoutSeconds { get; init; } = 60u;
     public uint     AuthenticatedIdleTimeoutSeconds   { get; init; } = 0u;
     ```
2. **[NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs)**：
   - 暴露 `internal NetServiceOptions options => this._options;`；
   - 构造函数（L66–87）补充参数校验：
     - `WebSocketKeepAliveInterval` 必须为 `Timeout.InfiniteTimeSpan` 或 `> TimeSpan.Zero`；
     - `WebSocketKeepAliveTimeout` 必须为 `Timeout.InfiniteTimeSpan` 或 `>= TimeSpan.Zero`；
     - 若 `WebSocketKeepAliveTimeout != Timeout.InfiniteTimeSpan && WebSocketKeepAliveTimeout > TimeSpan.Zero`，则 `WebSocketKeepAliveInterval` 不得为 `Timeout.InfiniteTimeSpan` 或 `<= TimeSpan.Zero`。
   - `runIdleScanLoopAsync`（L515–529）：
     - 若 `UnauthenticatedIdleTimeoutSeconds == 0u && AuthenticatedIdleTimeoutSeconds == 0u`，直接 `return;`（不空转启动定时器）；
     - 循环内按连接认证状态区分阈值，并保留防 `uint` 下溢判断：
       ```csharp
       var isAuthenticated = this.CheckIsUserConnection(pair.Key);
       var timeoutSeconds  = isAuthenticated
           ? this._options.AuthenticatedIdleTimeoutSeconds
           : this._options.UnauthenticatedIdleTimeoutSeconds;
       if ((timeoutSeconds > 0u) && (currentTimestamp > last) && (currentTimestamp - last > timeoutSeconds)) {
           connection.close();
       }
       ```
3. **[NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L7-L10)**：
   ```csharp
   app.UseWebSockets(new WebSocketOptions {
       KeepAliveInterval = netService.options.WebSocketKeepAliveInterval,
       KeepAliveTimeout  = netService.options.WebSocketKeepAliveTimeout,
   });
   ```
   > **.NET 10 关键细节**（已在 `Microsoft.AspNetCore.WebSockets.xml` 实测确认）：`KeepAliveTimeout` 默认为 `Timeout.InfiniteTimeSpan`；只有同时设置正值 `KeepAliveInterval` **与**正值 `KeepAliveTimeout` 时，Kestrel 才会发送 **Ping** 帧并在超时无 Pong 时自动 `Abort()` 连接（否则仅发无超时 Pong，无法检测半开死链）。
4. **[LimiterAndIdleTimeoutTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/LimiterAndIdleTimeoutTests.cs)**：
   - 保留现有 `Limiter_ConcurrentCallsAreThreadSafe_AndRespectExactBurstAndRecoveryBounds`；
   - 将旧 `IdleTimeout_DisconnectsIdleConnection_WhileKeepingActiveConnectionAlive` 替换为两个精确用例：
     - **`WebSocketKeepAlive_AbortsUnresponsivePeer_WhileKeepingPongingIdleConnectionAlive`**：配置 `WebSocketKeepAliveInterval = 250ms`、`WebSocketKeepAliveTimeout = 400ms`、`UnauthenticatedIdleTimeoutSeconds = 0u`、`AuthenticatedIdleTimeoutSeconds = 0u`；
       - `pongingWs` 启动后台 `ReceiveAsync` 循环（使 `ClientWebSocket` 自动回复 Pong，零业务帧），验证持续存活 `> 1.8s` 且随后 RPC 心跳正常回包；
       - `deadWs` **不调用 `ReceiveAsync`**（模拟黑洞/断网无法回 Pong），验证在超时内被 Kestrel 自动断开（`getConnectionCount()` 降至 `1`）；并另验证已登录连接在 Ping/Pong 超时断开后触发 `updateOnLogout`。
     - **`IdleTimeout_DisconnectsOnlyUnauthenticatedSilentConnection_WhenAuthenticatedTimeoutDisabled`**：配置 `WebSocketKeepAliveInterval = Timeout.InfiniteTimeSpan`、`WebSocketKeepAliveTimeout = Timeout.InfiniteTimeSpan`、`UnauthenticatedIdleTimeoutSeconds = 1u`、`AuthenticatedIdleTimeoutSeconds = 0u`、`IdleScanInterval = 100ms`；
       - 一条未登录静默连接在约 1–2s 内被踢断；
       - 一条通过 `tryAddUserConnection` 绑定 userId 的已登录静默连接持续存活且后续心跳正常。
   - **注意**：检查 [KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs#L116) 及其他测试中对 `ws.Options.KeepAliveInterval = Timeout.InfiniteTimeSpan` 的客户端设置：对于需要测试 Kestrel 主动 Ping/Pong 的用例，只要客户端持续挂着 `ReceiveAsync` 即可响应服务端 Ping（`ClientWebSocket` 的 `KeepAliveInterval` 控制的是客户端主动发 Ping 的间隔，不影响回复服务端 Ping 的 Pong）。

### 7.3 客户端精确改动（`TinyWarsClientInVite`）

修改文件：[TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts)

1. 新增幂等与清理状态：`_isInitialized = false`、`_isConnected = false`、`_isGameHidden = false`、`_removeNotifyListeners: (() => void) | null = null`、`_serverTimeIntervalId: ReturnType<typeof setInterval> | null = null`，并暴露 `resetForTest()` 供单测隔离。
2. `init()` 幂等订阅 4 条事件：
   - `NetworkConnected` -> `_onNotifyNetworkConnected`
   - `NetworkDisconnected` -> `_onNotifyNetworkDisconnected`
   - `GameHidden` -> `_onNotifyGameHidden`
   - `GameShown` -> `_onNotifyGameShown`
   - 初始化 `_isGameHidden = Helpers_Compatibility.getIsGameHidden()`（注意 `src/internal.ts` 中 `Helpers_Compatibility` 位于 L384，早于 `Timer_TimerModel` L551，零 TDZ）。
3. 精确状态转移：
   - **`_onNotifyNetworkConnected()`**：
     - `_isConnected = true;`
     - `_clearHeartbeatInterval();`
     - `++_heartbeatGeneration;`
     - `_isHeartbeatAnswered = true;`
     - `_heartbeatCounter = 0;`
     - 若 `!_isGameHidden`：启动 `10s` 定时器并立即调用 `heartbeat()`；
     - 若 `_isGameHidden`：不启动后台定时器，待 `GameShown` 恢复。
   - **`_onNotifyNetworkDisconnected()`**：
     - `_isConnected = false;`
     - `++_heartbeatGeneration;`
     - `_clearHeartbeatInterval();`
   - **`_onNotifyGameHidden()`**：
     - `_isGameHidden = true;`
     - `++_heartbeatGeneration;`（丢弃切后台瞬间仍在途的心跳 RPC 回调）
     - `_isHeartbeatAnswered = true;`（避免残留 `false` 在切回前台第一拍误触发重连）
     - `_clearHeartbeatInterval();`
   - **`_onNotifyGameShown()`**：
     - `_isGameHidden = false;`
     - 若 `_isConnected && Networks_Manager.isConnected()`：
       - `_clearHeartbeatInterval();`
       - `++_heartbeatGeneration;`
       - `_isHeartbeatAnswered = true;`
       - 启动 `10s` 定时器并**立刻调用一次 `heartbeat()`**（保持 `_heartbeatCounter` 递增连续性，立即追平 `_serverTimestamp` 并探测链路是否已死）。
4. `heartbeat()` 保持现有超时与重连逻辑完全不变（确保现有 [timer-heartbeat.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/timer-heartbeat.test.mjs) 全部 5 个用例无缝通过）。
5. 注意：`TimerModel.ts` 在无 `GameHidden`/`GameShown` 触发的纯前台模式下，行为与改造前 100% 等价。

---

## 8. 分阶段实施清单（可直接按序执行）

### Phase 1：客户端运行时加固（纯前端）
1. `src/sounds/SoundPlayer.ts`：补齐 `AudioPlaybackSnapshot` `ExternalStore`、`_desiredBgmCode` 续播、`unlockFromUserGesture()`、`isAudioSupported()`、判空与 `.catch()`、`resetForTest()`。
2. `src/appSessions/AppCore.ts`：新增 `installAudioGestureUnlock` 与全局捕获级 `pointerdown`/`keydown`/`touchend` 解锁钩子，并在 `resetForTest()` 清理。
3. `src/users/views/UserLoginBackgroundPanel.ts` & `src/users/views/UserLoginPanel.ts`：删除仅用于 `Sounds_SoundPlayer.init()` 的旧触摸回调与冗余导入。
4. `src/helpers/NoSleep.ts`：替换为原生 Screen Wake Lock API，移除 `oldIOS` 刷新逻辑与 base64 `<video>` hack；在 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_EXACT` 加入 `'src/helpers/NoSleep.ts'`。
5. `src/keyboard/KbManager.ts`：增加 `e.defaultPrevented` 跳过与分级焦点过滤（文本输入 / 基础交互控件 / 复合控件），保持 `_onKeyUp` 先清键后过滤不变量。
6. `src/stages/DomHost.ts`、`index.html`、`src/uiBridges/LegacyUiShell.ts`、`src/users/views/UserLoginBackgroundPanel.ts`、`src/baseWar/view/BwMarkGridPanel.ts`、`src/mapEditors/views/MeImportExportPanel.ts`：落地 `armLegacyTransparentTouchLayer` / `disarmLegacyTransparentTouchLayer` / `runWithLegacyClipboardGesture`、`index.html` `pointercancel` 兜底，替换全部 6 处重复调用。
7. `src/uiBridges/CanvasSurfaceBridge.ts`、`src/gamePanels/Manager.ts`、`src/uiBridges/LegacyUiShell.ts`、`src/appSessions/NavigationOverlayCoordinator.ts`：正交拆分 `activeLegacyModalPanelIds` 与 `shouldYieldOverlayInput`，注册 15 个常驻非模态 `modalExemptPanelIds`。
8. 更新与新增客户端单元测试：
   - 同步更新 `tests/canvas-surface-bridge.test.mjs`、`tests/dom-host.test.mjs`、`tests/navigation-overlay-coordinator.test.mjs`、`tests/app-core-bootstrap.test.mjs`（适应新字段、新 `setModalExemptPanelIds`、`DomHost` 新方法与 `AppCore` 手势解锁清理）。
   - `tests/kb-manager.test.mjs`：新增 `defaultPrevented`、ARIA 输入角色、`<button>`/`<a>` 只跳过 `Enter`/`Space`（保留 `WASD`/`Q`/`E`/`Escape`）、复合控件 `role="slider"`/`"tab"` 跳过方向键（模拟无 `closest` 的纯对象 Mock）。
   - 新增/扩展音频与 `NoSleep` 测试：未初始化前 `playBgm` 记录目标并在首次手势 `unlockFromUserGesture()` 后自动续播、`suspended` 恢复与失败保留监听重试、不支持 `AudioContext` 时不反复弹 `A0196`、`NoSleep` 在无 `wakeLock` / `NotAllowedError` / 切后台释放 / `GameShown` 重申请 / `disable()` 竞态释放下零未捕获异常。
   - 新增 `#TransparentTouchLayer` 测试：React override `CommonConfirmPanel` 时跳过开启并直接执行回调；正常开启后 `pointercancel` / `blur` / `keydown` / `callbackOnClose` / `DomHost.uninstall` 均自动复位为 `pointerEvents = "none"`。

### Phase 2：双仓 WebSocket 后台保活与前后台心跳协同
1. 服务端 `Twgs.MainServer/src/Net/NetServiceOptions.cs`、`NetService.cs`、`NetEndpointExtensions.cs`：开启 Kestrel Ping/Pong（`20s` / `15s`）、移除 20s 业务踢人、新增未登录 `60s` 兜底与参数校验。
2. 服务端 `Twgs.MainServer.Tests/LimiterAndIdleTimeoutTests.cs`：重构为 Kestrel Ping/Pong 存活/死链踢断测试 + 未登录/已登录空闲兜底测试。
3. 客户端 `src/timer/TimerModel.ts`：接入 `GameHidden`/`GameShown`、幂等 `init()` 与 `resetForTest()`。
4. 客户端 `tests/timer-heartbeat.test.mjs`：保留全部 5 个既有断言并新增 4 个用例：
   - 切后台（`GameHidden`）暂停定时且丢弃在途超时，不触发断连自毁；
   - 切回前台（`GameShown`）保持 `_heartbeatCounter` 连续并立即发心跳追平 `_serverTimestamp`；
   - 后台期间已断开连接（`NetworkDisconnected`），切回前台不误发心跳；
   - 连接在后台期间发生时，不启动后台定时器，切回前台立即首包探测。

### Phase 3：全量回归与真实浏览器联调验收
1. **客户端全量验证**（`d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/infra-egret-boundary.test.mjs tests/local-settings-store.test.mjs tests/local-settings-controller.test.mjs tests/kb-manager.test.mjs tests/canvas-surface-bridge.test.mjs tests/compatibility.test.mjs tests/dom-host.test.mjs tests/navigation-overlay-coordinator.test.mjs tests/app-core-bootstrap.test.mjs tests/timer-heartbeat.test.mjs
   ```
   （以及 Phase 1 新增的测试文件与 `npm test` 全量回归 / `npm run build`。）
2. **服务端全量验证**（`d:\Project\TinyWars\TinyWarsGameServerCs`）：
   ```powershell
   dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal
   dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal
   ```
3. **6 项真实浏览器联调手测要点**：
   - 切走浏览器标签页 > 35 秒（覆盖旧 20s 阈值）再切回：无断线/重连 toast，时钟立即同步追平。
   - 模拟断网 / 飞行模式（或暂停 WS 流量）：服务端约 35 秒内断开死链并完成 `updateOnLogout`。
   - 刷新进入登录页后首次任意点击/按键：BGM 正常起播（无报错），点击登录后 Wake Lock 生效（控制台无 `unhandledrejection`）。
   - 战局内聚焦一个 `<button>`（如 HUD 按钮）后按 `Space` / `Enter` 不穿透触发棋盘操作，但按 `WASD` / `Q` / `E` 仍能正常移动光标与缩放。
   - 混跑态战局内（旧常驻 HUD 打开）通过 `NavigationStore.pushOverlay` 模拟打开阻塞 React 弹窗：底层棋盘点击被 `InputGate` 拦截，按 `Escape` 可直接关闭 React 弹窗；打开旧 `BwUnitActionsPanel` 或菜单时仍交由旧面板处理。
   - 触发旧剪贴板导入/导出操作：在 `pointercancel` 或 `CommonConfirmPanel` 被 override 时，`#TransparentTouchLayer` 的 `pointer-events` 始终回到 `none`，不阻塞棋盘交互。

#### Phase 3 验收记录（2026-12-26）
- **客户端自动化全量验证**（`TinyWarsClientInVite`，基于提交 `67482a2a` / `589f06e8`）：
  - `npm run check` (`tsc --noEmit`)：exit 0。
  - Phase 0A 聚焦测试（12 个测试文件）：**73 / 73 pass**。
  - `npm test`：**698 / 698 pass**。
  - `npm run testEgretCircleRef`：**7 / 7 pass**。
  - `npm run build` (`tsc && vite build`)：exit 0。
  - ESLint 检查 14 个 Phase 0A 改动 TS 文件：0 新增错误（仅既有未触碰项）。
- **服务端自动化全量验证**（`TinyWarsGameServerCs`，基于提交 `6d6e4919`）：
  - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit 0（0 警告，0 错误）。
  - `dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`：**65 / 65 pass**（含 `LimiterAndIdleTimeoutTests` 真实 Kestrel RFC 6455 Ping/Pong 保活、失联踢断 + `updateOnLogout` 与仅未登录空闲兜底）。
- **Chrome DevTools 联调验证**（`http://127.0.0.1:5173`，未登录或向线上 `wss://ws_legacy.tinywars.online` 发业务流量，无应用侧 `pageerror` / `unhandledrejection`）：
  - 启动与控制台卫生：通过（`#outLoadingLayer` 移除、Egret 登录画布正常渲染；仅预期中的离线 `wss://ws_legacy.tinywars.online/` 连接失败日志）。
  - 音频解锁与 BGM 续播：手势前 `{ isInitialized: false, isUnlocked: false, playingBgmCode: 0, desiredBgmCode: 10000 }`；经 `Escape` 按键及鼠标点击后达到 `{ isInitialized: true, isUnlocked: true, playingBgmCode: 10000, desiredBgmCode: 10000 }`，未复现挂死（注：自动化派发 `Escape` 会置位 `userActivation.hasBeenActive = true`，严格“非激活物理按键”场景仍建议人工按真实键盘复测）。
  - 原生 Screen Wake Lock 与显隐管线：`enable()` 后 `isEnabled() === true`、`isActive() === true`、页面 `<video>` 数量为 `0`，`disable()` 后均复位为 `false`；合成 `visibilitychange` 正确按序派发 `["GameHidden", "GameShown"]`（注：自动化切到 `about:blank` 标签页时 Chrome 未触发原生 `document.hidden = true`，物理切标签页自动重申请 Wake Lock 建议人工手测）。
  - `Keyboard_KbManager` 分级焦点过滤与 `defaultPrevented`：通过（`<button>` 拦截 `Space`/`Enter` 但放行 `W`/`Q`/`E`/`Escape`；`<input>` 拦截 `W`/`A`/`S`/`D`/`Space`/`Enter`；`role="slider"` 拦截 `Space`/`Enter`/`ArrowUp` 但放行 `W`；捕获阶段 `preventDefault()` 拦截 `'j'` 的 `keydown`）。
  - `CanvasSurfaceBridge` Foreground / Modal 拆分 + `InputGate` + `Escape`：通过（`LEGACY_MODAL_EXEMPT_PANEL_IDS` 共 15 项且不含 `BwUnitActionsPanel`/`BwProduceUnitPanel`；常驻 HUD 场景下 `shouldYieldOpaquePage === true`、`shouldYieldOverlayInput === false`，`InputGate` 持有且 `Escape` 关闭 React 覆盖层；叠加真实 `CommonConfirmPanel` 时 `shouldYieldOverlayInput === true`，`InputGate` 释放且 `Escape` 让位于旧弹窗）。
  - `#TransparentTouchLayer` 防卡死：通过（`z-index: 15`、初始 `pointer-events: none`；旧模式下开启后经 `pointercancel` 复位为 `none`；`CommonConfirmPanel` 被 override 时不 arm 且直接执行回调、`pointer-events` 保持 `none`）。
- **本地真机 `Twgs.MainServer` + MySQL 联调验证（2026-12-26，`ws://127.0.0.1:4000` / `DevelopmentA`）**：
  - **Chrome ⇄ 本地服务**：内存重定向至 `ws://127.0.0.1:4000` 后 `605ms` 完成 `tw-rpc-v1` 握手并同步服务端时钟，游客静默登录成功（`userId: 1000009`，进入 `Lobby`）；真机 `CanvasSurfaceBridge` 快照确认 `LobbyTopPanel`、`LobbyBottomPanel`、`LobbyTopRightPanel`（`Hud0` 层）均已从 `activeLegacyModalPanelIds` 豁免，而主页面 `LobbyPanel`（`Scene` 层）按设计保留非豁免；进入 `GameHidden` 态后 20s 时 `isConnected === true`、`disconnectCount === 0`，且后续数分钟内一直由 Kestrel Ping/Pong 保活至被逐出清理。
  - **RFC 6455 线级端到端验证（临时脚本执行后已删除）**：
    - **已登录 38s 零业务帧 Pong 保活**：在 `22.5s` 收到 Kestrel Ping 并回 Pong，38s 全程不断连，恢复后发送 `MsgCommonHeartbeat(101)` 正常回包（`counter: 101`, `timestamp: 1798266939`）。
    - **真实半开黑洞（停止回 Pong、保持 TCP）与 `updateOnLogout` 落库**：停止回 Pong 后 `21.99s` 收到未应答 Ping，`18.75s` 后被服务端强制断开（`totalBlackholeCloseSec: 40.74s`，`ECONNRESET`）；重连读取 `MsgUserGetPublicInfo`，`onlineTime` 由 `429` 增至 `508`（`+79s`，与 `38s + 40.74s` 吻合），实证 `GrainUser.updateOnLogout` 已持久化至 MySQL。
    - **未登录静默 Pong 连接空闲兜底**：在 `22.5s`、`45.0s` 收到 Kestrel Ping（`aliveAt25s: true`），于 `60.45s` 被 `runIdleScanLoopAsync` 清理断开。
    - （注：`MaxConnectionsPerUser = 5`，若同一账号仍存在其他活跃连接，`UserConnectionMap.removeByConnectionId` 按设计仅在最后一条连接断开时才结算 `onlineTime`。）
- **仅剩的可选桌面手测备注**：
  - 严格物理非激活 `Escape`/`Shift` 按键后点击音频解锁、以及物理切换浏览器标签页触发原生 `document.hidden = true` 确认 `WakeLockSentinel` 自动重申请。

---

## 9. 关键陷阱与不变量汇总（Pitfalls & Invariants）

1. **.NET 10 `WebSocketOptions` 必须同时设置 `KeepAliveInterval` 与 `KeepAliveTimeout`**：仅设 `KeepAliveInterval` 时（`KeepAliveTimeout` 默认 `Timeout.InfiniteTimeSpan`），Kestrel 只发送无超时 Pong，**无法检测半开死链**。
2. **服务端集成测试中 `ClientWebSocket` 需挂着 `ReceiveAsync` 才会自动回 Pong**：不调用 `ReceiveAsync` 的客户端模拟的是黑洞死链，切勿误用作“存活连接”。
3. **RFC 6455 Ping/Pong 不会刷新 `NetClientConnection._lastActivityTimestamp`**：已登录连接必须依靠 Kestrel Ping/Pong 保活，严禁在业务空闲扫描中对已登录连接设短超时。
4. **`TimerModel` 在 `GameHidden` 必须递增 `_heartbeatGeneration` 并置 `_isHeartbeatAnswered = true`**：否则切后台前仍在途的 9s RPC 回调/超时会污染状态，导致切回前台第一拍误杀健康连接。
5. **`Helpers_NoSleep` 切后台时浏览器会自动释放 `WakeLockSentinel`**：必须监听 `GameShown` 自动重申请；所有 `request()` / `release()` 必须包裹错误处理，绝不允许 `NotAllowedError` 冒泡到 `AppCore` 崩溃弹窗并私聊管理员。
6. **`Sounds_SoundPlayer.unlockFromUserGesture()` 仅在 `ctx.state === "running"`（或不支持音频）后才卸载全局捕获监听**：部分浏览器下 `keydown` 不足以解除音频挂起态，过早解绑会导致后续鼠标点击失去解锁机会。
7. **`Keyboard_KbManager` 对 `<button>`/`<a>` 只跳过激活键而非全部按键**：否则玩家点击任意战局 HUD 按钮后，`WASD`/`Q`/`E`/`Escape` 都会失效，破坏键盘操作流。
8. **`CanvasSurfaceBridge` 拆分后必须严控 `modalExemptPanelIds` 边界**：`BwUnitActionsPanel`、`BwProduceUnitPanel` 与所有 322 个启用 `Escape` 关闭的菜单/弹窗**严禁**列入豁免名单。
9. **`#TransparentTouchLayer` 保留 `index.html` 既有 DOM 骨架与 z-index 15 顺序**：避免破坏现有 3 个结构断言测试；`CommonConfirmPanel` 的 `callback`、`callbackOnCancel`、`callbackOnClose` 全部路径均需保证 `disarmLegacyTransparentTouchLayer()`。
10. **保持 `src/internal.ts` 无 TDZ 与零反向依赖**：`NoSleep.ts` 不得在模块顶层访问 `Notifications_Dispatcher`；所有核心模块改动继续通过 `tests/internal-modules.test.mjs` 与 `tests/infra-egret-boundary.test.mjs`。
