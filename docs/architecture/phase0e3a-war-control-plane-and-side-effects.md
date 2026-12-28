# Phase 0E-3a：战局控制面收口（`WarInputController`、`warBackHandler`、顶栏协议副作用上提与 `LocalGateway` 统一）设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前纯前端 **Phase 0E-3a**（将原 `0E-3` 拆分为 `0E-3a` 战局控制面/写路径收口与 `0E-3b` 战局与编辑器只读状态面 `WarHudStore`/`MeEditorStore`/`BwWarHudCoordinator` 拆分）的全部设计与验收方案，包括：新建 Core `AppSessions_WarInputController` 并彻底剥离 [BwCursorView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwCursorView.ts) 9 组键盘控制与 `WarSessionController` 现有回放键盘/右键取消、正式接入 `NavigationBackController` Priority 4 `warBackHandler` 三端返回取消、`WarSessionController` 共享编辑器存图引擎与上提 `SpwTopPanel`（6）+ `MeTopPanel`（5）共 11 个常驻顶栏协议回调、统一 `SinglePlayerWars_LocalGateway` 全部 27 个方法返回 `Promise<void>`，以及零白名单 AST 守卫、单测与真实 Chrome 四场景 E2E 验收方案。  
> **对齐状态**：已于 2026-12-28 完成单仓只读代码审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ 0E-2b（含 [phase0e2b-board-bridge-viewport-and-preview-adr.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e2b-board-bridge-viewport-and-preview-adr.md)）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项核心决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。在进入 `0E-3b`（只读状态面抽离）和执行 `npm install react` 之前，Phase 0E-3a 聚焦清理战局**控制面与写路径**上的 5 个实测缺口：

1. **Board 层 `BwCursorView.ts` 混杂 9 组战局/编辑器键盘控制**：[BwCursorView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwCursorView.ts#L319-L524) 在 `_onKeyboard` 中硬编码了 `J`/`Enter`、`K`、`Escape`、`Ctrl+S`（调 `MeProxy.reqMeSubmitNormalMap` 存图）、`I`（空闲建筑）、`U`（空闲单位）、`Y`（弹窗确认结束回合）、`Q`/`E`（围绕光标缩放）、`WASD`（方向移光标），导致 Board 层承载 16 个业务领域依赖且无法单测纯 Core 键盘逻辑；同时 [WarSessionController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarSessionController.ts#L150-L163) 与 [L338-L386](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarSessionController.ts#L338-L386) 零散承载了右键取消与回放 4 组快捷键（`1/2/3/Space` + `Alt/Shift`），战局输入分散在 Core 与 Board 两处。
2. **`NavigationBackController` 的 Priority 4 `warBackHandler` 仍空置**：`0E-1` 在 [NavigationBackController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationBackController.ts#L250-L272) 预留了 `setWarBackHandler`，但战局 `Escape` 仍放行给 `BwCursorView`，且移动端 `browserPopState` 与 Android APK `apkBack` 在战局选格/预览或地图编辑器画笔非空闲态下无法先取消当前操作态。
3. **常驻顶栏 `SpwTopPanel.ts`（6 个）与 `MeTopPanel.ts`（5 个）残留 11 个全局协议副作用监听**：
   - [SpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts#L117-L122)（回调实现 [L205-L240](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts#L205-L240)）：`MsgSpmCreateSfw`（写回 `war.setSaveSlotIndex`、调 `Geometries_Utils_BoardViewTransform.saveBoardViewTransformId`、写回 `war.setSaveSlotExtraData` + Toast `OperationSucceeded`；且 [SpwWarMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwWarMenuPanel.ts#L187) 也会发起 `reqSpmCreateSfw`，隐性依赖 `SpwTopPanel` 存活写回）、`MsgSpmSaveScw`、`MsgSpmSaveSfw`、`MsgSpmSaveSrw`、`MsgCampaignSaveWar`、`MsgRlwSaveWar`（Toast `A0073`）。
   - [MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L134-L138)（回调实现 [L352-L386](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L352-L386)）：`MsgMeSubmitNormalMap`（复位 `war.setIsMapModified(false)` + 3 分支 Toast：`!needReview` → `A0085`、`needReview && errorCode` → `A0197` + `getErrorText(errorCode)`、`needReview && !errorCode` → `A0244`）、`MsgMmReviewMap`（`isAccept` → `A0092`/`A0093` + `Helpers_GameFlow.gotoLobby()`）、`MsgMeDeleteSlot`（`A0081` + `Helpers_GameFlow.gotoMyWarListPanel(WarTypes_Constants.WarTypeId.Me)`）、`MsgCmSetCampaignMapRawData`、`MsgRmSetLevelMapRawData`（Toast `OperationSucceeded`）。
   - 一旦未来 React 覆写两顶栏，上述状态写回、路由跳转与成功提示将静默丢失。
4. **`SinglePlayerWars_LocalGateway.ts` 返回值不统一**：[LocalGateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/LocalGateway.ts#L11-L320) 共导出 **27 个**方法，仅 `reqPlayerOpenTalentDraw`（L76）与 `reqPlayerClaimTalentDraw`（L83）返回 `Promise<void>`，其余 **25 个**均丢弃了 `WarOperations_AutoWarOpManager.handlePlayerOpAndAutoOps()` 的 `Promise` 而返回 `void`，不利于未来 React 按钮 `await` 处理 pending 态、防双击与异常捕获。
5. **缺少静态防回退守卫与键盘优先级反转隐患**：Board 层缺少“零 `Keyboard_KbManager`”AST 守卫；且 `WarSessionController._onReplayKeyboard` 原先以 **`priority = 1`** 注册（[WarSessionController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarSessionController.ts#L412)），高于 `CommonInputIntegerPanel` 等旧模态弹窗默认的 `priority = 0`（[UiOpenableComponent.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiOpenableComponent.ts#L186)），存在回放打开数字输入弹窗后按 `1/2/3` 被回放快捷键抢先劫持的风险；同时 `BwCursorView` 长按 `Ctrl+S` 触发 repeat 时存在误落入 `WASD` 的 `S` 键下移光标隐患。

### 1.2 已确认的 5 项核心决策（2026-12-28）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 快捷键剥离与落点 | **方案 2：新建独立 Core 模块 `AppSessions_WarInputController`** | 新增 `src/appSessions/WarInputController.ts`（登记于 `src/internal.ts` L491，紧随 `AppSessions_NavigationBackController` 之后，零 TDZ），统一接管 `BwCursorView` 全部 9 组快捷键及 `WarSessionController` 现有回放键盘（4 组 8 组合）与右键取消（`MouseRightButtonClicked`），在 `AppCore.bootstrap` / `resetForTest` 接入；`BwCursorView.ts` 彻底移除 `_onKeyboard` 及 16 个业务导入；`Ctrl+S` 与定时自动保存共享 `WarSessionController.saveActiveMapEditorMap(mode)` 同一份防重入锁与代际检查；键盘监听统一采用 **`priority = -1`** 根治模态弹窗优先级反转；`WarSessionController` 继续保留并导出 10 个 `replay*` 命令供 `RwTopPanel`/`HrwTopPanel` 与 `WarInputController` 共用。 |
| 2 | `warBackHandler` 三端返回语义 | **方案 A：三端统一单轨取消，空闲/繁忙落入根层保护** | `WarInputController` 在 `install()` 注册 `NavigationBackController.setWarBackHandler(...)` 并删除键盘监听中的独立 `KeyCode.Escape` 分支。对 `escape`/`browserPopState`/`apkBack`：① 普通战局（MPW/SPW/RW/HRW）运行且未结束时，若 `actionPlanner` 非 `Idle` 且未在执行/请求中，调 `actionPlanner.cancelCurrentState()` 返 `"consumed"`；② 地图编辑器运行且未结束时，若 `drawer.getMode() !== Preview`，调 `drawer.setModePreview()` + 播 `ButtonCancel01` 返 `"consumed"`；③ 动作执行中或 `checkIsStateRequesting()` 时，`escape` 返 `"blocked"`（吞键防误触），`browserPopState`/`apkBack` 返 `"none"`（走 Priority 6 2s 根层防误退，避免异常卡死）；④ 已处于 `Idle`/`Preview` 或未运行/已结束，统一返 `"none"`。 |
| 3 | 协议副作用上提范围 | **方案 A：`SpwTopPanel`（6）+ `MeTopPanel`（5）共 11 个常驻顶栏回调整体迁入 `WarSessionController`** | 在 `WarSessionController._attachModeListeners` 按活跃战局类型挂载：`SinglePlayerWar` 托管 `MsgSpmCreateSfw`（状态写回 + 保存视角变换 + Toast）及 5 个存盘 Toast；`MapEditorWar` 托管 `MsgMeSubmitNormalMap`（校验 `slotIndex === war.getMapSlotIndex()` 后清脏标并按 3 分支弹 Toast，天然与 `Mpw/SpwWarAdvancedMenuPanel` 等非编辑器导出面板零串扰）、`MsgMmReviewMap`（Toast + `gotoLobby`）、`MsgMeDeleteSlot`（Toast + `gotoMyWarListPanel(Me)`）及 `MsgCmSetCampaignMapRawData`/`MsgRmSetLevelMapRawData`（Toast）。两顶栏彻底移除这 11 个监听及无用导入；不动次级弹窗。 |
| 4 | `LocalGateway` 返回值与调用方策略 | **方案 A：全部 27 个方法统一返回 `Promise<void>`，25 个 `Requesting*` 保持同步并显式 `void` 调用** | `SinglePlayerWars_LocalGateway` 剩余 25 个 `void` 方法全部补 `return` 改为返回 `Promise<void>`；25 个 `ActionPlanners_States_Requesting*.ts`（共 26 处调用，其中 `RequestingUnitDrop.ts` 有 L88/L137 两处）维持 `IState` 同步签名并改为 `void SinglePlayerWars_LocalGateway.req*(...)`（与同文件 `MpwProxy.reqMpwExecuteWarOperation` 对齐，不吞致命不变量异常）；`SpwSidePanel.ts:589` 与 `BwTalentDrawPanel.ts:90` 维持 `await`。 |
| 5 | 静态守卫与验收策略 | **方案 A：零白名单 AST 守卫 + 全量单测 + 改动文件定向 eslint + 本地 Chrome E2E** | 在 [infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 新增两项 TypeScript AST 守卫：① 扫描 `internalBoard.ts` 全部 Board 模块，零白名单禁止引用 `Keyboard_KbManager`；② 断言 `SpwTopPanel.ts` 与 `MeTopPanel.ts` 零订阅已上提的 11 条 `Msg*` 通知。新建 `tests/war-input-controller.test.mjs` 与 `tests/local-gateway.test.mjs`，更新 `war-session-controller.test.mjs`、`app-core-bootstrap.test.mjs`、`reconnect-sync.test.mjs`、`navigation-back-controller.test.mjs`；执行 `check` / `test` / `testEgretCircleRef` / `build` + 改动文件定向 `npx eslint` + 本地真实 Chrome（`chrome-devtools-local`）四场景实测。 |

### 1.3 显式非目标（Non-Goals）
以下事项不属于 Phase 0E-3a，**施工时严禁顺手改动**：
- **Phase 0E-3b**：`WarHudStore`、`MeEditorStore`、`MeTopPanel._listRecent` 抽离、`BwWarHudCoordinator` 拆分为 Core 纯派生意图 + Legacy 薄适配层。
- **Phase 0D-5 / 后续三仓**：4 组 `1/100s` 大包分片/摘要、50 个只读 Handler 限流码拉齐 `0001`、排位地图池 `getRawData` 优化、独立错误上报协议、`ErrorCodeGenerator` / `langTextGenerator` 瘦身。
- 改动战局次级弹窗（`SpwWarAdvancedMenuPanel`、`MpwWarAdvancedMenuPanel`、`RwWarMenuPanel`、`MeSaveNormalMapPanel`、`MeSaveCampaignMapPanel`、`MeSaveRlwMapPanel` 等）内的局部协议监听。
- 改动 `RwTopPanel` / `HrwTopPanel` 对 `WarSessionController.replay*` 10 个导出命令的调用；改动 `ActionPlanners_States_IState.IState` 接口签名。
- 安装 React / Tailwind / 任何新 npm 依赖；修改 `CommonProto.proto`、`TinyWarsGameServerCs`、`TinyWarsExternals`、任何 `.exml` 皮肤 / `AllSkins.json`、`index.html`、`package.json` 或根 `README.md`；未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 现状全量代码审计总览与目标架构图

### 2.1 受影响文件精确审计表

| 层级 | 文件路径（相对 `TinyWarsClientInVite/`） | 现存状况与精确行号 | 0E-3a 处置方案 |
|------|------------------------------------------|--------------------|----------------|
| **Core（新建）** | `src/appSessions/WarInputController.ts` | 不存在 | 新建独立战局输入控制器，托管 9 组棋盘键 + 4 组回放键 + 右键取消 + `warBackHandler` |
| **Core（Barrel）** | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L490) | L490 为 `AppSessions_NavigationBackController` | L491 插入 `export * as AppSessions_WarInputController from "./appSessions/WarInputController.ts";` |
| **Core（修改）** | [src/appSessions/WarSessionController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarSessionController.ts) | 483 行：L88 `_onNotifyTimeTickForMapEditor`、L150 `_onNotifyMouseRightButtonClicked`、L223–L321 10 个 `replay*`、L338 `_onReplayKeyboard`、L388 `_attachModeListeners`（L412 `priority = 1`） | 迁出 `_onReplayKeyboard` 与右键取消；保留 10 个 `replay*`；抽共享 `saveActiveMapEditorMap(mode)`；按战局类型接入 11 个顶栏协议回调 |
| **Core（修改）** | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L15) | L152/L268–269/L316–318 安装与重置 `WarSessionController` | 引入并在 `bootstrap` / `resetForTest` 同步安装与卸载 `AppSessions_WarInputController` |
| **Core（修改）** | [src/singlePlayerWars/LocalGateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/LocalGateway.ts) | 27 个导出函数：L76 `reqPlayerOpenTalentDraw` 与 L83 `reqPlayerClaimTalentDraw` 已返回 `Promise<void>`，其余 25 个返回 `void` | 剩余 25 个方法统一补 `return` 并声明返回类型 `Promise<void>` |
| **Core（修改）** | `src/actionPlanners/states/Requesting*.ts`（25 个文件） | 共 26 处调用 `SinglePlayerWars_LocalGateway.req*`（`RequestingUnitDrop.ts` 含 L88 & L137 两处） | 维持 `IState` 同步签名，26 处全部改为显式 `void SinglePlayerWars_LocalGateway.req*(...)` |
| **Board（清理）** | [src/baseWar/view/BwCursorView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwCursorView.ts) | L79–81 键盘节流/存图字段、L114/L138 监听注册、L319–524 `_onKeyboard` 及 16 个业务导入 | 彻底剥离键盘逻辑与 16 个冗余导入，退回纯指针交互 + 光标渲染 |
| **Legacy（清理）** | [src/singlePlayerWar/view/SpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts) | L13 `Geometries_Utils_BoardViewTransform`、L117–122 6 条监听、L205–240 6 个回调 | 删除 6 条监听、6 个回调与 `Geometries_Utils_BoardViewTransform` 导入（保留 `FloatText`） |
| **Legacy（清理）** | [src/mapEditors/views/MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts) | L19 `Helpers_GameFlow`、L41 `Utils_ClientErrorCode`、L42 `WarTypes_Constants`、L134–138 5 条监听、L352–386 5 个回调 | 删除 5 条监听、5 个回调与上述 3 个无用导入 |
| **Tests（新建 2 + 改 4）** | `tests/war-input-controller.test.mjs`、`tests/local-gateway.test.mjs`、`tests/war-session-controller.test.mjs`、`tests/infra-egret-boundary.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/reconnect-sync.test.mjs`、`tests/navigation-back-controller.test.mjs` | 详见第 6 节 | 新增两项 AST 守卫与两套专项单测，迁移并补齐断言 |

### 2.2 目标控制面拓扑与三端返回时序图

```mermaid
flowchart TD
    subgraph Inputs["输入源与全局通知"]
        KB["Keyboard_KbManager (priority = -1)"]
        NBC["AppSessions_NavigationBackController (Priority 4 warBackHandler)"]
        RIGHT["Notifications_Dispatcher: MouseRightButtonClicked"]
        MSG["Notifications_Dispatcher: 11 条存盘 / 审图 / 删槽响应"]
    end

    subgraph Core["Core 控制面 (internal.ts)"]
        WIC["AppSessions_WarInputController (统一键盘 / 右键 / warBackHandler)"]
        WSC["AppSessions_WarSessionController (共享存图 / 11 回调 / 10 replay* / Boot / BGM)"]
        LGW["SinglePlayerWars_LocalGateway (27 个 async Promise 方法)"]
        AP["ActionPlanner (25 Requesting* 显式 void 调用)"]
        BCB["UiBridges_BoardCameraBridge (gridToStageRect / zoomAtStagePoint)"]
        BVT["Geometries_Utils_BoardViewTransform"]
    end

    subgraph BoardLegacy["Board 与 Legacy 视图层 (零业务逻辑)"]
        BCV["BwCursorView (纯指针 + 光标渲染, 零 Keyboard_KbManager)"]
        SPWT["SpwTopPanel (零存档协议监听)"]
        MET["MeTopPanel (零编辑器协议监听)"]
        RWT["RwTopPanel / HrwTopPanel (复用 10 replay*)"]
    end

    KB --> WIC
    NBC --> WIC
    RIGHT --> WIC
    MSG --> WSC
    WIC -->|"Ctrl+S"| WSC
    WIC -->|"Q/E 中心缩放"| BCB
    WIC -->|"WASD 变换"| BVT
    WIC -->|"cancel / EndTurn"| AP
    WIC -->|"1/2/3/Space"| WSC
    RWT --> WSC
    AP --> LGW
    WSC --> BVT
```

```mermaid
sequenceDiagram
    participant DOM as "DOM keydown (capture) / popstate / APK"
    participant NOC as "NavigationOverlayCoordinator"
    participant NBC as "NavigationBackController"
    participant WIC as "WarInputController (_onWarBack)"
    participant KM as "Keyboard_KbManager"
    participant AP as "ActionPlanner / MeDrawer"

    Note over DOM,AP: 桌面 Escape：捕获阶段单轨拦截，不重复进入 Keyboard_KbManager
    DOM->>NOC: keydown Escape (capture)
    NOC->>NBC: handleDomEscape(event)
    NBC->>WIC: _onWarBack("escape")
    alt 战局非 Idle 或 编辑器非 Preview（且未执行/请求中）
        WIC->>AP: cancelCurrentState() 或 setModePreview() + ButtonCancel01
        WIC-->>NBC: "consumed"
        NBC->>DOM: preventDefault() + stopPropagation()
    else 动作执行中 或 checkIsStateRequesting()
        WIC-->>NBC: "blocked"
        NBC->>DOM: preventDefault() + stopPropagation()
    else 已处 Idle / Preview 或未运行 / 已结束
        WIC-->>NBC: "none"
        NBC-->>NOC: "yieldToWar" (无动作)
    end

    Note over DOM,AP: 移动端侧滑 / APK 返回：优先取消操作态，空闲或繁忙落入 2s 根层防误退
    DOM->>NBC: popstate / handleNativeBack()
    NBC->>WIC: _onWarBack("browserPopState" | "apkBack")
    alt 战局非 Idle 或 编辑器非 Preview（且未执行/请求中）
        WIC->>AP: cancelCurrentState() 或 setModePreview() + ButtonCancel01
        WIC-->>NBC: "consumed"
        NBC->>NBC: 重装哨兵
    else 空闲 或 动作执行/请求中
        WIC-->>NBC: "none"
        NBC->>NBC: Priority 6 (rootWarning / A0194 / 2000ms 二次返回退出)
    end
```

---

## 3. 改造项 1：新建 `AppSessions_WarInputController` 与剥离 `BwCursorView` 键盘逻辑

### 3.1 Barrel 注册与边界核验
- 在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L490) L490 `AppSessions_NavigationBackController` 之后紧跟插入：
  ```ts
  export * as AppSessions_WarInputController from "./appSessions/WarInputController.ts";
  ```
- **零 TDZ 依赖核验**：以下全部被依赖模块在 `src/internal.ts` 中均早于 L491 导出：
  - `UiBridges_BoardCameraBridge`（L12）
  - `AppSessions_ActiveWarStore`（L22）
  - `ActionPlanners_States_Idle`（L46）
  - `ActionPlanners_States_RequestingPlayerEndTurn`（L52）
  - `Geometries_Utils_BoardViewTransform`（L359）
  - `AppSessions_WarSessionController`（L371）
  - `Keyboard_KbManager`（L385）、`Keyboard_KbTypes`（L388）
  - `MapEditor_Models_MeWar`（L415）
  - `Sounds_SoundPlayer`（L488）
  - `AppSessions_NavigationBackController`（L490）
- **边界守卫自动覆盖**：`src/appSessions/` 已在 [infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L56) `BOUNDARY_PREFIXES` 中，自动禁止引用任何 `Egret_*`/`Stages_*`/`Ui_*`/`GamePanels_*`/`FloatText`/`ResManager`/`*_View_*`/`*_Views_*`。

### 3.2 `src/appSessions/WarInputController.ts` 精确接口与行为

#### 3.2.1 `WarInputControllerRuntimeAdapter` 与生命周期
```ts
export interface WarInputControllerRuntimeAdapter {
    gridToStageRect               : (gridIndex: AuxiliaryTypes_GridIndex.GridIndex) => UiBridges_BoardCameraBridge.Rect2D | null;
    zoomAtStagePoint              : (stageX: number, stageY: number, isZoomIn: boolean) => void;
    getNow                        : () => number;
    playShortSfx                  : (code: Sounds_Constants.ShortSfxCode) => void;
    applyIdleState                : (planner: ActionPlanners_IActionPlanner.IActionPlanner) => void;
    applyRequestingPlayerEndTurn  : (planner: ActionPlanners_IActionPlanner.IActionPlanner) => void;
    saveActiveMapEditorMap        : (mode: "auto" | "manual") => Promise<boolean>;
    replayRewindAction            : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayRewindTurn              : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayRewindBegin             : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayForwardAction           : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayForwardTurn             : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayForwardEnd              : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayTogglePlayPause         : (war: ReplayWar_Model_RwWarBase.RwWarBase) => void;
    replayPlaySingleAction        : (war: ReplayWar_Model_RwWarBase.RwWarBase) => boolean;
    getText                       : (textType: Lang_TextType.TextType) => string;
    showToast                     : (text: string) => void;
    showToastLang                 : (textType: Lang_TextType.TextType) => void;
    showConfirm                   : (options: UiBridges_AppUiBridge.ConfirmOptions) => void;
    setWarBackHandler             : (handler: AppSessions_NavigationBackController.WarBackHandler | null) => () => void;
    addKeyboardListener           : (callback: Keyboard_KbTypes.KeyCallback, priority: number) => () => void;
    addRightClickListener         : (callback: () => void) => () => void;
    dispatchCursorTapped          : (current: AuxiliaryTypes_GridIndex.GridIndex, tappedOn: AuxiliaryTypes_GridIndex.GridIndex) => void;
    dispatchCursorDragged         : (current: AuxiliaryTypes_GridIndex.GridIndex, draggedTo: AuxiliaryTypes_GridIndex.GridIndex) => void;
}
```
- 常量：
  - `KEYBOARD_LISTENER_PRIORITY = -1;`（确保任何 `priority >= 0` 的旧模态弹窗如 `BwProduceUnitPanel`、`BwUnitActionsPanel`、`CommonConfirmPanel`、`CommonInputIntegerPanel`、`CommonInputNullableIntegerPanel`、`ChatPanel` 严格优先于战局/回放快捷键）
  - `MANUAL_SAVE_DEBOUNCE_MS = 500;`
  - `MANUAL_SAVE_COOLDOWN_MS = 10_000;`
  - `DIRECTION_INITIAL_REPEAT_DELAY_MS = 300;`
  - `DIRECTION_REPEAT_INTERVAL_MS = 80;`
- `install(): () => void`（幂等，重复调用返回同一卸载函数）：
  1. 订阅 `AppSessions_ActiveWarStore` 同步 `_activeEntry`；
  2. 注册 `_runtimeAdapter.setWarBackHandler(_onWarBack)`；
  3. 仅当 `_activeEntry != null` 时挂接：
     - 统一键盘监听 `_runtimeAdapter.addKeyboardListener(_onKeyboard, KEYBOARD_LISTENER_PRIORITY)`；
     - 当 `_activeEntry.kind === "MultiPlayerWar" || _activeEntry.kind === "SinglePlayerWar"` 时挂接右键取消监听 `_runtimeAdapter.addRightClickListener(_onNotifyMouseRightButtonClicked)`（默认 `priority = 0`，继续尊重模态窗 `priority = 10` 的 `stopImmediatePropagation()`）。
  4. 退出战局或切换 `ActiveWarEntry` 时立即卸载旧监听并清空方向连发计时状态。
- `resetForTest(): void`：卸载、清空 `_activeEntry`、重置 `_lastNewDirectionKeyTime = 0`、`_lastAllDirectionKeyTime = 0`、`_lastManualSaveMapTime = 0` 与 `_runtimeAdapter`。

#### 3.2.2 `_onWarBack(source): WarBackResult` 精确真值表

| 当前状态 | `source === "escape"` | `source === "browserPopState" \| "apkBack" \| "ui"` |
|---|---|---|
| 无活跃战局 / `!war.getIsRunning()` / `war.getIsEnded()` | `"none"` | `"none"` |
| `MapEditorWar` 且 `drawer.getMode() !== Preview` | `setModePreview()` + `ButtonCancel01` → `"consumed"` | `setModePreview()` + `ButtonCancel01` → `"consumed"` |
| `MapEditorWar` 且 `drawer.getMode() === Preview` | `"none"` | `"none"` |
| 普通/回放战局，`actionPlanner == null` | `"none"` | `"none"` |
| 普通/回放战局，`war.getIsExecutingAction() \|\| actionPlanner.checkIsStateRequesting()` | `"blocked"`（吞键防误触） | `"none"`（落入 Priority 6 根层防误退） |
| 普通/回放战局，`actionPlanner.getStateId() !== Idle` | `actionPlanner.cancelCurrentState()` → `"consumed"` | `actionPlanner.cancelCurrentState()` → `"consumed"` |
| 普通/回放战局，`actionPlanner.getStateId() === Idle` | `"none"` | `"none"` |

#### 3.2.3 `_onKeyboard(data: Keyboard_KbTypes.EventData)` 精确分支顺序
1. 若 `data.isHandled || (_activeEntry == null)` → 早退。
2. **回放快捷键分支**（仅 `ReplayWar` / `HalfwayReplayWar`）：
   - `Num3` / `Alt+Num3` → `replayForwardEnd` / `replayRewindBegin`（播 `ButtonNeutral01`，置 `data.isHandled = true`，`.catch(err => Logger.warn("WarInputController replay keyboard command failed.", err))`）并 `return`；
   - `Num2` / `Alt+Num2` → `replayForwardTurn` / `replayRewindTurn`；
   - `Num1` / `Alt+Num1` → `replayForwardAction` / `replayRewindAction`；
   - `Whitespace` / `Shift+Whitespace` → `replayTogglePlayPause` / `replayPlaySingleAction`。
3. **通用棋盘键前置守卫**：
   - 取 `war = _activeEntry.war`、`cursor = war.getCursor()`、`actionPlanner = war.getActionPlanner()`；
   - 若 `(cursor == null) || (actionPlanner == null) || actionPlanner.checkIsStateRequesting() || war.getIsExecutingAction() || war.getIsEnded() || (!war.getIsRunning())` → `return`。
4. **删除原 `KeyCode.Escape` 分支**（已由 `_onWarBack` 单轨处理，避免双触发）。
5. **其余 8 组通用棋盘键**：
   - `J` / `Enter`：`data.isHandled = true` → `dispatchCursorTapped(cursorGridIndex, cursorGridIndex)`。
   - `K`：`data.isHandled = true` → `actionPlanner.cancelCurrentState()`。
   - `Ctrl+S`（仅 `_activeEntry.kind === "MapEditorWar"`）：`data.isHandled = true`；读取 `now = _runtimeAdapter.getNow()`、`deltaTime = now - _lastManualSaveMapTime`；`< 500` 直接 `return`；`< 10_000` 弹 `showToastLang(A0421)` 并 `return`；否则更新 `_lastManualSaveMapTime = now` 并调用 `void _runtimeAdapter.saveActiveMapEditorMap("manual").catch(err => Logger.warn("WarInputController manual save failed.", err))`。
   - `I` / `U`：`data.isHandled = true`；权限判定为 `(_activeEntry.kind === "SinglePlayerWar" && war.getPlayerInTurn().getUserId() != null) || (_activeEntry.kind === "MultiPlayerWar" && war.getPlayerIndexLoggedIn() === war.getPlayerIndexInTurn())`；不满足播 `ButtonForbidden01`；满足则 `applyIdleState(actionPlanner)`，分别查 `getIdleBuildingGridIndex()` / `getIdleUnitGridIndex()`，无则播 `ButtonForbidden01`，有则 `cursor.setGridIndex(gridIndex)`、`cursor.updateView()`、`war.getView()?.tweenGridToCentralArea(gridIndex)`、`war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800)`、`ButtonNeutral01`。
   - `Y`：`data.isHandled = true`；同 `I`/`U` 权限判定；若 `war.getDrawVoteManager().checkNeedVoteBeforeEndTurn(war.getPlayerIndexInTurn())` 弹 `showToast(getText(A0034))` + `ButtonForbidden01`；否则 `showConfirm({ getTitle: () => getText(B0036), getContent: () => war.getHintForEndTurn(), callback: () => applyRequestingPlayerEndTurn(actionPlanner) })` + `CursorConfirm01`。
   - `Q` / `E`：`data.isHandled = true`；仅当 `zoomOut !== zoomIn` 时，通过 `_runtimeAdapter.gridToStageRect(cursorGridIndex)` 计算中心 `(rect.x + rect.width / 2, rect.y + rect.height / 2)` 并调用 `_runtimeAdapter.zoomAtStagePoint(cx, cy, zoomIn)`（与原 `this._conForNormal.localToGlobal(gridW/2, gridH/2)` 在全部 8 种 `BoardViewTransformId` 下数学等价；`rect == null` 时安全跳过）。
   - `WASD`（**必须同时校验 `!allKeys.has(Keyboard_KbTypes.KeyCode.Control)`**，根治长按 `Ctrl+S` 触发 repeat 时误向下方移光标）：`data.isHandled = true`；保留 `hasNewDirectionKey || ((time - _lastNewDirectionKeyTime > 300) && (time - _lastAllDirectionKeyTime > 80))` 节流；经 Core `Geometries_Utils_BoardViewTransform`（取 `transformId = war.getView()?.getBoardViewTransformId() ?? Identity`）做 `visual ↔ logical` 转换与夹紧；格变化时 `dispatchCursorDragged(cursorGridIndex, newGridIndex)`。

> **关于 `Ctrl+S` 冷却计时细节**：原 `BwCursorView.ts:366-374` 在判断 `getIsReviewingMap()` 之前即更新了 `this._lastSaveMapTime = currentTime`；若保持该顺序，审图中连按 `Ctrl+S` 第一次弹 `A0273`、10s 内再按弹 `A0421`，也可在 `WarInputController` 中保留完全一致的更新时机（无需额外跨模块查询审图状态即可防抖）。

#### 3.2.4 右键取消回调 `_onNotifyMouseRightButtonClicked`
与原 `WarSessionController._onNotifyMouseRightButtonClicked`（L150–163）完全一致：仅 `MultiPlayerWar` / `SinglePlayerWar` 活跃且 `planner != null && !war.getIsExecutingAction() && !planner.checkIsStateRequesting()` 时调用 `_runtimeAdapter.applyIdleState(planner)`。

### 3.3 [BwCursorView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwCursorView.ts) 精确清理清单
- 删除 3 个字段：`L79 _lastNewDirectionKeyTime`、`L80 _lastAllDirectionKeyTime`、`L81 _lastSaveMapTime`。
- 删除监听注册/卸载：`L114 Keyboard_KbManager.addListener(this._onKeyboard, this);` 与 `L138 Keyboard_KbManager.deleteListener(this._onKeyboard, this);`。
- 删除 `L319–L524` 整个 `private async _onKeyboard(...)`。
- 删除全部 16 个不再使用的业务导入：`ActionPlanners_States_Idle`、`ActionPlanners_States_RequestingPlayerEndTurn`、`Keyboard_KbManager`、`Keyboard_KbTypes`、`Lang_TextType`、`Lang_Utils`、`MapEditor_Models_MeHelpers`、`MapEditor_Models_MeModel`、`MapEditor_Models_MeProxy`、`MapEditor_Models_MeWar`、`MultiPlayerWar_Model_MpwWar`、`Numbers_Utils`、`SinglePlayerWars_War`、`Sounds_Constants`、`Sounds_SoundPlayer`、`UiBridges_AppUiBridge`。

### 3.4 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) 接入
- 顶部导入 `AppSessions_WarInputController`。
- 新增 `let _uninstallWarInputController: (() => void) | null = null;`。
- `bootstrap()` 中紧跟 `AppSessions_WarSessionController.install()`（L269）之后安装：
  ```ts
  _uninstallWarInputController?.();
  _uninstallWarInputController = AppSessions_WarInputController.install();
  ```
  （确保早于 `onBeforeFirstLoginScene`。）
- `resetForTest()` 中紧跟 `AppSessions_WarSessionController.resetForTest()`（L318）之后卸载并重置：
  ```ts
  _uninstallWarInputController?.();
  _uninstallWarInputController = null;
  AppSessions_WarInputController.resetForTest();
  ```

---

## 4. 改造项 2：`WarSessionController` 共享存图引擎与 11 个常驻顶栏协议副作用上提

### 4.1 [WarSessionController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarSessionController.ts) 精确改造

1. **迁出输入控制职责**：
   - 删除 `_onNotifyMouseRightButtonClicked`（L150–163）、`_onReplayKeyboard`（L338–386）、`_runReplayCommandFromKeyboard`（L332–336）、`Keyboard_KbManager` / `Keyboard_KbTypes` / `ActionPlanners_States_Idle` 导入及 `WarSessionControllerRuntimeAdapter.applyIdleState`。
   - **完整保留全部 10 个 `export` 回放命令函数**（L223–321：`replayRewindAction`、`replayRewindTurn`、`replayRewindBegin`、`replayForwardAction`、`replayForwardTurn`、`replayForwardEnd`、`replayPlay`、`replayPause`、`replayTogglePlayPause`、`replayPlaySingleAction`），保证 `RwTopPanel.ts` 与 `HrwTopPanel.ts` 零改动。

2. **共享编辑器存图函数 `saveActiveMapEditorMap(mode: "auto" | "manual"): Promise<boolean>`**：
   - 将原 `_activeAutoSaveToken` / `_nextAutoSaveToken` 统一更名为 `_activeMapSaveToken` / `_nextMapSaveToken`，共享防重入锁与 `_entryGeneration` 切局竞态检查（防止自动保存与手动 `Ctrl+S` 并发撞车）。
   - `mode === "auto"`（由 `_onNotifyTimeTickForMapEditor` 调用）：
     - 若 `_activeMapSaveToken != null` 或活跃战局非 `MapEditorWar` → 返 `false`；
     - 检查 `autoSaveTime == null || autoSaveTime <= 0 || serverTimestamp % autoSaveTime !== 0`、`!war.getIsMapModified()`、`war.getIsReviewingMap()`、`slotIndex === reviewingSlotIndex` → 静默返 `false`；
     - 若 `criticalErrorCode` 非零 → 弹 `A0304` 返 `false`；
     - 否则提交 `reqMeSubmitNormalMap(...)` 返 `true`；
     - 异常捕获：`Logger.warn("WarSessionController map editor auto-save failed.", error)` 并 `finally` 释放锁。
   - `mode === "manual"`（由 `WarInputController` `Ctrl+S` 调用）：
     - 若 `_activeMapSaveToken != null` 或活跃战局非 `MapEditorWar` → 返 `false`；
     - 若 `war.getIsReviewingMap()` → 弹 `showToastLang(A0273)` 返 `false`；
     - **不要求** `war.getIsMapModified()`（保留原 `Ctrl+S` 可强制存盘行为）；
     - 若 `slotIndex === reviewingSlotIndex` → 弹 `showToastLang(A0422)` 返 `false`；
     - 若 `criticalErrorCode` 非零 → 弹 `showToast(getText(A0304))` 返 `false`；
     - 否则提交 `reqMeSubmitNormalMap(...)` 返 `true`；
     - 异常捕获：`Logger.warn("WarSessionController map editor manual save failed.", error)` 并 `finally` 释放锁。

3. **上提 11 个常驻顶栏协议回调至 `_attachModeListeners`**：
   - **`SinglePlayerWar` 新增 6 个监听**：
     - `MsgSpmCreateSfw`：调 `showToastLang(OperationSucceeded)`；若 `_activeEntry?.kind === "SinglePlayerWar"` 且 `war.getSaveSlotIndex() == null`，执行：
       - `war.setSaveSlotIndex(Helpers_Misc.getExisted(payload.msg.getSlotIndex()))`；
       - 若 `const warView = war.getView(); warView != null`，调 `_runtimeAdapter.saveBoardViewTransformId(war, warView.getBoardViewTransformId())`；
       - 若 `war.getSaveSlotExtraData() == null`，执行 `war.setSaveSlotExtraData(payload.msg.getExtraData() ?? null)`。
     - `MsgSpmSaveScw`、`MsgSpmSaveSfw`、`MsgSpmSaveSrw`、`MsgCampaignSaveWar`、`MsgRlwSaveWar`：统一弹 `showToast(getText(A0073))`。
   - **`MapEditorWar` 新增 5 个监听**：
     - `MsgMeSubmitNormalMap`：校验活跃 `MapEditorWar` 存在；若 `(payload.msg.getSlotIndex() != null) && (payload.msg.getSlotIndex() !== war.getMapSlotIndex())` 则跳过（**双重防非编辑器导出串扰**）；按原 3 分支弹 Toast：
       - `!payload.msg.getNeedReview()` → `showToast(getText(A0085))`；
       - `needReview && errorCode` → `showToast(getText(A0197))` + `showToast(getErrorText(errorCode))`；
       - `needReview && !errorCode` → `showToast(getText(A0244))`；
       - 调用 `war.setIsMapModified(false)`。
     - `MsgMmReviewMap`：按 `payload.msg.getIsAccept()` 弹 `showToast(getText(A0092))` 或 `A0093`，再调 `_runtimeAdapter.gotoLobby()`。
     - `MsgMeDeleteSlot`：弹 `showToast(getText(A0081))`，再调 `_runtimeAdapter.gotoMyWarListPanel(WarTypes_Constants.WarTypeId.Me)`。
     - `MsgCmSetCampaignMapRawData`、`MsgRmSetLevelMapRawData`：弹 `showToastLang(OperationSucceeded)`。

4. **`WarSessionControllerRuntimeAdapter` 扩展**：
   - 新增可注入方法：`saveBoardViewTransformId`（默认 `Geometries_Utils_BoardViewTransform.saveBoardViewTransformId`）、`getErrorText`（默认 `Lang_Utils.getErrorText`）、`gotoLobby`（默认 `Helpers_GameFlow.gotoLobby`）、`gotoMyWarListPanel`（默认 `Helpers_GameFlow.gotoMyWarListPanel`）。

### 4.2 [SpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts) 与 [MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts) 精确清理
- **`SpwTopPanel.ts`**：删除 `_setNotifyListenerArray` 中 L117–122 的 6 条监听与 L205–240 的 6 个 `_onNotifyMsg*` 方法；移除 L13 `Geometries_Utils_BoardViewTransform` 导入（`FloatText` 仍在手动存读档校验中使用，保留）。
- **`MeTopPanel.ts`**：删除 `_setNotifyListenerArray` 中 L134–138 的 5 条监听与 L352–386 的 5 个 `_onNotifyMsg*` 方法；移除 L19 `Helpers_GameFlow`、L41 `Utils_ClientErrorCode`、L42 `WarTypes_Constants` 3 个无用导入（已核实其余行零引用）。

---

## 5. 改造项 3：`SinglePlayerWars_LocalGateway` 返回 `Promise<void>` 与 25 个 `Requesting*` 对齐

### 5.1 [src/singlePlayerWars/LocalGateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/LocalGateway.ts)
共 27 个导出方法：`reqPlayerOpenTalentDraw`（L76）与 `reqPlayerClaimTalentDraw`（L83）已返回 `Promise<void>`；其余 **25 个**方法统一改为 `Promise<void>` 并 `return WarOperations_AutoWarOpManager.handlePlayerOpAndAutoOps(...)`：
- L11 `reqPlayerDeleteUnit`、L20 `reqPlayerEndTurn`、L27 `reqPlayerProduceUnit`、L43 `reqPlayerUseCoActiveSkill`、L57 `reqPlayerVoteForDraw`、L67 `reqPlayerSurrender`
- L92 `reqUnitAttackUnit`、L108 `reqUnitAttackTile`、L124 `reqUnitBeLoaded`、L134 `reqUnitBuildTile`、L144 `reqUnitCaptureTile`、L154 `reqUnitCrushUnit`、L165 `reqUnitDive`、L175 `reqUnitDrop`、L191 `reqUnitJoin`、L201 `reqUnitLaunchFlare`、L217 `reqUnitLaunchSilo`、L233 `reqUnitBoardedByCo`、L243 `reqUnitProduceUnit`、L253 `reqUnitRepairUnit`、L264 `reqUnitSelfDetonate`、L274 `reqUnitSupply`、L284 `reqUnitSurface`、L294 `reqUnitUseCoActiveSkill`、L312 `reqUnitWait`。

### 5.2 25 个 `src/actionPlanners/states/Requesting*.ts`（共 26 处调用）
全部保持 `IState` 同步方法签名，将 `SinglePlayerWars_LocalGateway.req*(...)` 改为显式 **`void SinglePlayerWars_LocalGateway.req*(...)`**（不吞致命不变量异常，与同文件 `MpwProxy.reqMpwExecuteWarOperation` 风格对称）：

| 文件（位于 `src/actionPlanners/states/`） | 行号 | 文件（位于 `src/actionPlanners/states/`） | 行号 |
|---|---|---|---|
| `RequestingPlayerDeleteUnit.ts` | L78 | `RequestingUnitDive.ts` | L76 |
| `RequestingPlayerEndTurn.ts` | L72 | `RequestingUnitDrop.ts` | **L88, L137** |
| `RequestingPlayerProduceUnit.ts` | L76 | `RequestingUnitJoin.ts` | L76 |
| `RequestingPlayerSurrender.ts` | L73 | `RequestingUnitLaunchFlare.ts` | L66 |
| `RequestingPlayerUseCoActiveSkill.ts` | L80 | `RequestingUnitLaunchSilo.ts` | L66 |
| `RequestingPlayerVoteForDraw.ts` | L74 | `RequestingUnitProduceUnit.ts` | L76 |
| `RequestingUnitAttackTile.ts` | L70 | `RequestingUnitRepairUnit.ts` | L65 |
| `RequestingUnitAttackUnit.ts` | L70 | `RequestingUnitSelfDetonate.ts` | L76 |
| `RequestingUnitBeLoaded.ts` | L76 | `RequestingUnitSupply.ts` | L76 |
| `RequestingUnitBoardedByCo.ts` | L76 | `RequestingUnitSurface.ts` | L76 |
| `RequestingUnitBuildTile.ts` | L76 | `RequestingUnitUseCoActiveSkill.ts` | L84 |
| `RequestingUnitCaptureTile.ts` | L76 | `RequestingUnitWait.ts` | L76 |
| `RequestingUnitCrushUnit.ts` | L65 | — | — |

### 5.3 2 处既有 `await` 调用方（零改动核验）
- [SpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts#L589)：`await SinglePlayerWars_LocalGateway.reqPlayerOpenTalentDraw(war);`
- [BwTalentDrawPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwTalentDrawPanel.ts#L90)：`await SinglePlayerWars_LocalGateway.reqPlayerClaimTalentDraw(war, talentId);`

---

## 6. 测试矩阵、静态守卫与关键坑点预警

### 6.1 新增测试（2 个）
1. **`tests/war-input-controller.test.mjs`**：
   - `install()` 幂等、预存 `ActiveWarStore` 拾取、退出/卸载/重置彻底清理；
   - `_onWarBack` 全状态真值表（MPW/SPW/RW/HRW/ME × `escape`/`browserPopState`/`apkBack`/`ui` × 空闲/非空闲/执行中/请求中/已结束）；
   - 9 组通用棋盘键：`J`/`Enter`、`K`、`Ctrl+S`（`500ms` 防抖、`10_000ms` 冷却、`saveActiveMapEditorMap("manual")` 与异常捕获）、`I`/`U`（权限 + `ButtonForbidden01` + 空闲格聚焦）、`Y`（求和拦截 `A0034` + 确认弹窗）、`Q`/`E`（基于 `BoardCameraBridge.gridToStageRect` 中心缩放，含同时按双键忽略）、`WASD`（全部 8 种 `BoardViewTransformId` 方向映射、`300ms`/`80ms` 连发节流、**`Ctrl+S` 长按不触发下移光标**）；
   - 4 组 8 组合回放快捷键（`ReplayWar` & `HalfwayReplayWar`）与异步异常捕获；
   - **`priority = -1` 验证**：模拟 `priority = 0` 模态弹窗监听器消费 `1/2/3/J/WASD`，确认 `WarInputController` 不抢先触发；
   - 右键取消（MPW/SPW 生效、执行/请求中忽略、尊重 `priority = 10` 模态拦截）。
2. **`tests/local-gateway.test.mjs`**：
   - 校验 `SinglePlayerWars_LocalGateway` 全部 27 个导出方法均返回 `Promise`；
   - 校验透传 `WarOperations_AutoWarOpManager.handlePlayerOpAndAutoOps` 的 `resolve` 与 `reject`；
   - 抽样校验 `WoContainer` 的 `operationId` 与核心载荷字段编码正确。

### 6.2 受影响既有测试清单（6 个文件）

| 测试文件 | 调整要点 |
|---|---|
| [tests/war-session-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/war-session-controller.test.mjs) | 迁移 L529（右键取消）、L735（回放键盘 8 组合）与 L872（回放键盘异常捕获）至 `war-input-controller.test.mjs`；保留 MPW boot、编辑器自动保存、CO BGM、10 个共享回放命令用例；新增 `saveActiveMapEditorMap("manual")`（审图拦截/不要求 `isMapModified`/与自动保存共享锁/异常释放锁）用例；新增全部 11 个已上提协议回调（含 `MsgMeSubmitNormalMap` 跨槽位忽略与 3 分支 Toast、`MsgSpmCreateSfw` 仅在 `saveSlotIndex == null` 写回）用例；在 L906 静态守卫中追加 `SpwTopPanel`/`MeTopPanel` 零这 11 条监听与 `BwCursorView` 零 `Keyboard_KbManager` 断言。 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 新增两项 TypeScript AST 静态守卫（含合成正负例）：① 扫描 `internalBoard.ts` 全部 Board 模块，**零白名单**禁止引用 `Keyboard_KbManager`；② 断言 `SpwTopPanel.ts` 零订阅 6 条存档通知、`MeTopPanel.ts` 零订阅 5 条编辑器通知。 |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L236) | 在 mock 中补齐 `AppSessions_WarInputController`，并在 L497/L508 断言 `install()` 在 `onBeforeFirstLoginScene` 之前执行、`resetForTest()` 正常卸载复位。 |
| [tests/reconnect-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/reconnect-sync.test.mjs#L221) | 在 mock 中补齐 `AppSessions_WarInputController: { install: () => () => {}, resetForTest: () => {} }`。 |
| [tests/navigation-back-controller.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-back-controller.test.mjs) | 核验既有 `warBackHandler` 契约，并补充与真实 `WarInputController` 联动的 `Escape` 捕获 + `browserPopState` + `apkBack` 集成用例。 |
| `tests/internal-modules.test.mjs`、`tests/board-view-factory.test.mjs`、`tests/notifications-dispatcher.test.mjs`、`tests/ws-rpc-manager.test.mjs` | 回归确认零破坏（`internal.ts` 导出顺序、`BwCursorView` 构造与指针拖拽、`LocalGateway` 豁免检查）。 |

### 6.3 关键坑点提前预警（6 条）
1. **`Keyboard_KbManager` 优先级反转**：`WarInputController` 必须使用 **`priority = -1`**，不可沿用原回放监听的 `priority = 1`，否则打开 `CommonInputIntegerPanel`（`priority = 0`）等弹窗输入 `1/2/3` 会被回放快捷键劫持。
2. **`Ctrl+S` 长按 repeat 误触发 `WASD` 的 `S` 键**：方向键分支必须显式校验 `!allKeys.has(Keyboard_KbTypes.KeyCode.Control)`。
3. **桌面 `Escape` 双重触发**：`NavigationOverlayCoordinator` 捕获阶段经 `NavigationBackController.handleDomEscape` 消费或阻塞后会调用 `preventDefault() + stopPropagation()`；`WarInputController._onKeyboard` 必须删除 `KeyCode.Escape` 分支，彻底杜绝双触发。
4. **`MsgMeSubmitNormalMap` 非编辑器导出串扰**：`WarSessionController` 仅在 `MapEditorWar` 活跃时监听且额外校验 `slotIndex === war.getMapSlotIndex()`，绝不干扰 `SpwWarAdvancedMenuPanel`、`MpwWarAdvancedMenuPanel`、`RwWarMenuPanel`、`CommonShowMapPanel`、`CmCampaignMapsPanel`、`RmCampaignMapsPanel` 等 6 处导出/审图场景。
5. **`app-core-bootstrap` 与 `reconnect-sync` 隔离 mock**：`AppCore.ts` 新增 `AppSessions_WarInputController` 依赖后必须同步补齐两处 mock，否则既有启动/重连单测直接失败。
6. **保留 `WarSessionController` 全部 10 个 `export` 回放命令**：`RwTopPanel.ts` 与 `HrwTopPanel.ts` 仍直接调用它们，严禁误删或改名。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：Core 基础设施
1. 新建 `src/appSessions/WarInputController.ts`。
2. 更新 `src/internal.ts`（L491 插入 `AppSessions_WarInputController`）。
3. 改造 `src/appSessions/WarSessionController.ts`（迁出键盘与右键取消、共享 `saveActiveMapEditorMap(mode)`、挂载 11 个顶栏协议回调、扩展 Adapter）。
4. 更新 `src/appSessions/AppCore.ts`（接入 `install()` / `resetForTest()`）。

### Phase 2：Board / Legacy / `LocalGateway` 清理
1. 清理 `src/baseWar/view/BwCursorView.ts`（移除 `_onKeyboard`、监听、3 个字段及 16 个业务导入）。
2. 清理 `src/singlePlayerWar/view/SpwTopPanel.ts`（6 条监听 + 6 个回调 + `Geometries_Utils_BoardViewTransform` 导入）。
3. 清理 `src/mapEditors/views/MeTopPanel.ts`（5 条监听 + 5 个回调 + 3 个无用导入）。
4. 统一 `src/singlePlayerWars/LocalGateway.ts`（剩余 25 个方法补 `return` + `Promise<void>`）及 25 个 `src/actionPlanners/states/Requesting*.ts`（26 处调用加显式 `void`）。

### Phase 3：单测、AST 守卫与静态构建校验
1. 新建 `tests/war-input-controller.test.mjs`、`tests/local-gateway.test.mjs`。
2. 更新 `tests/war-session-controller.test.mjs`、`tests/infra-egret-boundary.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/reconnect-sync.test.mjs`、`tests/navigation-back-controller.test.mjs`。
3. 在 `d:\Project\TinyWars\TinyWarsClientInVite` 执行全量静态校验与构建：
   ```powershell
   npm run check
   npm test
   npm run testEgretCircleRef
   npx eslint src/appSessions/WarInputController.ts src/appSessions/WarSessionController.ts src/appSessions/AppCore.ts src/baseWar/view/BwCursorView.ts src/singlePlayerWar/view/SpwTopPanel.ts src/mapEditors/views/MeTopPanel.ts src/singlePlayerWars/LocalGateway.ts src/internal.ts
   npm run build
   ```
   *(若既有文件存在未触碰历史规则告警，核验本次改动行零新增错误与警告。)*

### Phase 4：真实 Chrome 四场景 E2E 验收与结果记录
- 使用 `chrome-devtools-local` MCP + 本地 Vite + 本地 `Twgs.MainServer`（遵循 `tinywars-local-dev` 规范，**零生产 `window` 调试钩子**，测后清理测试标签页与后台守护进程）：
  1. **场景 1（单人自由战局）**：测试 `WASD`（含旋转 90° 后视觉方向映射）、`J`/`Enter`、`K`、`Q`/`E` 围绕光标缩放、`I`/`U`/`Y`、`Escape` 取消非空闲态与空闲态无弹窗；触发首次存盘（`SpwWarMenuPanel` 或 `SpwTopPanel`）验证 `war.getSaveSlotIndex()`、`saveSlotExtraData`、视角变换写回与 `OperationSucceeded` Toast。
  2. **场景 2（地图编辑器）**：画笔态下测试桌面 `Escape` 与模拟 `browserPopState` 返回均切回 `Preview` 并消费；已处于 `Preview` 态再触发 `popstate` 进入 2s 防误退并弹 `A0194`；`Ctrl+S` 触发手动保存并清 `isMapModified`；验证长按 `Ctrl+S` 不会触发 `S` 方向下移光标。
  3. **场景 3（回放模式 + 弹窗优先级防劫持）**：验证 `1/2/3/Space` + `Alt/Shift` 全部 8 组合正常生效；打开 `RwPauseTimePanel` 或 `CommonInputIntegerPanel` 后按 `1/2/3`，确认仅由弹窗响应、不触发回放跳转。
  4. **场景 4（控制台与资源清理）**：核验零未捕获异常、零重复 Toast；关闭测试标签页并停止本次启动的后台守护进程。
- 完成后在本节追加 **Phase 4 验收结果记录**。

### Phase 4 验收结果记录（2026-12-28）
- **Phase 4 代码核验结论**：全量静态校验、816 项单测、生产构建与真机 Chrome 四场景 E2E 均通过，**零新增代码缺陷**，无需额外源码或测试修改。
- **5 项全量校验结果**：
  - `npm run check`（`tsc --noEmit`）：**0** 错误；
  - `npm test`（`node --experimental-vm-modules --test tests/*.test.mjs`）：**816 / 816** 通过、**0** 失败（耗时 `165.54s`）；
  - `npm run testEgretCircleRef`：**7 / 7** 通过；
  - `npx eslint src/appSessions/WarInputController.ts src/appSessions/WarSessionController.ts src/appSessions/AppCore.ts src/baseWar/view/BwCursorView.ts src/singlePlayerWar/view/SpwTopPanel.ts src/mapEditors/views/MeTopPanel.ts src/singlePlayerWars/LocalGateway.ts src/internal.ts`：其余 7 个文件 **0** 错误、**0** 警告；`src/singlePlayerWars/LocalGateway.ts` 本次改动行 **0** 新增错误与警告，存在 **4** 处未触碰的历史风格错误（L37 `unitType`、L38 `unitHp`、L87 `talentId` 的 `object-shorthand`，以及 L79 `recordedOfferedTalentIdArray` 的 `key-spacing`），按非目标范围保留未改；
  - `npm run build`（`tsc && vite build`）：**1.87s** 构建成功（`index` / `board` / `legacy` / `core` 分包正常，3229 模块）。
- **真实 Chrome E2E 四场景验收结果**（`chrome-devtools-local` MCP + 本地 Vite `5173` + 本地 `Twgs.MainServer` `ws://127.0.0.1:4000` + MySQL `3306`；零生产 `window` 调试钩子；以本地测试账号通过已有静默登录态完成）：
  1. **场景 1（单人自由战局 `SingleFreeWars_War` / `warType: 11`，地图 `0` `28×23`，`saveSlotIndex: null`）**：
     - **`WASD`**：`Identity (0)` 逻辑增量精确为 `w(0,-1)` / `d(+1,0)` / `s(0,+1)` / `a(-1,0)`；`Rotate90 (1)` 视觉增量精确为 `w(0,-1)` / `d(+1,0)` / `s(0,+1)` / `a(-1,0)`（对应逻辑增量 `w(-1,0)` / `d(0,-1)` / `s(+1,0)` / `a(0,+1)`）。
     - **`J` / `Enter` / `K` 与 `Escape`**：在 P1 空闲单位 `(4,15)` 上 `J`（`0 → 9`）、`K`（`9 → 0`）、`Enter`（`0 → 9`）、非空闲态 `Escape`（`9 → 0`，`0` Toast，由 `NavigationBackController` → `WarInputController._onWarBack("escape")` 消费）、空闲态 `Escape`（保持 `0` 与战局内，`0` Toast）。
     - **`Q` / `E` 围绕光标缩放**：`0.7246 → E: 0.7464 → Q: 0.7246 → Q+E` 同时按保持 `0.7246` 不变；在内部无裁剪干扰格 `(14,11)` 上（`scale: 0.7918 → E: 0.8156 → Q: 0.7911`），中心锚点误差 `errE: { dx: 0.285px, dy: 0 }`、`errQ: { dx: 0.294px, dy: 0 }`。
     - **`I` / `U` / `Y`**：`I` 跳转空闲建筑 `(1,16)`；`U` 跳转空闲单位 `(4,15)`；`Y` 打开 `CommonConfirmPanel`（标题精确匹配 `"End Turn"`，正文精确匹配 `war.getHintForEndTurn()`），按 `Escape` 正常关闭。
     - **首次存盘（`MsgSpmCreateSfw`）与后续存盘（`MsgSpmSaveSfw`）**：`Rotate90` 激活下首次存盘（短备注 `"e2e"`）后 `saveSlotIndex: null → 1`、`Geometries_Utils_BoardViewTransform.loadBoardViewTransformId(war): 0 → 1`、`saveSlotExtraData != null`（因初始已非空故沿用原对象），弹出且仅弹出 **1** 条 `"Operation succeeded."` Toast（注：首次探针传入超长备注 `"phase0e3a-e2e-test"` 按预期被服务端 `MsgSpmCreateSfw0004` / `16045` 拦截）；后续存盘 `rpcOk: true`，弹出且仅弹出 **1** 条 `"Game saved successfully."`（`A0073`）Toast。测后已删除测试存档槽 `0` 与 `1`（`spmSlotsRemaining: []`）。
  2. **场景 2（地图编辑器 `MapEditorWar`，槽位 `0`，`28×23`，`isReviewingMap: false`）**：
     - **画笔态返回消费**：`DeleteUnit (5)` 下桌面 `Escape` 切回 `Preview (0)`（哨兵保持 `"armed"`，`0` Toast）；再次切回画笔态后触发 `browserPopState`（`PopStateEvent("popstate")`）同样切回 `Preview (0)`（哨兵保持 `"armed"`，`0` Toast）。
     - **预览态根层防误退**：`Preview (0)` 下触发 `browserPopState`，哨兵切换为 `"awaitingSecondExit"`，弹出且仅弹出 **1** 条 `A0194`（`"Click the go back button again to exit the game."`）Toast；等待 `2.15s` 后自动重装回 `"armed"`。
     - **`Ctrl+S` 手动存盘与长按防误移**：光标置 `(5,5)`、置 `isMapModified: true`，派发 `Control + s` 及 3 次间隔 `130ms` 的 `repeat: true`（总时长 `> 350ms`），全程 6 次光标采样均严格保持 **`(5,5)`**（零 `S` 方向下移），`MsgMeSubmitNormalMap` 返回后 `isMapModified` 复位为 `false`，弹出且仅弹出 **1** 条 `A0085`（`"The map has been saved."`）Toast；`600ms` 后再按 `Ctrl+S` 精确触发 **1** 条 `A0421`（`"Operation is too frequent."`）冷却提示。测后已删除测试编辑器槽位 `0`（`meSlotsRemaining: []`）。
  3. **场景 3（回放模式 `ReplayWar` + 弹窗优先级防劫持，回放 `1`，`21` 个检查点、`76` 个操作）**：
     - **8 组快捷键**：`1`（`actionId: 0 → 1`）、`Alt+1`（`1 → 0`，`isBeginning: true`）、`2`（`0 → 2`，Turn 1 P0 → P1）、`Alt+2`（`2 → 0`，P1 → P0）、`3`（`0 → 76`，Turn 7，`isEnd: true`）、`Alt+3`（`76 → 0`，`isBeginning: true`）、`Space`（`isAutoReplay: false → true → false` 正常启停）、`Shift+Space`（`0 → 1` 且 `isAutoReplay` 保持 `false`）。
     - **模态弹窗优先级防劫持**：回放回到起始（`actionId: 0`、`isBeginning: true`、`isAutoReplay: false`）后打开 `RwPauseTimePanel` → 打开 `CommonInputIntegerPanel`，清零 `500 → 0` 后依次输入 `1`、`2`、`3`，弹窗值精确变为 `123`（显示 `"123"`），回放全程维持 `actionId: 0` / `turn: 1` / `isBeginning: true` / `isAutoReplay: false`（**零劫持**）。两次 `Escape` 依次关闭 `CommonInputIntegerPanel` 与 `RwPauseTimePanel`（截图核验显示清晰）。
  4. **场景 4（控制台审计与资源清理）**：
     - **控制台审计**：67 条 `error`/`warn` 日志中仅含启动重定向前 4 次预期的 `wss://ws_legacy.tinywars.online/` 握手失败与面板打开/关闭日志；**0** 未捕获异常、**0** `WarInputController`/`WarSessionController`/`NavigationBackController` 报错、**0** 重复 Toast。
     - **清理确认**：已关闭测试标签页 `20`（保留预存标签页 `4`）；端口 `3306`/`4000`/`5173`/`9222` 均为会话前预存进程，未启动新守护进程且全部保持原样；测试存档槽 `0`/`1` 与编辑器槽 `0` 均已删除。未新增临时文件，未写入任何密码或 Token，未改动根 `README.md`，未执行 `git stage` / `git commit`。
