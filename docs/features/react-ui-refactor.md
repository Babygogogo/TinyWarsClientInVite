# TinyWarsClientInVite — React + TypeScript + Tailwind CSS UI 重构路线图与交接文档

> 本文档用于跨会话推进重构、同步已确认的视觉/架构决策，并最大限度减少新会话上下文探索成本。  
> **规则**：每完成一个子阶段，及时勾选对应 `[x]` 并更新「当前进度」与「新开文件索引」。

---

## 1. 已确认视觉与产品决策（锁定规范）

1. **多主题保留**：保留 3 套主题（`tactical-dark` 暗钢战术风 / `warroom-light` 战情图轻明风 / `command-glass` 透明指挥终端），默认 `tactical-dark`，通过 `LocalData_Storage.getUiTheme()` / `setUiTheme()` 持久化，并在后续「设置面板」中开放给玩家切换。
2. **布局密度（移动端优先紧凑战术卡片规范）**：
   - **硬约束**：手机横屏（如 640×360 / 667×375 / 844×390）与手机竖屏（如 360×640 / 375×667 / 390×844）均需尽量**一屏完整显示、零/极少滚动**；桌面端保持干练紧凑比例（参考旧版 `.exml` 尺寸，避免过大留白导致臃肿）。
   - **技术路线**：采用**纯响应式紧凑布局**（不按 960×540 暴力等比缩放导致手机竖屏字号过小），保持 `tabular-nums` 数据对齐与清晰可读字号。
3. **几何与边框语言**：**硬朗 45° 直切角 + 连续金属细线**（双层 `clip-path` 渐变边框 `.tw-chamfer-panel` / `.tw-chamfer-control` + 顶部高光细线 `.tw-metallic-top-line`）。
4. **演进策略**：底层 WebGL Canvas 战棋棋盘（`BwWarPanel` / `ActionPlannerPanel`）保留不重写；UI 层通过 `GamePanels_ReactBridge` 按面板渐进接管，从高层级向低层级推进。

---

## 2. 架构红线与开发约定（新会话必读）

### 2.1 混合渲染与指针穿透
- 挂载点：`index.html` 中的 `#react-ui-root`（Live 模式下为 `display: contents` 无独立层叠上下文；原型模式 `/?prototype=1` 动态设为全屏 `z-index: 2000`）。`.egret-player` 位于 `z-index: 1000`。
- 原则：所有容器/叠加层保持 `pointer-events: none`，**仅具体可交互面板/卡片/按钮开启 `pointer-events: auto`**，确保不阻挡底层 Egret Canvas 拖拽与点选。
- 动态混合层级映射：`GamePanels_ReactBridge` 同时追踪在场 Egret 面板（`notifyEgretPanelOpened/Closed`）与 React 面板的 `(DisplayLayerId, order)`；`mountLiveOverlay.tsx` 中若某 React 面板位于当前最高 Egret 面板之下（`isReactPanelBelowTopEgret`），则渲染在 `z-index: 100~999`（让透明背景后的未迁移 Egret 弹窗浮到最前），否则渲染在 `z-index >= 2000`（`FloatText` 固定 `12000`，开发开关条 `15000`）。
- **防遮挡注意**：因新旧面板会同时在场（例如 React 大厅背景与尚未迁移的 Egret 房间创建/选图列表共存），所有全屏背景/空容器均不得在有上层 Egret 面板时抢占 `z-index > 1000`。

### 2.2 模块边界与 Node VM 测试红线
- **禁止在 `src/internal.ts` 及任何 `.ts` 核心模块中导入 `.tsx` 或 `.css`**。
- **禁止在 `src/reactUi/` 下创建 `.ts` 文件**：`tests/internal-modules.test.mjs` 会强制检查 `src/` 下所有 `.ts` 文件必须导出在 `internal.ts` 中。因此所有 React 组件、Hook、样式工具必须使用 **`.tsx` / `.css`** 扩展名（或放在非 `src/` 目录），仅纯 TS 桥接逻辑放 `src/gamePanels/ReactBridge.ts`。
- 遵循 `tsconfig.json` 的 `"verbatimModuleSyntax": true`（纯类型一律 `import type`）与 `"strict": true`。
- 纯 TS 文件（如 `ReactBridge.ts`）需满足 `eslint.config.ts`（4 空格缩进、`object-shorthand: "never"`、`key-spacing` 冒号对齐、尾逗号）。

### 2.3 Live 面板编写规范
- 面板开关统一走 `GamePanels_Manager.openPanel / closePanel`，**不要在业务层绕过 Manager**。
- 每个 React Live 面板需接入：
  1. `useGameLanguage()`（监听 `"LanguageChanged"` 自动刷新 `Lang_Utils.getText(...)`）；
  2. `useModalKeyboard(...)`（在弹窗开启时高优先级消费 `Escape` / 快捷键，并设置 `data.isHandled = true` 避免穿透到底层）；
  3. `Sounds_SoundPlayer.playShortSfx(...)`（保持确认/取消/中性音效一致）；
  4. `TwModalFrame` / `TwPanel` / `TwButton` / `TwInput` / `TwBadge`（统一视觉规范，避免手写圆角边框）；
  5. 现有游戏图集使用 `<SpriteImage />`（支持按需扩充 `src/reactUi/components/SpriteImage.tsx`）。

#### 紧凑弹窗与移动端适配规范（以 `ReactUserPanel` 为标杆）
- **紧凑壳层**：常规弹窗优先启用 `TwModalFrame` 的 `compact={true}`（窄标题栏、基于 `dvh` 的高度上限 `max-h-[calc(100dvh-16px)] sm:max-h-[90dvh]`、紧凑正文内边距）并配合 `TwButton size="xs"`。
- **标题栏承载快捷操作**：除非存在明确的多步表单确认/取消语义，否则**去掉冗余底部 Footer**（关闭走右上角 `×` / 遮罩 / `Esc`），将切换/搜索/社交/管理等快捷操作以紧凑图标按钮（`h-6 w-6`，配 `title`/`aria-label`）收入 `headerRight`。
- **分组切角卡片与行内紧凑交互**：多条紧凑信息/统计行（行高约 `28px`）按业务分组收入带切角的 `tw-elevated-surface overflow-hidden` 卡片内，组标题与各行之间用 `border-b last:border-b-0`（`--tw-border-subtle`）细线分隔，**避免手写独立的直角边框单行盒**破坏切角统一感；可跳转项优先设计为**整行可点击（`hover:bg-[var(--tw-bg-subtle)]` 适配三套主题）+ 行尾紧凑切角图标徽标**，兼顾节省垂直高度与手机端触控热区。
- **横竖屏响应式网格**：参考 `min-[520px]:grid-cols-2` 断点——横屏与桌面采用双栏平衡高度，竖屏自动转为单栏，并优先排列高价值核心内容（如：身份条 → 核心战绩/主内容 → 次要属性）。
- **推广节奏**：后续新迁移面板默认遵循本规范；既有偏大的 Phase 1~3 面板后续按本规范分批收紧。

### 2.4 每次改动后的标准验证命令
```powershell
npx eslint src/gamePanels/ReactBridge.ts   # 如改了纯 TS 桥接层
npm run check                              # tsc --noEmit
node --experimental-vm-modules --test tests/react-bridge-phase1.test.mjs tests/react-bridge-phase2.test.mjs tests/react-bridge-phase3.test.mjs tests/internal-modules.test.mjs tests/egret-modules.test.mjs tests/notifications-dispatcher.test.mjs tests/ui-text-input-mobile.test.mjs
npm run build                              # tsc && vite build
```

---

## 3. 当前已完成进度（Phase 0 ~ Phase 3）

### Phase 0：工程底座、桥接器与视觉原型 ✅ 已完成
- [x] Vite 8 + React 19 + Tailwind CSS v4 配置（`vite.config.ts`, `tsconfig.json`, `package.json`）
- [x] 纯 TS 增量面板桥接器：`src/gamePanels/ReactBridge.ts` + `src/gamePanels/Manager.ts` + `src/internal.ts`
- [x] DOM 输入框屏蔽游戏热键：`src/keyboard/KbManager.ts`
- [x] 主题持久化与通知事件：`src/localData/Storage.ts` (`getUiTheme`/`setUiTheme`), `src/notifications/Mapping.ts` (`UiThemeChanged`)
- [x] 切角金属细线设计系统与原子组件：`src/reactUi/styles/tailwind.css`, `src/reactUi/theme/ThemeContext.tsx`, `src/reactUi/components/primitives.tsx` (`TwPanel`, `TwButton`, `TwInput`, `TwBadge`, `TwModalFrame`, `TwConfirmModal`, `TwToastStack`)
- [x] 图集切片组件：`src/reactUi/components/SpriteImage.tsx`（已验证 `userAvatar`, `coHead`, `coBust0001/0002/0004`）
- [x] 4 场景独立视觉原型（`/?prototype=1`）：`src/reactUi/prototype/`（Login / Lobby / BattleHUD / Spec）

### Phase 1：全局基础设施与顶层弹窗（8 个核心组件） ✅ 已完成
- [x] `FloatText` 桥接（`src/FloatText.ts` -> `src/reactUi/panels/ReactFloatTextHost.tsx`）
- [x] `CommonConfirmPanel`（`src/reactUi/panels/ReactCommonConfirmPanel.tsx`）
- [x] `CommonAlertPanel`（`src/reactUi/panels/ReactCommonAlertPanel.tsx`）
- [x] `CommonBlockPanel`（`src/reactUi/panels/ReactCommonBlockPanel.tsx`）
- [x] `CommonHelpPanel`（`src/reactUi/panels/ReactCommonHelpPanel.tsx`）
- [x] `CommonErrorPanel`（`src/reactUi/panels/ReactCommonErrorPanel.tsx`）
- [x] `CommonDeletePlayerPanel`（`src/reactUi/panels/ReactCommonDeletePlayerPanel.tsx`）
- [x] `BroadcastPanel`（`src/reactUi/panels/ReactBroadcastPanel.tsx`）
- [x] 通用 Hooks & 入口：`useNotify.tsx`, `useGameLanguage.tsx`, `useModalKeyboard.tsx`, `mountLiveOverlay.tsx`（含 `DEVELOP` 模式右上/右下对比切换器）
- [x] 单元测试：`tests/react-bridge-phase1.test.mjs`

### Phase 2：核心门面、个人中心与系统设置（38 个面板） ✅ 已完成
- [x] 混合渲染动态层叠：`index.html` (`display: contents` + `.egret-player z-index: 1000`)、`ReactBridge` (`notifyEgretPanelOpened/Closed`, `isReactPanelBelowTopEgret`)、`GamePanels_Manager`、`mountLiveOverlay.tsx`
- [x] 设计系统与图集扩展：`SpriteImage.tsx`（新增 `medal`, `tutorial` 图集）、`primitives.tsx`（新增 `TwSwitch`, `TwSlider`, `TwTabs`, `TwEmptyState`）
- [x] Phase 2A（7）：`src/reactUi/panels/login/`（`UserLoginBackgroundPanel`, `UserLoginPanel`, `UserRegisterPanel`, `UserSetPasswordWithEmailPanel`, `UserCompleteAccountPanel`, `CommonTutorialPanel`, `CommonChangeVersionPanel`）
- [x] Phase 2B（7）：`src/reactUi/panels/lobby/`（`LobbyBackgroundPanel`, `LobbyTopPanel`, `LobbyTopRightPanel`, `LobbyBottomPanel`, `LobbyPanel`, `LobbyStartPanel`, `ChangeLogPanel`）
- [x] Phase 2C 设置与音频（9）：`src/reactUi/panels/settings/`（`UserSettingsPanel`, `UserGraphicSettingsPanel`, `UserMiscSettingsPanel`, `UserSetOpacityPanel`, `UserSetStageScalePanel`, `SoundsSettingsPanel`, `SoundsChooseSingleBgmPanel`, `UserSceneBgmSettingsPanel`, `UserSetCoBgmSettingsPanel`，正式开放 UI 主题切换）
- [x] Phase 2C 个人资料与账号安全（10）：`src/reactUi/panels/user/`（`UserPanel`, `UserProfileSettingsPanel`, `UserSetAvatarPanel`, `UserMedalPanel`, `UserMpwStatisticsPanel`, `UserWarHistoryPanel`, `UserSetRelationPanel`, `UserSetDiscordInfoPanel`, `UserSetEmailPanel`, `UserSetPasswordPanel`）
- [x] Phase 2C 社交与状态（5）：`src/reactUi/panels/social/`（`UserOnlineUsersPanel`, `MailPanel`, `ChatPanel`, `ChatCommandPanel`, `CommonServerStatusPanel`）

### Phase 3：通用选择器、输入弹窗与共用列表基础组件（62 个面板） ✅ 已完成
- [x] Phase 3A 高复用基础组件：`src/reactUi/components/TwModalPage.tsx`, `MiniMapCanvas.tsx`, `GenericModals.tsx`, `GameSprites.tsx`, `ReactCoInfoCard.tsx`, `CoGroupedGrid.tsx`
- [x] Group 1 通用输入类（8）：`src/reactUi/panels/common/inputs/`（`ReactCommonInputPanel`, `ReactCommonInputIntegerPanel`, `ReactCommonInputNullableIntegerPanel`, `ReactCommonInputDurationPanel`, `ReactCommonInputLanguageTextPanel`, `ReactCommonInputShortLangTextPanel`, `ReactCommonInputExpressionPanel`, `ReactCommonDoubleSliderPanel`）
- [x] Group 2 数字/枚举选择类（10）：`src/reactUi/panels/common/selectors/`（`ReactCommonChooseSingleNumberPanel`, `ReactCommonChooseMultiIntegerPanel`, `ReactCommonChooseMultiNumberPanel`, `ReactCommonChooseGridIndexPanel`, `ReactCommonChooseSingleGridMarkPanel`, `ReactCommonChooseSfxPanel`, `ReactCommonExpressionTypeIdPanel`, `ReactCommonChooseMapSorterPanel`, `ReactCommonChooseSingleMapEditorSlotPanel`, `ReactCommonChooseSingleSpmSaveSlotPanel`）
- [x] Group 3 CO / 皮肤 / 单位 / 地形与筛选（26）：`src/reactUi/panels/common/entities/`
- [x] Group 4 展示与工具类（18）：`src/reactUi/panels/common/display/`
- [x] 注册表接入与测试：`src/reactUi/panels/common/phase3Registry.tsx`, `src/reactUi/mountLiveOverlay.tsx`, `tests/react-bridge-phase3.test.mjs`
- [x] 单元测试：`tests/react-bridge-phase2.test.mjs`

---

## 4. 后续分阶段推进计划（Phase 3 ~ Phase 6）

> 统计口径：基于 `src/gamePanels/Dict.ts` 共 **362 个注册面板**（另有 `FloatText`）。建议每个子阶段（3A、3B……）单开一个新会话完成，保持上下文轻量。

### Phase 2：核心门面、个人中心与系统设置（38 个面板） ✅ 已完成
> 目标：把玩家进入游戏最先看到的完整链路全部替换为 React，并在设置中正式开放「UI 主题切换」。

#### Phase 2A — 登录与账号引导流（7 个面板）
- [x] `UserLoginBackgroundPanel`、`UserLoginPanel`
- [x] `UserRegisterPanel`、`UserSetPasswordWithEmailPanel`、`UserCompleteAccountPanel`
- [x] `CommonTutorialPanel`（已将 `tutorial.json` / `tutorial.webp` 接入 `SpriteImage`）
- [x] `CommonChangeVersionPanel`（版本切换弹窗，登录页与大厅共用）

#### Phase 2B — 主大厅壳层与开始菜单（7 个面板）
- [x] `LobbyBackgroundPanel`、`LobbyTopPanel`、`LobbyTopRightPanel`、`LobbyBottomPanel`、`LobbyPanel`
- [x] `LobbyStartPanel`（三栏级联菜单）
- [x] `ChangeLogs_ChangeLogPanel`（`ChangeLogPanel`，大厅公告入口常用）

#### Phase 2C — 系统设置、个人资料与社交（24 个面板）
- [x] 设置中心（**已加入「UI 主题切换」正式入口**）：
  - `UserSettingsPanel`、`UserGraphicSettingsPanel`、`UserMiscSettingsPanel`
  - `UserSetOpacityPanel`、`UserSetStageScalePanel`
  - `SoundsSettingsPanel`、`SoundsChooseSingleBgmPanel`、`UserSceneBgmSettingsPanel`、`UserSetCoBgmSettingsPanel`
- [x] 个人名片与账号安全：
  - `UserPanel`、`UserProfileSettingsPanel`、`UserSetAvatarPanel`、`UserMedalPanel`
  - `UserMpwStatisticsPanel`、`UserWarHistoryPanel`、`UserSetRelationPanel`
  - `UserSetDiscordInfoPanel`、`UserSetEmailPanel`、`UserSetPasswordPanel`
- [x] 社交与通知：
  - `UserOnlineUsersPanel`、`MailPanel`
  - `ChatPanel`、`ChatCommandPanel`
  - `CommonServerStatusPanel`

---

### Phase 3：通用选择器、输入弹窗与共用列表基础组件（约 62 个 `Common*` 面板） ✅ 已完成
> 目标：为后续「开房 / 选图 / 战中 / 编辑器」提供标准化 React 基础弹窗，避免后续重复造轮子。

#### Phase 3A — 先行抽取高复用 React 基础组件
- [x] `<TwModalPage />`：带标题栏、筛选栏、分页/虚拟滚动列表、底部栏的全屏/大弹窗骨架
- [x] `<MiniMapCanvas />`：轻量化 Canvas 缩略地图渲染器（供选图列表、`CommonShowMapPanel`、房间预览复用，替代 `UiZoomableMap` 在纯预览场景的 Egret 依赖）
- [x] `<GenericSelectModal />` 与 `<GenericInputModal />`：模板化单选/多选/数值/文本输入弹窗

#### Phase 3B — 迁移通用输入与展示弹窗（`Common*`）
- [x] 通用输入类（8）：`CommonInputPanel`、`CommonInputIntegerPanel`、`CommonInputNullableIntegerPanel`、`CommonInputDurationPanel`、`CommonInputLanguageTextPanel`、`CommonInputShortLangTextPanel`、`CommonInputExpressionPanel`、`CommonDoubleSliderPanel`
- [x] 通用数字/枚举选择（10）：`CommonChooseSingleNumberPanel`、`CommonChooseMultiIntegerPanel`、`CommonChooseMultiNumberPanel`、`CommonChooseGridIndexPanel`、`CommonChooseSingleGridMarkPanel`、`CommonChooseSfxPanel`、`CommonExpressionTypeIdPanel`、`CommonChooseMapSorterPanel`、`CommonChooseSingleMapEditorSlotPanel`、`CommonChooseSingleSpmSaveSlotPanel`
- [x] CO / 皮肤 / 单位 / 地形选择与展示（26）：`CommonCoListPanel`、`CommonCoInfoPanel`、`CommonCoStatisticsPanel`、`CommonCoStatisticsFilterPanel`、`CommonChooseSingleCoIdPanel`、`CommonChooseMultiCoIdPanel`、`CommonChooseSingleCoCategoryIdPanel`、`CommonChooseMultiCoCategoryIdPanel`、`CommonChooseCoAndColorPanel`、`CommonChooseSingleSkinIdPanel`、`CommonChooseOverridingSkinIdPanel`、`CommonChooseSingleUnitTypePanel`、`CommonChooseMultiUnitTypePanel`、`CommonChooseUnitAndPlayerIndexPanel`、`CommonChooseUnitAttrPanel`、`CommonChooseUnitTagPanel`、`CommonChooseSingleTileTypePanel`、`CommonChooseMultiTileTypePanel`、`CommonChooseTileTypePanel`、`CommonChooseTileBasePanel`、`CommonChooseTileDecorationPanel`、`CommonChooseTileObjectPanel`、`CommonChooseTileInfoPanel`、`CommonChooseSingleNormalMapIdPanel`、`CommonMapFilterPanel`、`CommonRoomFilterPanel`
- [x] 展示与工具类（18）：`CommonShowMapPanel`、`CommonShowMapTagIdPanel`、`CommonShowCoIdPanel`、`CommonShowCoCategoryIdPanel`、`CommonShowSelectedCoCategoryIdPanel`、`CommonShowGameModePanel`、`CommonShowLangTextPanel`、`CommonShowPlayerListPanel`、`CommonShowUnitTypePanel`、`CommonApiPanel`、`CommonGameChartPanel`、`CommonDamageChartPanel`、`CommonTileChartPanel`、`CommonDamageCalculatorPanel`、`CommonMapWarStatisticsPanel`、`CommonSearchSingleUserPanel`、`CommonSearchMultiUserPanel`、`CommonWarEventListPanel`

---

### Phase 4：对局外大厅业务流（单人 / 多人房间 / 锦标赛 / 录像，约 68 个面板）

#### Phase 4A — 单人模式、战役、Roguelike 与排行榜（约 26 个面板）
- [ ] 单人主入口与自定义/战室：
  - `SpmMainMenuPanel`、`SpmWarListPanel`、`SpmMyWarRoomRecordPanel`
  - `ScrCreateMapListPanel`、`ScrCreateSettingsPanel`
  - `SrrCreateMapListPanel`、`SrrCreateQuickSettingsPanel`、`SrrCreateSettingsPanel`
- [ ] 剧情战役（玩家游玩侧）：
  - `CampaignCreateCampaignsPanel`、`CampaignCreateMapsPanel`、`CampaignCreateQuickSettingsPanel`
- [ ] Roguelike 远征（玩家游玩侧）：
  - `RlwCampaignListPanel`、`RlwCampPanel`、`RlwAllTalentListPanel`、`RlwOwnedTalentListPanel`
  - `RlwTalentRewardPanel`、`RlwPostBattleConfirmPanel`、`RlwRunSummaryPanel`、`RlwLeaderboardPanel`
- [ ] 排行榜：`LbMrwListPanel`、`LbSpmOverallListPanel`

#### Phase 4B — 多人房间、排位、匹配、锦标赛、观战与录像列表（约 42 个面板）
- [ ] 我的房间与对局列表：`MpwJoinRoomListPanel`、`MpwMyRoomListPanel`、`MpwMyWarListPanel`
- [ ] 自定义与协作房间：`McrMainMenuPanel`、`McrCreateMapListPanel`、`McrCreateSettingsPanel`、`McrRoomInfoPanel`、`CcrMainMenuPanel`、`CcrCreateMapListPanel`、`CcrCreateSettingsPanel`、`CcrRoomInfoPanel`、`MfrMainMenuPanel`、`MfrCreateSettingsPanel`、`MfrRoomInfoPanel`
- [ ] 排位与匹配：`MrrMainMenuPanel`、`MrrBanMapPanel`、`MrrPreviewMapListPanel`、`MrrRoomInfoPanel`、`MrrSetMaxConcurrentCountPanel`、`MrrSetTimerPanel`、`MmrMainMenuPanel`、`MmrBanMapPanel`、`MmrPreviewMapListPanel`、`MmrRoomInfoPanel`、`MmrSetMaxConcurrentCountPanel`、`MmrSetTimerPanel`
- [ ] 全自动锦标赛：`AtGlobalSettingsPanel`、`AtRegisterPanel`、`AtSetInitialBracketsPanel`、`AtSetMapPoolPanel`、`AtTourneyInfoPanel`、`AtTourneySettingsPanel`、`AtrMainMenuPanel`、`AtrPreviewMapListPanel`、`AtrRoomInfoPanel`
- [ ] 观战与录像列表：`WwMakeRequestWarsPanel`、`WwHandleRequestWarsPanel`、`WwDeleteWatcherWarsPanel`、`WwOngoingWarsPanel`、`RwReplayListPanel`、`RwSearchReplayPanel`

---

### Phase 5：战中 HUD 与局内弹窗（保留底层 Canvas 棋盘，约 46 个面板）
> 重要约束：`BwBackgroundPanel`、`BwWarPanel`、`ActionPlannerPanel` 继续保留 Canvas/WebGL 棋盘与特效渲染，仅将其周围 HUD 与战中弹窗迁移到 React DOM，确保交互穿透顺畅。

#### Phase 5A — 核心战中常驻 HUD（单人 & 多人）
- [ ] 顶部与侧边栏：`SpwTopPanel`、`SpwSidePanel`、`MpwTopPanel`、`MpwSidePanel`、`RwTopPanel`、`HrwTopPanel`
- [ ] 底部简报：`BwTileBriefPanel`、`BwUnitBriefPanel`
- [ ] 局内行动与出兵：`BwUnitActionsPanel`、`BwProduceUnitPanel`、`BwBoardTransformPanel`、`BwMarkGridPanel`

#### Phase 5B — 战中菜单、信息详情与演出弹窗
- [ ] 战局菜单：`SpwWarMenuPanel`、`SpwWarAdvancedMenuPanel`、`SpwPlayerTalentPanel`、`MpwWarMenuPanel`、`MpwWarAdvancedMenuPanel`、`MpwSpectatePanel`、`RwWarMenuPanel`、`RwReplayProgressPanel`、`RwPauseTimePanel`、`HrwWarMenuPanel`
- [ ] 战中详情与列表：`BwWarInfoPanel`、`BwWarExtraInfoPanel`、`BwTileDetailPanel`、`BwTileBuffListPanel`、`BwTileStatisticsPanel`、`BwUnitDetailPanel`、`BwUnitBuffListPanel`、`BwUnitListPanel`、`BwUnitStatisticsPanel`、`BwTaskObjectivePanel`、`BwCustomCounterListPanel`
- [ ] 战中演出与对话：`BwBeginTurnPanel`、`BwCaptureProgressPanel`、`BwDamagePreviewPanel`、`BwTalentDrawPanel`、`BwBigDialoguePanel`、`BwSmallDialoguePanel`、`BwMapSimpleDialoguePanel`、`BwMapSimpleDialogueListPanel`

---

### Phase 6：创作工具、管理后台与旧 UI 退场（约 151 个面板）
> 这一阶段以复杂表单和长列表为主，迁移到 React 后开发效率和体验提升最大，可用配置驱动（Schema-driven Form）批量生成。

#### Phase 6A — 地图编辑器、地图审核、战役/RLW 管理与后台（约 64 个面板）
- [ ] 地图编辑器 HUD 与工具（36）：`Me*` 全量面板（除棋盘外，如 `MeTopPanel`、`MeWarMenuPanel`、`MeChooseTile*`、`MeChooseUnitPanel`、`MeMapInfoPanel`、`MeResizePanel`、`MeSymmetry*`、`MeWarRule*` 等）
- [ ] 地图管理（10）：`Mm*` 全量面板
- [ ] 战役与 RLW 编辑器管理（9）：`Cm*`（4）、`Rm*`（5）
- [ ] 后台与公告管理（5）：`GmSetUserFullPrivilegePanel`、`BroadcastAddMessagePanel`、`BroadcastMessageListPanel`、`BroadcastPanel`（已于 Phase 1 完成），另查漏任何剩余工具面板

#### Phase 6B — WarEvent 触发器编辑器（87 个面板）
- [ ] 事件主控与条件（29）：`We*`（20）、`Wec*`（9）
- [ ] 事件动作表单（58）：`Wea*`（58）——建议抽象 `<WarEventFormBuilder />` 通用表单组件批量迁移

#### Phase 6C — 清理退场
- [ ] 核对 `src/gamePanels/Dict.ts` 中 362 个面板 100% 接入 React
- [ ] 移除 `ReactBridge` 的 Egret 回退分支及 `DEVELOP` 切换开关
- [ ] 删除旧 `src/ui/`、`src/assets/resource/AllSkins.json` 相关加载逻辑与无用皮肤资源，精简首包体积

---

## 5. 新会话开场指令模板（节省额度用）

开启新会话时，直接复制以下模板发送即可，无需重复解释背景：

```text
请先阅读 docs/features/react-ui-refactor.md，按文档规范直接推进【Phase X】（例如：Phase 2A）。
完成后请更新 docs/features/react-ui-refactor.md 中对应的进度勾选，并执行文档第 2.4 节的标准验证命令。
```
