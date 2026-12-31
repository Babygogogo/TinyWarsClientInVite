# Phase 0E-4b2a：混跑桥接分层、`Escape` 冒泡让渡、快捷键隔离与 `SoundPlayer` 运行态收口设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4b2a**（为 `AppUiBridge` 与 `WarUiBridge` 对称新增 `setBaseHandler` / `clearBaseHandler` 并为 `WarUiBridge` 补齐 `patchHandler`、改造 `LegacyUiBridgeAdapter` 仅操作 base 层以防止混跑懒加载覆盖 React 覆写；将 `NavigationOverlayCoordinator` DOM `Escape` 监听迁至 `document` bubble 阶段并将 `KbManager` `keydown`/`keyup` 迁至 `window` bubble 阶段形成三层天然让渡、`handleDomEscape` 过滤 `ctrlKey`/`altKey`/`metaKey`；加固 `KbManager`（拦截 `metaKey`、按真实事件布尔值同步修饰键、`composedPath` + `document.activeElement` 焦点判定、纯净组合 `preventDefault` 与 `resetForTest()`）；在 `WarInputController` 为全部单键与回放快捷键补充显式修饰键守卫；全面收口 `SoundPlayer` 运行态边界（`running` 双重守卫、长音效队列 `try/finally` 与异常兜底、`pause()`/`dispose()` 清理长音效、`resume()` BGM 自愈与 `resetForTest()` 关闭 `AudioContext`）；以及 2 条零白名单 AST 守卫、7 个既有测试文件扩展/适配与真实 Chrome 4 场景 E2E 验收）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；Phase 1～4 已全部实施、验证并记录验收结果（见 §7「Phase 4 验收结果记录」）。
>
> **前置基线**：`0A`～`0E-4b1`、`0D-1`～`0D-5c` 已完成（Client `838e449b` / Server `b4df44d3` / Externals `a62d5bd6e`）。
>
> **后续关联文档**：
> - `0E-4b2b`：`SpriteManifest` 解析 `meta.sheetsize` + 响应式订阅快照、`CommonModel` 动画时钟收敛与订阅、高频 Core Store 补缺（`Timer_TimerModel`、`PanelOverrideRegistry`、`AuthUserStore` 漏投影切片），以及 `eslint.config.ts` / `utils/publisher/index.js` / `index.html` 工程预整备。
> - `0D-6a`：Kestrel 共享 CORS + `GET /healthz` + `GET /api/bootstrap` + `GET /api/config/{ver}.bin` 及前端脱钩静态 `.bin` 打包。
> - `0D-6b`：多标签会话一致性、`LogoutTypeId` 扩充、GM 封号撤会话、`MsgCommonServerDisconnect` 恢复策略、`BroadcastChannel` 跨 Tab 同步与 `IndexedDbAccessor` 连接健康态 Store / 缓存一致性。

---

## 1. 背景、实测缺口审计、已锁定决策与非目标

### 1.1 已核实代码缺口（6 项）

基于 `src/` 与 `tests/` 当前源码核实（基线 `838e449b`），在迈向 React-First 混跑启动（React 壳先行挂载 + 按需懒装 `LegacyRuntime` 打开未迁移旧面板）之前，桥接、键位/焦点与音频子系统存在以下 6 个实测缺口：

| # | 缺口 | 实测证据位置 | 混跑期后果 |
| :-: | :--- | :--- | :--- |
| 1 | **`AppUiBridge.setHandler()` 清空 `_patchStack`，且 `WarUiBridge` 缺少 `patchHandler`** | [AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts#L444-L456) 执行 `_patchStack.length = 0`；[WarUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/WarUiBridge.ts#L47-L63) 仅支持全量替换；[LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L9-L84) `install()` 调 `setHandler()`、`uninstallForTest()` 调 `resetHandler()` | React-First 启动并先通过 `patchHandler` 接管 Toast/Confirm/Alert/Block/BeginTurn 后，只要打开任意 1 个未迁移的旧面板触发 `LegacyRuntime` 懒加载，React 注册的所有桥接覆写会被瞬间抹掉；`uninstallForTest()` 也会误清空外部覆写。 |
| 2 | **`NavigationOverlayCoordinator` 在 `document` capture 阶段强抢 `Escape`，且未过滤修饰键** | [NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L63-L76), [L255-L268](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L255-L268) 在 `document` 注册 `keydown` capture（`true`）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L212), [L307](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L307) 先 `KbManager.init()` 后 `Coordinator.install()`；[NavigationBackController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationBackController.ts#L333-L346) `handleDomEscape` 未排除 `ctrlKey`/`altKey`/`metaKey` | React 18/19 的 `onKeyDown` 委托在挂载根（`#tw-ui-root` / `#tw-modal-root`）**冒泡阶段**；capture 抢占会越过弹窗内的下拉/Popover/Combobox/自定义输入框直接关闭整个外层弹窗或取消战局状态；`Ctrl+Esc` / `Alt+Esc` / `Meta+Esc` 也会误触发返回协议。 |
| 3 | **`KbManager` 存在 `metaKey` 穿透、系统修饰键失步与焦点盲区** | [KbManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/keyboard/KbManager.ts#L26-L41), [L250-L309](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/keyboard/KbManager.ts#L250-L309)：`KeyCode` 无 `Meta` 拦截；`keydown`/`keyup` 挂在 `document`；仅判 `e.target`，未检查 `composedPath?.()[0]` 与顶层靶回退 `document.activeElement`；未按事件真实 `ctrlKey`/`altKey`/`shiftKey` 校正 `_allKeys`；`Ctrl+S`/`Alt+Space` 的 `preventDefault` 未排除多余修饰键 | macOS 上 `Cmd+Q/W/Y/R` 被当无修饰键直接穿透；跨输入框/切窗失焦导致 `_allKeys` 与系统修饰键状态失步；Shadow DOM 或顶层派发可能绕过输入框屏蔽；无对称 `resetForTest()`。 |
| 4 | **`WarInputController` 单键与回放快捷键缺少显式修饰键守卫** | [WarInputController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts#L202-L237), [L261-L337](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts#L261-L337)：`J`/`Enter`/`K`/`I`/`U`/`Y`/`Q`/`E` 零修饰键校验；`W`/`A`/`S`/`D` 仅排除了 `Control` 未排除 `Alt`；回放 `1`/`2`/`3`/`Space` 未排除 `Control`/`Alt`；`Ctrl+S` 未排除 `Alt` | 战局中按 `Ctrl+U`（查看源码）、`Alt+Y`、`Alt+Q`、`Ctrl+I`、`Ctrl+E`、`Alt+W/A/S/D` 或回放中按 `Ctrl+1/2/3`/`Ctrl+Space` 均误触棋盘操作或弹出结束回合确认。 |
| 5 | **`SoundPlayer` 未解锁/暂停态音效堆积** | [SoundPlayer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L609-L654), [L690-L715](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L690-L715)：`playShortSfx()` 与 `doPlayLongSfxForMoveUnit()` 仅检查 `_audioContext != null`，未校验 `_audioContext.state === "running"`，且 `await loadAudioBuffer()` / `await getLongSfxBuffer()` 返回后未复检 | 首次手势解锁前或页面切后台/暂停期间点击 UI 按钮，会把短音效堆积在 `suspended` 的 `AudioContext` 中，解锁/切回瞬间齐响爆音；异步解码期间若切后台仍会错误调用 `sourceNode.start()`。 |
| 6 | **`SoundPlayer` 长音效串行队列异常死锁与 `pause`/`resume`/`dispose` 边界缺口** | [SoundPlayer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L272-L313), [L687-L689](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L687-L689), [L813-L894](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L813-L894)：`addToQueueForLongSfx()` 无 `try/finally` 且不删除空队列；`pause()` 未清停 `_ongoingLongSfxDataDict` 活跃循环源与淡出 `setTimeout`；`resume()` 不处理 BGM 解码与切后台竞态（`_bgmSourceNode == null` 不自愈）；`dispose()` 漏清 `_longSfxBufferCache`、`_ongoingLongSfxDataDict` 与 `_queueDictForLongSfx`；`resetForTest()` 未关闭旧 `AudioContext` | 任一次长音效 `rawFunc()` 抛错将永久卡死该音效类型队列；切后台后循环移动音效或淡出定时器仍走表残留；切回前台可能无 BGM 静音；`dispose()` 留存缓冲与队列引用造成泄漏。 |

> [!NOTE]
> **全仓键盘监听普查结果**：全仓仅 **6** 个旧面板使用 `_setKeyboardListener`（`CommonInputIntegerPanel`、`CommonInputNullableIntegerPanel`、`ChatPanel`、`CommonConfirmPanel`、`BwProduceUnitPanel`、`BwUnitActionsPanel`）；全仓合法的修饰键组合仅 **4** 类：`Ctrl+S`（地图编辑器手动保存）、`Alt+1/2/3`（回放倒退）、`Shift+Space`（回放单步播放），以及 `CommonInputIntegerPanel` / `CommonInputNullableIntegerPanel` 的 `Ctrl+C` / `Ctrl+V`。

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：桥接层 `base / patch` 分层** | **方案 A** | `AppUiBridge` 与 `WarUiBridge` 对称新增 `setBaseHandler` / `clearBaseHandler`（仅替换 `_baseHandler`、**保留 `_patchStack`**），`WarUiBridge` 同步补齐 `patchHandler`；保留 `setHandler` / `resetHandler` 原语义（清空 `_patchStack`，兼容既有测试）；`LegacyUiBridgeAdapter` 改调 `setBaseHandler` / `clearBaseHandler` 并补零白名单 AST 守卫。 |
| **决策 2：DOM `Escape` 监听阶段与让渡** | **方案 A** | 采用标准冒泡三层顺序：`#tw-modal-root`/`#tw-ui-root`（React 冒泡）→ `document`（`NavigationOverlayCoordinator` bubble，`false`）→ `window`（`KbManager` `keydown`/`keyup` bubble）；顺序与注册时序完全解耦；`NavigationBackController.handleDomEscape()` 忽略 `ctrlKey`/`altKey`/`metaKey`。 |
| **决策 3：`KbManager` 与 `WarInputController` 修饰键及焦点过滤** | **方案 A** | `KbManager` 保持领域无关通用加固（无条件拦截 `metaKey`、按真实 `ctrlKey`/`altKey`/`shiftKey` 布尔值同步修饰键、`composedPath()[0]` + 顶层靶回退 `document.activeElement` 焦点判定、纯净 `Ctrl+S`/`Alt+Space` `preventDefault` 与 `resetForTest()`）；`WarInputController` 为全部单键与回放快捷键补齐显式修饰键守卫（不把业务白名单硬编码进 `KbManager`）。 |
| **决策 4：`SoundPlayer` 运行态边界** | **方案 A** | 全面收口：`playShortSfx` 与 `doPlayLongSfxForMoveUnit` 在 `await` 前后双重守卫 `_audioContext.state === "running"`；`addToQueueForLongSfx` 补 `try/finally` 出队与空队列清理并捕获 rejection；`pause()` 同步停清活跃长音效及淡出定时器；`resume()` 复用 `_ensureDesiredBgmPlaying()` 自愈补播 BGM；`dispose()` 补清长音效缓存/活跃项/队列；`resetForTest()` 安全关闭旧 `AudioContext`。 |
| **决策 5：守卫、单测与真机 E2E 验收** | **方案 A** | 在 `infra-egret-boundary.test.mjs` 新增 2 条零白名单 AST 守卫（`LegacyUiBridgeAdapter` 禁 `setHandler`/`resetHandler` + `NavigationOverlayCoordinator` 禁 `keydown` capture，均附正负合成用例）；扩展/适配 6 个既有单测文件（不新建碎片测试文件）；完成真实 Chrome（`chrome-devtools-local` MCP）4 场景 E2E（覆盖 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss`，不新增 `src/react/**`。
- **不修改** `src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序。
- **不触碰** `DomainReadModelRegistry`（严格保持 **`84` 项**）、客户端 Push 监听（严格保持 **`23` 文件 / `97` 条唯一 Push**）、`CommonBlockPanel` AST 守卫（严格保持 **`8` 文件白名单**）以及 `LegacyUiShell.ts` 既有两条零白名单 AST 守卫（`Stages_BoardRuntime`、`Ui_Utils_UiSizerHelpers`）。
- **不修改** 6 个旧 Legacy 面板的 `_setKeyboardListener`（含 `CommonInputIntegerPanel` / `CommonInputNullableIntegerPanel` / `BwUnitActionsPanel` 等；`KbManager` 保持领域无关，不硬编码 `Ctrl+C/V` 业务白名单）。
- **不涉及** `0E-4b2b`（`SpriteManifest`、`CommonModel`、`Timer_TimerModel`、`PanelOverrideRegistry`、`AuthUserStore`、`eslint.config.ts`、`utils/publisher/index.js`、`index.html`）、`0D-6a`、`0D-6b`。
- **不修改** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、任何 `.exml`、`AllSkins.json`、`default.res.json`、`AGENTS.md` 或根 `README.md`。
- **不手改** 任何生成产物；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件清单、Tri-barrel 核验与目标架构图

### 2.1 受影响文件精确审计表

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Core | 7 | [src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts)<br>[src/uiBridges/WarUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/WarUiBridge.ts)<br>[src/appSessions/NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts)<br>[src/appSessions/NavigationBackController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationBackController.ts)<br>[src/keyboard/KbManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/keyboard/KbManager.ts)<br>[src/appSessions/WarInputController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts)<br>[src/sounds/SoundPlayer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts) | `AppUiBridge` 增 `setBaseHandler`/`clearBaseHandler`；`WarUiBridge` 升级同构 `base/patch` 模型；`Coordinator` 改 `document` bubble；`BackController` 过滤修饰键 `Escape`；`KbManager` 迁 `window` bubble + 拦 `metaKey` + 修饰键同步 + 焦点增强 + `resetForTest`；`WarInputController` 显式修饰键守卫；`SoundPlayer` 运行态与队列全面收口 |
| 修改 Legacy | 1 | [src/uiBridges/LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts) | `install()` 改调 `setBaseHandler(...)`，`uninstallForTest()` 改调 `clearBaseHandler()` |
| 扩展/适配测试 | 7 | [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs)<br>[tests/ui-bridges.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-bridges.test.mjs)<br>[tests/navigation-overlay-coordinator.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-overlay-coordinator.test.mjs)<br>[tests/navigation-back-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-back-controller.test.mjs)<br>[tests/kb-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/kb-manager.test.mjs)<br>[tests/war-input-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/war-input-controller.test.mjs)<br>[tests/audio-and-nosleep.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/audio-and-nosleep.test.mjs) | 详见 §6.1 测试矩阵 |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）零改动；无新建源文件或新建测试文件。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下相关导出在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 与 [src/internalLegacy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalLegacy.ts) 中的精确行号已核实：

- `src/internal.ts`：
  - L8：`export * as UiBridges_AppUiBridge from "./uiBridges/AppUiBridge.ts";`
  - L9：`export * as UiBridges_WarUiBridge from "./uiBridges/WarUiBridge.ts";`
  - L18：`export * as AppSessions_BlockStore from "./appSessions/BlockStore.ts";`
  - L389：`export * as Keyboard_KbManager from "./keyboard/KbManager.ts";`
  - L391：`export * as AppSessions_NavigationOverlayCoordinator from "./appSessions/NavigationOverlayCoordinator.ts";`
  - L492：`export * as Sounds_SoundPlayer from "./sounds/SoundPlayer.ts";`
  - L494：`export * as AppSessions_NavigationBackController from "./appSessions/NavigationBackController.ts";`
  - L495：`export * as AppSessions_WarInputController from "./appSessions/WarInputController.ts";`
- `src/internalLegacy.ts`：
  - L146：`export * as UiBridges_LegacyUiBridgeAdapter from "./uiBridges/LegacyUiBridgeAdapter.ts";`
  - L149：`export * as UiBridges_LegacyUiShell from "./uiBridges/LegacyUiShell.ts";`

**零 TDZ 保证**：本次全部 8 个源文件改动均不新增任何跨模块顶层运行时依赖（`AppUiBridge`/`WarUiBridge` 仅维护模块内私有 `_baseHandler`/`_patchStack`；`KbManager` 仅在事件回调内读取 `document.activeElement`；`NavigationOverlayCoordinator` 与 `NavigationBackController` 维持既有单向调用；`SoundPlayer` 仅新增模块私有辅助函数），模块求值顺序零变化、零 TDZ 风险。

### 2.3 目标架构拓扑与混跑桥接 / 三层冒泡时序图

```mermaid
flowchart TD
    subgraph Bridges["混跑桥接分层 (Base 不清 Patch)"]
        RP["React 壳: patchHandler (高优先 LIFO 叠加)"]
        AUB["UiBridges_AppUiBridge (_baseHandler + _patchStack)"]
        WUB["UiBridges_WarUiBridge (_baseHandler + _patchStack)"]
        LBA["LegacyUiBridgeAdapter (仅 setBaseHandler / clearBaseHandler)"]
        BS["AppSessions_BlockStore (仅在最终 openBlock/closeBlock 变化时回同步)"]
    end

    subgraph KeyFlow["DOM 标准冒泡三层键位链路 (与注册顺序无关)"]
        RRoot["Layer 1: #tw-modal-root / #tw-ui-root (React onKeyDown 冒泡)"]
        Doc["Layer 2: document bubble (NavigationOverlayCoordinator -> handleDomEscape)"]
        Win["Layer 3: window bubble (KbManager: 拦 metaKey + 修饰键同步 + 焦点增强)"]
        WIC["WarInputController (显式修饰键守卫: Ctrl+S / Alt+1..3 / Shift+Space)"]
    end

    subgraph Audio["Sounds_SoundPlayer 运行态边界"]
        Guard["running 双重守卫 (await 前后)"]
        Queue["addToQueueForLongSfx (try/finally + 空队列清理)"]
        Life["pause 停清长音效 / resume BGM 自愈 / dispose 清理"]
    end

    RP -->|"patchHandler"| AUB
    RP -->|"patchHandler"| WUB
    LBA -->|"setBaseHandler / clearBaseHandler"| AUB
    LBA -->|"setBaseHandler / clearBaseHandler"| WUB
    BS --> AUB
    RRoot -->|"未 stopPropagation / 未 defaultPrevented"| Doc
    Doc -->|"未 consumed / 未 blocked"| Win
    Win --> WIC
    Guard --> Queue --> Life
```

```mermaid
sequenceDiagram
    participant React as "React 壳 (#tw-modal-root)"
    participant Bridge as "AppUiBridge / WarUiBridge"
    participant Legacy as "LegacyUiBridgeAdapter"
    participant Doc as "document bubble (Coordinator)"
    participant Win as "window bubble (KbManager)"
    participant WIC as "WarInputController"

    rect rgb(235, 245, 255)
        Note over React,Legacy: 场景 A：React 先启动并覆写，后续懒装 Legacy 零踩踏
        React->>Bridge: "patchHandler({ showToast, openBlock, showBeginTurn })"
        Note over Bridge: "_patchStack 保留 React 覆写"
        Legacy->>Bridge: "install() -> setBaseHandler(legacyHandlers)"
        Note over Bridge: "仅更新 _baseHandler，_patchStack 原样保留，React 覆写继续生效"
        Note over Bridge: "未覆写的桥接项回落到 Legacy base；openBlock 未变化故不误开 CommonBlockPanel"
    end

    rect rgb(240, 253, 244)
        Note over React,WIC: 场景 B：弹窗内 Escape 让渡 vs 冒泡关闭 vs 战局快捷键隔离
        React->>React: "弹窗内 Dropdown/Popover 按 Escape -> e.stopPropagation()"
        Note over React,Win: "事件停留在 Layer 1，外层弹窗不关闭，KbManager 不介入"

        React->>Doc: "普通焦点按 Escape (未拦截) -> 冒泡至 document"
        Doc->>Doc: "handleDomEscape() (忽略 ctrl/alt/meta/IME)"
        alt "命中弹窗 / MapPreview / 阻止"
            Doc->>Doc: "preventDefault() + stopPropagation()"
            Note over Doc,Win: "consumed / blocked，不进入 KbManager"
        else "无覆盖层 (noop / yieldToWar / yieldToLegacy)"
            Doc->>Win: "冒泡至 window bubble (KbManager)"
            Win->>WIC: "同步真实修饰键后派发 -> 显式守卫过滤"
        end
    end
```

---

## 3. 改造项 1：`AppUiBridge` / `WarUiBridge` 分层 `base / patch` 与 `LegacyUiBridgeAdapter` 解耦（决策 1A）

### 3.1 [src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts#L444-L476)

保留 `setHandler()`（覆盖 `_baseHandler` 且清空 `_patchStack`）与 `resetHandler()`（调 `setHandler(null)`）既有语义不变，新增两个 base 层 API：

```ts
export function setBaseHandler(handler: Partial<AppUiBridgeHandler> | null): void {
    const nextBase: AppUiBridgeHandler = { ..._DEFAULT_HANDLER };
    if (handler != null) {
        _applyPartial(nextBase, handler);
    }
    _baseHandler = nextBase;
    _recomputeHandler(handler == null);
}

export function clearBaseHandler(): void {
    setBaseHandler(null);
}
```

**`BlockStore` 回同步边界核验**（对照既有 `_recomputeHandler`）：
- `_recomputeHandler(resetBlockSync)` 仅比较**最终生效**的 `_handler.openBlock !== prevOpenBlock || _handler.closeBlock !== prevCloseBlock`（或 `resetBlockSync === true`）时才清空 `_lastSyncedBlockSignature` 并触发回同步。
- **情景 1（React 已通过 `patchHandler` 覆写 `openBlock`）**：随后 `LegacyUiBridgeAdapter.install()` 调 `setBaseHandler(legacyHandlers)` 时，顶层 React `openBlock` 仍获胜，`prevOpenBlock === _handler.openBlock`，`resetBlockSync === false`，因此**不会**误触发 Legacy `CommonBlockPanel`。
- **情景 2（React 未覆写 `openBlock`，且 `BlockStore` 当前存在活跃 Block）**：`LegacyUiBridgeAdapter.install()` 调 `setBaseHandler(legacyHandlers)` 时，最终生效的 `openBlock` 从 `_DEFAULT_HANDLER.openBlock` 切换为 Legacy `openBlock`，正常回同步弹出 `CommonBlockPanel`。
- **情景 3（`clearBaseHandler()`）**：`resetBlockSync = true`，保留 `_patchStack`；若 React 未覆写 `openBlock`，回落为 `_DEFAULT_HANDLER` 并清空 `_lastSyncedBlockSignature`；若 React 仍覆写 `openBlock`，继续保持 React 渲染，不会误卸载。

> [!WARNING]
> **必须核查 `setBaseHandler(null)` 时 `_lastSyncedBlockSignature` 的行为**：若 React 已 patch 了 `openBlock` 且此时活跃 Block 正在展示，调用 `clearBaseHandler()` 传 `resetBlockSync = true` 会清空 `_lastSyncedBlockSignature` 后因 `_hasCustomHandler("openBlock") && activeEntry != null` 再次向同一 React `openBlock` 派发一次（幂等，但建议仅当最终 `_handler.openBlock === _DEFAULT_HANDLER.openBlock` 时才传 `resetBlockSync = true`，或者直接传 `false` 依靠 `prevOpenBlock !== _handler.openBlock` / `prevCloseBlock !== _handler.closeBlock` 精准判定是否变更）。**推荐写法**：`setBaseHandler` 中调用 `_recomputeHandler(false)`——当 base 被清空且 React 未 patch 时，`prevOpenBlock !== _handler.openBlock` 必然为 `true`（从 Legacy 退回默认），同样会清空 `_lastSyncedBlockSignature`；而当 React 仍覆盖 `openBlock` 时则零冗余重派发。

### 3.2 [src/uiBridges/WarUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/WarUiBridge.ts#L47-L79)

将 `WarUiBridge` 升级为与 `AppUiBridge` 完全同构的 `_baseHandler` + `_patchStack` + `_handler` 模型：

```ts
let _baseHandler: WarUiBridgeHandler = { ..._DEFAULT_HANDLER };
let _handler: WarUiBridgeHandler     = { ..._DEFAULT_HANDLER };
const _patchStack: Array<{ token: number; patch: Partial<WarUiBridgeHandler> }> = [];
let _nextPatchToken = 0;

function _applyPartial(target: WarUiBridgeHandler, patch: Partial<WarUiBridgeHandler>): void {
    const dest = target as unknown as Record<string, unknown>;
    for (const key in patch) {
        const k = key as keyof WarUiBridgeHandler;
        const fn = patch[k];
        if (fn !== undefined) {
            dest[k] = fn;
        }
    }
}

function _recomputeHandler(): void {
    const next: WarUiBridgeHandler = { ..._baseHandler };
    for (const entry of _patchStack) {
        _applyPartial(next, entry.patch);
    }
    _handler = next;
}

export function setHandler(handler: Partial<WarUiBridgeHandler> | null): void {
    const nextBase: WarUiBridgeHandler = { ..._DEFAULT_HANDLER };
    if (handler != null) {
        _applyPartial(nextBase, handler);
    }
    _baseHandler = nextBase;
    _patchStack.length = 0;
    _recomputeHandler();
}

export function resetHandler(): void {
    setHandler(null);
}

export function setBaseHandler(handler: Partial<WarUiBridgeHandler> | null): void {
    const nextBase: WarUiBridgeHandler = { ..._DEFAULT_HANDLER };
    if (handler != null) {
        _applyPartial(nextBase, handler);
    }
    _baseHandler = nextBase;
    _recomputeHandler();
}

export function clearBaseHandler(): void {
    setBaseHandler(null);
}

export function patchHandler(patch: Partial<WarUiBridgeHandler>): () => void {
    const token = ++_nextPatchToken;
    _patchStack.push({ token : token, patch : { ...patch } });
    _recomputeHandler();

    let revoked = false;
    return () => {
        if (revoked) {
            return;
        }
        revoked = true;
        const index = _patchStack.findIndex(entry => entry.token === token);
        if (index >= 0) {
            _patchStack.splice(index, 1);
            _recomputeHandler();
        }
    };
}
```

- 严格快照 `{ ...patch }` 防外部对象后续突变；支持 LIFO 叠加、乱序撤销与幂等撤销；4 个对外调用函数（`showBeginTurn`、`showCaptureProgress`、`showBigDialogue`、`showSmallDialogue`）签名零变化。

### 3.3 [src/uiBridges/LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L9-L84)

- L10：`UiBridges_AppUiBridge.setHandler({ ... })` → `UiBridges_AppUiBridge.setBaseHandler({ ... })`。
- L44：`UiBridges_WarUiBridge.setHandler({ ... })` → `UiBridges_WarUiBridge.setBaseHandler({ ... })`。
- L82：`UiBridges_AppUiBridge.resetHandler()` → `UiBridges_AppUiBridge.clearBaseHandler()`。
- L83：`UiBridges_WarUiBridge.resetHandler()` → `UiBridges_WarUiBridge.clearBaseHandler()`。
- 由 §6.1 新增的零白名单 AST 守卫永久禁止 `LegacyUiBridgeAdapter.ts` 调用 `setHandler` 或 `resetHandler`。

---

## 4. 改造项 2：标准冒泡三层 `Escape` 让渡与 `KbManager` / `WarInputController` 修饰键及焦点隔离（决策 2A + 3A）

### 4.1 [src/appSessions/NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L63-L76)

- 将 `_defaultRuntimeAdapter.addDomKeydownListener` 的注册与注销阶段从 capture（`true`）改为 **bubble（`false`）**：
  ```ts
  addDomKeydownListener : (listener) => {
      if ((typeof document === "undefined") || (typeof document.addEventListener !== "function")) {
          return () => {};
      }
      document.addEventListener("keydown", listener, false);
      let isRemoved = false;
      return () => {
          if (isRemoved) {
              return;
          }
          isRemoved = true;
          document.removeEventListener("keydown", listener, false);
      };
  },
  ```
- **天然三层顺序**：
  1. **Layer 1（React 根 `#tw-modal-root` / `#tw-ui-root` 冒泡）**：弹窗内下拉、Popover、Combobox 或自定义输入组件只需标准的 `e.stopPropagation()` 或 `e.preventDefault()` 即可消费 `Escape`；
  2. **Layer 2（`document` 冒泡，`NavigationOverlayCoordinator`）**：内层未消费的 `Escape` 交由 `handleDomEscape` 按跨栈模态优先级关闭外层弹窗/全屏 `MapPreview`；
  3. **Layer 3（`window` 冒泡，`KbManager`）**：未 consumed / 未 blocked 的按键才透传至 `KbManager` 与 `WarInputController` / Legacy 面板。
  - 彻底独立于 `AppCore` 的 `init()` / `install()` 注册顺序，未来反复卸载重装 Coordinator 也不会反转次序。

### 4.2 [src/appSessions/NavigationBackController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationBackController.ts#L333-L346)

- 在 `handleDomEscape(event, overrides?)` 开头守卫补充系统修饰键过滤：
  ```ts
  export function handleDomEscape(
      event      : KeyboardEvent,
      overrides? : BackRequestOverrides,
  ): AppSessions_NavigationTypes.BackResult {
      if (
          event.defaultPrevented
          || event.isComposing
          || (event.key === "Process")
          || (event.key !== "Escape")
          || Boolean(event.ctrlKey)
          || Boolean(event.altKey)
          || Boolean(event.metaKey)
      ) {
          return "noop";
      }
      const result = requestBack("escape", overrides);
      if ((result === "consumed") || (result === "blocked")) {
          event.preventDefault();
          event.stopPropagation();
      }
      return result;
  }
  ```

### 4.3 [src/keyboard/KbManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/keyboard/KbManager.ts#L26-L41), [L250-L309](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/keyboard/KbManager.ts#L250-L309)

1. **`window` bubble 监听与 `resetForTest()`**：
   - 将 `keydown` / `keyup` 从 `document.addEventListener(...)` 迁移至 `window.addEventListener("keydown", _onKeyDown, false)` 与 `window.addEventListener("keyup", _onKeyUp, false)`（与既有 `window.addEventListener("blur", clearKeys)` 统一；保留 `typeof window !== "undefined" && typeof window.addEventListener === "function"` 纯 Node VM 安全守卫）。
   - 保存 `_removeNotifyListeners: (() => void) | null = null`（由 `Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null)` 返回）。
   - 新增 `export function resetForTest(): void`：
     - 若 `_isInitialized` 为 `true` 且 `typeof window !== "undefined" && typeof window.removeEventListener === "function"`，对称移除 `"keydown"`、`"keyup"`、`"blur"`；
     - 调用 `_removeNotifyListeners?.()` 并置 `null`；
     - 清空 `_allKeys`、`_newKeys`、`_listenerArray`、`_blockerTokenSet`；重置 `_nextBlockerToken = 0`、`_isInitialized = false`。
2. **`metaKey` 拦截**：
   - `_onKeyDown` 在 `_checkIsComposing(e)` 之后无条件拦截 `if (Boolean(e.metaKey)) { return; }`（不 `preventDefault`、不记录按键、不派发）；
   - `_onKeyUp` 仍先从 `_allKeys` 与 `_newKeys` 删除 `keyCode`（防卡键），再于 `if (Boolean(e.metaKey) || _checkShouldIgnoreTargetKey(resolvedTarget, e.key) || isBlocked()) { return; }` 早退。
3. **焦点目标增强 `_resolveEventTarget(e)`**：
   - 新增辅助判断 `_isTopLevelNonInteractiveTarget(target)`: 仅当 `target == null`、`target === window`、`target === document`，或 `tagName.toUpperCase()` 为 `"HTML"` / `"BODY"` 时返回 `true`。
   - 解析顺序：
     ```ts
     function _resolveEventTarget(e: KeyboardEvent): EventTarget | null {
         const path = (typeof e.composedPath === "function") ? e.composedPath() : null;
         const primaryTarget = ((path != null) && (path.length > 0)) ? path[0] : (e.target ?? null);
         if (_getTargetControlKind(primaryTarget) != null) {
             return primaryTarget;
         }
         if (_isTopLevelNonInteractiveTarget(primaryTarget) && (typeof document !== "undefined")) {
             const activeElement = document.activeElement ?? null;
             if (activeElement != null) {
                 return activeElement;
             }
         }
         return primaryTarget;
     }
     ```
   - 兼顾 Shadow DOM `composedPath()[0]` 与顶层 `document`/`body`/`window` 派发时仍受 `document.activeElement`（如 `<input>`）保护。
4. **修饰键防失步同步 `_syncAndBuildEffectiveAllKeys(e, keyCode)`**：
   - 仅当事件对应属性 `typeof e.ctrlKey === "boolean"` / `typeof e.altKey === "boolean"` / `typeof e.shiftKey === "boolean"` 时执行（完整兼容省略修饰键字段的极简 mock 事件）：
     ```ts
     const MODIFIER_SYNC_SPECS = [
         { prop : "ctrlKey",  keyCode : Keyboard_KbTypes.KeyCode.Control },
         { prop : "altKey",   keyCode : Keyboard_KbTypes.KeyCode.Alt     },
         { prop : "shiftKey", keyCode : Keyboard_KbTypes.KeyCode.Shift   },
     ] as const;

     function _buildEffectiveAllKeys(
         e       : KeyboardEvent,
         keyCode : Keyboard_KbTypes.KeyCode,
     ): Set<Keyboard_KbTypes.KeyCode> {
         for (const spec of MODIFIER_SYNC_SPECS) {
             const state = e[spec.prop];
             if ((typeof state === "boolean") && (!state) && (keyCode !== spec.keyCode)) {
                 _allKeys.delete(spec.keyCode);
                 _newKeys.delete(spec.keyCode);
             }
         }

         const effectiveAllKeys = new Set(_allKeys);
         for (const spec of MODIFIER_SYNC_SPECS) {
             if (e[spec.prop] === true) {
                 effectiveAllKeys.add(spec.keyCode);
             }
         }
         return effectiveAllKeys;
     }
     ```
   - **关键不变量**：真实属性为 `false`（且非按下修饰键自身）时清理持久 `_allKeys` 中的陈旧修饰键；真实属性为 `true` 时**仅**向本次派发快照 `effectiveAllKeys` 临时并入该修饰键，**绝不**反向写入持久 `_allKeys`，防止后续丢失对应 `keyup` 后永久卡键。
   - `_invokeListeners(effectiveAllKeys)` 使用该快照构造 `eventData.allKeys`（`_onKeyUp` 同样经 `_buildEffectiveAllKeys(e, keyCode)` 构造 `effectiveAllKeys`，但跳过对刚松开的 `keyCode` 的重新并入）。
     - **细节守卫**：在 `_onKeyUp` 中松开修饰键自身（例如松开 `Control` 时某些环境事件上 `e.ctrlKey` 仍可能为 `true`）时，应在合并后显式 `effectiveAllKeys.delete(keyCode)`。
5. **精准 `preventDefault()`**：
   - 将 L269–L273 收紧为仅拦截纯净组合（排除多余修饰键）：
     ```ts
     const lowerKey = key.toLowerCase();
     const hasCtrl  = Boolean(e.ctrlKey);
     const hasAlt   = Boolean(e.altKey);
     const hasMeta  = Boolean(e.metaKey);
     if (
         ((lowerKey === "s") && hasCtrl && (!hasAlt) && (!hasMeta))
         || ((lowerKey === " ") && hasAlt && (!hasCtrl) && (!hasMeta))
     ) {
         e.preventDefault();
     }
     ```

### 4.4 [src/appSessions/WarInputController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts#L199-L360)

在 `_onKeyboard` 提取统一的修饰键布尔标记：

```ts
const hasKeyCtrl   = allKeys.has(Keyboard_KbTypes.KeyCode.Control);
const hasKeyAlt    = allKeys.has(Keyboard_KbTypes.KeyCode.Alt);
const hasCtrlOrAlt = hasKeyCtrl || hasKeyAlt;
```

各快捷键分支显式守卫矩阵：

| 分支 | 快捷键 | 准入条件 | 行为 |
| :--- | :--- | :--- | :--- |
| 回放（`ReplayWar` / `HalfwayReplayWar`） | `Num3` / `Num2` / `Num1` | **`!hasKeyCtrl`**（允许 `hasKeyAlt` 倒退） | 无 `Alt` 前进，带 `Alt` 倒退；`Ctrl+1/2/3`（浏览器切标签页）彻底放行 |
| 回放（`ReplayWar` / `HalfwayReplayWar`） | `Whitespace` | **`!hasCtrlOrAlt`**（允许 `Shift` 单步） | 无 `Shift` 播放/暂停，带 `Shift` 单步；`Ctrl+Space` / `Alt+Space` 放行 |
| 地图编辑器（`MapEditorWar`） | `Ctrl+S` | `newKeys.has(S) && hasKeyCtrl && !hasKeyAlt` | 手动保存（保留 500ms 防抖与 10s 冷却） |
| 常规 / 编辑器单键 | `J`/`Enter`、`K`、`I`、`U`、`Y`、`Q`/`E`、`W`/`A`/`S`/`D` | **`!hasCtrlOrAlt`** | 杜绝 `Ctrl+U` / `Alt+Y` / `Alt+Q` / `Ctrl+E` / `Alt+W/A/S/D` 等误触 |

---

## 5. 改造项 3：`SoundPlayer` 运行态边界与长音效队列收口（决策 4A）

对 [src/sounds/SoundPlayer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts) 做以下精确收口：

### 5.1 新增模块私有辅助函数

```ts
function _isAudioRunning(): boolean {
    return (_audioContext != null) && (_audioContext.state === "running");
}

function _stopAndClearOngoingLongSfx(): void {
    for (const data of _ongoingLongSfxDataDict.values()) {
        if (data.timeoutId != null) {
            globalThis.clearTimeout(data.timeoutId);
            data.timeoutId = null;
        }
        _safeStopAndDisconnectSourceNode(data.sourceNode);
        data.sourceNode = null;
    }
    _ongoingLongSfxDataDict.clear();
}

function _ensureDesiredBgmPlaying(): void {
    if (!_isAudioRunning() || (_desiredBgmCode === Sounds_Constants.BgmSfxCode.None)) {
        return;
    }
    if ((_playingBgmCode !== _desiredBgmCode) || (_bgmSourceNode == null) || _desiredBgmForceRestart) {
        const targetCode        = _desiredBgmCode;
        _desiredBgmForceRestart = false;
        _setPlayingBgmCode(targetCode);
        void _playBgmForNormal(targetCode);
    }
}
```

- 注意：`_playBgmForNormal(bgmCode)` 异步 `loadAudioBuffer` 返回后，也应复检 `if (_isAudioRunning() && (bgmCode === getPlayingBgmCode()))` 再调用 `_doPlayBgmForNormal(audioBuffer, bgmCfg)`，避免切后台期间解码完成后偷偷起播。

### 5.2 各生命周期与播放函数改造要点

1. **`unlockFromUserGesture()`**（[L240-L270](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L240-L270)）：
   - 复用 `_ensureDesiredBgmPlaying()` 替换 L260–L267 重复代码。
2. **`resume()`**（[L272-L292](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L272-L292)）：
   - 抽离局部回调 `onResumeSettled = () => { _syncPlaybackStore(); _ensureDesiredBgmPlaying(); }`；
   - `ctx.resume()` 若返回 Promise，`.then(onResumeSettled, () => _syncPlaybackStore())`；同步返回或无 Promise 时直接调用 `onResumeSettled()`。
   - **竞态保护**：当 `playBgm(code)` 尚未完成或解码途中页面隐藏导致 `_bgmSourceNode == null` 且 `_playingBgmCode === _desiredBgmCode` 时，切回前台 `resume()` 自动自愈补播 BGM。
3. **`pause()`**（[L293-L313](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L293-L313)）：
   - 除 `ctx.suspend()` 与 `_stopAllShortSfx()` 外，同步调用 `_stopAndClearOngoingLongSfx()`，防止切后台期间移动循环音残响或淡出 `setTimeout` 走表触发。
   - `UnitView` 后续若调用 `fadeoutLongSfxForMoveUnit(cfg)`，在 `doFadeoutLongSfxForMoveUnit` 中因 `_ongoingLongSfxDataDict.get(cfg) == null` 天然安全早退。
4. **`playShortSfx()` & `_doPlayShortSfx()`**（[L609-L654](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L609-L654)）：
   - `playShortSfx()` 入口守卫改为 `if ((!_isInitialized) || (!_isAudioRunning())) { return; }`（未解锁或已暂停时零 fetch、零解码、零排队）；
   - `await loadAudioBuffer(path)` 返回后再次复检 `if (!_isAudioRunning()) { return; }`（仍可先写入 `cacheDict.set(...)` 保留预解码收益，但严禁起播）；
   - `_doPlayShortSfx()` 入口守卫同步加入 `|| (!_isAudioRunning())`。
5. **`playLongSfxForMoveUnit()`、`doPlayLongSfxForMoveUnit()` & `fadeoutLongSfxForMoveUnit()`**（[L687-L745](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L687-L745)）：
   - `doPlayLongSfxForMoveUnit()` 入口守卫改为 `if ((_longSfxMainGain == null) || (!_isAudioRunning())) { return; }`；
   - `await getLongSfxBuffer(cfg)` 返回后再次复检 `if ((buffer == null) || (_longSfxMainGain == null) || (!_isAudioRunning())) { return; }`；
   - `createLongSfxSourceNode(..., needStart)` 在 `needStart && _isAudioRunning()` 时才调 `sourceNode.start()`；
   - `playLongSfxForMoveUnit()` 与 `fadeoutLongSfxForMoveUnit()` 对 `addToQueueForLongSfx(...)` 的返回 Promise 挂 `.catch(error => Logger.warn(...))`（若希望保留 `playLongSfxForMoveUnit` 的 async 返回契约，则在 `try { await addToQueueForLongSfx(...); } catch (error) { Logger.warn(...); }` 内消化，杜绝未捕获 rejection）。
6. **`addToQueueForLongSfx()`**（[L813-L847](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L813-L847)）：
   ```ts
   function addToQueueForLongSfx<T>(cfg: Sounds_Types.BgmSfxCfg, rawFunc: () => Promise<T>): Promise<T> {
       return new Promise<T>((resolve, reject) => {
           const func = async (): Promise<void> => {
               const funcList = _queueDictForLongSfx.get(cfg);
               if ((!funcList) || (funcList[0] !== func)) {
                   reject(Helpers_Misc.newError(`SoundManager.addToQueueForLongSfx() invalid queue state.`));
                   return;
               }
               try {
                   resolve(await rawFunc());
               } catch (error) {
                   reject(error);
               } finally {
                   const activeQueue = _queueDictForLongSfx.get(cfg);
                   if ((activeQueue != null) && (activeQueue[0] === func)) {
                       activeQueue.shift();
                       if (activeQueue.length > 0) {
                           void activeQueue[0]();
                       } else {
                           _queueDictForLongSfx.delete(cfg);
                       }
                   }
               }
           };

           const currQueue = _queueDictForLongSfx.get(cfg);
           if (currQueue) {
               currQueue.push(func);
               if (currQueue.length === 1) {
                   void func();
               }
           } else {
               _queueDictForLongSfx.set(cfg, [func]);
               void func();
           }
       });
   }
   ```
   - 任何同步抛错或异步 reject 都能通过 `finally` 安全出队、继续执行后续排队任务，并在队列清空后 `delete(cfg)` 释放 Map 槽位；同时检查 `activeQueue === _queueDictForLongSfx.get(cfg)` 且 `activeQueue[0] === func`，防止 `dispose()` / `resetForTest()` 清空队列后误操作新代际队列。
7. **`dispose()` & `resetForTest()`**（[L852-L894](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts#L852-L894)）：
   - `dispose()`：在 `_disposeAllBgm()` 与 `_disposeAllSfx()` 之外补清 `_longSfxBufferCache.clear()`、`_stopAndClearOngoingLongSfx()` 与 `_queueDictForLongSfx.clear()`（保持 `_audioContext` 可继续复用）。
   - `resetForTest()`：复用 `_stopAndClearOngoingLongSfx()`；在置 `_audioContext = null` 前捕获 `const oldCtx = _audioContext;`，并在清空后安全执行：
     ```ts
     if ((oldCtx != null) && (typeof (oldCtx as { close?: unknown }).close === "function")) {
         try {
             const closeResult: unknown = (oldCtx as { close: () => unknown }).close();
             if ((closeResult != null) && (typeof (closeResult as PromiseLike<unknown>).then === "function")) {
                 void (closeResult as PromiseLike<unknown>).then(undefined, () => {});
             }
         } catch {
             // Ignore close errors in test mocks or already-closed contexts.
         }
     }
     ```

---

## 6. 测试矩阵、AST 守卫与常见踩坑清单（决策 5A）

### 6.1 受影响测试文件精确矩阵（7 个既有文件，零新建）

| 测试文件 | 变更类型 | 具体覆盖 / 适配要点 |
| :--- | :-: | :--- |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | **新增 2 条 AST 守卫** | ① **零白名单 AST 守卫 1**：禁止 `src/uiBridges/LegacyUiBridgeAdapter.ts` 调用 `UiBridges_AppUiBridge.{setHandler,resetHandler}` 或 `UiBridges_WarUiBridge.{setHandler,resetHandler}`（覆盖命名空间属性/下标、别名、解构），附正/负合成用例；<br>② **零白名单 AST 守卫 2**：禁止 `src/appSessions/NavigationOverlayCoordinator.ts` 在 `document.addEventListener("keydown", ...)` 传入 capture（`true` 或 `{ capture: true }`），附正/负合成用例 |
| [tests/ui-bridges.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-bridges.test.mjs) | 扩展 | ① `AppUiBridge.setBaseHandler` / `clearBaseHandler`：先 `patchHandler` 再 `setBaseHandler` / `clearBaseHandler` 均保留 React `_patchStack`，未覆写键回退至新 base / default；<br>② `AppUiBridge` `BlockStore` 回同步边界：React 已 `patchHandler({ openBlock })` 时后装 Legacy base 不误触 Legacy `openBlock`；React 未覆写且有活跃 Block 时后装 Legacy base 正常回同步；<br>③ `WarUiBridge.setBaseHandler` / `clearBaseHandler` / `patchHandler`：快照防突变、LIFO 叠加、乱序/幂等 revoke、`setHandler` 清栈、`setBaseHandler` 保栈；<br>④ 核查既有 `LegacyUiBridgeAdapter.install()` / `uninstallForTest()` 用例：追加“React 先 `patchHandler` 后安装再卸载 `LegacyUiBridgeAdapter` 仍保持 React 覆写存活”断言 |
| [tests/navigation-overlay-coordinator.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-overlay-coordinator.test.mjs) | 扩展 | 验证默认适配器以 bubble（`false`）向 `document` 注册与移除 `"keydown"`；模拟内层 React 控件先调用 `stopPropagation()` 或 `preventDefault()` 时外层弹窗不被关闭 |
| [tests/navigation-back-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-back-controller.test.mjs) | 扩展 | 验证 `handleDomEscape` 对 `ctrlKey: true`、`altKey: true`、`metaKey: true` 的 `Escape` 均返回 `"noop"` 且不触发 `preventDefault()` / `stopPropagation()` |
| [tests/kb-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/kb-manager.test.mjs) | 适配 + 扩展 | ① `createDomMock()` 将 `keydown`/`keyup` 派发目标从 `document` 迁至 `window`；<br>② 验证 `metaKey: true` 在 `keydown` 完全拦截（不 `preventDefault`、不记录、不派发），`keyup` 清残留按键；<br>③ 验证 `composedPath()[0]` 优先以及顶层靶（`window`/`document`/`HTML`/`BODY`/`null`）回退 `document.activeElement` 屏蔽 `<input>`；<br>④ 验证 `_allKeys` 与真实 `ctrlKey`/`altKey`/`shiftKey` 双向防失步同步（且临时并入的修饰键不反向写死进 `_allKeys`）；<br>⑤ 验证 `Alt+Ctrl+S` / `Meta+Ctrl+S` / `Ctrl+Alt+Space` 不再触发 `preventDefault()`；<br>⑥ 验证 `resetForTest()` 对称卸载监听与清空内部状态 |
| [tests/war-input-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/war-input-controller.test.mjs) | 适配 + 扩展 | ① 将全部 `env.doc.dispatch('keydown'/'keyup', ...)` 迁至 `env.win.dispatch(...)`；<br>② 适配 L905–L938 回放 `Alt+1/2/3` 与 `Shift+Space` 用例：在后续 `1`/`2`/`3`/`Space` 事件上按真实浏览器语义补传 `{ altKey: true }` / `{ shiftKey: true }`；<br>③ 新增修饰键拦截矩阵：`Ctrl+U`/`Alt+Y`/`Alt+Q`/`Ctrl+E`/`Ctrl+K`/`Ctrl+J`/`Ctrl+Enter`/`Alt+W/A/S/D`/`Ctrl+Alt+S`/回放 `Ctrl+1/2/3`/`Ctrl+Space`/`Alt+Space` 均被安全忽略 |
| [tests/audio-and-nosleep.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/audio-and-nosleep.test.mjs) | 扩展 | ① `suspended` 状态下 `playShortSfx()` 与 `doPlayLongSfxForMoveUnit()` 零起播、零堆积（且异步解码途中 `pause()` 后返回亦不起播）；<br>② `addToQueueForLongSfx` 遇异常 `rawFunc()` 仍通过 `finally` 出队、继续执行后续项、空队列删除键；<br>③ `pause()` 同步停清活跃长音效 `sourceNode` 与淡出 `timeoutId`；<br>④ `resume()` 在 `_bgmSourceNode == null` 且存在 `desiredBgmCode` 时自愈补播 BGM；<br>⑤ `dispose()` 清空长音效缓存/活跃项/队列；`resetForTest()` 安全调用 `audioContext.close()` |

### 6.2 常见踩坑检查清单（8 条）

1. **`tests/war-input-controller.test.mjs` L905–L938 隐式旧键态依赖**：该测试原先仅在前一条事件派发 `Alt`/`Shift` 键、未在紧随的 `1`/`2`/`3`/`Space` 事件传 `{ altKey: true }` / `{ shiftKey: true }`（而 `createKeyEvent` 默认 `altKey: false, shiftKey: false`）。启用 `KbManager` 的真实修饰键同步后，必须同步补齐真实浏览器会携带的 `altKey: true` / `shiftKey: true` 字段（与 L631 `Ctrl+S` 传 `{ ctrlKey: true }` 对齐）。
2. **极简 mock 事件省略修饰键属性**：当事件对象的 `ctrlKey`/`altKey`/`shiftKey` 为 `undefined`（非布尔值）时，`KbManager` 跳过清理/合并，避免破坏既有精简测试桩；且按下 `Control`/`Alt`/`Shift` 自身时不对自身做 `false` 清除。
3. **临时 `effectiveAllKeys` 绝不污染持久 `_allKeys`**：当 `e.ctrlKey === true` 等为真但 `_allKeys` 未记录该键时，仅并入本次派发快照；若反向写入 `_allKeys`，后续若失焦或未收到修饰键 `keyup` 会导致永久卡键。
4. **`_onKeyUp` 松开修饰键自身防回灌**：某些浏览器/测试桩在修饰键 `keyup` 事件上仍携带 `e.ctrlKey === true` 等，在合并 `effectiveAllKeys` 后必须显式 `effectiveAllKeys.delete(keyCode)`。
5. **`AppUiBridge.setBaseHandler` 的 `BlockStore` 回同步边界**：React 已通过 `patchHandler({ openBlock })` 接管时，后装/清空 Legacy base 均不应误触发 Legacy `CommonBlockPanel` 或无谓重派发。
6. **`KbManager.init()` 迁至 `window` 后保持纯 Node VM 安全**：缺 `window.addEventListener` / `window.removeEventListener` 或 `document.activeElement` 时零抛错。
7. **`SoundPlayer` `await` 前后双重守卫与 `resume()` 自愈防重**：`playShortSfx` / `doPlayLongSfxForMoveUnit` / `_playBgmForNormal` 均需在异步解码返回后复检 `_isAudioRunning()`；`resume()` 的 BGM 自愈须先判断 `_playingBgmCode !== _desiredBgmCode || _bgmSourceNode == null || _desiredBgmForceRestart` 以防双源重叠。
8. **红线坚守**：严禁修改三份 Barrel 导出顺序；严禁触碰 `DomainReadModelRegistry`（`84`）、Push（`23/97`）、`CommonBlockPanel`（`8` 文件白名单）与 `LegacyUiShell` 既有两条零白名单 AST 守卫。

---

## 7. 分阶段实施与验收计划

### Phase 1：`AppUiBridge` / `WarUiBridge` 分层 `base / patch` 与 `LegacyUiBridgeAdapter` 解耦

- 修改 [src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts)（新增 `setBaseHandler`、`clearBaseHandler`，`_recomputeHandler(false)`）。
- 修改 [src/uiBridges/WarUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/WarUiBridge.ts)（升级同构 `_baseHandler` + `_patchStack` 模型，新增 `setBaseHandler`、`clearBaseHandler`、`patchHandler`）。
- 修改 [src/uiBridges/LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts)（改调 `setBaseHandler` / `clearBaseHandler`）。
- 检查：`npm run check` 通过。

### Phase 2：`Escape` 三层冒泡让渡与 `KbManager` / `WarInputController` 修饰键及焦点隔离

- 修改 [src/appSessions/NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts)（`document` `keydown` capture → bubble）。
- 修改 [src/appSessions/NavigationBackController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationBackController.ts)（`handleDomEscape` 排除 `ctrlKey`/`altKey`/`metaKey`）。
- 修改 [src/keyboard/KbManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/keyboard/KbManager.ts)（`keydown`/`keyup` 迁 `window` bubble、拦 `metaKey`、焦点解析增强、真实修饰键同步、纯净组合 `preventDefault`、新增 `resetForTest()`）。
- 修改 [src/appSessions/WarInputController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarInputController.ts)（全分支显式修饰键守卫）。
- 检查：`npm run check` 通过。

### Phase 3：`SoundPlayer` 运行态边界与长音效队列收口

- 修改 [src/sounds/SoundPlayer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/sounds/SoundPlayer.ts)（`_isAudioRunning`、`_stopAndClearOngoingLongSfx`、`_ensureDesiredBgmPlaying`、`await` 前后双重守卫、`addToQueueForLongSfx` `try/finally` 与空队列清理、`pause()`/`resume()`/`dispose()`/`resetForTest()` 收口）。
- 检查：`npm run check` 通过。

### Phase 4：AST 守卫、单测、Lint、构建与真实 Chrome 4 场景 E2E 验收

依次运行自动化基线（Windows PowerShell，各命令独立执行并检查 `$LASTEXITCODE`）：

1. `npm run check`（`tsc --noEmit`）
2. `node --experimental-vm-modules --test tests/infra-egret-boundary.test.mjs tests/ui-bridges.test.mjs tests/navigation-overlay-coordinator.test.mjs tests/navigation-back-controller.test.mjs tests/kb-manager.test.mjs tests/war-input-controller.test.mjs tests/audio-and-nosleep.test.mjs`
3. `npm test`（含 `domain-read-models-lifecycle` `84` 项、`ws-rpc-manager` `23/97` 项、`constant-map-inlining` 等全量回归）
4. `npm run testEgretCircleRef`
5. `npx eslint src/uiBridges/AppUiBridge.ts src/uiBridges/WarUiBridge.ts src/uiBridges/LegacyUiBridgeAdapter.ts src/appSessions/NavigationOverlayCoordinator.ts src/appSessions/NavigationBackController.ts src/keyboard/KbManager.ts src/appSessions/WarInputController.ts src/sounds/SoundPlayer.ts`
6. `npm run build`（验证 `tsc && vite build` 成功产出）

**真实 Chrome 4 场景 E2E 验收表**：

> [!IMPORTANT]
> 按本机调试规则，执行 E2E 时优先使用 **`chrome-devtools-local` MCP**（连接 `http://127.0.0.1:9222`），不静默回退至内置 `browser` subagent。验收结束关闭临时标签页、清除临时状态并停止临时后台服务。

| 场景 | 验证步骤 | 预期结果 |
| :-: | :--- | :--- |
| 1 | **混跑 Bridge 分层防踩踏（`vite dev`）**：在隔离运行或控制台模拟“先 `AppUiBridge.patchHandler` + `WarUiBridge.patchHandler` 覆写，再触发 `LegacyUiBridgeAdapter.install()` 与 `uninstallForTest()`”，同时检查存在活跃 `BlockStore` 时的 `openBlock` 行为 | React/上层 patch 覆写全程存活不被清空；未覆写的桥接项正常落入 Legacy base；已覆写 `openBlock` 时安装 Legacy base 不误弹 Legacy `CommonBlockPanel` |
| 2 | **三层冒泡 `Escape` 让渡（`vite dev`）**：打开一个覆盖层并在 `#tw-modal-root` 内模拟挂载一个带冒泡 `keydown` 监听（对 `Escape` 调 `e.stopPropagation()`）的内层下拉节点；先聚焦内层节点按 `Escape`，再移除 `stopPropagation()` 或聚焦普通 `<input>` 按 `Escape`，并验证 `Ctrl+Esc` / `Alt+Esc` / `Meta+Esc` | 内层节点消费时外层弹窗保持打开且 `KbManager` 不收到事件；冒泡到达 `document` 时外层弹窗正常关闭；带 `Ctrl`/`Alt`/`Meta` 的 `Escape` 被忽略（返回 `"noop"`） |
| 3 | **战局/编辑器修饰键与焦点隔离（`vite dev`）**：进入真实回放与本地单人战局，测试 `Ctrl+U` / `Alt+Q` / `Alt+Y` / `Ctrl+W/A/S/D` / `Meta+K` 与输入框聚焦按键，再测试合法 `Alt+1/2/3`、`Shift+Space`、单键 `Q`/`E`/`WASD` 与 `Ctrl+S`（编辑器） | 带无关修饰键的快捷键与输入框内按键零误触（不弹出结束回合确认、不缩放、不移动光标）；合法组合键与纯净单键均正常工作，失焦再切回无卡键现象 |
| 4 | **`SoundPlayer` 未解锁防爆音与 `vite preview` 生产包回归**：① `vite preview`（`http://127.0.0.1:4173/`）冷启动未解锁音频状态下连续点击按钮并验证 `playShortSfx` 零堆积，随后首次手势解锁确认 BGM 正常起播无爆音，模拟切隐藏/恢复验证长音效停止与 BGM 自愈；② 完整跑通 Login → Lobby → 真实战局，核验 Console 零应用错误 | 解锁前点击无 suspended 堆积与解锁瞬时齐响；切后台再切回长音效无残响且 BGM 状态正确；生产包默认 `"legacyScaled"` 零回归、Console 零 JS/运行期错误 |

### Phase 4 验收结果记录（2026-12-30）

- **关联提交与运行环境**：
  - 提交范围：`07e4aeb8`（设计文档）、`fbf7fd02`（Phase 1：`AppUiBridge`/`WarUiBridge` base/patch 分层与 `LegacyUiBridgeAdapter` 解耦）、`b8985cea`（Phase 2：`Escape` 冒泡三层让渡、`KbManager` 加固与 `WarInputController` 修饰键守卫）、`04f974a4`（Phase 3：`SoundPlayer` 运行态守卫、长音效队列恢复与生命周期清理），以及本次 Phase 4（`tests/infra-egret-boundary.test.mjs` 新增 2 条零白名单 AST 守卫及正负合成用例 + 本验收记录）。
  - 浏览器与工具：`chrome-devtools-local` MCP（`http://127.0.0.1:9222`），`Chrome/159.0.0.0`（Windows x64）；未改动 `TinyWarsGameServerCs`、`TinyWarsExternals`、`README.md`、`AGENTS.md` 或任何生成产物。
  - 服务配置：复用预存 MySQL `3306`、预存 Vite dev（`5173`/`5174`）与调试 Chrome `9222`；验收期临时启动并清理 `Twgs.MainServer`（`dotnet run --no-build`，`ws://127.0.0.1:4000`）、纯净 Vite dev（`http://127.0.0.1:5175/`）与 `vite preview`（`http://127.0.0.1:4173/`）。
- **自动化基线验证（全部退出码 `0`）**：
  - `npm run check`（`tsc --noEmit`）：通过（`0` 错误）。
  - 专项 7 文件测试（`infra-egret-boundary`、`ui-bridges`、`navigation-overlay-coordinator`、`navigation-back-controller`、`kb-manager`、`war-input-controller`、`audio-and-nosleep`）：**95 / 95** 通过（`40.15s`）。
  - `npm test`：**971 / 971** 通过，`0` 失败、`0` 跳过（`155.19s`）；红线不变：`DomainReadModelRegistry` **84** 项、客户端 Push 监听 **23** 文件 / **97** 条唯一消息、`CommonBlockPanel` 8 文件白名单、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` 与零 `Ui_Utils_UiSizerHelpers` 守卫、本次新增 `LegacyUiBridgeAdapter.ts` 零 `setHandler`/`resetHandler` 与 `NavigationOverlayCoordinator.ts` 零 `document` `keydown` capture 守卫（均含正负合成用例）、`inlineConstantMapsPlugin` 守卫全部通过。
  - `npm run testEgretCircleRef`：**7 / 7** 通过（`14.59s`）。
  - `npx eslint`（全部 8 个修改源文件：`AppUiBridge.ts`、`WarUiBridge.ts`、`LegacyUiBridgeAdapter.ts`、`NavigationOverlayCoordinator.ts`、`NavigationBackController.ts`、`KbManager.ts`、`WarInputController.ts`、`SoundPlayer.ts`）：**0 错误、0 警告**。
  - `npm run build`（`tsc && vite build`）：成功（`vite v8.3.4`，`3239` modules transformed，`2.91s`）；主要产物：`rolldown-runtime-XKyaHtl9.js` `0.72 kB`（gz `0.42 kB`）、`index-95HHdbv8.js` `4.19 kB`（gz `1.85 kB`）、`board-Cc9bFMqL.js` `511.62 kB`（gz `137.26 kB`）、`legacy-C1EeUETr.js` `2,710.44 kB`（gz `408.18 kB`）、`core-C-WZxiNt.js` `4,951.97 kB`（gz `730.77 kB`）、`AllSkins-BTNAzpvL.json` `1,777.54 kB`（gz `100.60 kB`）。
- **Chrome E2E 场景 1～4 实测结果**：
  - **场景 1（`vite dev` `http://127.0.0.1:5175/` 混跑 Bridge 分层防踩踏）**：
    - `#outLoadingLayer` 已移除；先 `AppUiBridge.patchHandler({ showToast, openBlock, closeBlock })` 与 `WarUiBridge.patchHandler({ showBeginTurn })` 并 `BlockStore.acquireBlock({ key: "e2e-p4-s1", ... })`，`patchedOpenBlockCalls === 1`、`CommonBlockPanel` 未打开。
    - 随后模拟懒加载执行 `LegacyUiBridgeAdapter.install()`：`showToast("ping-after-install")` 与 `showBeginTurn(...)` 均继续命中 React patch（`patchedBeginTurnCalls === 1`），`patchedOpenBlockCalls` 保持 `1`（零冗余重派发），`CommonBlockPanel` 仍未误弹，未覆写的 `isChatPanelOpen()` 正常回落 Legacy base（`false`）。
    - 执行 `LegacyUiBridgeAdapter.uninstallForTest()` 后 React patch 仍存活（`patchedToastCalls: ["ping-after-install", "ping-after-uninstall"]`、`patchedBeginTurnCalls === 2`、`CommonBlockPanel` 未打开）。
    - 释放块并撤销 patch 后验证反向回同步：未安装 Legacy base 时获取块 `CommonBlockPanel` 为 `false`，调用 `install()` 后自动打开（异步打开后 `300ms` 为 `true`），释放后正常关闭（`checkIsPanelOpen === false`、`entries: []`）。
  - **场景 2（`vite dev` `http://127.0.0.1:5175/` 三层冒泡 `Escape` 让渡）**：
    - 在已存在的 `#tw-modal-root` 内挂载带冒泡 `keydown` 监听的内层节点（`intercept: true` 时调用 `e.stopPropagation()`），推入 `E2eP4EscapeTest` 覆盖层（`overlay-1`）：
      - 聚焦内层节点发送真实 CDP `Escape`：`innerEscapeHits === 1`、`overlayIds: ["overlay-1"]`、`kbEscapeHits === 0`。
      - `Ctrl+Esc` / `Alt+Esc` / `Meta+Esc`（`intercept: false`）：3 项均为 `defaultPrevented === false`、`overlayCountAfter === 1`、`handleDomEscapeResult === "noop"`、`kbEscapeHits === 0`。
      - 冒泡 `Escape`（分别在普通 `<div>` 与 `<input>` 内发送真实 CDP `Escape`）：外层覆盖层均正常关闭（`overlayIds: []`），且阻止透传至 `KbManager`（`kbEscapeHits === 0`）。
      - `overlayStack` 清空后聚焦 `BODY` 发送真实 CDP `Escape`：顺利到达 Layer 3（`kbEscapeHitsAfterEmptyOverlay === 1`）。临时 DOM 与监听已清理。
  - **场景 3（`vite dev` `http://127.0.0.1:5175/` + 本地服 `ws://127.0.0.1:4000` 战局/回放/编辑器修饰键与焦点隔离）**：
    - 复用本地游客账号 `userId: 1000034`（未记录任何 Token 或密码），实测全部 3 种模式：
      - **回放（`Replay #1`）**：13 组无关修饰键组合（`Ctrl+1/2/3`、`Ctrl+Space`、`Alt+Space`、`Meta+1`、`Meta+K`、`Ctrl+U`、`Alt+Y`、`Alt+Q`、`Ctrl+E`、`Ctrl+D`、`Alt+S`）全部未触发战局/回放命令（`eventsAfterMods: []`；仅纯净 `Alt+Space` 按规则执行 `preventDefault()`）；8 项合法回放快捷键（`1`/`Alt+1`/`2`/`Alt+2`/`3`/`Alt+3`/`Shift+Space`/`Space`）全部正常触发；单键 `D`/`S` 移动光标 `{0,0} → {1,1}`，`Q`/`E` 触发 `zoomOut`/`zoomIn`；按住 `Control` + `window.blur` + 纯净 `D` 后光标移动至 `{2,1}`（无卡键）。
      - **单人战局（`SCW`, `mapId: 177`, `slotIndex: 0`）**：12 组无关修饰键组合后光标保持 `{0,0}`、`eventsAfterMods: []`、`confirmOpenAfterMods: false`；聚焦 `#tw-ui-root` 内 `<input>` 时直接派发 `W/A/S/D/Q/E/Y/U/I/K` 及顶层 `window` 派发 `D/Y` 均零触发（光标 `{0,0}`、`eventsAfterInput: []`、`confirmOpenAfterInput: false`）；离焦后纯净 `D/S/Q/E/Y` 正常移动光标 `{1,1}` 并触发 `zoomOut`/`zoomIn`/`showConfirm`；`Control` + `blur` + 纯净 `D` 移动至 `{2,1}`。
      - **地图编辑器（`MapEditorWar`, `slotIndex: 0`）**：`Ctrl+Alt+S` 与 `Meta+Ctrl+S` 均为 `defaultPrevented === false`、`savesAfterImpure: []`；纯净 `Ctrl+S` 为 `defaultPrevented === true`、`savesAfterPureCtrlS: ["manual"]`。
  - **场景 4（`SoundPlayer` 运行态收口与 `vite preview` `http://127.0.0.1:4173/` 生产包回归）**：
    - **Part A（`vite dev` `http://127.0.0.1:5175/`）**：`pause()` 后（`isUnlocked: false`）调用 `playShortSfx(100001)` 与 `playLongSfxForMoveUnit(100000 "footMove.mp3")` 产生 `createdDelta: 0`、`startedDelta: 0`；`resume()` 后恢复 `isUnlocked: true`、`playingBgmCode: 10100` 且零重复 BGM 源；运行态启动真实长音效 `footMove.mp3`（`loop: true`、`started: 1`）后调用 `pause()` 立即停止（`stoppedDelta: 1`）；再 `resume()` 恢复 `isUnlocked: true` 且 `totalStarted: 1`。Console 零 JS/应用运行期错误（仅重定向前默认远端 `wss://ws_legacy.tinywars.online/` 握手报错）。
    - **Part B（`vite preview` `http://127.0.0.1:4173/` 生产包，默认 `"legacyScaled"`）**：
      - 冷启动 `1280×720`、`#outLoadingLayer` 移除、`.egret-player` 保持 `position: "fixed"`。注：当前调试 Chrome 配置允许自动播放，新 `AudioContext` 直接处于 `"running"`，启动期仅创建并起播 **1** 个循环 BGM 源（`{ id: 1, loop: true, ctxState: "running" }`），无短音效堆积。
      - 触发 `Helpers_Compatibility` 监听的 `qbrowserVisibilityChange` 隐藏事件（`hidden: true`）：`contextState: "suspended"`、`suspendCalls: 1`；暂停期间连续点击语言与声音设置按钮 5 次，`createdDelta: 0`、`startedDelta: 0`（零堆积）；恢复事件（`hidden: false`）后 `contextState: "running"`、`resumeCalls: 1`、`createdDeltaAfterShow: 0`、`startedDeltaAfterShow: 0`（无爆音、无重复 BGM 源）。另实测打开 `ChooseSingleBgmPanel` 切换 BGM 正常工作。
      - 内存重定向 WebSocket 至本地服并浏览器内复用同游客账号 `1000034`（未打印或落盘任何 Token），完整跑通 **Login → Lobby → Single Player → Continue（`mapId: 177` `33×33` 预览）→ 真实战局 Turn 1**，各阶段截图核实渲染正常。Console 共 `132` 条消息，**0** 条 JS/应用运行期错误（仅重定向前默认远端 `wss://ws_legacy.tinywars.online/` 握手报错 `3` 次）。
- **清理确认**：
  - 已清理 `5175` 与 `4173` 临时 `localStorage`/cookie，关闭临时标签页 `45`、`46`，仅保留预存标签页 `4`。
  - 已停止全部临时后台服务（`Twgs.MainServer` `4000`、`vite preview` `4173`、纯净 Vite dev `5175`），核实 `4000`/`4173`/`5175` 均已释放，预存 `3306`/`5173`/`5174`/`9222` 保持正常。
  - 三仓（`TinyWarsClientInVite`、`TinyWarsExternals`、`TinyWarsGameServerCs`）无临时脚本、截图或多余日志落盘，未记录任何密钥或 Token。
