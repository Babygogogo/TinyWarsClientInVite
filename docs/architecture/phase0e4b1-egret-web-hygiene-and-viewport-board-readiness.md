# Phase 0E-4b1：Board / Egret 运行态净化、Resize/DPR 同步与 `"viewport"` 棋盘就绪设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4b1**（将 `Ui_Utils_UiSizerHelpers.init()` 幂等化并上移至 `Stages_StageManager.init()`、彻底剥离 `LegacyUiShell` 对 `UiSizerHelpers` 的依赖、净化 `src/egret/Web.ts` 全部 5 项 DOM/Lifecycle/`HTMLInput`/`WebTouchHandler` 副作用与 IE9 `document.write` 死分支、用 `ResizeObserver`（回退 `window.resize`）+ `rAF` 合帧 + 动态 DPR（含 `matchMedia`）替代 300ms 防抖与启动期一次性 DPR 锁定、消除双重 WebGL Backing Buffer 分配、修复 `StageManager.getCanvasBoundingClientRect()` 停帧过期缓存、保持默认 `"legacyScaled"` 不变并新增 `StageManager.getViewportVisualScale()` 一次性校准 `"viewport"` 模式下 4 处棋盘/天气/震动/常驻文字参数，以及零白名单 AST 守卫、2 套新建单测、既有测试扩展适配与真实 Chrome 4 场景 E2E 验收）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-29 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；Phase 1～4 已全部实施、验证并记录验收结果（见 §7「Phase 4 验收结果记录」）。
>
> **前置阶段**：`0A`～`0E-4a2`、`0D-1`～`0D-5c` 已完成（Client `14d99a39` / Server `b4df44d3` / Externals `a62d5bd6e`）。
>
> **后续关联文档**：
> - `0E-4b2`：Core 混跑桥接 `AppUiBridge.setBaseHandler`（防 `LegacyUiBridgeAdapter` 清空 React `_patchStack`）、捕获期 `Escape` 与 `KbManager`/`WarInputController` 焦点及修饰键过滤、`SpriteManifest` 解析 `meta.sheetsize` + 响应式订阅快照 + 动画元数据、`SoundPlayer` 边界修复、高频 Core Store 补缺（`Timer_TimerModel`、`PanelOverrideRegistry`、`AuthUserStore` 漏投影切片等），以及 `utils/publisher/index.js` / `eslint.config.ts` / `index.html` 工程预整备。
> - `0D-6a`：Kestrel 共享 CORS + `GET /healthz` + `GET /api/bootstrap` + `GET /api/config/{ver}.bin` 及前端脱钩静态 `.bin` 打包。
> - `0D-6b`：多标签会话一致性、`LogoutTypeId` 扩充、GM 封号撤会话、`MsgCommonServerDisconnect` 恢复策略、`BroadcastChannel` 跨 Tab 同步与 `IndexedDbAccessor` 缓存一致性/连接健康态 Store。

---

## 1. 背景、实测缺口审计、已锁定决策与非目标

### 1.1 已核实代码缺口（6 项）

基于 `src/`、`tests/` 与 `index.html` 当前源码核实，在迈向 React-First 启动（纯 React 壳跳过 `LegacyUiShell` 直接按需懒装 `BoardRuntime`）与未来 `"viewport"` 适配模式前，Board / Egret 渲染层存在以下 6 个实测缺口：

| # | 缺口 | 实测证据位置 | 后果 |
| :-: | :--- | :--- | :--- |
| 1 | **`UiSizerHelpers.init()` 错挂在 Legacy 壳内且无幂等/清理** | [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L16), [L132](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L132) 是全仓唯一调用点；[UiSizerHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/utils/UiSizerHelpers.ts#L20-L22) 无幂等保护与 `resetForTest()` | 未来 React-First 跳过 `LegacyUiShell` 直接 `ensureBoardLoaded()` 进战局或开全屏 `MapPreview` 时，`WarView`、`UiZoomableMap`、`MapPreviewHost`、`Weathers_View` 依赖 `width/height: { percentage: 100 }` 的自动尺寸计算永远不会运行，棋盘保持 `0×0`。 |
| 2 | **`Egret_Web` 残留 5 处 DOM / Lifecycle / Input / Touch 副作用（另含 IE9 `document.write` 死分支）** | ① [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2163-L2172) `attachCanvas()` 强写 `container.style.position = "absolute"` 覆盖 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L40) 的 `position: fixed; inset: 0;`<br>② [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L188-L244), [L2115](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2115) `WebLifeCycleHandler` 注册不可卸载的重复 `focus`/`blur`/`pageshow`/`pagehide`/`visibilitychange`，且 QQ 浏览器下覆写 [Compatibility.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Compatibility.ts#L176-L195) 已安装的 `postX5GamePlayerMessage`<br>③ [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L334), [L2132-L2138](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2132-L2138) `initOrientation()` 挂不可卸载 `orientationchange` + 350ms 定时器派发零消费方事件<br>④ [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1463-L1520), [L2127](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2127) `HTMLInput._initStageDelegateDiv()` 无条件注入 `#StageDelegateDiv`/`#egretTextarea`/`#egretInput` 与 `canvas` click 监听（全仓输入走 `UiTextInput`，零 `HTML5StageText`）<br>⑤ [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1650-L1685) `WebTouchHandler.addTouchListener()` 仅剩死 non-passive `touchmove`（`TouchHandler.onTouchMove` 因无 `touchDownTarget` 永远早退，唯一起效的是无视 `InputGate` 的 `preventDefault`，且与 [PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L184) 的 `touchAction = "none"` 重复）<br>⑥ [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1832-L1860) 含历史 IE9 `document.write()` 死分支 | DOM 污染、不可卸载全局监听泄漏、QQ 浏览器前后台回调被覆盖、Chrome 控制台报 non-passive `touchmove` 警告，且 `.egret-player` 定位被引擎内联样式破坏。 |
| 3 | **Resize 300ms 防抖错位与启动期一次性 DPR 锁定** | [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L336-L340), [L508-L511](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L508-L511) 使用 `window.setTimeout(doResize, 300)`；[Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L306-L317) 仅在 `runEgret()` 读取一次 `window.devicePixelRatio` 写入 `DisplayList.$canvasScaleFactor` | 未来 React HUD（CSS 即时重排）与 WebGL 棋盘 / `BoardCameraBridge` 网格锚点浮层在窗口缩放时存在长达 300ms 肉眼可见错位；桌面浏览器缩放（如 125%/150%）或跨 HiDPI 显示器拖动后画面变糊。 |
| 4 | **双重 WebGL Backing Buffer 分配与零尺寸守卫缺失** | [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2207-L2212) 在 `updateScreenSize()` 先赋 `canvas.width/height = stageWidth/Height`，随后 `player.updateStageSize()`（[Sys.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L694-L705) → `DisplayList.setClipRect` [L554-L556](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L554-L556) → `WebGLRenderBuffer.resize` [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L4058-L4080) → `Sys.resizeContext` [Sys.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L89-L110)）再次改为 `stageWidth * canvasScaleX` | 每次 resize 重置两次 WebGL 缓冲并多清屏一次；未对 `stageWidth`/`stageHeight`/`displayWidth`/`displayHeight` `<= 0` 早退保护除零与 `NaN` transform；小数 DPR 下 `width * canvasScaleX` 未取整易引发冗余尺寸比对抖动。 |
| 5 | **`StageManager.getCanvasBoundingClientRect()` 停帧期返回过期缓存** | [StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L39), [L79-L85](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L79-L85), [L176-L179](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L176-L179) 依赖 `Egret_Egret.startTick(_resetCanvasBoundsUpdated)` 清零 `_canvasBoundsInfo.isUpdated` | `startTick` 仅在 `EgretHost` 持有渲染租约（`activeRenderLeaseCount > 0` / `isRenderLoopAttached === true`）时推进；停帧期间 `.egret-player` 布局改变且未触发 `Stage.RESIZE` 时，`getCanvasBoundingClientRect()` 永久返回旧 `DOMRect`。 |
| 6 | **`"viewport"` 模式下 4 处棋盘/效果参数存在 `960×540` 隐式假设** | ① [UiZoomableComponent.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiZoomableComponent.ts#L16), [L375-L377](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiZoomableComponent.ts#L375-L377) 硬编码 `MAX_CONTENT_SCALE = 6`<br>② [WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L35-L79), [L207-L219](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L207-L219), [L350-L355](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L350-L355) 默认 `PADDINGS`（`left: 150, right: 150`）与 `CENTRAL_PADDING = 120`<br>③ [weathers/View.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/weathers/View.ts#L168-L318) 粒子数按 `getUnscaledWidth() * DENSITY`、固定 `1px` 雨线宽与像素速度<br>④ [WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L130-L132), [L408-L440](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L408-L440) 震动 `maxOffset = 5` 与 `_labelPersistentText` 字号 `12` / `strokeWidth = 2` / `y = 60` | 切换 `"viewport"` 模式（`1 stage unit ≈ 1 CSS px`）后：1080p 最大缩放减半（4K 减为 1/4）；`390×844` 窄屏默认左右 padding 合计 `300px` 只剩 `90px` 棋盘宽度；1080p/4K 天气粒子翻倍/四倍偏密偏细且下落变慢；震动偏弱、常驻文字偏小。 |

> [!NOTE]
> 经全仓扫描确认：`StageDelegateDiv`、`egretInput`、`egretTextarea`、`HTML5StageText`、`HTMLInput`、`ORIENTATION_CHANGE`、`WebLifeCycleHandler`、`userTyping`、`DEACTIVATE`/`ACTIVATE` 在业务层（`src/` 除 `src/egret/` 外）均**零消费方**；`WebTouchHandler` 仅被 [PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L175), [L970](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L970) 消费 `getLocation(e)`，被 [StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts) / [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2244) 与单测消费 `updateScaleMode()` / `$updateMaxTouches()`。

### 1.2 已锁定决策表（2026-12-29，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`UiSizerHelpers.init()` 归属与生命周期** | **方案 A** | 上移至 `Stages_StageManager.init()`（与 `PointerInput.enable()`、10 层 `UiLayer`、`ScreenAdapter` 统一绑定 Stage 生命周期）；`UiSizerHelpers` 补 `_isInitialized` 幂等锁、`isInitialized()` 与 `resetForTest()`（调用 `Timer_TimerModel.removeTickCallback` 并清空 `AutoSizerInfoDict`）；`StageManager.resetForTest()` 对称调用 `UiSizerHelpers.resetForTest()`；从 `LegacyUiShell.install()` 移除导入与调用。 |
| **决策 2：`Egret_Web` 副作用净化策略** | **方案 A（彻底直接净化）** | 保留 `.egret-player` `position: fixed`（`attachCanvas` 仅在计算定位为 `"static"` 时设 `"relative"`）；跳过 `WebLifeCycleHandler`（消除重复全局监听与 QQ 浏览器 `postX5GamePlayerMessage` 覆写）、跳过 `initOrientation()`（不再挂无用 `orientationchange`）、跳过 `HTMLInput._initStageDelegateDiv()`（零 DOM 注入与 `canvas` click 监听）、移除 `WebTouchHandler` 死 non-passive `touchmove`（完整保留 `getLocation`/`updateScaleMode`/`$updateMaxTouches`）；同步将 `WebCapability.injectUIntFixOnIE9()` 置为 no-op。 |
| **决策 3：Resize 同步、动态 DPR 与 `DOMRect` 缓存** | **方案 A** | 用 `ResizeObserver`（不可用时回退 `window.resize`）+ `rAF` 合帧替代 300ms `setTimeout`；`runEgret()` 记录 `canvasScaleFactorResolver` 并监听 `matchMedia("(resolution: <dpr>dppx)")` 触发动态重算 `DisplayList.$canvasScaleFactor`；移除 `WebPlayer.updateScreenSize()` 冗余 `canvas.width/height` 预赋，补零尺寸早退与布局签名去重，并在 `DisplayList.setClipRect` 整数取整物理像素；`StageManager.getCanvasBoundingClientRect()` 在 `!isRenderLoopAttached` 时绕过帧缓存直读最新 `DOMRect`，并提供 `invalidateCanvasBoundsCache()`。 |
| **决策 4：`screenAdapterMode` 默认策略与 `"viewport"` 参数校准** | **方案 A** | 混跑期全局默认**保持 `"legacyScaled"` 不变**（499 份旧 `.exml` 基于 `960×540` 设计坐标）；在 `StageManager` 新增 `calculateViewportVisualScale()` 与 `getViewportVisualScale()`（`"legacyScaled"` 恒返 `1`，`"viewport"` 返 `Math.max(1, Math.min(w/960, h/540))`），一次性校准 `UiZoomableComponent` 缩放上限、`WarView` 默认 Padding / Focus 窄屏钳制、`WarView` 震动与常驻文字、`Weathers_View` 雨雪沙尘粒子密度/尺寸/摆幅/速度共 4 处。 |
| **决策 5：测试守护、单测拆分与真机 E2E** | **方案 A** | 在 `infra-egret-boundary.test.mjs` 新增零白名单 AST 守卫禁止 `LegacyUiShell.ts` 引用 `Ui_Utils_UiSizerHelpers`（附正负合成用例）；新建 `tests/egret-web-hygiene.test.mjs` 与 `tests/viewport-board-calibration.test.mjs`；扩展 `stage-screen-adapter.test.mjs` 并适配 `screen-orientation` / `egret-host` / `app-core-bootstrap` / `dom-host` / `legacy-runtime`；完成真实 Chrome（`chrome-devtools-local` MCP）4 场景 E2E（覆盖 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss`，不新增 `src/react/**`。
- **不切换** `StageManager` 默认 `screenAdapterMode`（必须保持 `"legacyScaled"`，否则破坏 499 份旧 `.exml`）。
- **严禁**将 [DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts#L385-L400) 隐藏画布的方式从 `visibility: hidden` 改为 `display: none`（`WebPlayer.updateScreenSize()` 遇 `0×0` 会早退并使舞台保持 `0×0`）。
- **不修改** `src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序。
- **不触碰** `DomainReadModelRegistry`（严格保持 **`84` 项**）、客户端 Push 监听（严格保持 **`23` 文件 / `97` 条唯一 Push**）与 `CommonBlockPanel` AST 守卫（严格保持 **`8` 文件白名单**）。
- **不涉及** `0E-4b2`（`AppUiBridge.setBaseHandler`、`Escape`/快捷键焦点隔离、`SpriteManifest`、`SoundPlayer`、`publisher`/`eslint`/`index.html`）、`0D-6a`、`0D-6b`。
- **不修改** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、任何 `.exml`、`AllSkins.json`、`default.res.json`、`index.html`、`vite.config.ts`、`AGENTS.md` 或根 `README.md`。
- **不手改** 任何生成产物；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件清单、Tri-barrel 核验与目标架构图

### 2.1 受影响文件精确审计表

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Board | 7 | [src/ui/utils/UiSizerHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/utils/UiSizerHelpers.ts)<br>[src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts)<br>[src/egret/Sys.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L554-L556)<br>[src/stages/StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts)<br>[src/ui/components/UiZoomableComponent.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiZoomableComponent.ts)<br>[src/baseWar/view/WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts)<br>[src/weathers/View.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/weathers/View.ts) | `UiSizerHelpers` 幂等化与清理；`Web.ts` 5 项净化 + `ResizeObserver`/`rAF` + 动态 DPR + 单次 buffer 缩放；`Sys.ts` `DisplayList.setClipRect` 物理像素取整；`StageManager` 托管 `UiSizerHelpers`、停帧安全 `DOMRect`、`getViewportVisualScale()`；`UiZoomableComponent`/`WarView`/`Weathers_View` 4 处 `"viewport"` 校准 |
| 修改 Legacy | 1 | [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L16), [L132](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L132) | 移除 `Ui_Utils_UiSizerHelpers` 导入与 `init()` 调用 |
| 新建测试 | 2 | `tests/egret-web-hygiene.test.mjs`<br>`tests/viewport-board-calibration.test.mjs` | 覆盖 `Web.ts` 净化/Resize/DPR/Buffer 与 4 处 `"viewport"` 棋盘校准 |
| 扩展/适配测试 | 7 | [tests/stage-screen-adapter.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/stage-screen-adapter.test.mjs)<br>[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L1348-L1613)<br>[tests/screen-orientation.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/screen-orientation.test.mjs)<br>[tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs#L149-L178)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L1623), [L1764](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L1764)<br>[tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L729), [L928](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L729)<br>[tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs#L311-L315) | 详见 §6.1 测试矩阵 |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）零改动；`src/stages/BoardRuntime.ts`、`src/stages/EgretHost.ts` 与 `src/stages/DomHost.ts` 亦无需改动。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下相关导出在 [src/internalBoard.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalBoard.ts) 中的精确行号已核实：

- L10：`export * as Egret_Web from "./egret/Web.ts";`
- L16：`export * as Stages_EgretHost from "./stages/EgretHost.ts";`
- L21：`export * as BaseWar_View_WarView from "./baseWar/view/WarView.ts";`
- L28：`export * as Stages_StageManager from "./stages/StageManager.ts";`
- L38：`export * as Ui_Components_UiZoomableComponent from "./ui/components/UiZoomableComponent.ts";`
- L67：`export * as Ui_Utils_UiSizerHelpers from "./ui/utils/UiSizerHelpers.ts";`
- L74：`export * as Weathers_View from "./weathers/View.ts";`

**零 TDZ 保证**：`StageManager` 仅在 `init()` / `resetForTest()` 函数体内调用 `Ui_Utils_UiSizerHelpers`，`getCanvasBoundingClientRect()` 函数体内调用 `Stages_EgretHost.getSnapshot?.()`；`UiZoomableComponent`、`WarView`、`Weathers_View` 均仅在方法/构造函数运行期内调用 `Stages_StageManager.getViewportVisualScale()` / `getScreenAdapterMode()`，模块顶层零前向运行时依赖。

### 2.3 目标架构拓扑与 Resize / DPR / `DOMRect` 同步时序图

```mermaid
flowchart TD
    subgraph Browser["浏览器宿主环境"]
        RO["ResizeObserver (回退 window.resize)"]
        MM["matchMedia resolution dppx"]
        RAF["requestAnimationFrame 合帧"]
        DOM["DOM: .egret-player (保留 position: fixed)"]
    end

    subgraph Board["Board 层 (src/internalBoard.ts)"]
        EW["Egret_Web (净化后: 无 Lifecycle/Orientation/HTMLInput/死 touchmove)"]
        WP["WebPlayer.updateScreenSize() (动态 DPR + 零尺寸早退 + 单次 buffer + 签名去重)"]
        DL["Egret_Sys.DisplayList.setClipRect() (整数 backing pixel)"]
        SM["Stages_StageManager (init/reset 托管 UiSizerHelpers + 停帧安全 DOMRect + visualScale)"]
        USH["Ui_Utils_UiSizerHelpers (幂等 init + resetForTest)"]
        EH["Stages_EgretHost (isRenderLoopAttached)"]
        UZC["UiZoomableComponent (MAX_CONTENT_SCALE * visualScale)"]
        WV["WarView (窄屏 Padding/Focus 钳制 + 震动/文字缩放)"]
        WTV["Weathers_View (粒子密度 / visualScale + 尺寸/速度缩放)"]
    end

    subgraph Legacy["Legacy 层 (src/internalLegacy.ts)"]
        LUS["LegacyUiShell (zero Ui_Utils_UiSizerHelpers)"]
    end

    DOM --> RO
    RO --> RAF --> EW
    MM --> EW
    EW --> WP --> DL --> SM
    SM --> USH
    EH --> SM
    SM --> UZC
    SM --> WV
    SM --> WTV
    LUS -.->|"仅调 EgretHost.boot()，不再触碰 UiSizerHelpers"| EH
```

```mermaid
sequenceDiagram
    participant B as "ResizeObserver / matchMedia"
    participant W as "Egret_Web (WebMiscHelper)"
    participant P as "WebPlayer"
    participant S as "DisplayList / WebGLBuffer"
    participant M as "StageManager"
    participant V as "WarView / Weathers_View"

    B->>W: "容器尺寸变化 或 DPR 变更"
    W->>W: "scheduleUpdateAllScreens() (同帧 rAF 合帧，替代 300ms setTimeout)"
    opt "DPR 变更"
        W->>W: "重绑新 dppx matchMedia 监听"
    end
    W->>P: "updateScreenSize()"
    P->>P: "读取 boundingClientRect (0x0 早退) & 重算 canvasScaleFactor"
    P->>P: "计算 stageSize / displaySize / canvasScaleX/Y (任一 <= 0 早退)"
    alt "布局签名完全未变"
        P-->>W: "跳过冗余 updateStageSize 与 buffer 分配"
    else "任一尺寸/DPR/旋转/偏移变化"
        P->>S: "仅经 updateStageSize() -> setClipRect() 单次 resize (Math.round 取整)"
        S->>M: "dispatch Stage.RESIZE"
        M->>M: "清零 _canvasBoundsInfo.isUpdated & 刷新 10 层 UiLayer"
        M->>V: "通知监听方：无 customPadding 时更新 Padding/Focus/常驻文字 & 重算天气粒子"
        P->>P: "置 RenderHelper.$requestRenderingFlag = true"
    end
```

---

## 3. 改造项 1：`UiSizerHelpers` 幂等化、生命周期上移至 `StageManager` 与 `LegacyUiShell` 剥离

### 3.1 [src/ui/utils/UiSizerHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/utils/UiSizerHelpers.ts#L20-L22)

1. 新增模块私有状态 `let _isInitialized = false;`。
2. 导出 `isInitialized(): boolean` 返回 `_isInitialized`。
3. 幂等化 `init(): void`：
   ```ts
   export function init(): void {
       if (_isInitialized) {
           return;
       }
       _isInitialized = true;
       Timer_TimerModel.addTickCallback(applyAutoSizerInfoDict, -1);
   }
   ```
4. 新增 `resetForTest(): void`（配合 [TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts#L131-L141) 既有 `removeTickCallback`）：
   ```ts
   export function resetForTest(): void {
       if (_isInitialized) {
           _isInitialized = false;
           Timer_TimerModel.removeTickCallback?.(applyAutoSizerInfoDict);
       }
       AutoSizerInfoDict.clear();
   }
   ```

> [!NOTE]
> `applyAutoSizerInfoDict()`（L158–L185）本身在 `!AutoSizerInfoDict.size` 时立即早退，因此即便 `StageManager` 尚未挂接任何 `WarView` 也不会造成每帧开销；但 `UiSizerHelpers` 在 `StageManager.init()` 激活后，只要纯 React 壳跳过 `LegacyUiShell` 直接懒装 `BoardRuntime` 并挂载 `WarView` / `MapPreviewHost` / `Weathers_View`，下一帧即可正确计算 `100%` 尺寸。

### 3.2 [src/stages/StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L32-L58) & [L158-L174](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L158-L174)

- 从 `../internalBoard.ts` 新增导入 `Ui_Utils_UiSizerHelpers`。
- 在 `init()` 中紧随 `Helpers_PointerInput.enable();`（L41）之后调用：
  ```ts
  Ui_Utils_UiSizerHelpers.init();
  ```
- 在 `resetForTest()` 中对称调用：
  ```ts
  Ui_Utils_UiSizerHelpers?.resetForTest?.();
  ```
  使用可选链以兼容隔离 VM 测试中精简构造的 mock，并确保每次重置后 `AutoSizerInfoDict` 清空、`_isInitialized` 归位且 tick 回调不泄漏。

### 3.3 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L16), [L132](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L132)

- 删除 L16 的 `Ui_Utils_UiSizerHelpers` 导入。
- 删除 L132 的 `Ui_Utils_UiSizerHelpers.init();` 调用。
- 由 §6.1 中的零白名单 AST 守卫永久锁死 `LegacyUiShell.ts` 不得重新引用 `Ui_Utils_UiSizerHelpers`。

---

## 4. 改造项 2：`Egret_Web` 副作用净化、`ResizeObserver`/`rAF`、动态 DPR 与单次 Buffer 缩放

### 4.1 5 项副作用精确净化（[src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts)）

| # | 位置 | 改造要点 |
| :-: | :--- | :--- |
| 1 | `WebPlayer.attachCanvas()`（[L2163-L2172](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2163-L2172)） | 移除无条件 `style.position = "absolute";`；仅当读取 `window.getComputedStyle?.(container)?.position`（缺失时退回 `container.style.position`）严格等于 `"static"` 或空串（且未显式声明非 static 定位）时才设为 `"relative"`，保留 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L40) 的 `.egret-player { position: fixed; inset: 0; }`；保留 `style.overflow = "hidden";`。 |
| 2 | `WebLifeCycleHandler`（[L188-L244](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L188-L244), [L2115](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2115)） | 从 `WebPlayer.init()` 移除 `Egret_Lifecycle.addLifecycleListener(WebLifeCycleHandler);`；保留导出函数签名并标注 `@deprecated`，确保运行期零调用、零重复 `focus`/`blur`/`pageshow`/`pagehide`/`visibilitychange` 注册、零覆写 QQ 浏览器 `postX5GamePlayerMessage`。 |
| 3 | `WebPlayer.initOrientation()`（[L334](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L334), [L2132-L2138](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2132-L2138)） | 从 `runEgret()` 移除 `player.initOrientation();` 调用；保留空方法体（不再注册不可卸载的 `orientationchange` 监听与 350ms `setTimeout`）。 |
| 4 | `HTMLInput`（[L1451-L1462](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1451-L1462), [L2116, L2126-L2127](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2116-L2127)） | 从 `WebPlayer.init()` 停止调用 `$cacheTextAdapter(webInput, stage, container, canvas);`（彻底消除 `#StageDelegateDiv`、`#egretTextarea`、`#egretInput` 注入及 `canvas` `click` 监听）；保留 `this.webInput = new HTMLInput();` 无 DOM 空壳以兼容既有接口引用，并在 `HTMLInput.$updateSize()` 开头补充守卫 `if (!this.canvas || !this.StageDelegateDiv) { return; }`。 |
| 5 | `WebTouchHandler`（[L1639-L1685](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1639-L1685)） | `addListeners()` / `addTouchListener()` 不再向 `canvas` 注册死 non-passive `touchmove` 监听；**完整保留** `getLocation()`、`updateScaleMode()`、`$updateMaxTouches()` 与 `this.touch` 实例以兼容 `Helpers_PointerInput` 与单测。 |
| 6 | `WebCapability.injectUIntFixOnIE9()`（[L1832-L1860](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1832-L1860)） | 将历史 IE9 `document.write()` 死分支置为 no-op，彻底消除模块加载期危险 API 残留（保留方法签名兼容导出）。 |

### 4.2 `ResizeObserver` + `rAF` 合帧 + 动态 DPR（`matchMedia`）与可清理句柄

在 `WebMiscHelper`（[L513-L532](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L513-L532)）中新增可清理的屏幕观察与 DPR 解析机制：

1. **DPR 解析器缓存**：
   - 新增私有/静态字段 `canvasScaleFactorResolver: (() => number) | null = null` 与 `resolveCanvasScaleFactor(): number | null`。
   - `runEgret()` 按既有优先级构建解析器：
     1. 若 `options.canvasScaleFactor` 为正有限数 → 恒返回该值；
     2. 否则若传入 `options.calculateCanvasScaleFactor` → 调用 `options.calculateCanvasScaleFactor(Egret_Sys.RenderHelper.canvasHitTestBuffer!.context)`；
     3. 否则 → 返回 `(window.devicePixelRatio || 1) / backingStore`。
   - `resolveCanvasScaleFactor()` 若结果非有限数或 `<= 0`，返回 `null`（避免覆盖既有合法值）。
2. **合帧调度 `scheduleUpdateAllScreens()`**：
   - 移除 `WebMiscHelper.resizeTimer` 300ms `setTimeout(doResize, 300)`。
   - 新增 `pendingResizeRafId: number | null = null` 与 `pendingResizeTimerId: number | null = null`：
     - 同一帧内多次回调仅排入 **1 次** `window.requestAnimationFrame`（若 `requestAnimationFrame` 不可用则回退 `window.setTimeout(..., 16)`）；
     - 回调触发时先清空挂起 ID，再调用 `updateAllScreens()`。
3. **容器观察与 `window.resize` 回退**：
   - 若存在 `.egret-player` 容器且 `typeof ResizeObserver === "function"`：创建单一 `ResizeObserver(() => WebMiscHelper.scheduleUpdateAllScreens())` 并 `observe` 全部容器；**注意**：`ResizeObserver.observe()` 注册后浏览器会异步投递一次初始回调，但因 `WebPlayer.updateScreenSize()` 具备布局签名去重（见 §4.3），初始未变尺寸的回调将零成本跳过。
   - 若 `typeof ResizeObserver !== "function"`（老环境或极简测试环境）：回退绑定 `window.addEventListener("resize", _onWindowResizeFallback)` 并记录清理闭包。
4. **动态 DPR `matchMedia` 监听**：
   - 新增 `watchDevicePixelRatio()`：先清理上一代 `MediaQueryList` 监听；若 `typeof window.matchMedia !== "function"` 则跳过。
   - 读取 `const dpr = window.devicePixelRatio || 1;`，构造 `const mql = window.matchMedia(\`(resolution: ${dpr}dppx)\`);`；
   - 监听 `"change"`（兼容 `addEventListener("change", onDprChange)` 与旧版 `addListener(onDprChange)`），触发后先重绑新 DPR 的 `matchMedia`（确保支持 `1x → 1.5x → 2x → 1x` 连续多次切换），再调用 `WebMiscHelper.scheduleUpdateAllScreens()`。
   - **测试红线兼容**：[egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs#L149-L178) 断言 `runEgret({ externalTicker: true })` 在空 `.egret-player` 列表下零自发 `rAF`/`setTimeout`；因此**仅在观察回调真正触发时**才调用 `scheduleUpdateAllScreens()`，且若容器列表为空时不注册无容器的 `ResizeObserver`（或 `matchMedia` 不在注册期主动回调）。
5. **对称清理 `stopScreenWatchers()` 与 `resetForTest()`**：
   - `stopScreenWatchers()`：断开 `ResizeObserver`、移除 `window.resize` fallback、解除 `matchMedia` 监听、取消挂起中的 `cancelAnimationFrame` / `clearTimeout`。
   - `resetForTest()`：调用 `stopScreenWatchers()`，清空 `canvasScaleFactorResolver`、重置 `isRunning = false` 与 `stageTo*Map`。

### 4.3 `WebPlayer.updateScreenSize()` 动态 DPR、单次 Buffer 缩放与签名去重

对 [WebPlayer.updateScreenSize()](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2173-L2247) 做以下精确改造：

1. **动态 DPR 刷新**：
   ```ts
   const resolvedScaleFactor = WebMiscHelper.resolveCanvasScaleFactor();
   if (resolvedScaleFactor != null) {
       Egret_Sys.DisplayList.$canvasScaleFactor = resolvedScaleFactor;
   }
   ```
   > 独立 `new WebPlayer()` 未走 `runEgret()` 的单测场景下 `resolveCanvasScaleFactor()` 返回 `null`，保留现有 `Egret_Sys.DisplayList.$canvasScaleFactor` 不变。
2. **零尺寸与非法尺寸早退**：在计算 `stageSize` 之后、`scalex = displayWidth / stageWidth` 之前新增守卫：
   ```ts
   if (
       !Number.isFinite(stageWidth) || !Number.isFinite(stageHeight)
       || !Number.isFinite(displayWidth) || !Number.isFinite(displayHeight)
       || (stageWidth <= 0) || (stageHeight <= 0)
       || (displayWidth <= 0) || (displayHeight <= 0)
   ) {
       return;
   }
   ```
3. **移除双重 backing buffer 重置**：
   - **删除** [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2207-L2212) 的 `if (canvas.width != stageWidth) canvas.width = stageWidth;` 与 `canvas.height = stageHeight;` 预赋值，统一交由后续 `this.player.updateStageSize(stageWidth, stageHeight)` → `DisplayList.setClipRect` → `WebGLRenderBuffer.resize` **一次性**按真实物理像素缩放。
4. **物理像素取整（[src/egret/Sys.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L554-L556)）**：
   ```ts
   public setClipRect(width: number, height: number): void {
       const pixelWidth  = Math.max(1, Math.round(width * DisplayList.$canvasScaleX));
       const pixelHeight = Math.max(1, Math.round(height * DisplayList.$canvasScaleY));
       this.renderBuffer.resize(pixelWidth, pixelHeight);
   }
   ```
   避免 `1.25x` / `1.5x` 小数 DPR 下因浮点结果与整数 `surface.width` 永不相等而每帧触发 `drawCmdManager.pushResize`。
5. **布局签名去重与单帧重绘触发**：
   - 在 `WebPlayer` 新增私有字段 `private _lastLayoutSignature: string | null = null;`；
   - 基于 `[stageWidth, stageHeight, displayWidth, displayHeight, canvasScaleX, canvasScaleY, rotation, top, left].join("|")` 生成签名（注：`canvas.width` / `canvas.height` 若外部被意外归零则强制不跳过）；
   - 仅当签名变化时更新 CSS `top`/`left`/`transform`、`DisplayList.$setCanvasScale`、`webTouchHandler.updateScaleMode`、`webInput.$updateSize()`、`player.updateStageSize(stageWidth, stageHeight)`，并置 `Egret_Sys.RenderHelper.$requestRenderingFlag = true`（确保 WebGL 在停帧/按需渲染恢复后立即重绘最新尺寸）。
   - **测试适配提醒**：`tests/screen-orientation.test.mjs#L41-L47, L118-L119` 中假 `player.player.updateStageSize` 原本依赖上述已删除的 `canvas.width/height` 预赋，需同步更新该 mock 的语义（见 §6.1）。

---

## 5. 改造项 3：`StageManager` 停帧安全 `DOMRect` 与 `"viewport"` 4 处棋盘校准

### 5.1 [src/stages/StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts)

1. **停帧安全 `getCanvasBoundingClientRect()` 与 `invalidateCanvasBoundsCache()`**：
   ```ts
   export function invalidateCanvasBoundsCache(): void {
       _canvasBoundsInfo.isUpdated = false;
   }

   export function getCanvasBoundingClientRect(): DOMRect {
       const isRenderLoopAttached = Stages_EgretHost.getSnapshot?.()?.isRenderLoopAttached ?? true;
       if (!isRenderLoopAttached) {
           _canvasBoundsInfo.isUpdated = false;
           const rect = Helpers_Misc.getExisted(
               Stages_EgretHost.getWebPlayer()?.canvas.getBoundingClientRect(),
           );
           _canvasBoundsInfo.rect = rect;
           return rect;
       }
       if (!_canvasBoundsInfo.isUpdated) {
           _canvasBoundsInfo.isUpdated = true;
           _canvasBoundsInfo.rect      = Helpers_Misc.getExisted(
               Stages_EgretHost.getWebPlayer()?.canvas.getBoundingClientRect(),
           );
       }
       return Helpers_Misc.getExisted(_canvasBoundsInfo.rect);
   }
   ```
   - 活跃渲染帧内（`isRenderLoopAttached === true`）：行为与现行完全一致，同一帧内多次调用仅读取 1 次 `getBoundingClientRect()`；
   - 停帧期间（`isRenderLoopAttached === false`）：直接穿透读取最新 `DOMRect`，绝不返回陈旧坐标。
   - 当隔离 VM mock 未提供 `Stages_EgretHost.getSnapshot` 时回退 `true`，100% 向后兼容既有 `stage-screen-adapter.test.mjs` 缓存计数断言。
2. **新增 `calculateViewportVisualScale()` 与 `getViewportVisualScale()`**：
   ```ts
   export function calculateViewportVisualScale(
       mode        : ScreenAdapterMode,
       stageWidth  : number,
       stageHeight : number,
   ): number {
       if (mode !== "viewport") {
           return 1;
       }
       if (!Number.isFinite(stageWidth) || !Number.isFinite(stageHeight) || (stageWidth <= 0) || (stageHeight <= 0)) {
           return 1;
       }
       return Math.max(
           1,
           Math.min(
               stageWidth / Stages_Constants.Dimension.DesignWidth,
               stageHeight / Stages_Constants.Dimension.DesignMinHeight,
           ),
       );
   }

   export function getViewportVisualScale(): number {
       if (_screenAdapterMode !== "viewport") {
           return 1;
       }
       return calculateViewportVisualScale(
           _screenAdapterMode,
           _stage?.stageWidth ?? 0,
           _stage?.stageHeight ?? 0,
       );
   }
   ```

**典型分辨率 `visualScale` 与关键校准值对照表**：

| 模式 / 视口 | `stageW × stageH` | `visualScale` | `MAX_CONTENT_SCALE` | 默认水平 Padding（单边） | 雨滴宽 | 常驻字号 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `"legacyScaled"` 任意视口 | `960×540` 基准 | **`1`** | `6` | `150`（或 `90`） | `1px` | `12` |
| `"viewport"` `390×844`（手机竖屏） | `390×844` | `1` | `6` | `min(150, 97) = 97` | `1px` | `12` |
| `"viewport"` `844×390`（手机横屏） | `844×390` | `1` | `6` | `min(150, 211) = 150`（垂直 `min(120, 97) = 97`） | `1px` | `12` |
| `"viewport"` `1280×720`（桌面） | `1280×720` | `1.333` | `8` | `200` | `1px` | `16` |
| `"viewport"` `1920×1080`（FHD） | `1920×1080` | `2` | `12` | `300` | `2px` | `24` |
| `"viewport"` `2560×1440`（2K） | `2560×1440` | `2.667` | `16` | `400` | `3px` | `32` |
| `"viewport"` `3840×2160`（4K） | `3840×2160` | `4` | `24` | `600` | `4px` | `48` |

### 5.2 4 处棋盘与效果校准精确方案

1. **[src/ui/components/UiZoomableComponent.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiZoomableComponent.ts#L16), [L375-L377](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiZoomableComponent.ts#L375-L377)**：
   - 新增导入 `Stages_StageManager`。
   - `_getMaxContentScale()` 改为：
     ```ts
     private _getMaxContentScale(): number {
         const visualScale = Stages_StageManager.getViewportVisualScale();
         return Math.max(MAX_CONTENT_SCALE * visualScale, this._getMinContentScale());
     }
     ```
   - `legacyScaled` 下 `visualScale === 1`，结果与改前像素级一致；`1080p` / `4K` `"viewport"` 下保持与旧版一致的最大物理 CSS 缩放上限。

2. **[src/baseWar/view/WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L35-L79), [L207-L219](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L207-L219), [L336-L375](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L336-L375) — 默认 Padding 与 Focus 窄屏钳制**：
   - 新增内部辅助函数 `_resolveViewportAxisPadding(base: number, visualScale: number, axisSize: number): number`：
     - 若 `axisSize <= 0 || !Number.isFinite(axisSize)`，返回 `base`；
     - 否则返回 `Math.min(Math.round(base * visualScale), Math.floor(axisSize * 0.25))`（保证单边不超过视口 25%，双边留出 ≥50% 棋盘可视宽度/高度）。
   - `getEffectivePadding()`：
     - 若 `_customStagePadding != null`（React HUD 已显式下发 `safeAreaInsets`）→ 直接返回 `_customStagePadding`；
     - 若 `Stages_StageManager.getScreenAdapterMode() !== "viewport"` → 直接返回原有 `PADDINGS`（零改动旧版）；
     - 若为 `"viewport"` → 按 `stageWidth` / `stageHeight` 与 `visualScale` 对默认 `PADDINGS` 逐边执行 `_resolveViewportAxisPadding(...)` 并 `Object.freeze`。
   - `tweenGridToCentralArea()` 回退 `CENTRAL_PADDING`：
     - 有 `_customStagePadding` 时沿用 `_customStagePadding`；
     - `"legacyScaled"` 时沿用 `CENTRAL_PADDING`（`120`）；
     - `"viewport"` 且无 `_customStagePadding` 时，X/Y 轴分别使用 `_resolveViewportAxisPadding(CENTRAL_PADDING, visualScale, stageWidth/stageHeight)`；
     - `getFocusCentralPadding()` 在 `"viewport"` 下返回 `Math.round(CENTRAL_PADDING * visualScale)`（`"legacyScaled"` 返 `120`）。
   - **响应视口缩放**：在 `startRunningView()` 对称注册 `stage.addEventListener(Egret_Egret.Event.RESIZE, this._onStageResize, this)` 并在 `stopRunning()` 移除（`this._onStageResize` 若 `_customStagePadding == null` 则刷新 `fieldContainer.setBoundarySpacings(...)`，并始终调用 `_updatePersistentTextLayout()`）。

3. **[src/baseWar/view/WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L130-L132), [L408-L440](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts#L408-L440) — 震动与常驻文字缩放**：
   - 新增常量 `PERSISTENT_TEXT_BASE_FONT_SIZE = 12`、`PERSISTENT_TEXT_BASE_STROKE_WIDTH = 2`、`PERSISTENT_TEXT_BASE_Y = 60`；
   - 新增 `_updatePersistentTextLayout()`：
     ```ts
     private _updatePersistentTextLayout(): void {
         const visualScale = Stages_StageManager.getViewportVisualScale();
         const label = this._labelPersistentText;
         label.setFontSize(Math.max(1, Math.round(PERSISTENT_TEXT_BASE_FONT_SIZE * visualScale)));
         label.setStrokeWidth(Math.max(1, Math.round(PERSISTENT_TEXT_BASE_STROKE_WIDTH * visualScale)));
         label.setY(Math.round(PERSISTENT_TEXT_BASE_Y * visualScale));
     }
     ```
     在 `constructor()`、`init()` 与 `_onStageResize()` 中调用。
   - `_checkAndVibrate()` 中将 `const maxOffset = this._vibrationMaxOffset;` 改为：
     ```ts
     const maxOffset = this._vibrationMaxOffset * Stages_StageManager.getViewportVisualScale();
     ```
     （`legacyScaled` 下 `visualScale === 1`，幅度完全不变。）

4. **[src/weathers/View.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/weathers/View.ts#L165-L318) — 雨 / 沙尘 / 雪粒子校准**：
   - 新增导入 `Stages_StageManager`。
   - 统一读取 `const visualScale = Stages_StageManager.getViewportVisualScale();`（`<= 0` 或非有限时按 `1` 兜底）。
   - **粒子数量**：三类天气均改为 `Math.max(1, Math.floor((this.getUnscaledWidth() / visualScale) * DENSITY))`。
   - **雨滴（`_showRain` / `_resetTweenForImgRain`）**：
     - 宽度：`const rainWidth = Math.max(1, Math.round(visualScale));` — **必须**在 `_showRain()` 循环中对复用的全部 `imgArray` 元素执行 `img.setUnscaledManualWidth(rainWidth)`（而不只是新建元素，防止 resize 跨分辨率时复用旧宽度！）；
     - 高度：`Math.floor((Math.random() * 20 + 10) * visualScale)`；
     - 动画时长：`((endingY - startingY) / visualScale) * 1.2 * (Math.random() * 0.2 + 0.9)`。
   - **沙尘（`_showSandstorm` / `_resetTweenForImgSandstorm`）**：
     - 缩放：`const scale = 1.2 * visualScale;`；
     - 动画时长：`((endingY - startingY) / visualScale) * 0.6 * (Math.random() * 0.2 + 0.9)`。
   - **雪花（`_showSnow` / `_resetTweenForImgSnow`）**：
     - 缩放：`const scale = (Math.random() * 0.3 + 0.2) * visualScale;`；
     - `imgWidth = 20 * visualScale`、水平摆幅 `±20 * visualScale`；
     - 下落动画时长：`((endingY - startingY) / visualScale) * 8 * (Math.random() * 0.2 + 0.9)`。

---

## 6. 测试矩阵、AST 守卫与常见踩坑清单

### 6.1 新建与受影响测试文件矩阵

| 测试文件 | 类型 | 具体覆盖 / 适配要点 |
| :--- | :-: | :--- |
| `tests/egret-web-hygiene.test.mjs` | **新建** | ① `WebPlayer.attachCanvas()` 保留 `position: fixed` / 非 static 定位，仅 `static` 时切 `relative`；② `WebPlayer.init()` 不调 `WebLifeCycleHandler`（零 QQ 浏览器 `postX5GamePlayerMessage` 覆写、零 `focus`/`blur`/`pageshow`/`pagehide`/`visibilitychange`）、不调 `initOrientation`（零 `orientationchange`）、不注入 `#StageDelegateDiv`/`#egretTextarea`/`#egretInput` 与 `canvas` click 监听、`webInput.$updateSize()` 空安全；③ `WebTouchHandler` 零 `touchmove` 监听且 `getLocation`/`updateScaleMode`/`$updateMaxTouches` 完整可用；④ `WebCapability.injectUIntFixOnIE9()` 为安全 no-op（不调 `document.write`）；⑤ `ResizeObserver`（含无 `ResizeObserver` 回退 `window.resize`）+ `rAF` 同帧合帧去重 + `matchMedia` 连续 DPR 变更（`1x → 1.5x → 2x → 1x`）+ `stopScreenWatchers()` 全量清理；⑥ `WebPlayer.updateScreenSize()` 零尺寸早退、无双重 `canvas.width/height` 预赋、布局签名去重、变化时置 `$requestRenderingFlag = true`；⑦ `DisplayList.setClipRect` 在 `1.25x`/`1.5x` 小数 DPR 下物理像素取整 |
| `tests/viewport-board-calibration.test.mjs` | **新建** | ① `StageManager.calculateViewportVisualScale()` 与 `getViewportVisualScale()`（`legacyScaled` 恒返 `1`、7 组分辨率表、无效尺寸返 `1`）；② `UiZoomableComponent` 在 `legacyScaled` 与 `1920×1080` / `3840×2160` `"viewport"` 下的最大缩放；③ `WarView` 默认 Padding 窄屏 `390×844` / `844×390` 钳制（单边 ≤ 25%）、存在 `customStagePadding` 不被覆盖、`tweenGridToCentralArea` 回退 padding、`Stage.RESIZE` 对称订阅与清理、震动偏移与常驻文字 `fontSize`/`strokeWidth`/`y` 缩放；④ `Weathers_View` 三类天气在 `1920×1080` `"viewport"` 下的粒子数、复用雨滴宽度同步更新、缩放与速度归一化 |
| [tests/stage-screen-adapter.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/stage-screen-adapter.test.mjs) | 扩展 | ① mock 补 `Ui_Utils_UiSizerHelpers`（验证 `StageManager.init()` 调 `init()` 且 `resetForTest()` 对称调 `resetForTest()`）；② 停帧安全 `DOMRect`（`isRenderLoopAttached: false` 每次穿透直读、`true` 保留同帧缓存、`invalidateCanvasBoundsCache()` 生效）；③ 补 `calculateViewportVisualScale` 基础断言 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L1348-L1613) | **扩展 AST 守卫** | 新增**零白名单 AST 守卫**：禁止 `src/uiBridges/LegacyUiShell.ts` 引用 `Ui_Utils_UiSizerHelpers`（可与既有 `Stages_BoardRuntime` 守卫共用参数化 AST 扫描器，涵盖命名导入、命名空间属性/下标访问、解构、别名、动态导入与模块路径），并附正/负合成用例 |
| [tests/screen-orientation.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/screen-orientation.test.mjs) | 适配 | ① L49–L68 mock 补 `Ui_Utils_UiSizerHelpers: { init() {}, resetForTest() {} }`；② L41–L47 mock `player.player.updateStageSize` 中同步按 `stageWidth * DisplayList.$canvasScaleX`（`Math.round`）更新 `player.canvas.width/height`（对齐去除 `WebPlayer.updateScreenSize()` 冗余预赋后的真实 backing buffer 语义，使 L118–L119 断言精准验证真实渲染尺寸） |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L1623), [L1764](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L1764) | 适配 | 移除 `LegacyUiShell` harness 中多余的 `Ui_Utils_UiSizerHelpers` stub 与 `'UiSizerHelpers.init'` 调用顺序断言 |
| [tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L729), [L928](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L928) | 适配 | 清理 `LegacyUiShell` 测试内多余的 `Ui_Utils_UiSizerHelpers` stub |
| [tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs#L311-L315) | 适配 | 清理 `LegacyUiShell` 测试内多余的 `Ui_Utils_UiSizerHelpers` stub 与调用断言 |
| [tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs#L149-L178) | 核查/扩展 | 确认 `runEgret({ externalTicker: true })` 在空容器列表下仍满足 `rafCalls.length === 0 && timeoutCalls.length === 0`；可选补 1 条验证存在 `.egret-player` 时 `ResizeObserver` 接线不抛错 |

### 6.2 常见踩坑检查清单（8 条）

1. **`screen-orientation.test.mjs` L118–L119 隐式依赖**：该单测以前依赖 `WebPlayer.updateScreenSize()` 里的冗余 `canvas.width = stageWidth` 预赋，去掉预赋后必须在假 `player.player.updateStageSize` 里模拟真实 `DisplayList.setClipRect` 更新 `canvas.width/height`。
2. **隔离 VM mock 缺 `Stages_EgretHost.getSnapshot` / `Ui_Utils_UiSizerHelpers`**：`StageManager.getCanvasBoundingClientRect()` 使用 `Stages_EgretHost.getSnapshot?.()?.isRenderLoopAttached ?? true`；`resetForTest()` 使用 `Ui_Utils_UiSizerHelpers?.resetForTest?.()`，避免破坏仅 stub 最小接口的旧测试。
3. **独立 `new WebPlayer()` 无 `runEgret()` 兜底**：`WebMiscHelper.resolveCanvasScaleFactor()` 未注册 resolver 时必须返回 `null`，不覆盖测试手动预设的 `Egret_Sys.DisplayList.$canvasScaleFactor`。
4. **`ResizeObserver` 首次异步回调与 `rAF` 守卫**：挂载 `ResizeObserver` 时浏览器会自动派发 1 次回调，必须靠 `WebPlayer._lastLayoutSignature` 精确去重避免无意义重算与清屏；且在无 `.egret-player` 容器时绝不启动自发 `rAF` 或定时器。
5. **`Weathers_View` 复用雨滴宽度**：`resize` 跨 `"viewport"` 分辨率时 `_imgArrayForRain` 会复用既有 `UiImage` 实例，`_showRain()` 必须对**全部**元素刷新 `setUnscaledManualWidth(rainWidth)`，不能只在 `for (let i = imgArray.length; ...)` 新建分支里设置。
6. **`WarView` `Stage.RESIZE` 监听对称卸载**：`startRunningView()` 添加的 `Stage.RESIZE` 监听必须在 `stopRunning()` 对称移除（含 `dispose()`），且在无 `Stages_StageManager.getStage()` 的单元测试环境下保持空安全。
7. **小数 DPR 物理像素取整**：Windows 常见的 `1.25x` / `1.5x` 缩放下，`width * DisplayList.$canvasScaleX` 可能非整数；`DisplayList.setClipRect` 使用 `Math.max(1, Math.round(...))` 保证 backing pixel 为正整数且与 `surface.width/height` 精确比较。
8. **红线坚守**：严禁将 `DomHost` 的 `visibility: hidden` 改为 `display: none`；严禁更改 `StageManager` 默认 `"legacyScaled"`；严禁触碰 `DomainReadModelRegistry`（`84`）、Push（`23`/`97`）与 `CommonBlockPanel`（`8` 文件白名单）。

---

## 7. 分阶段实施与验收计划

### Phase 1：`UiSizerHelpers` 幂等化、`StageManager` 上移与 `LegacyUiShell` 剥离

- 修改 [src/ui/utils/UiSizerHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/utils/UiSizerHelpers.ts)（幂等 `init()`、`isInitialized()`、`resetForTest()`）。
- 修改 [src/stages/StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts)（`init()`/`resetForTest()` 托管 `UiSizerHelpers`、停帧安全 `getCanvasBoundingClientRect()`、`invalidateCanvasBoundsCache()`、`calculateViewportVisualScale()`、`getViewportVisualScale()`）。
- 修改 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)（移除 `Ui_Utils_UiSizerHelpers` 导入与调用）。
- 检查：`npm run check` 通过。

### Phase 2：`Egret_Web` 副作用净化、`ResizeObserver`/`rAF`、动态 DPR 与单次 Buffer 缩放

- 修改 [src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts)（§4.1 全部净化、§4.2 `ResizeObserver`/`rAF`/`matchMedia`/清理句柄、§4.3 动态 DPR/零尺寸早退/去双重 buffer 重置/布局签名去重/置 `$requestRenderingFlag = true`）。
- 修改 [src/egret/Sys.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L554-L556)（`DisplayList.setClipRect` 物理像素取整）。
- 检查：`npm run check` 通过。

### Phase 3：`"viewport"` 4 处棋盘/效果校准

- 修改 [src/ui/components/UiZoomableComponent.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiZoomableComponent.ts)（`_getMaxContentScale()`）。
- 修改 [src/baseWar/view/WarView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/WarView.ts)（默认 Padding/Focus 窄屏钳制、`Stage.RESIZE` 对称刷新、震动与常驻文字缩放）。
- 修改 [src/weathers/View.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/weathers/View.ts)（雨/沙尘/雪粒子密度、尺寸、复用雨滴宽度、摆幅与时长缩放）。
- 检查：`npm run check` 通过。

### Phase 4：单测、AST 守卫、Lint、构建与真实 Chrome 4 场景 E2E 验收

依次运行自动化基线（Windows PowerShell，各命令独立执行并检查 `$LASTEXITCODE`）：

1. `npm run check`（`tsc --noEmit`）
2. `node --experimental-vm-modules --test tests/egret-web-hygiene.test.mjs tests/viewport-board-calibration.test.mjs tests/stage-screen-adapter.test.mjs tests/infra-egret-boundary.test.mjs tests/screen-orientation.test.mjs tests/egret-host.test.mjs tests/app-core-bootstrap.test.mjs tests/dom-host.test.mjs tests/legacy-runtime.test.mjs`
3. `npm test`（含 `domain-read-models-lifecycle.test.mjs` `84` 项、`ws-rpc-manager.test.mjs` `23/97` 项、`constant-map-inlining.test.mjs` 等全量回归）
4. `npm run testEgretCircleRef`
5. 针对本次改动文件的 `npx eslint <modified-files>`
6. `npm run build`（验证 `tsc && vite build` 成功产出）

**真实 Chrome 4 场景 E2E 验收表**：

> [!IMPORTANT]
> 按本机调试规则，执行 E2E 时优先使用 **`chrome-devtools-local` MCP**（连接 `http://127.0.0.1:9222`），不静默回退至内置 `browser` subagent。验收结束关闭临时标签页并停止临时后台服务。

| 场景 | 验证步骤 | 预期结果 |
| :-: | :--- | :--- |
| 1 | **`vite dev` DOM 净化与零警告核验**：启动页面并进入登录/大厅，检查 `.egret-player` 计算样式、子节点、DOM 监听与 Console 输出 | `.egret-player` 保持 `position: fixed`（未被覆写为 `absolute`）；DOM 中**不存在** `#StageDelegateDiv`、`#egretTextarea`、`#egretInput`；Console 零 non-passive `touchmove` 警告、零 JS 运行期错误 |
| 2 | **连续视口缩放、动态 DPR（`1x ↔ 2x`）与停帧安全 `DOMRect`**：在 `vite dev` 中先通过 DevTools 连续 resize 视口（含奇偶尺寸）并模拟/切换 `deviceScaleFactor`（`1` ↔ `2`），再在无渲染租约停帧态变动视口尺寸后读取 `StageManager.getCanvasBoundingClientRect()` | 棋盘与 React/DOM 视口同帧同步（无明显 300ms 拖影滞后）；`canvas.width/height` 按最新 DPR 精确更新且单次 resize 无双重抖动；停帧期 `getCanvasBoundingClientRect()` 立即返回最新 `DOMRect` |
| 3 | **`"viewport"` 模式桌面 `1920×1080` + 移动 `390×844` 棋盘校准实测**：进入本地真实回放/单人战局，临时切换 `Stages_StageManager.setScreenAdapterMode("viewport")`（测试完切回），在 `1920×1080` 与 `390×844` 下检查缩放上限、默认 Padding、天气粒子与震动/常驻文字 | `1920×1080` 下 `visualScale === 2`、最大缩放可达 `12`、天气粒子密度自然不偏细；`390×844` 下水平默认单边 Padding 钳制为 `97px`（棋盘保留 `≥50%` 可视宽度），文字清晰不溢出 |
| 4 | **Board-only（无 `LegacyUiShell` 依赖）与 `vite preview` 生产包回归**：① 验证跳过 `LegacyUiShell` 直接执行 `Stages_EgretHost.boot()` + `Stages_BoardRuntime.install()` 时 `Ui_Utils_UiSizerHelpers.isInitialized() === true` 且 `WarView` / `MapPreview` 尺寸正常（非 `0×0`）；② 启动临时 `vite preview`（`http://127.0.0.1:4173/`）验证默认 `"legacyScaled"` 生产包登录、大厅、战局与全屏 `MapPreview` 正常渲染、零应用报错 | Board-only 路径尺寸正常且可交互；生产包默认 `"legacyScaled"` 零回归、零 JS/运行期错误、Console 零 non-passive `touchmove` 警告 |

### Phase 4 验收结果记录（2026-12-30）

- **关联提交与运行环境**：
  - 提交范围：`3d0fc4f0`（设计文档）、`2aaea324`（Phase 1：`UiSizerHelpers` 幂等化、`StageManager` 上移、停帧安全 `DOMRect` 与 `visualScale`）、`d1558de0`（Phase 2：`Egret_Web` 净化、`ResizeObserver`/`rAF`/动态 DPR、`DisplayList.setClipRect` 取整与单次 buffer resize）、`f2745d21`（Phase 3：`"viewport"` 4 处棋盘/效果校准），以及本次 Phase 4 补充（`LegacyUiShell.ts` 零 `Ui_Utils_UiSizerHelpers` 参数化 AST 守卫、`WebMiscHelper.syncDevicePixelRatioWatcher()` 自愈修复与单测、`Sys.ts`/`UiSizerHelpers.ts` 既有 8 处 ESLint 错误清零）。
  - 浏览器与工具：`chrome-devtools-local` MCP（`http://127.0.0.1:9222`），`Chrome/159.0.0.0`（Windows x64）；未改动 `TinyWarsGameServerCs`、`TinyWarsExternals`、`README.md`、`AGENTS.md` 或任何生成产物。
  - 服务配置：复用预存 MySQL `3306`、Vite dev `5173` 与调试 Chrome `9222`；验收期临时启动并清理 `Twgs.MainServer`（`dotnet run --no-build`，`ws://127.0.0.1:4000`）、`vite preview`（`http://127.0.0.1:4173/`）与纯净无 HMR 缓存的临时 Vite dev（`http://127.0.0.1:5174/`，仅用于场景 4 Board-only 验证）。
- **自动化基线验证（全部退出码 `0`）**：
  - `npm run check`（`tsc --noEmit`）：通过（`0` 错误）。
  - 专项 9 文件测试（`egret-web-hygiene`、`viewport-board-calibration`、`stage-screen-adapter`、`infra-egret-boundary`、`screen-orientation`、`egret-host`、`app-core-bootstrap`、`dom-host`、`legacy-runtime`）：**94 / 94** 通过（`69.91s`）。
  - `npm test`：**950 / 950** 通过，`0` 失败、`0` 跳过（`167.94s`）；红线不变：`DomainReadModelRegistry` **84** 项（79 ReadResources / 4 list stores / 1 controller）、客户端 Push 监听 **23** 文件 / **97** 条唯一消息、`CommonBlockPanel` 8 文件白名单、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` 与零 `Ui_Utils_UiSizerHelpers` 零白名单 AST 守卫（均含正负合成用例）、`constant-map-inlining` 全仓 AST 守卫全部通过。
  - `npm run testEgretCircleRef`：**7 / 7** 通过（`20.82s`）。
  - `npx eslint`（全部 8 个修改源文件：`UiSizerHelpers.ts`、`Web.ts`、`Sys.ts`、`StageManager.ts`、`UiZoomableComponent.ts`、`WarView.ts`、`Weathers/View.ts`、`LegacyUiShell.ts`）：**0 错误、0 警告**。
  - `npm run build`（`tsc && vite build`）：成功（`vite v8.3.4`，`3239` modules transformed，`8.01s`）；主要产物：`rolldown-runtime-XKyaHtl9.js` `0.72 kB`（gz `0.42 kB`）、`index-N6TT2xfZ.js` `4.19 kB`（gz `1.85 kB`）、`board-CsNjh9M1.js` `511.62 kB`（gz `137.26 kB`）、`legacy-mcM_Il8y.js` `2,710.44 kB`（gz `408.18 kB`）、`core-B5W14ImB.js` `4,949.88 kB`（gz `730.21 kB`）、`AllSkins-BTNAzpvL.json` `1,777.54 kB`（gz `100.60 kB`）。
- **Chrome E2E 场景 1～4 实测结果**：
  - **场景 1（`vite dev` DOM 净化与零警告，`p0e4b1-dev`）**：登录页与大厅（本地服游客 `userId: 1000033`，未记录任何 Token 或密码）`#outLoadingLayer` 已移除，`.egret-player` 计算样式保持 `position: "fixed"`（内联 `style.position` 为 `""`，`overflow: "hidden"`）；`#StageDelegateDiv`、`#egretTextarea`、`#egretInput` 均为 `null`；`Ui_Utils_UiSizerHelpers.isInitialized() === true`、`installedMode === "full"`；Console **0** 条 non-passive `touchmove` 警告、**0** 条 JS/应用运行期错误（仅切本地服前默认远端 `wss://ws_legacy.tinywars.online/` 握手报错），大厅内联截图核实渲染正常。
  - **场景 2（连续 resize、动态 DPR 自愈、单次 buffer 分配与停帧安全 `DOMRect`，`p0e4b1-resize`）**：
    - 连续视口缩放 `1280×720 → 1025×613 → 1440×810`：`1025×613` 单次 `setClipRect`（`960×574`，`canvas: 1026×614`）；`1440×810` 精确 **1** 次 `canvas.width` 写入（`1440`）、**1** 次 `canvas.height` 写入（`810`）、**1** 次 `setClipRect`（`scaleX/Y: 1.5`）与 **1** 次 `Stage.RESIZE`。
    - 动态 DPR 与自愈监听：实测中发现 Chrome 159 / CDP `Emulation.setDeviceMetricsOverride` 在 CSS 视口宽高完全不变仅改 `deviceScaleFactor` 时不会派发 `MediaQueryList` `"change"` 事件，且暴露了 `WebMiscHelper.dprMediaQueryList` 在未收到 `"change"` 就通过 `updateAllScreens()` 刷新的场景下会停留在旧 `dppx` 查询的真实自愈缺口。已在 `src/egret/Web.ts` 补齐 `watchedDpr` 与 `syncDevicePixelRatioWatcher()` 并于 `updateAllScreens()` 中同步自愈（附单测回归）。重载验证：`1280×720x1 → 1282×720x2 → 1280×720x1.5` 期间 `scaleFactor`（`1 → 2 → 1.5`）、单次物理像素写入（`2564×1440`、`1920×1080`）与 `watchedMedia`（`"(resolution: 1dppx)" → "(resolution: 2dppx)" → "(resolution: 1.5dppx)"`）全部自动同步；模拟浏览器原生 `MediaQueryListEvent("change")`（`1 → 2 → 1`）时单次 `canvas` 写入（`2560×1440 → 1280×720`）且 `watchedMedia` 自动重绑（`2dppx → 1dppx`）。
    - 停帧安全 `DOMRect`：外部安装 `Stages_DomHost` 并卸载 `LegacyUiShell` 进入停帧态（`isRenderLoopAttached: false`、`activeRenderLeaseCount: 0`），`rectBefore` 为 `1280×720`；停帧期视口改为 `900×600` 后立即调用 `Stages_StageManager.getCanvasBoundingClientRect()` 返回 `{ width: 900, height: 600 }`（无过期缓存）。
    - Console **0** 条 JS 错误、**0** 条 non-passive `touchmove` 警告。
  - **场景 3（`"viewport"` 模式 `1920×1080` 与 `390×844` 棋盘校准，`p0e4b1-dev`）**：
    - 加载本地真实回放 `#1`（默认 `"legacyScaled"` 下 `padding: {150,150,60,20}`、`focusPadding: 120`），临时切为 `"viewport"`：
      - `1920×1080`：`visualScale === 2`、`maxScale === 12`、`padding: {300,300,120,40}`、`focusPadding === 240`、常驻文字 `{ fontSize: 24, strokeWidth: 4, y: 120 }`、`scaledVib === 8`、`Weathers_View` 雨/沙尘/雪粒子数均为 `144`、`allRainWidth2 === true`、`sandScale === 2.4`（内联截图核实渲染正常）。
      - `390×844`：`visualScale === 1`、`maxScale === 6`、默认水平 Padding 钳制为 `{ left: 97, right: 97, top: 60, bottom: 20 }`（保留 `50.26%` 棋盘可视宽度）、常驻文字 `{ fontSize: 12, strokeWidth: 2, y: 60 }`、雨滴数 `58`、`allRainWidth1 === true`（内联截图核实渲染正常；注：CDP 切换 `mobile,touch` 触发页面重载，已复用同账户 `1000033` 无新注册）。
      - 复用雨滴宽度验证（无重载 `1920×1080 → 390×844`）：同一 `Weathers_View` 实例雨滴数 `144 → 58`、`allWidth2At1080: true → allWidth1At390: true`。
    - 已切回 `"legacyScaled"` 并清除模拟，Console **0** 条 JS 错误、**0** 条 non-passive `touchmove` 警告。
  - **场景 4（Board-only 零 `LegacyUiShell` 与 `vite preview` 生产包全流程回归）**：
    - **Board-only（纯净临时 Vite dev `http://127.0.0.1:5174/favicon.ico`，`p0e4b1-board-5174`）**：仅导入 `/src/internalBoard.ts` 执行 `DomHost.install()` → `EgretHost.boot()` → `BoardRuntime.install()`，`Ui_Utils_UiSizerHelpers.isInitialized() === true`、`Stages_BoardRuntime.isInstalled() === true`、`.egret-player` 保持 `position: "fixed"`（内联 `""`）、`#StageDelegateDiv`/`#egretTextarea`/`#egretInput` 均为 `null`；挂载 `WarView` 等待 3 帧后 `warViewSize` 为 `960×540`（与 `stageSize` 一致，非 `0×0`）；`250` 条加载资源中 `LegacyUiShell`/`internalLegacy` 请求数为 **`0`**；Console 仅 1 条引擎版本日志（**0** 错误、**0** 警告）。（另注：运行期 DevTools 直接在预存热更新后的 `5173` 页内调用 `import("/src/internalBoard.ts")` 会因 Vite HMR `?t=` 时间戳与无参 URL 不一致导致双 Barrel TDZ，而纯净 `5174` 与生产包 `board-CsNjh9M1.js` 均无此问题。）
    - **`vite preview` 生产包（`http://127.0.0.1:4173/`，默认 `"legacyScaled"`，`p0e4b1-prod` / `p0e4b1-dev`）**：冷启动登录页 `1280×720`、`#outLoadingLayer` 移除、`.egret-player` `position: "fixed"`、零 `#StageDelegateDiv`/`#egretTextarea`/`#egretInput`；加载瀑布：`index-N6TT2xfZ.js`（`14→21ms`）→ Stage 1 `core-B5W14ImB.js`（`27→89ms`）+ `rolldown-runtime-XKyaHtl9.js`（`28→32ms`）→ Stage 2 `legacy-mcM_Il8y.js`（`166→203ms`）+ `board-CsNjh9M1.js`（`167→179ms`）；内存重定向 WebSocket 至本地服并复用同游客账户 `1000033` 实测完整 **Login → Lobby → Custom Mode 选图全屏 `MapPreview`（`#177`，`33×33`）→ 真实战局 Turn 1**，各阶段内联截图均渲染正常，Console 全部 `169` 条消息中 **0** 条 JS/运行期错误、**0** 条 non-passive `touchmove` 警告。
- **清理确认**：
  - 已清理临时 `localStorage`/cookie 并关闭全部临时 Chrome 标签页（`37`–`44`），仅保留预存标签页 `4`。
  - 已停止全部临时后台服务（`Twgs.MainServer` `4000`、`vite preview` `4173`、临时 Vite dev `127.0.0.1:5174`），核实临时端口均已释放，保留预存 `3306`/`5173`/`9222`（及既有通配符监听 `::5174`）。
  - 三仓（`TinyWarsClientInVite`、`TinyWarsExternals`、`TinyWarsGameServerCs`）无临时脚本、截图或多余日志落盘，未记录任何密钥或 Token。
