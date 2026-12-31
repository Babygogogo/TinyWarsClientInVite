# Phase 0D-6d：服务端用户设置合并控制器、RPC 错误语义分类、非用户域校验收敛、交互限流放宽、昵称前缀索引搜索与 React 切片远程降级开关设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0D-6d**（双仓联动：`TinyWarsClientInVite` + `TinyWarsGameServerCs`；**零** `TinyWarsExternals` / **零** `CommonProto.proto` / **零** `CommonProto.dll` / **零** `src/proto/schema/` / **零** `langTextGenerator` / **零** `TextType.ts` / **零** `CommonText.{0,1,2}.json` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** MySQL DDL 迁移 / **零** Orleans Grain 接口签名变动 / **零** `internalBoard.ts` 与 `internalLegacy.ts` 改动；仅在 `src/internal.ts` 末尾 L792 之后追加 3 项纯 Core 导出：`Chat_Utils`、`Wars_Utils`、`AppSessions_UserSettingsController`）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-31 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（`TinyWarsGameServerCs` `refactor_for_ui`：`50328c55`；`TinyWarsClientInVite` `refactor_for_ui_2`：`52ead7e8` + `a88baa81` + `0d6dcff2` + 本次 Phase 4 验收回写；`TinyWarsExternals` `refactor_for_ui`：`4ec80997e` 零改动；详见 §8）。
>
> **前置基线**：`0A`～`0E-4d`、`0D-1`～`0D-6c` 已全部完成：
> - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`a5c33413`
> - `TinyWarsGameServerCs`（`refactor_for_ui`）：`73a09d14`
> - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`
>
> **后续关联路线**：完成本单 Phase 1–4 并通过全部门禁与真机 E2E 验收后，即可直接执行 `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react`，按 [phase0e4d §6.3](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e4d-proxy-rpc-options-lazy-bridge-fallback-and-sourcemaps.md) 启用 `tsconfig.react.json`、`eslint-plugin-react-hooks`、`vendor-react` 分包与 Vitest 双轨测试，启动 **React-First 最小壳 + 登录 / 大厅 / 设置** 首批垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（6 项）

基于 `TinyWarsClientInVite`（`a5c33413`）与 `TinyWarsGameServerCs`（`73a09d14`）当前源码实测，在执行 `npm install react`（路径 1）前，存在以下 6 项高 ROI、零 Proto / 零 DDL 的确定性缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **服务端同步设置缺少合并控制器，且不透明度滑块原地篡改共享 Proto 实例** | [UserGraphicSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserGraphicSettingsPanel.ts#L78-L128)（5 个开关）与 [UserMiscSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserMiscSettingsPanel.ts#L66-L92)（4 个开关）每次点击直调 `Users_Proxy.reqUserSetSettings()`；[Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L604-L615) 的 `reqTickSelfSettingsUnitOpacity()` 绕过合并；[UserSetOpacityPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserSetOpacityPanel.ts#L117-L170) 在拖动回调内直接对 `Users_Model.getSelfSettingsOpacitySettings()` 返回的共享 Proto 实例调用 `.set*()` | React 统一设置页里连续点开关会撞服务端限流；原地改共享 Proto 违背不可变快照契约，且取消/游客受限（`UserGuestPrivilege_0000`）易出现状态脏写与副作用错乱。服务端 [NmhUserSetSettings.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSetSettings.cs#L44-L60) 已原生支持多字段部分更新。 |
| 2 | **缺少统一的 Core RPC 错误语义分类器，且本地开发 WS 地址依赖手改源码** | [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L48-L63) 无语义分类器，错误码分散在 [ErrorText.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/ErrorText.ts#L1-L120) 与 [ServerErrorCode.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/utils/ServerErrorCode.ts#L5-L24)（`Common_RequestTooFrequent_0000..0009`、`Common_UserNotLoggedIn_0000..0009`）、[L6923-L6942](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/utils/ServerErrorCode.ts#L6923-L6942)（`UserGuestPrivilege_0000..0009`、`GrainUser_ExeUserLogin_*`）、[L18101-L18120](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/utils/ServerErrorCode.ts#L18101-L18120)、[L18476-L18479](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/utils/ServerErrorCode.ts#L18476-L18479)；且 [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L30-L33) 当前靠注释切换 `ws://localhost:4000` | React 表单/列表/游客引导需要统一的 `category` / `isRetryable` / `shouldIgnoreSilently` / `localizedMessage` 判别器；高频 React HMR 开发期手改 `Manager.ts` 易污染 `git status` 或误提交。 |
| 3 | **非用户域表单校验规则未收口至 Core（前后端 `trim()` / 换行归一化不一致）** | 服务端 [GhWarMisc.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/gameHelpers/GhWarMisc.cs#L12-L24) 与 [GcWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/GameConfig/GcWar.cs#L36-L44)（`20 / 50 / 4 / 15`）严格校验 `== Trim()`；客户端 [CommonWarBasicSettingsPage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonWarBasicSettingsPage.ts#L366-L430) 与 [L615-L637](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonWarBasicSettingsPage.ts#L615-L637) 未做 `trim()` 且硬编码 `charRestrict: "0-9"`；服务端 [NmhChatAddMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatAddMessage.cs#L49-L63) 执行 `Trim().Replace("\n", " ")` + `MaxMessageLength=200`，前端逻辑仅散落在 [ChatPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L251-L263) | React 创房/聊天/存档备注表单会重复手写不一致的校验规则，产生首尾空格或换行符导致的“前端放行、服务端拒收”。（注：`Campaigns_Utils.checkIsValidExtraLink`、`RogueLike_Utils.checkIsValidExtraLink`、`Lang_Utils.checkIsValidLanguageTextArray` 核实已对齐。） |
| 4 | **20 个高频轻量交互接口仍被锁在极严的 `(2, 1)` 限流** | Server [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L28-L38)、[L91-L93](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L91-L93)、[L159](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L159)、[L177-L179](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L177-L179)、[L195-L197](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L195-L197)、[L224](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L224)、[L234-L235](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L234-L235)、[L260](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L260) 中全部 11 个用户/社交/搜人/邮件交互接口及 9 个房间内快捷设置/准备接口均为 `(maxRequestsPerSecond: 2, recoveryPerSecond: 1)` | React 一键交互（开关/收藏星标/关注/删邮件/切 CO/准备）节奏远快于旧 Egret 二级弹窗，1 秒内连点 3 下即触发 `Common_RequestTooFrequent`。 |
| 5 | **昵称模糊搜索全表扫描且缺空集合 SQL 防护** | Server [StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L411-L460) 的 `getUserIdsByFuzzyNickname` / `Except` / `Within` 均使用 `WHERE locate(@nickname, nickname) LIMIT 50`，导致已建的 `UNIQUE(nickname)` 索引（[L57](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L57)）完全失效；且 `Except` / `Within` 未在方法内防护空集合（会拼出非法 `NOT IN ()` / `IN ()`） | React 即时搜索框（邀请/私聊/关系管理）上线后放大 MySQL 全表扫描开销；且前缀匹配无法自然排在中间匹配之前。 |
| 6 | **缺少 `/api/bootstrap` 远程 React 切片降级开关（Kill-Switch）** | Server [ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs#L1-L25)、[HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L29-L37)（及 [L196-L205](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L196-L205)）；Client [GameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L20-L28)、[NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts#L30-L50)、[PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts#L1-L176) | 无 URL 路由 SPA + 361 个旧面板渐进迁移期间，若某 React 切片在线上特定浏览器/机型出回归，缺少免发版秒级回退至 Legacy 面板的远程总闸。 |

### 1.2 已锁定决策表（2026-12-31，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`UserSettingsController` 语义与 Legacy 切接策略** | **方案 A** | 独立 `pendingPatch` 叠加态（保持 `Users_Model` / `AuthUserStore` 为服务端权威态，避免未确认前误触发纹理重载或并发 Push 回滚竞态）+ **250ms 合并串行提交** + 不透明度不可变 `previewOpacity` / `commitOpacity` / `revertOpacity`；同步切接 3 个 Legacy 面板（`UserGraphicSettingsPanel`、`UserMiscSettingsPanel`、`UserSetOpacityPanel`）与 `Users_Model.reqTickSelfSettingsUnitOpacity()`。 |
| **决策 2：RPC 错误分类器、非用户域校验与 `VITE_DEV_SERVER_URL`** | **方案 A** | 在 `Networks_Manager` 内新增纯函数 `classifyRpcFailure()`（零 TDZ、零新 Barrel 项）；新建 Core 纯校验模块 `Wars_Utils` 与 `Chat_Utils`（对齐服务端 `trim()` / `\r?\n`→空格 / 长度边界）并复用至 `CommonWarBasicSettingsPage` 与 `ChatPanel`；`Networks_Manager.getFullUrl()` 支持仅在 `import.meta.env.DEV && isDevelopClient()` 且符合 `ws(s)://` 时生效的 `VITE_DEV_SERVER_URL`。 |
| **决策 3：服务端交互限流放宽与昵称搜索索引优化** | **方案 A** | 放宽 **11 个**用户/社交/搜人/邮件交互限流 + **9 个**房间内快捷设置/准备限流至 `(5~8, 2~3)`，高危防刷接口全部不动；`StoreForUser` 全部 3 个模糊昵称查询改为**“前缀 `LIKE @prefixPattern ESCAPE '\\'` 索引优先 + 不足 50 条再 `locate()` 去重补齐”**，零 DDL 迁移并补空集合防护。 |
| **决策 4：`/api/bootstrap` `disabledReactSlices` 远程降级开关** | **方案 A** | `ServerConfiguration` 与 `/api/bootstrap`（保持 `schemaVersion: 1`）向后兼容新增 `disabledReactSlices: string[]`；Client 同步至 `NetworkStore` 与 `PanelOverrideRegistry`（给 `registerOverride` 增可选 `{ sliceId? }`，支持 `sliceId` / `panelId` / 通配 `"*"` 透明屏蔽与热恢复），**零改动 `GamePanels_Manager.ts`**（自动复用其 L617-640 既有的 `subscribeChange` 失配关闭机制）。 |
| **决策 5：本轮交付边界与仓库约束** | **方案 A（仅落盘文档）** | 本轮仅创建本设计与实施文档，不修改双仓业务源码；严格保持双仓零 `TinyWarsExternals` / 零 `CommonProto.proto` / 零 DB DDL 边界，供按单分 4 个 Phase 实施与真机验收。 |

### 1.3 明确非目标与红线

- **零** `TinyWarsExternals`、`CommonProto.proto`、`CommonProto.dll`、`src/proto/schema/`、`langTextGenerator`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts`、根 `README.md` 改动。
- **零** MySQL 表结构/索引 DDL 迁移；**零** Orleans Grain 接口签名改动。
- **零** `src/internalBoard.ts` 与 `src/internalLegacy.ts` 改动；`src/internal.ts` **L1–L792 严格不动**，**仅在末尾 L793–L795 追加 3 项导出**（`Chat_Utils`、`Wars_Utils`、`AppSessions_UserSettingsController`）。
- **零 `src/gamePanels/Manager.ts` 改动**（直接复用其 L617-640 已有的 `UiBridges_PanelOverrideRegistry.subscribeChange` 失配关闭钩子）。
- **严格保持**：
  - `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**（`AppSessions_UserSettingsController` **不得**注册进 `DomainReadModelRegistry`，由 `AppCore` 显式接线断线/登出/复位）；
  - `KnownPanelOpenDataMap` = **`134` 项**；
  - 客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**；
  - `CommonBlockPanel` AST 白名单 = **`8` 文件**；
  - `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` AST 引用。
- **严格遵守 `inlineConstantMaps.ts` 约束**：`classifyRpcFailure()` 内所有 `Utils_ServerErrorCode.ServerErrorCode.*` 引用**必须**采用静态 3 段式成员访问（严禁解构、别名、动态下标）。
- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm / NuGet 包，不新增 `src/react/**`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 双仓受影响文件精确审计表、Tri-barrel/TDZ 核验、目标架构图与关键时序图

### 2.1 双仓受影响文件精确审计表

| 仓库 | 性质 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/Net/NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L28-L260) | 放宽 11 个用户/社交/搜人/邮件交互限流 + 9 个房间内快捷设置/准备限流（见 §3.1 精确表） |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/Stores/StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L411-L460) | 新增 `escapeLikeLiteral` / `buildPrefixLikePattern` / `executePrefixFirstFuzzySearchAsync`；改造 3 个 `getUserIdsByFuzzyNickname*` 为前缀索引优先 + 不足 50 条 `locate` 去重补齐 + 空集合防护 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs#L1-L25) | 新增 `public string[] DisabledReactSlices { get; init; } = [];` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L29-L210) | 新增 `normalizeDisabledReactSlices`；`BootstrapPayload` 新增 `DisabledReactSlices`（JSON 键 `disabledReactSlices`），保持 `schemaVersion: 1` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs#L65-L115) | `StartAsync` 新增可选 `string[]? disabledReactSlices = null` 透传 |
| `TinyWarsGameServerCs` | 新建测试 | `Twgs.MainServer.Tests/FuzzyNicknameSearchAndInteractiveLimiterTests.cs` | 覆盖前缀优先/补齐去重/通配符转义/空集合安全、20 个放宽限流值与高危限流未改动断言 |
| `TinyWarsGameServerCs` | 扩展测试 | [Twgs.MainServer.Tests/CatalogSyncAndReadonlyLimiterTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/CatalogSyncAndReadonlyLimiterTests.cs#L273)<br>`Twgs.MainServer.Tests/HttpBootstrapAndConfigTests.cs` | 更新 `NrlUserGetUsersByNickname` 断言为 `(5, 2)`；补 `disabledReactSlices` 默认空/归一化/GET/HEAD 兼容断言 |
| `TinyWarsClientInVite` | 新建 Core | `src/chat/Utils.ts` | `Chat_Utils`：`normalizeMessageContent`、`validateMessageContent`、`checkIsValidMessageContent` |
| `TinyWarsClientInVite` | 新建 Core | `src/wars/Utils.ts` | `Wars_Utils`：`normalizeWarName` / `Password` / `Comment` / `SpmSaveSlotComment` 及对应校验函数 |
| `TinyWarsClientInVite` | 新建 Core | `src/appSessions/UserSettingsController.ts` | `AppSessions_UserSettingsController`：`pendingPatch` 叠加态 + 250ms 合并串行提交 + 失败自动回弹 + 不透明度不可变 preview/commit/revert + 10 个便捷方法 |
| `TinyWarsClientInVite` | 修改 Core Barrel | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L790-L792) | **仅在末尾追加 3 行**（L793 `Chat_Utils`、L794 `Wars_Utils`、L795 `AppSessions_UserSettingsController`） |
| `TinyWarsClientInVite` | 修改 Core | [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L1-L80) | 导入 `Lang_Utils`；导出 `RpcErrorCategory` / `ClassifiedRpcFailure` / `classifyRpcFailure`；`getFullUrl()` 接入 DEV 专用 `VITE_DEV_SERVER_URL` 与测试钩子 |
| `TinyWarsClientInVite` | 修改类型 | [src/global.d.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/global.d.ts#L1-L20) | 补充 `interface ImportMetaEnv { readonly VITE_DEV_SERVER_URL?: string; }` |
| `TinyWarsClientInVite` | 修改 Core | [src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L20-L255) | `HttpBootstrapInfo` 与 `_parseHttpBootstrapPayload` 支持向后兼容的 `disabledReactSlices: readonly string[]`（去空/去重/排序/冻结） |
| `TinyWarsClientInVite` | 修改 Core | [src/appSessions/NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts#L30-L134) | `NetworkSnapshot` 新增 `disabledReactSlices`（浅数组相等对比防无谓 `revision` 递增） |
| `TinyWarsClientInVite` | 修改 Core | [src/uiBridges/PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts#L1-L176) | `registerOverride` 增可选 `{ sliceId? }`；新增 `setDisabledSlices` / `getDisabledSlices` / `isSliceDisabled` / `isPanelOverrideDisabled` 及 `"*"` 通配屏蔽/热恢复事件 |
| `TinyWarsClientInVite` | 修改 Core | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L495-L670) | `_applyBootstrapInfo` 同步 `disabledReactSlices` 至 `NetworkStore` 与 `PanelOverrideRegistry`；断线/登出/`resetForTest` 接入 `UserSettingsController` 与 `PanelOverrideRegistry.setDisabledSlices([])` |
| `TinyWarsClientInVite` | 修改 Core | [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L604-L615) | `reqTickSelfSettingsUnitOpacity()` 改为委托 `AppSessions_UserSettingsController.tickUnitOpacity()` |
| `TinyWarsClientInVite` | 修改 Legacy | [src/users/views/UserGraphicSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserGraphicSettingsPanel.ts#L78-L128) | 5 个服务端同步开关切接 `AppSessions_UserSettingsController` |
| `TinyWarsClientInVite` | 修改 Legacy | [src/users/views/UserMiscSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserMiscSettingsPanel.ts#L66-L92) | 4 个服务端同步开关切接 `AppSessions_UserSettingsController` |
| `TinyWarsClientInVite` | 修改 Legacy | [src/users/views/UserSetOpacityPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserSetOpacityPanel.ts#L85-L215) | 全部拖动/默认/取消/确认切接 `AppSessions_UserSettingsController` 不可变预览/提交/还原 API（彻底消除原地改 Proto） |
| `TinyWarsClientInVite` | 修改 Legacy | [src/common/view/CommonWarBasicSettingsPage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonWarBasicSettingsPage.ts#L366-L435) | `_modifyAsWarName` / `Password` / `Comment` / `SpmSaveSlotComment`（[L615-L637](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonWarBasicSettingsPage.ts#L615-L637)）复用 `Wars_Utils.normalize*` |
| `TinyWarsClientInVite` | 修改 Legacy | [src/chat/view/ChatPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L251-L263) | `_onTouchedBtnSend` 复用 `Chat_Utils.validateMessageContent()` |
| `TinyWarsClientInVite` | 新建测试 | `tests/user-settings-controller.test.mjs`<br>`tests/non-user-validation.test.mjs` | 详见 §6.1 测试矩阵 |
| `TinyWarsClientInVite` | 扩展测试 | `tests/ws-rpc-manager.test.mjs`<br>`tests/panel-override-registry.test.mjs`<br>`tests/http-bootstrap-and-config.test.mjs`<br>`tests/network-lang-store.test.mjs`<br>`tests/app-core-bootstrap.test.mjs`<br>`tests/constant-map-inlining.test.mjs`<br>`tests/internal-modules.test.mjs` | 详见 §6.1 测试矩阵 |

> [!NOTE]
> `src/gamePanels/Manager.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`README.md` 与 `TinyWarsExternals` 全部**零改动**。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下现有导出行号均已在基线 `a5c33413` 的 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 实测确认：

- L7：`export * as Logger from "./Logger.ts";`
- L11：`export * as UiBridges_PanelOverrideRegistry from "./uiBridges/PanelOverrideRegistry.ts";`
- L16：`export * as AuxiliaryTypes_ExternalStore from "./auxiliaryTypes/ExternalStore.ts";`
- L26：`export * as AppSessions_NetworkStore from "./appSessions/NetworkStore.ts";`
- L27：`export * as AppSessions_AuthUserStore from "./appSessions/AuthUserStore.ts";`
- L182：`export * as Chat_Constants from "./chat/Constants.ts";`
- L355：`export * as GameConfigs_Provider from "./gameConfigs/Provider.ts";`
- L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- L397：`export * as Lang_Utils from "./lang/Utils.ts";`
- L451：`export * as Networks_Manager from "./networks/Manager.ts";`
- L479：`export * as SinglePlayerWars_Constants from "./singlePlayerWars/Constants.ts";`
- L574：`export * as Users_Model from "./users/Model.ts";`
- L575：`export * as Users_Proxy from "./users/Proxy.ts";`
- L781：`export * as Wars_Constants from "./wars/Constants.ts";`
- L792：`export * as AppSessions_UnloadGuard from "./appSessions/UnloadGuard.ts";`
- **新增 L793**：`export * as Chat_Utils from "./chat/Utils.ts";`
- **新增 L794**：`export * as Wars_Utils from "./wars/Utils.ts";`
- **新增 L795**：`export * as AppSessions_UserSettingsController from "./appSessions/UserSettingsController.ts";`

**零 TDZ 保证**：
- `Chat_Utils`（L793）仅依赖 `Chat_Constants`（L182），晚于依赖，零 TDZ。
- `Wars_Utils`（L794）仅依赖 `Wars_Constants`（L781）与 `SinglePlayerWars_Constants`（L479），晚于依赖，零 TDZ。
- `AppSessions_UserSettingsController`（L795）仅依赖 `AuxiliaryTypes_ExternalStore`（L16）、`AppSessions_AuthUserStore`（L27）、`Users_Model`（L574）、`Users_Proxy`（L575）等早期导出，且仅在函数体内按需访问 `GameVersions_Utils` / `UiBridges` 等（若有提示）；`AppCore`（L376）与 `Users_Model`（L574）**严禁**在模块顶层读取 `AppSessions_UserSettingsController`，全部仅在函数体内运行时调用，天然零 TDZ。
- `Networks_Manager`（L451）晚于 `Lang_Utils`（L397），且仅在 `classifyRpcFailure()` 函数体内调用 `Lang_Utils.getErrorText()`，零 TDZ。

### 2.3 目标架构拓扑图与关键时序图

```mermaid
flowchart TD
    subgraph Server["TinyWarsGameServerCs (零 Proto / 零 DDL)"]
        NRL["NetRequestLimiter.cs\n(放宽 11+9 个交互限流)"]
        SFU["StoreForUser.cs\n(前缀 LIKE 索引优先 + locate 补齐)"]
        CFG["ServerConfiguration.cs\n(DisabledReactSlices)"]
        HBC["HttpBootstrapAndConfigService.cs\n(/api/bootstrap schemaVersion=1)"]
        CFG --> HBC
    end

    subgraph ClientCore["TinyWarsClientInVite Core (src/internal.ts L793-795)"]
        NM["Networks_Manager\n(classifyRpcFailure + VITE_DEV_SERVER_URL)"]
        WU["Wars_Utils / Chat_Utils\n(trim / 换行 / 长度纯校验)"]
        USC["AppSessions_UserSettingsController\n(pendingPatch + 250ms 合并 + 不可变 opacity)"]
        UM["Users_Model / AuthUserStore\n(服务端权威态)"]
        GCP["GameConfigs_Provider\n(解析 disabledReactSlices)"]
        NS["AppSessions_NetworkStore\n(disabledReactSlices 快照)"]
        POR["UiBridges_PanelOverrideRegistry\n(sliceId / '*' 屏蔽与热恢复)"]
        AC["AppSessions_AppCore\n(bootstrap / 重连 / 断线 / 登出接线)"]
        HBC -->|"HTTP JSON"| GCP
        GCP --> AC
        AC --> NS
        AC --> POR
        AC -->|"disconnect / logout / reset"| USC
        USC -->|"串行 flush"| UM
    end

    subgraph LegacyAndFuture["Legacy 视图 (已切接) & 未来 React 切片"]
        UGP["UserGraphicSettingsPanel\nUserMiscSettingsPanel\nUserSetOpacityPanel"]
        WBS["CommonWarBasicSettingsPage\nChatPanel"]
        GPM["GamePanels_Manager\n(零改动, 复用 L617 subscribeChange)"]
        UGP --> USC
        WBS --> WU
        POR -->|"unregistered / registered"| GPM
    end
```

```mermaid
sequenceDiagram
    participant UI as "UI (Legacy 或未来 React)"
    participant USC as "UserSettingsController"
    participant AUS as "AuthUserStore / Users_Model"
    participant Proxy as "Users_Proxy"
    participant Srv as "NmhUserSetSettings (限流 8/3)"

    UI->>USC: "toggleShowGridBorder() (t=0ms)"
    Note over USC: "写入 _queuedPatch, 权威态不变<br/>启动 250ms debounce"
    UI->>USC: "toggleAutoScrollMap() (t=80ms)"
    Note over USC: "合并至同一 _queuedPatch<br/>UI 经 getEffectiveSettings() 即时更新"
    Note over USC: "t=330ms debounce 触发串行 flush"
    USC->>Proxy: "reqUserSetSettings(合并 2 字段)"
    Proxy->>Srv: "MsgUserSetSettings"
    alt "服务端成功"
        Srv-->>Proxy: "ok (UserSettings)"
        Proxy-->>AUS: "更新权威态并通知"
        USC-->>USC: "清空 _inFlightPatch (零回弹)"
    else "服务端失败/超时"
        Srv-->>Proxy: "errorCode / transient"
        USC-->>USC: "清空 _inFlightPatch, 记录 lastErrorCode"
        Note over UI,AUS: "未覆盖字段自动回弹至权威态"
    end
```

```mermaid
sequenceDiagram
    participant Srv as "GET /api/bootstrap"
    participant AC as "AppCore"
    participant NS as "NetworkStore"
    participant POR as "PanelOverrideRegistry"
    participant GPM as "GamePanels_Manager (L617)"

    Srv-->>AC: "{ ..., disabledReactSlices: ['settings'] }"
    AC->>NS: "updateState({ disabledReactSlices })"
    AC->>POR: "setDisabledSlices(['settings'])"
    POR-->>GPM: "emit unregistered(panelId)"
    Note over GPM: "自动关闭失配的 running override 面板"
    Note over POR: "保留 _overrideMap 注册记录<br/>后续请求自动回退 Legacy"
    Srv-->>AC: "重连刷新 disabledReactSlices: []"
    AC->>NS: "updateState({ disabledReactSlices: [] })"
    AC->>POR: "setDisabledSlices([])"
    POR-->>GPM: "emit registered(panelId)"
    Note over POR: "免重注册热恢复 React override"
```

---

## 3. 服务端精确设计与实现规格（`TinyWarsGameServerCs`）

### 3.1 `Twgs.Common/src/Net/NetRequestLimiter.cs` — 精确放宽 20 个交互型限流

仅调整 `maxRequestsPerSecond`（突发容量）与 `recoveryPerSecond`（每秒恢复），消息 `type` 编号与构造函数语义完全不变。

#### A. 用户 / 社交 / 搜人 / 邮件类（11 个）

| 字段名 | 行号 | `type` | 原值 `(burst, refill)` | 新值 `(burst, refill)` |
| :--- | :-: | :-: | :-: | :-: |
| `NrlUserSetSettings` | L31 | 33 | `(2, 1)` | **`(8, 3)`** |
| `NrlUserModifyFavoriteReplayIdArray` | L38 | 41 | `(2, 1)` | **`(8, 3)`** |
| `NrlMailSetIsNew` | L235 | 423 | `(2, 1)` | **`(8, 3)`** |
| `NrlUserSetCoBgmSettings` | L28 | 30 | `(2, 1)` | **`(6, 2)`** |
| `NrlUserSetSceneBgmSettings` | L29 | 31 | `(2, 1)` | **`(6, 2)`** |
| `NrlUserSetAvatarId` | L33 | 35 | `(2, 1)` | **`(6, 2)`** |
| `NrlUserSetMapEditorAutoSaveTime` | L34 | 36 | `(2, 1)` | **`(6, 2)`** |
| `NrlUserSetShowMedalIdArray` | L37 | 40 | `(2, 1)` | **`(6, 2)`** |
| `NrlUserSetRelation` | L36 | 39 | `(2, 1)` | **`(6, 2)`** |
| `NrlMailDeleteMail` | L234 | 422 | `(2, 1)` | **`(6, 2)`** |
| `NrlUserGetUsersByNickname` | L35 | 38 | `(2, 1)` | **`(5, 2)`** |

#### B. 房间内快捷设置 / 准备类（9 个）

| 字段名 | 行号 | `type` | 原值 `(burst, refill)` | 新值 `(burst, refill)` |
| :--- | :-: | :-: | :-: | :-: |
| `NrlMcrSetReady` | L91 | 144 | `(2, 1)` | **`(6, 2)`** |
| `NrlMcrSetSelfSettings` | L93 | 146 | `(2, 1)` | **`(6, 2)`** |
| `NrlCcrSetReady` | L195 | 344 | `(2, 1)` | **`(6, 2)`** |
| `NrlCcrSetSelfSettings` | L197 | 346 | `(2, 1)` | **`(6, 2)`** |
| `NrlMfrSetReady` | L177 | 324 | `(2, 1)` | **`(6, 2)`** |
| `NrlMfrSetSelfSettings` | L179 | 326 | `(2, 1)` | **`(6, 2)`** |
| `NrlMrrSetSelfSettings` | L159 | 270 | `(2, 1)` | **`(6, 2)`** |
| `NrlMmrSetSelfSettings` | L224 | 390 | `(2, 1)` | **`(6, 2)`** |
| `NrlAtrSetSelfSettings` | L260 | 464 | `(2, 1)` | **`(6, 2)`** |

#### C. 严格保持不变的高危 / 重型限流清单

以下限流必须保持原严格值不动（测试中抽样断言防回退）：
- 账号安全与认证：`NrlUserRegister`、`NrlUserLogin`、`NrlUserSilentLogin`、`NrlUserRequestEmailVerificationCode`、`NrlUserRequestPasswordVerificationCode`、`NrlUserResetPasswordWithEmail`、`NrlUserVerifyEmail`、`NrlUserCompleteAccount`、`NrlUserSetPassword`、`NrlUserSetNickname`、`NrlUserSetDiscordInfo`
- 写入/防刷/重计算：`NrlChatAddMessage`、`NrlMcrCreateRoom` / `NrlCcrCreateRoom` / `NrlMfrCreateRoom`、`NrlMeSubmitNormalMap`、`NrlSpmValidateSrw` / `NrlCampaignValidateWar`、`NrlGm*`、`NrlCmCreateCampaign` / `NrlRmCreateCampaign`

> 同步更新 [CatalogSyncAndReadonlyLimiterTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/CatalogSyncAndReadonlyLimiterTests.cs#L273) 中 `NrlUserGetUsersByNickname` 的期望值为 `(5, 2)`。

### 3.2 `Twgs.Common/src/Stores/StoreForUser.cs` — 昵称模糊搜索前缀索引优先（零 DDL）

现有 `User.nickname` 列已建立 `UNIQUE` 索引（[StoreForUser.cs L57](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L57)）。在 `StoreForUser` 内新增 3 个 `internal static` 辅助方法（便于纯单元测试零 DB 验证）：

1. `internal static string escapeLikeLiteral(string value)`：按顺序转义 `\` → `\\`、`%` → `\%`、`_` → `\_`。
2. `internal static string buildPrefixLikePattern(string value)`：返回 `$"{escapeLikeLiteral(value)}%"`。
3. `internal static async Task<List<int>> executePrefixFirstFuzzySearchAsync(string nickname, Func<string, int, Task<List<int>>> queryPrefixAsync, Func<string, int, Task<List<int>>> querySubstringAsync, int maxCount = 50)`：
   - 若 `maxCount <= 0` 或 `string.IsNullOrEmpty(nickname)`，直接返回 `[]`。
   - 先调用 `queryPrefixAsync(buildPrefixLikePattern(nickname), maxCount)` 命中 `UNIQUE(nickname)` B-Tree 索引，用 `HashSet<int>` 保序去重并截断至 `maxCount`。
   - 仅当 `result.Count < maxCount` 时，调用 `querySubstringAsync(nickname, maxCount)`（沿用 `locate(@nickname, nickname) LIMIT @limit`），跳过已收录 ID，补齐至 `maxCount`。

改造全部 3 个公开查询方法：
- `getUserIdsByFuzzyNickname(string nickname)`：
  - 前缀 SQL：`WHERE {K.Nickname} LIKE @prefixPattern ESCAPE '\\' LIMIT @limit`
  - 补齐 SQL：`WHERE locate(@nickname, {K.Nickname}) LIMIT @limit`
- `getUserIdsByFuzzyNicknameExcept(string nickname, IEnumerable<int> exceptUserIds)`：
  - 先物化去重 `var excludedIds = exceptUserIds.Distinct().ToArray();`；**若 `excludedIds.Length == 0`，直接委托 `getUserIdsByFuzzyNickname(nickname)`**（修复非法 `NOT IN ()`）。
  - 前缀 SQL：`WHERE {K.UserId} NOT IN (...) AND {K.Nickname} LIKE @prefixPattern ESCAPE '\\' LIMIT @limit`
  - 补齐 SQL：`WHERE {K.UserId} NOT IN (...) AND locate(@nickname, {K.Nickname}) LIMIT @limit`
- `getUserIdsByFuzzyNicknameWithin(string nickname, IEnumerable<int> withinUserIds)`：
  - 先物化去重 `var includedIds = withinUserIds.Distinct().ToArray();`；**若 `includedIds.Length == 0`，直接返回 `[]`**（修复非法 `IN ()`）。
  - 前缀 SQL：`WHERE {K.UserId} IN (...) AND {K.Nickname} LIKE @prefixPattern ESCAPE '\\' LIMIT @limit`
  - 补齐 SQL：`WHERE {K.UserId} IN (...) AND locate(@nickname, {K.Nickname}) LIMIT @limit`

> 单条查询方法 `getUserIdByFuzzyNickname(string nickname)`（[L386-L410](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L386-L410)）当前仅用于内部测试方法 `TestGetAndModifyUser`，保持不动避免扩大改动面。

### 3.3 `ServerConfiguration.cs` + `HttpBootstrapAndConfigService.cs` + `KestrelTestServer.cs`

- [ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs)：新增
  ```csharp
  public string[] DisabledReactSlices { get; init; } = [];
  ```
- [HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs)：
  - `BootstrapPayload` 新增 `string[] DisabledReactSlices`（经 `CamelCase` 序列化输出 `disabledReactSlices`），保持 `SchemaVersion: 1` 不变。
  - 新增纯函数 `internal static string[] normalizeDisabledReactSlices(IEnumerable<string>? raw)`：对每项执行 `Trim()`、忽略 `null`/空白串、按 `StringComparer.Ordinal` 去重并排序，返回不可变副本数组（为空时返回 `[]`）。
  - 在构造函数中保存 `private readonly string[] _disabledReactSlices = normalizeDisabledReactSlices(configuration.DisabledReactSlices);`，于 `handleBootstrapAsync` 填入 `BootstrapPayload`。
- [KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs)：`StartAsync(...)` 新增可选参数 `string[]? disabledReactSlices = null`，透传至 `ServerConfiguration.DisabledReactSlices = disabledReactSlices ?? []`。

---

## 4. 客户端精确设计与实现规格（`TinyWarsClientInVite`）

### 4.1 `src/appSessions/UserSettingsController.ts`（`AppSessions_UserSettingsController`）

定位：**服务端同步用户设置（`MsgUserSetSettings`）的统一写入与叠加态控制器**，与 [LocalSettingsController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/LocalSettingsController.ts) 对称；**绝不**注册进 `DomainReadModelRegistry`。

#### 覆盖字段
- **9 个标量设置字段（`UserSettingsScalarPatch`）**：
  - `unitAndTileTextureVersion?: Graphics_Constants.TextureVersionId`
  - `isSetPathMode?: boolean`
  - `isShowGridBorder?: boolean`
  - `isAutoScrollMap?: boolean`
  - `isUnitFlickeringOnFullEnergy?: boolean`
  - `isReplayResultVisible?: boolean`
  - `canAcceptNotFollowingMessages?: boolean`
  - `unitMoveAniSpeedMultiplierPct?: number`
  - `isScreenVibrationEnabled?: boolean`
- **4 个不透明度字段（`OpacityValues`）**：`unitOpacity`、`tileBaseOpacity`、`tileObjectOpacity`、`tileDecorationOpacity`（整数钳制 `[0, 100]`，缺省按 `100`）。

#### 对外状态契约（`ExternalStore`）
- `UserSettingsControllerSnapshot`（全部 `Object.freeze`）：
  ```ts
  export type UserSettingsControllerSnapshot = Readonly<{
      pendingPatch           : Readonly<UserSettingsScalarPatch>;
      isFlushing             : boolean;
      isOpacityPreviewActive : boolean;
      lastErrorCode          : Utils_ServerErrorCode.ServerErrorCode | null;
      lastFailureReason      : Networks_Manager.RpcFailureReason | null;
      revision               : number;
  }>;
  ```
- 导出 `getSnapshot()`、`subscribe(listener)` 与 **`getEffectiveSettings()`**：将 `AppSessions_AuthUserStore.getSnapshot().settings` 与 `pendingPatch` 浅合并后返回只读快照（未确认前**绝不**修改权威态 `Users_Model` / `AuthUserStore`）。

#### 250ms 合并与串行提交机制
- 常量：`DEFAULT_DEBOUNCE_MS = 250`。
- 内部状态：`_queuedPatch`、`_inFlightPatch`、`_pendingTimer`、`_isFlushing`、`_flushPromise`、`_pendingSilentErrorToast`、`_sessionGeneration`（断线/登出/`resetForTest` 递增防旧回包串台）。
- `patchSettings(patch, options?: { debounceMs?: number; immediate?: boolean; silentErrorToast?: boolean }): Promise<boolean> | void`：
  - 合并写入 `_queuedPatch`，重算 `pendingPatch = Object.freeze({ ..._inFlightPatch, ..._queuedPatch })` 并通知订阅者。
  - `options?.immediate === true` 时取消当前防抖定时器并立即触发 `_flushLoop()`；否则重置 `debounceMs ?? DEFAULT_DEBOUNCE_MS` 单次定时器。
- `flushPendingSettings(): Promise<boolean>`：立即取消定时器并执行/等待当前串行 flush 完成。
- `_flushLoop()`：
  - 若 `_isFlushing` 为真则直接返回既有 `_flushPromise`（串行化，防并发乱序覆盖）。
  - 循环提取 `_queuedPatch` 为 `_inFlightPatch`（清空 `_queuedPatch`），调用 `_runtimeAdapter.reqUserSetSettings({ ...payload, coBgmSettings: [] }, { silentErrorToast })`。
  - 完成后校验 `generation === _sessionGeneration`；若已过期直接丢弃。
  - 若 `res.ok`：清空 `_inFlightPatch`（服务端响应已由 `Users_Proxy` 应用至 `Users_Model` + `AuthUserStore`），清空 `lastErrorCode` / `lastFailureReason`。
  - 若失败：清空 `_inFlightPatch`，记录 `lastErrorCode` / `lastFailureReason`；对于未被新 `_queuedPatch` 覆盖的键，`getEffectiveSettings()` 自动回弹至服务端权威态 `AuthUserStore`。
  - 若期间又有新 `_queuedPatch` 入队，则继续下一轮串行提交。

#### 不透明度不可变预览 / 提交 / 还原 API
- `beginOpacityPreview(): OpacityValues`：从 `Users_Model.getSelfSettingsOpacitySettings()` 读取并冻结为 `_opacityBaseline`（缺失按全 `100`），标记 `isOpacityPreviewActive = true`。
- `previewOpacity(partial: Partial<OpacityValues>): OpacityValues`：若未激活自动先 `beginOpacityPreview()`；将当前预览值与 `partial` 合并后逐项 `Math.round` + 钳制 `[0, 100]`，**每次构造全新 `UserOpacitySettings.fromJson(...)` 实例**传给 `Users_Model.setSelfSettingsOpacitySettings(freshProto)`，驱动棋盘实时预览且**零原地改共享 Proto**。
- `resetOpacityPreviewToDefault(): OpacityValues`：等效 `previewOpacity({ unitOpacity: 100, tileBaseOpacity: 100, tileObjectOpacity: 100, tileDecorationOpacity: 100 })`。
- `revertOpacityPreview(): void`：若存在 `_opacityBaseline`，构造全新 `UserOpacitySettings.fromJson(_opacityBaseline)` 写回 `Users_Model.setSelfSettingsOpacitySettings(...)` 并清除预览态。
- `commitOpacityPreview(options?: Networks_Manager.RpcRequestOptions): Promise<boolean>`：
  - 比较当前值与 `_opacityBaseline`；若四项均相同则仅结束预览态返回 `true`（零无效 RPC）。
  - 否则调用 `_runtimeAdapter.reqUserSetSettings({ opacitySettings: nextValues, coBgmSettings: [] }, options)`；**若失败（如游客触发 `UserGuestPrivilege_0000` 或断线），自动回滚棋盘不透明度至 `_opacityBaseline`**，记录 `lastErrorCode` / `lastFailureReason`，返回 `false`；成功后结束预览态返回 `true`。

#### 便捷方法与 Legacy 切接
- 9 个标量便捷开关（基于 `getEffectiveSettings()` 当前值取反，避免 250ms 窗内连点同一开关翻转失效！）：
  `toggleShowGridBorder()`、`toggleAutoScrollMap()`、`toggleUnitFlickeringOnFullEnergy()`、`toggleReplayResultVisible()`、`toggleSetPathMode()`、`toggleCanAcceptNotFollowingMessages()`、`toggleScreenVibrationEnabled()`、`toggleUnitMoveFaster()`（`100 ↔ 300`）、`toggleTextureVersion()`（保留 `Trilogy` 分辨率禁止切换的检查并返回布尔/提示）。
- `tickUnitOpacity()`：按 `100 → 75 → 50 → 0 → 100` 经 `patchSettings` 或直走 `reqUserSetSettings`（保持与旧 `Users_Model.reqTickSelfSettingsUnitOpacity()` 行为等价，不改标量队列）。
- 生命周期函数：`handleNetworkDisconnected()`、`handleUserLogout()`、`resetForTest()`，由 `AppCore.ts` 显式调用。
- 测试注入：`setRuntimeAdapterForTest(adapter)`（可 mock `reqUserSetSettings`、`setTimeout`/`clearTimeout`、`getTextureResolutionTypeId` 等）。
- Legacy 切接（4 处）：
  1. [UserGraphicSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserGraphicSettingsPanel.ts)：5 个开关全部改调 `AppSessions_UserSettingsController.toggle*()`。
  2. [UserMiscSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserMiscSettingsPanel.ts)：4 个开关全部改调 `AppSessions_UserSettingsController.toggle*()`。
  3. [UserSetOpacityPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserSetOpacityPanel.ts)：`_doApplyOpenData` 调 `beginOpacityPreview()`，4 个拖动 handler 调 `previewOpacity(...)`，取消调 `revertOpacityPreview()`，默认调 `resetOpacityPreviewToDefault()`，确认调 `commitOpacityPreview()`（移除原地 `.set*()` 与 `Users_Proxy.reqUserSetSettings`）。
  4. [Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L604-L615)：`reqTickSelfSettingsUnitOpacity()` 委托 `AppSessions_UserSettingsController.tickUnitOpacity()`。

### 4.2 `src/networks/Manager.ts` + `src/global.d.ts` — `classifyRpcFailure()` 与 `VITE_DEV_SERVER_URL`

1. **`classifyRpcFailure(failure)`**：
   - 新增导出类型：
     ```ts
     export type RpcErrorCategory =
         | "aborted"
         | "networkTransient"
         | "rateLimited"
         | "authRequired"
         | "guestPrivilege"
         | "serverRejected"
         | "protocolError";

     export type ClassifiedRpcFailure = Readonly<{
         category             : RpcErrorCategory;
         reason               : RpcFailureReason;
         errorCode            : Utils_ServerErrorCode.ServerErrorCode | null;
         isRetryable          : boolean;
         shouldIgnoreSilently : boolean;
         localizedMessage     : string;
     }>;
     ```
   - 分类规则（**全部 `Utils_ServerErrorCode.ServerErrorCode.*` 必须为静态 3 段式访问，禁止别名/解构/动态下标**）：
     - `reason === "aborted"` → `{ category: "aborted", isRetryable: false, shouldIgnoreSilently: true, localizedMessage: "" }`
     - `reason === "notConnected" | "disconnected" | "timeout"` → `{ category: "networkTransient", isRetryable: true, shouldIgnoreSilently: false, localizedMessage: "" }`
     - `reason === "protocolError"` → `{ category: "protocolError", isRetryable: false, shouldIgnoreSilently: false, localizedMessage: "" }`
     - `reason === "serverError"`：
       - `Common_RequestTooFrequent_0000` ～ `Common_RequestTooFrequent_0009` → `"rateLimited"`, `isRetryable: true`
       - `Common_UserNotLoggedIn_0000` ～ `Common_UserNotLoggedIn_0009`、`ExeUserLoginBySessionToken_0000`、`ExeUserLoginBySessionToken_0002`、`GrainUser_ExeUserLoginBySessionToken_0000`、`ExeUserSilentLogin_0001`、`ExeUserSilentLogin_0002`、`ExeUserSilentLogin_0003`、`GrainUser_ExeUserSilentLogin_0000`、`GrainUser_ExeUserLogin_0001` → `"authRequired"`, `isRetryable: false`
       - `UserGuestPrivilege_0000` ～ `UserGuestPrivilege_0009` → `"guestPrivilege"`, `isRetryable: false`
       - 其余 `serverError` → `"serverRejected"`, `isRetryable: false`
       - `localizedMessage`：调用 `Lang_Utils.getErrorText(errorCode)`（`try/catch` 安全兜底 `""`）。
   - 在 [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L1-L12) 导入 `Lang_Utils`（L397 < L451，零 TDZ）。

2. **`VITE_DEV_SERVER_URL`**：
   - 在 [src/global.d.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/global.d.ts) 追加：
     ```ts
     interface ImportMetaEnv {
         readonly VITE_DEV_SERVER_URL?: string;
     }
     ```
   - 在 `src/networks/Manager.ts` 新增 `_resolveDevServerUrlOverride()`：
     - 安全读取 `(import.meta as { env?: { DEV?: unknown; VITE_DEV_SERVER_URL?: unknown } }).env`（兼容 Node VM `tests/module-loader.mjs` 下 `import.meta.env === undefined`）。
     - 仅当 `isViteDev === true && Helpers_AppEnv.isDevelopClient()` 且 trimmed 值匹配 `/^wss?:\/\/\S+$/i` 时返回覆盖地址，否则返回 `null`。
     - 新增测试钩子 `setDevServerUrlOverrideForTest(override: { isViteDev?: boolean; url?: string | null } | null)`。
   - 恢复 `getFullUrl()` 为：
     ```ts
     function getFullUrl(): string {
         return _resolveDevServerUrlOverride() ?? GameVersions_Utils.getCurrentGameEssentialConfig()?.serverUrl;
     }
     ```
     （实施 Phase 2 时替换掉工作区既有的手改 `return "ws://localhost:4000";`；本地开发者只需在被 `.gitignore` 忽略的 `.env.local` 配置 `VITE_DEV_SERVER_URL=ws://localhost:4000` 即可。）

### 4.3 `src/wars/Utils.ts`（`Wars_Utils`）与 `src/chat/Utils.ts`（`Chat_Utils`）+ 2 个 Legacy 视图切接

1. **`src/wars/Utils.ts`（`Wars_Utils`）**，对齐服务端 [GhWarMisc.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/gameHelpers/GhWarMisc.cs#L12-L24) 与 [GcWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/GameConfig/GcWar.cs#L36-L44)：
   - `normalizeWarName(raw: string): string` → `raw.trim()`
   - `checkIsValidWarName(raw: string): boolean` → `(raw === raw.trim()) && (raw.length > 0) && (raw.length <= Wars_Constants.Misc.MaxNameLength)`（`20`）
   - `normalizeWarPassword(raw: string): string` → `raw.trim()`
   - `checkIsValidWarPassword(raw: string): boolean` → `(raw === raw.trim()) && (raw.length > 0) && (raw.length <= Wars_Constants.Misc.MaxPasswordLength)`（`4`）
   - `checkIsNumericWarPassword(raw: string): boolean` → `/^\d{1,4}$/.test(raw)`
   - `normalizeWarComment(raw: string): string` → `raw.trim()`
   - `checkIsValidWarComment(raw: string): boolean` → `(raw === raw.trim()) && (raw.length > 0) && (raw.length <= Wars_Constants.Misc.MaxCommentLength)`（`50`）
   - `normalizeSpmSaveSlotComment(raw: string): string` → `raw.trim()`
   - `checkIsValidSpmSaveSlotComment(raw: string): boolean` → `raw.length <= SinglePlayerWars_Constants.Common.MaxSaveSlotCommentLength`（`15`）

2. **`src/chat/Utils.ts`（`Chat_Utils`）**，对齐服务端 [NmhChatAddMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatAddMessage.cs#L49-L63) 与 `Chat_Constants.Common.MaxMessageLength`（`200`）：
   - `normalizeMessageContent(raw: string): string` → `raw.trim().replace(/\r?\n/g, " ")`
   - `validateMessageContent(raw: string)`:
     - 返回 `{ readonly ok: true; readonly normalized: string }` 或 `{ readonly ok: false; readonly normalized: string; readonly reason: "empty" | "tooLong" }`
   - `checkIsValidMessageContent(raw: string): boolean`

3. **Legacy 视图复用**：
   - [CommonWarBasicSettingsPage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonWarBasicSettingsPage.ts#L366-L435) 与 [L615-L637](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonWarBasicSettingsPage.ts#L615-L637)：4 处 `callback` 内改为 `Wars_Utils.normalize*(text) || null`（保留空串清除语义与现有 `maxChars`/`charRestrict`）。
   - [ChatPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L251-L263)：`_onTouchedBtnSend` 改调 `Chat_Utils.validateMessageContent(this._inputMessage.getInputText() ?? "")`（`reason === "empty"` 静默忽略，`reason === "tooLong"` 保留 `B0375` Toast，通过时发送 `validation.normalized`）。

### 4.4 `/api/bootstrap` `disabledReactSlices` 客户端闭环

1. **[src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts)**：
   - `HttpBootstrapInfo` 新增 `readonly disabledReactSlices: readonly string[];`。
   - `_parseHttpBootstrapPayload` 对缺失的 `disabledReactSlices`（兼容旧服务端响应）默认为 `Object.freeze([])`；存在时校验为字符串数组，逐项 `trim()`、过滤空串、去重、字典序排序后 `Object.freeze`。

2. **[src/appSessions/NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts)**：
   - `NetworkSnapshot` 新增 `disabledReactSlices: readonly string[]`（初始 `Object.freeze([])`）。
   - `updateState` 对 `disabledReactSlices` 执行逐元素相等对比（避免服务端重连返回同内容数组导致无谓 `revision++`）。

3. **[src/uiBridges/PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)**：
   - 新增可选配置类型 `PanelOverrideRegisterOptions = { readonly sliceId?: string }` 作为 `registerOverride` 第 3 个可选参数（100% 向后兼容现有 2 参调用）。
   - `PanelOverrideSnapshot` 新增 `disabledSlices: readonly string[]`。
   - 新增导出：`setDisabledSlices(slices: readonly string[]): boolean`、`getDisabledSlices(): readonly string[]`、`isSliceDisabled(sliceId: string): boolean`、`isPanelOverrideDisabled(panelId: AnyPanelId): boolean`。
   - 屏蔽语义：
     - 支持 `"*"` 通配（屏蔽全部 React override）；
     - 否则匹配 `entry.sliceId`（若注册时提供）或 `panelId` 自身；
     - **透明屏蔽**：`getOverride()`、`hasOverride()`、`getRegisteredPanelIds()`、`getSnapshot().registeredPanelIds` 均自动排除被屏蔽项，但保留 `_overrideMap` 原始记录以便热恢复。
     - **热切换联动**：`setDisabledSlices` 计算每个已注册 `panelId` 的 `wasActive` vs `isActive`；`true → false` 发出 `{ type: "unregistered", panelId }`（**直接触发 `GamePanels_Manager` L617-640 自动关闭失配面板，零改动 `GamePanels_Manager.ts`**），`false → true` 发出 `{ type: "registered", panelId }`（热恢复）。
     - `resetForTest()` 清空 `_disabledSliceSet` 并复位 `disabledSlices` 为冻结空数组。

4. **[src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)**：
   - `_applyBootstrapInfo(info)`（L647-662）：`NetworkStore.updateState` 同步写入 `disabledReactSlices: info.disabledReactSlices`，并调用 `UiBridges_PanelOverrideRegistry.setDisabledSlices(info.disabledReactSlices)`。
   - `_onNotifyNetworkDisconnected()`：调用 `AppSessions_UserSettingsController.handleNetworkDisconnected()`。
   - `_onMsgUserLogout()`：调用 `AppSessions_UserSettingsController.handleUserLogout()`。
   - `resetForTest()`：调用 `UiBridges_PanelOverrideRegistry.setDisabledSlices([])` 与 `AppSessions_UserSettingsController.resetForTest()`。

---

## 5. 分阶段施工计划（4 个 Phase）

- **Phase 1（服务端 `TinyWarsGameServerCs`）**：
  1. 修改 `NetRequestLimiter.cs`（20 个交互限流值，见 §3.1）。
  2. 修改 `StoreForUser.cs`（3 个 `getUserIdsByFuzzyNickname*` 前缀索引优先 + `escapeLikeLiteral` + 空集合防护）。
  3. 修改 `ServerConfiguration.cs`、`HttpBootstrapAndConfigService.cs`、`KestrelTestServer.cs`（`disabledReactSlices`）。
  4. 新建 `FuzzyNicknameSearchAndInteractiveLimiterTests.cs`，扩展 `CatalogSyncAndReadonlyLimiterTests.cs` 与 `HttpBootstrapAndConfigTests.cs`。
  5. 验证 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 与 `dotnet test TinyWarsGameServerCs.sln --no-restore`。
- **Phase 2（客户端 Core `TinyWarsClientInVite`）**：
  1. 新建 `src/chat/Utils.ts`、`src/wars/Utils.ts`、`src/appSessions/UserSettingsController.ts`。
  2. 仅在 `src/internal.ts` 末尾 L793–L795 追加 3 项导出（L1–L792 零改动）。
  3. 修改 `src/networks/Manager.ts`（`Lang_Utils` 导入、`classifyRpcFailure`、`VITE_DEV_SERVER_URL` 与测试钩子）与 `src/global.d.ts`。
  4. 修改 `src/gameConfigs/Provider.ts`、`src/appSessions/NetworkStore.ts`、`src/uiBridges/PanelOverrideRegistry.ts`、`src/appSessions/AppCore.ts`。
- **Phase 3（客户端 Legacy 切接与全量单测/AST 守卫）**：
  1. 切接 `Users_Model.reqTickSelfSettingsUnitOpacity()`、`UserGraphicSettingsPanel.ts`、`UserMiscSettingsPanel.ts`、`UserSetOpacityPanel.ts`、`CommonWarBasicSettingsPage.ts`、`ChatPanel.ts`。
  2. 新建 `tests/user-settings-controller.test.mjs`、`tests/non-user-validation.test.mjs`，扩展 §6.1 所列 7 份测试。
- **Phase 4（双仓全量门禁、产物核验与真实 Chrome E2E 验收）**：
  1. 跑通服务端 `dotnet build` / `dotnet test` 与客户端 `npx eslint`（变动文件 `0` error / `0` warning）、`npm run check`、`npm run testEgretCircleRef`、定向测试、全量 `npm test`、`npm run build`。
  2. 校验 `dist/` 依赖图、hidden sourcemap 与零 `AllSkins` 泄露。
  3. 在本地运行 `Twgs.MainServer` + `vite dev` / `vite preview` 下用 `chrome-devtools-local` MCP 执行 §7 全部 4 个 E2E 场景。
  4. 回写本文档 §8 验收记录并复核三仓 `git status --short`。

---

## 6. 精确测试与 AST 守卫矩阵及关键陷阱清单

### 6.1 双仓测试与守卫矩阵

| 仓库 | 性质 | 测试文件 | 核心断言 |
| :--- | :-: | :--- | :--- |
| Server | **新建** | `Twgs.MainServer.Tests/FuzzyNicknameSearchAndInteractiveLimiterTests.cs` | ① `escapeLikeLiteral` / `buildPrefixLikePattern` 正确转义 `\`、`%`、`_`；② 前缀满 50 条时不触发 substring 查询；③ 前缀不足 50 条时按序补齐并去重且截断至 50；④ `Except`/`Within` 空集合安全；⑤ 全部 20 个放宽限流精确断言 + 抽样高危限流（注册/登录/发码/创房/聊天/交图/结算）维持原值 |
| Server | 扩展 | `CatalogSyncAndReadonlyLimiterTests.cs` | 更新 L273 `NrlUserGetUsersByNickname` 为 `(5, 2)` |
| Server | 扩展 | `HttpBootstrapAndConfigTests.cs` | `/api/bootstrap` 默认返回 `disabledReactSlices: []`；配置含空白/重复/乱序项时正确 trim/去重/排序；`HEAD` 与 `GET` 兼容且 `schemaVersion === 1` |
| Client | **新建** | `tests/user-settings-controller.test.mjs` | ① 250ms 窗内多次开关合并为 1 次 `reqUserSetSettings` 且 `getEffectiveSettings()` 即时体现叠加态、权威态不被污染；② 同键连续 toggle 正确基于叠加态翻转；③ 在途期间新增变更触发串行 follow-up flush；④ 服务端失败时清空 `_inFlightPatch`、记录 `lastErrorCode` 并自动回弹未被覆盖字段；⑤ 不透明度 `preview`/`reset`/`revert`/`commit` 每次构造新 `UserOpacitySettings`（零原地修改）、无改动跳过 RPC、游客/失败自动回滚基线；⑥ `handleNetworkDisconnected` / `handleUserLogout` / `resetForTest` 丢弃在途旧回包；⑦ **AST 守卫**：3 个 Legacy 设置面板零直接 `opacitySettings.set*()`、零直调 `Users_Proxy.reqUserSetSettings` |
| Client | **新建** | `tests/non-user-validation.test.mjs` | `Wars_Utils`（`20/4/50/15`、首尾空格、数字密码）与 `Chat_Utils`（`trim`、`\r\n`/`\n`→空格、空串、`200`/`201` 边界）与服务端规则逐项对齐 |
| Client | 扩展 | `tests/ws-rpc-manager.test.mjs` | `classifyRpcFailure` 全 7 类映射矩阵（含限流 `0000..0009`、未登录/Token 失效、游客权限、瞬态断线/超时、aborted 静默忽略、protocolError、其他 serverError）；`VITE_DEV_SERVER_URL` 仅在 `DEV && isDevelopClient()` 且为 `ws(s)://` 时生效 |
| Client | 扩展 | `tests/panel-override-registry.test.mjs` | 可选 `{ sliceId }` 注册、`setDisabledSlices` 屏蔽 `sliceId` / `panelId` / `"*"` 通配、透明屏蔽不丢 `_overrideMap`、禁用/恢复分别发射 `unregistered`/`registered` 事件、快照 `disabledSlices` 与 `resetForTest` 复位 |
| Client | 扩展 | `tests/http-bootstrap-and-config.test.mjs` | `disabledReactSlices` 缺失默认 `[]`、非法类型拒收、去空/去重/排序/冻结 |
| Client | 扩展 | `tests/network-lang-store.test.mjs` | `disabledReactSlices` 初始值与等值数组不递增 `revision` |
| Client | 扩展 | `tests/app-core-bootstrap.test.mjs` | 启动与 WS 重连 `/api/bootstrap` 同步 `disabledReactSlices` 至 `NetworkStore` & `PanelOverrideRegistry`；断线/登出/`resetForTest` 正确联动 `UserSettingsController` 与清空屏蔽列表 |
| Client | 扩展/回归 | `tests/constant-map-inlining.test.mjs`<br>`tests/internal-modules.test.mjs` | 确认 `classifyRpcFailure` 所有错误码均为静态 3 段式访问；确认 `src/internal.ts` 末尾新增 3 个 Core 导出无循环顶层求值/无 TDZ |

### 6.2 关键陷阱清单

1. **Node VM 测试下 `import.meta.env` 为 `undefined`**：读取 `VITE_DEV_SERVER_URL` 必须做安全可选判断并配合 `setDevServerUrlOverrideForTest`，避免在 `node --experimental-vm-modules --test` 下抛 `TypeError`。
2. **`inlineConstantMaps` 静态 3 段式约束**：`classifyRpcFailure()` 内严禁把 `Utils_ServerErrorCode.ServerErrorCode` 赋给局部变量或使用动态下标。
3. **`DomainReadModelRegistry` 计数红线**：`AppSessions_UserSettingsController` **严禁**注册进 `DomainReadModelRegistry`（保持精确总数 **`84` 项**）；断线/登出/复位统一由 `AppCore` 显式调用。
4. **不透明度严禁原地改 Proto**：`previewOpacity` / `revertOpacityPreview` 每次必须构造全新 `UserOpacitySettings.fromJson(...)` 传入 `Users_Model.setSelfSettingsOpacitySettings(...)`。
5. **`src/internal.ts` 导出顺序红线**：L1–L792 严格不动，3 项新导出仅追加在 L793–L795；`AppCore`（L376）与 `Users_Model`（L574）仅在函数体内运行时调用。
6. **SQL 空集合与通配符转义**：`StoreForUser.getUserIdsByFuzzyNicknameExcept/Within` 必须先判空集合；`LIKE` 前缀匹配必须先转义 `\`、`%`、`_` 并声明 `ESCAPE '\\'`。
7. **本地未暂存 `src/networks/Manager.ts` 交接**：当前工作区存在手改 `return "ws://localhost:4000";` 的未暂存差异；Phase 2 落地 `VITE_DEV_SERVER_URL` 后将改为环境变量驱动，本地开发配置写入 `.env.local`（已被 `.gitignore` `*.local` 规则忽略）。

---

## 7. 真实 Chrome（`chrome-devtools-local` MCP）E2E 验收场景

1. **设置合并与不透明度不可变预览**：在 `UserGraphicSettingsPanel` / `UserMiscSettingsPanel` 于 200ms 内连续切换 4+ 个开关 → 确认合并为 1 条 `MsgUserSetSettings` WebSocket 帧、零 `RequestTooFrequent` 报错且刷新后持久化一致；打开 `UserSetOpacityPanel` 拖动滑块 → 取消后棋盘不透明度立即还原；确认后持久化生效（游客账号触发 `UserGuestPrivilege_0000` 提示并自动还原）。
2. **`/api/bootstrap` `disabledReactSlices` 链路**：确认默认返回 `200 OK` 且含 `disabledReactSlices: []`；临时以非空 `DisabledReactSlices` 启动验证客户端 `NetworkStore` 与 `PanelOverrideRegistry` 状态同步正确且控制台零错误。
3. **非用户域表单校验归一化**：在 `ChatPanel` 发送带首尾空格与换行的消息 → 确认经归一化发送且超长正确弹 `B0375`；在 `CommonWarBasicSettingsPage` 修改带首尾空格的房间名/备注 → 确认提交前已 `trim()`。
4. **昵称前缀优先搜索与放宽限流**：在玩家搜索入口连续快速发起多次模糊昵称搜索 → 确认前缀匹配优先返回、零 SQL 错误、零限流误伤。

---

## 8. Phase 4 验收结果记录（2026-12-31）

- [x] Phase 1：服务端 `NetRequestLimiter`（20 项）+ `StoreForUser` 前缀索引优先 + `ServerConfiguration` / `HttpBootstrapAndConfigService` `disabledReactSlices` + 服务端测试全绿（Server `50328c55`）
- [x] Phase 2：客户端 Core（`Chat_Utils`、`Wars_Utils`、`AppSessions_UserSettingsController`、`src/internal.ts` L793–L795、`Networks_Manager` `classifyRpcFailure` + `VITE_DEV_SERVER_URL`、`GameConfigs_Provider`、`NetworkStore`、`PanelOverrideRegistry`、`AppCore`）（Client `a88baa81`）
- [x] Phase 3：客户端 Legacy 切接（3 设置面板 + `reqTickSelfSettingsUnitOpacity` + `CommonWarBasicSettingsPage` + `ChatPanel`）+ 新建 2 份 / 扩展 7 份测试与 AST 守卫全绿（Client `0d6dcff2`）
- [x] Phase 4 门禁：`dotnet build`、`dotnet test`、`npx eslint`（变动文件 25/27 clean，仅 3 个存量未改行历史错误）、`npm run check`、`npm run testEgretCircleRef`、定向 11 文件测试矩阵、全量 `npm test`、`npm run build`、`dist/` 核验全绿
- [x] 真实 Chrome（`chrome-devtools-local` MCP）§7 四场景 E2E 验收通过，零应用/服务端控制台错误
- [x] 三仓 `git status --short` 与红线核验通过（零 `TinyWarsExternals` / 零 `CommonProto.proto` / 零 DB DDL / 零 `GamePanels_Manager` / 零 `internalBoard.ts` & `internalLegacy.ts` 改动）

### 实测明细

- **双仓提交基线（零 `TinyWarsExternals` / 零 `CommonProto.proto` / 零 DB DDL / 零根 `README.md` 改动）**：
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`（Phase 1，相对 `73a09d14` 仅 8 文件变动，工作区干净）。
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`52ead7e8`（设计文档落盘）、`a88baa81`（Phase 2）、`0d6dcff2`（Phase 3）及本次 Phase 4 验收回写。
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（工作区干净，零改动）。
- **服务端自动化门禁（`TinyWarsGameServerCs`）**：
  - 注：本机预存 `Twgs.MainServer.exe`（PID `34724`，端口 `4000`，旧二进制不含 `disabledReactSlices`）锁定 `Twgs.MainServer/bin/Debug/net10.0/Twgs.*.dll`，且沙箱内多节点 MSBuild IPC 失败；在不触碰预存进程前提下使用 `-c Release -m:1` 构建与测试：
  - `dotnet build TinyWarsGameServerCs.sln -c Release --no-restore -m:1 --verbosity quiet`：exit `0`（`0` 警告，`0` 错误，`41.77s`）。
  - `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj -c Release --no-restore --no-build -m:1 --verbosity normal`：exit `0`，**219 / 219** 通过（`15.05s`，`0` 警告，`0` 错误），含全部 32 项 Phase 1 测试：`HttpBootstrapAndConfigTests`（11）、`CatalogSyncAndReadonlyLimiterTests`（6）、`FuzzyNicknameSearchAndInteractiveLimiterTests`（15）。
- **客户端自动化门禁（`TinyWarsClientInVite`）**：
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3237` modules，`4.59s`；零 Vite 8 / Rolldown sourcemap 警告）。
  - `npx eslint`（27 个 Phase 0D-6d 变动文件）：25 / 27 文件 `0` error / `0` warning；仅 3 个存量未改行历史错误（`src/global.d.ts:19,21` `@typescript-eslint/no-explicit-any` 与 `tests/panel-override-registry.test.mjs:296` `unregM` 未使用变量），`0` 警告；未改动存量历史行或放宽 `eslint.config.ts`。
  - `npx eslint . --format json`：`totalFiles: 2940`、`distFiles: 0`（确认 `dist/**` 已忽略）、`filesWithIssues: 1822`、`totalErrors: 35008`、`totalWarnings: 166`。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`13.80s`）。
  - 定向 11 文件测试矩阵（`user-settings-controller`、`non-user-validation`、`ws-rpc-manager`、`panel-override-registry`、`http-bootstrap-and-config`、`network-lang-store`、`app-core-bootstrap`、`constant-map-inlining`、`internal-modules`、`chat-panel-enter-send`、`reconnect-sync`）：exit `0`，**105 / 105** 通过（`0` 失败，`0` 跳过，`27.26s`）。
  - 全量 `npm test`：exit `0`，**1086 / 1086** 通过（`0` 失败，`0` 取消，`0` 跳过，`208.76s`）。
- **`dist/` 产物与 Hidden SourceMap 核验**：
  - `dist/index.html`：`htmlHasMap: false`，`htmlPreloadCount: 2`，`htmlForbiddenPreloads: []`（零 `board-` / `legacy-` / `AllSkins-` 预载）。
  - `dist/assets/*.js`（5 份，均 `hasSourceMappingUrl: false`、`hasLocalhost4000: false`）：`rolldown-runtime-XKyaHtl9.js`（`726 B`）、`index-BgotNNFx.js`（`5,095 B`）、`board-AdarG_uG.js`（`512,677 B`）、`legacy-Clf0nVFX.js`（`2,713,168 B`，唯一引用 `AllSkins-`）、`core-CCPUdb1-.js`（`5,021,726 B`）。
  - 注：`core-CCPUdb1-.js` 中因 `_devServerUrlOverrideForTest` 保留函数体，Vite 已将 `import.meta.env` 静态内联为 `{BASE_URL:"/",DEV:!1,MODE:"production",PROD:!0,SSR:!1}`，仅保留惰性属性读取 `e?.VITE_DEV_SERVER_URL`（生产态 `DEV === false` 且恒返回 `undefined`，零真实开发 URL 泄露）。
  - `dist/assets/*.js.map`（4 份，均通过 JSON 解析且 `version === 3`、`hasMappings === true`）：`index-BgotNNFx.js.map`（`10,202 B`，`2` sources）、`board-AdarG_uG.js.map`（`2,110,844 B`，`52` sources）、`legacy-Clf0nVFX.js.map`（`10,513,752 B`，`417` sources）、`core-CCPUdb1-.js.map`（`23,073,227 B`，`2710` sources）。
- **真实 Chrome（`chrome-devtools-local` MCP）§7 四场景 E2E 验收（Release 服务端 `50328c55` 独立端口 `4010`/`4011` + `vite dev` `5180`/`5181`）**：
  - **场景 2a（默认 `/api/bootstrap` 与 `VITE_DEV_SERVER_URL`）**：`isolatedContext: "phase0d6d-e2e"`，`GET http://127.0.0.1:4010/api/bootstrap` 返回 `200`（`schemaVersion: 1`，`disabledReactSlices: []`），`GET /api/config/A0000000.bin?h=7f152b6cda25` 返回 `200`；`Networks_Manager.getServerUrl()` 为 `"ws://127.0.0.1:4010"`，`NetworkStore` 与 `PanelOverrideRegistry` 的 `disabledReactSlices` 均为 `[]`；点击 Guest 以 silent-login 账号 `Player_1000044`（`ID: 1000044`）进入大厅（未记录任何 token）。
  - **场景 1（设置合并与不透明度不可变预览）**：
    - 标量合并：`UserGraphicSettingsPanel` 与 `UserMiscSettingsPanel` 6 个真实开关回调在 `0.3ms` 内连点 → `framesImmediate === 0`、`pendingPatchImmediate` 含全部 6 键、`authUnchangedImmediately === true`、`effImmediateMatchesPending === true`；等待防抖后仅发出 **1** 条 `MsgUserSetSettings` WS 帧（含全部 6 字段），`pendingPatchAfter: {}`、`lastErrorCodeAfter: null`，`AuthUserStore` 同步更新；再次翻转并整页 `reload` 后全部 6 项服务端持久化一致。
    - 不透明度不可变预览：预览 `50/75/100/100` 构造全新 Proto 实例（`isFreshProtoOnPreview === true`，基线未被原地篡改）；取消后立即还原至 `100/100/100/100` 且发出 `0` 条 `MsgUserSetSettings`；确认提交 `40/60/100/100`（`1` 条 WS 帧，由于 silent-login 账号 `1000044` 不在保留 `GUEST_xxxxxx` ID 区间内，服务端合法落库并通过截图确认面板显示 `40% / 60% / 100% / 100%`）；非空基线 `40/60/100/100` 点 `Default` 再取消后原基线零原地篡改且成功还原，`Default` + `Confirm` 恢复 `100/100/100/100`；另实测 `classifyRpcFailure` 对 `UserGuestPrivilege_0000`（`6920`）分类为 `guestPrivilege` 并返回本地化文案 `"Unavailable to guests. Please register. :)"`。
  - **场景 3（非用户域表单校验归一化）**：
    - `ChatPanel`：`"   \n  "` 静默拦截（`0` 帧）；`"a".repeat(201)` 拦截（`0` 帧）并截图确认弹出 `"Too many characters"`（`B0375`）Toast；`"  hello\nworld  "` 发出 `1` 条 `MsgChatAddMessage` WS 帧且 `content === "hello world"`。（注：测试脚本早期误传 `{}` 打开 `ChatPanel` 曾触发 1 条脚本传参所致 `msgid=120` 报错；其余全程零应用/服务端控制台错误。）
    - `CommonWarBasicSettingsPage`：通过 `McrCreateSettingsPanel` 实时 `SettingsRenderer` 回调验证 `"  Test War  "` / `"  Test Comment  "` 均已 `trim()` 为 `"Test War"` / `"Test Comment"`，纯空格 `"   "` 在刷新后回调正常清空为 `null`。
  - **场景 4（昵称前缀优先搜索与放宽限流）**：5 次连续搜索（`15ms`）全部 `ok`（`rateLimitedCount: 0`）；6 连发精确返回 `["ok","ok","ok","ok","ok",3]`（`3` = `Common_RequestTooFrequent_0001`，实证服务端 `(5, 2)` 突发上限）；查询 `"g"` 返回 50 条 `GUEST_010000..GUEST_010049` 前缀命中；查询 `"_"` 返回 50 条含字面 `_` 昵称（`dummy_00`，无通配误匹配）；查询 `"%"` 返回 `[]`；冷却后查询 `"\\"` 返回 `ok`、`[]`（零 SQL 语法/转义错误）。
  - **场景 2b（非空 `DisabledReactSlices` 远程降级总闸）**：`isolatedContext: "phase0d6d-killswitch"`，服务端命令行注入 `["settings"," login ","settings"]`，`GET http://127.0.0.1:4011/api/bootstrap` 返回 `200`（`schemaVersion: 1`，归一化为 `["login","settings"]`）；`GET /api/config/A0000000.bin?h=7f152b6cda25` 返回 `200`；客户端 `NetworkStore` 与 `PanelOverrideRegistry` 均同步为 `["login","settings"]`（`isSliceDisabled("settings") === true`、`isSliceDisabled("lobby") === false`）；临时注册 `{ sliceId: "settings" }` override 时被透明屏蔽（`hasOverride: false`），`setDisabledSlices([])` 热恢复（发出 `registered` 事件、`hasOverride: true`），重禁后再次发出 `unregistered` 事件（`hasOverride: false`）；全程 **`0`** 个控制台错误、**`0`** 个失败 HTTP 请求。
- **红线不变量与清理确认**：
  - `npm test` 确认：`AppSessions_DomainReadModelRegistry` = **`84`**，`KnownPanelOpenDataMap` = **`134`**，客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**，`CommonBlockPanel` AST 白名单 = **`8` 文件**，`LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`。
  - 禁用改动清单（`src/gamePanels/Manager.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`README.md`、`src/proto/schema`、`src/lang/TextType.ts`、`src/assets/resource/AllSkins.json`、`src/assets/resource/default.res.json`）diff 完全为空；`src/internal.ts` 仅在末尾追加 L793–L795（`Chat_Utils`、`Wars_Utils`、`AppSessions_UserSettingsController`）。
  - 已关闭临时 Chrome 标签页 `85` 与 `86`（保留预存标签页 `4`），已停止本次启动的 4 个后台进程（`4010`/`4011` Release `Twgs.MainServer` 与 `5180`/`5181` `vite dev`），未触碰预存宿主服务（`4000`、`5173`、`5174`）；未在三仓遗留任何临时文件。
