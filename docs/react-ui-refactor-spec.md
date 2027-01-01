# TinyWars 客户端 UI 重构规范（React + Tailwind）

> 本文档记录 TinyWars 客户端将约 361 个旧 Egret UI 面板重构为 **React + Tailwind CSS（无 URL 路由）**、**Egret 仅保留战场棋盘与全屏交互地图预览** 的全部已对齐需求、架构边界、设计系统规范与分阶段里程碑，作为 Slice 0–6 实施阶段的唯一基准文档。

---

## 0. 项目现状与既有基础设施

本仓库已完成大量 React 渐进迁移的底层解耦，重构基于以下既有能力推进，无需推倒重来：

- **三层桶隔离与拆包**：`src/internal.ts`（Core，792 模块）← `src/internalBoard.ts`（Board，71 模块）← `src/internalLegacy.ts`（Legacy，446 模块）；`vite.config.ts` 已拆分为 `core` / `board` / `legacy` 分块；`tests/internal-modules.test.mjs` 与 `eslint.config.ts` 已为 `src/react/**/*.{ts,tsx}` 预留静态边界与校验规则。
- **无头状态与无 URL 路由导航层**：`src/appSessions/` 下的 `AppCore`、`NavigationStore`、`NavigationTypes`（23 个 `MainRoute`）、`NavigationBackController`（单哨兵 `popstate` + `Escape` + `TW_HANDLE_BACK_BUTTON`）、`NavigationOverlayCoordinator`、`ActiveWarStore`、`WarHudStore`、`MeEditorStore`、`AuthUserStore`、`NetworkStore`、`LangStore`、`LocalSettingsStore`、`BlockStore`、`UnloadGuard`、`CrossTabSync` 等均已基于不可变快照 `ExternalStore` 实现。
- **混合共存与热回滚桥接**：`UiBridges_AppUiBridge`、`UiBridges_WarUiBridge`、`UiBridges_PanelOverrideRegistry`（支持 `registerOverride`、`registerReactRoute` 与服务端 `/api/bootstrap` 驱动的 `disabledReactSlices` 热回滚）、`UiBridges_CanvasSurfaceBridge`、`UiBridges_LegacyRuntime`（`installLazyBridgeFallback` / `installHybridSceneSync`）。
- **棋盘/地图预览宿主与独立视觉资产**：`Stages_BoardHost`、`Stages_MapPreviewHost`、`Stages_EgretHost`（渲染租约休眠 + WebGL 上下文丢失监控）、`Stages_DomHost`（挂载点 `#tw-ui-root` z:20、`#tw-modal-root` z:30）、`UiBridges_BoardCameraBridge`（`viewport` 像素安全区）、`VisualAssets_SpriteManifest`、`VisualAssets_ColorTokens`、`VisualAssets_MapThumbnailRenderer`。
- **语言与工程环境**：Node 22 + Vite 8（Rolldown）+ TypeScript 6 + ESLint 10；三语支持为 **中文（0）/ 英文（1）/ 西班牙语（2）**（`src/lang/Constants.ts`）。

---

## 1. 维度一：视觉风格与设计系统规范（D1）

### D1.1 整体视觉基调
- 采用 **现代战术指挥室风（Modern Tactical Command）**：暗钢蓝分层底色 + `1px` 精密边框 + 克制小圆角（`4px–6px`）+ 左侧阵营色条引导。
- 不使用大面积 `clip-path` 斜切装甲框、扫描线、厚重拟物立体按钮或复古像素字体，确保 361 个面板在高信息密度与三语下的长期可维护性。

### D1.2 明暗主题策略
- **纯暗色产品（单套高可读暗钢蓝，达标 WCAG AA）**，不做浅色模式。
- 所有组件**严禁硬编码十六进制色值**，必须消费语义化 CSS 变量，预留 `[data-theme="..."]` 扩展口以便后续零成本挂接「高对比深黑」暗色预设。

### D1.3 色彩架构与语义防冲突
1. **核心 Token 色阶（初版基线，可在组件展厅微调）**：
   - 表面层级：`--tw-surface-0`（页面底 `#0B111A`）、`--tw-surface-1`（主面板/卡片 `#121B28`）、`--tw-surface-2`（浮起卡片/输入框/表头 `#1A2638`）、`--tw-surface-3`（弹窗/菜单/浮层 `#1E2C42`）。
   - 边框层级：`--tw-border-subtle`（`#223148`）、`--tw-border-default`（`#324663`）、`--tw-border-strong`（`#49658F`）。
   - 文本层级：`--tw-text-primary`（`#E9ECF0`）、`--tw-text-secondary`（`#A9BCD4`）、`--tw-text-muted`（`#7B91AE`）。
   - **主操作（Primary CTA）**：沉稳战术钢蓝（`#3B66A3` / hover `#4B78B8` / focus ring `#7BA8E8`），避免与 2 号青蓝方（`#0A96BA`）或 4 号绿方撞色。
   - **战术数据点睛**：琥珀金（`#FBD067`）严格保留给资金、能量、评分、焦点装饰线等核心点睛，不铺大面积按钮底。
   - **危险操作（Danger）**：克制深红（`#C93B4B` / hover `#DF4C5D`），仅用于不可逆或高风险动作（投降、删图、踢人、注销等）。
2. **状态语义色与在线指示灯校准**：
   - React UI 全面弃用旧版纯 RGB 荧光色（`#00FF00` / `#FFFF00` / `#FF0000`），采用护眼且达标 WCAG AA 的柔和现代色阶（如成功 `#34D399`、警告 `#FBBF24`、错误 `#F87171`）。
   - 玩家在线态校准为：**在线 = 翠绿（`#34D399`）、离开 = 琥珀（`#FBBF24`）、离线 = 中性冷灰（`#64748B`）**，消除异步战棋列表“离线标红像报错”的视觉误导。
3. **9 套势力色与 6 套 CO 阵营色克制边界**：
   - 复用 `src/visualAssets/ColorTokens.ts` 的 `FORCE_SKIN_COLOR_TOKENS` 与 `CO_FORCE_COLOR_TOKENS`（经 `--tw-skin-*` / `--tw-co-force-*` 注入）。
   - 常规列表中玩家条目以暗钢蓝为底，靠 **左侧 3–4px 势力主色条 + 边框/色点徽章** 区分阵营；**仅当前行动回合方、被选中槽位或顶栏主角位**叠加低饱和 `token.surface` 暗染底色，防止 6–8 人同屏变调色盘。

### D1.4 表面材质与性能红线
- **全端禁用 `backdrop-filter: blur()` 毛玻璃**，防止在持续渲染的 WebGL Canvas 之上导致 Android APK / 中低端手机 WebView 掉帧、发热与合成闪烁。
- 战场 HUD 采用 **90%–94% 高不透明度暗底 + 清晰 `1px` 边框 + 极细顶部内高光**，确保雪地/沙漠/浅海等明亮地形上的可读性；模态遮罩使用纯半透明暗幕。

### D1.5 美术资源边界与像素缩放
- **保留游戏内容资产**：单位、地形、CO 头像/立绘/眼条、勋章、玩家头像、剧情对话背景与教程图，统一经 `VisualAssets_SpriteManifest` 渲染。
  - 像素精灵（24×24 / 48×48 单位、地形、状态标）强制 `image-rendering: pixelated`；
  - 手绘插画（`coBust*`、剧情背景、`bg_002.png`）保持平滑缩放。
- **彻底替换 UI 装饰与系统图标**：旧 9 宫格面板底图、大厅位图按钮（`lobby0007..0012`）与通用 `commonIcon*` 全部改用 Tailwind CSS + 矢量 SVG 图标（`lucide-react`）。
- **页面背景分层**：登录页与大厅首页保留 `bg_002.png` 氛围底图（叠加暗色径向暗角）；二级高密度列表/配置/管理页统一使用纯净深暗钢蓝（`#0B111A`）。

### D1.6 字体、数字排版与三语（ZH / EN / ES）防爆框
- **字体栈**：纯系统无衬线字体（复用 `index.html` 的 `--tw-font-sans`）+ 系统等宽字体（用于倒计时、坐标、房号/ID）；**全局战术数字强制 `tabular-nums`**，不打包任何中文字体 WebFont。
- **字号红线**：正文 `14px`，高密度列表/次级数据 `13px`，常规辅助标签下限 **`12px`**（仅极个别角标数字/快捷键徽章允许 `11px`），**全站严禁 `<= 10px`**。
- **三语溢出纪律（重点防西班牙语长文案）**：
  - 玩家昵称、地图名、房间名等**用户动态文本**允许单行截断（`truncate`）并提供完整查看方式；
  - **系统按钮、Tab、规则配置项名称绝不截断**，也不做旧版水平压扁字体的 hack——通过去固定宽按钮、Tab 横向滚动、容器弹性换行及窄屏表单自动上下堆叠（Label 上 / 控件下）消化长度差异。

### D1.7 信息密度、触控热区与 UI 缩放
- **自适应双密度基底**：桌面键鼠端（`pointer: fine`）偏紧凑（常规按钮/输入高 `32–36px`）；触屏端（`pointer: coarse`）默认保证 **`40–44px` 有效点击热区**（允许视觉紧凑配合外扩触控热区）。**单屏优先例外**：在 A 类固定结构页的手机竖屏（`375×812`）或矮横屏（`height <= 500px`）下，为遵守 `D2.2` 一屏零滚动铁律，允许适度收紧间距与控件高度（可低于默认 `40–44px` 留白，下限保持 `>= 32px` 以保可点击性），但**严守 `>= 12px` 字号下限**。
- 废弃旧版 `stageScale`；所有间距/字号严格使用 `rem`，且战场 HUD 安全区用 `ResizeObserver` 动态测量，为后续在设置页开放 **3 档全局 UI 缩放（紧凑 / 标准 / 放大）** 预留零成本架构。

### D1.8 动效节奏
- **竞技极速分层**：
  - 战场高频浮层（行动菜单、伤害预测、地形/单位简报切换）：**`0ms` 瞬出**；
  - 常规控件、弹窗、抽屉、Toast：**`80–150ms`** 干脆过渡（仅允许 GPU 合成属性 `transform` / `opacity`，禁止动画布局属性）；
  - 极少数仪式节点（回合切换横幅 `BwBeginTurnPanel`、CO 技能触发等）：允许 **`250–400ms`** 表现且支持随时点击跳过；
  - 全站尊重 `prefers-reduced-motion: reduce`。

### D1.9 加载态与空状态
- 封装 **2–3 套通用暗色骨架模板**（卡片列表骨架、表格行骨架、详情块骨架）用于高频列表页（房间、选图、战局、排行、回放）；其余低频页/弹窗用简洁局部 Spinner + 统一空状态组件。
- 全屏阻塞遮罩（`AppSessions_BlockStore`）仅留给不可打断的关键提交与断线重连。

### D1.10 共存期视觉纪律
- React 严格面向终态设计，**绝不回头修改旧 `.exml` 皮肤或旧 UI 贴图**；接受过渡期内未迁移低频旧弹窗保留原貌。

### D1.11 工程防漂移护栏与组件展厅先行验收
- 单一语义 Token CSS 文件 + 自动化静态护栏测试（`tests/react-design-tokens.test.mjs`，拦截 `src/react/**` 中硬编码任意 hex、`backdrop-blur`、`<= 10px` 字号等违规写法）。
- Slice 0 构建 **仅开发态可见的 UI 基础组件展厅（Dev Kitchen Sink）**（生产构建彻底剥离），集中展示全套原语、9 套势力色、三态在线灯、像素精灵、骨架屏、中/英/西三语与 `375px` 窄屏模拟，**实机签收后再启动业务页迁移**。

---

## 2. 维度二：多端适配策略与布局框架（D2）

### D2.1 目标设备与断层矩阵
- **三端一等公民**：PC 桌面（`>= 1024px`）、手机竖屏（`< 640px`）、以及 **矮高度手机横屏（`max-height: 500px` 且 `orientation: landscape`，如 `844×390`）/ 平板（`640–1023px`）**。
- Android APK 壳保留“自动旋转 / 锁定横屏 / 锁定竖屏”设置（经 `TW_APK_INJECT.setScreenOrientation`），默认采用自动旋转。
- 全端严格适配 `100dvh` 与四向 `env(safe-area-inset-*)`（特别是横屏下左右刘海/挖孔安全区与底部手势条）。

### D2.2 非战场页面应用壳（App Shell）与零整页滚动铁律
- **全局单屏视口锁死（核心红线）**：TinyWars 为游戏客户端界面而非可滚动网页文档。根壳体与 `MainRouteView` 严格锁死为 `100vw × 100dvh` 且 `overflow-hidden`，**全站禁止出现整页级纵向或横向滚动条**；`AppHeader`、Tab/筛选条、底部操作栏等固定框架永不随内容滚出视口。
- **页面分类与滚动边界**：
  - **A 类 — 固定结构页（一屏零滚动）**：`Login`（含注册 Tab）、`Lobby` 大厅首页、`LobbyMenu` 全部模式菜单页（`Mcr / Ccr / Mfr / Mmr / Mrr / Atr / Spm / Ww`）、战场 HUD 与全屏交互地图预览。在三大标准视口（`1440×900` / `375×812` / `844×390`）× 三语（中 / 英 / 西）及常见业务态（如已保存会话、游客升级提示条、紧急续战条）下，**所有常驻信息与主操作必须一屏完整呈现，零滚动、零底栏裁切**（仅横向 Tab 栏允许在自身容器内局部横向滚动）。
  - **B 类 — 动态数据与长内容页（固定壳体 + 局部数据区内部滚动）**：房间列表、选图列表、我的战局、观战/回放列表、排行榜、邮件、聊天记录、更新日志、帮助正文、分组设置、开房配置、战役/肉鸽列表、地图编辑器与战局事件属性栏，以及中重度弹窗/抽屉正文。外层壳体保持 `100vw × 100dvh`（`overflow-hidden`）且头/筛选/底栏固定，**仅允许受边界约束的数据或表单内容区（`min-h-0 flex-1 overflow-y-auto`，大列表配合 `@tanstack/react-virtual`）在内部滚动**；严禁将外层 `<main>` 设为 `overflow-y-auto`。
- **小屏（`375×812` / `844×390`）与西语长文案下的单屏消化优先级**：
  1. **收纳低频/说明性信息**：将非核心常驻内容收入顶栏图标、工具 Popover 或弹窗（例如登录页版权声明、大厅底部社区 / QQ / Discord / GitHub 提示栏）；
  2. **精简次级说明并紧凑重排**：在小屏下精简装饰性/重复性副标题文字（例如模式卡片下方的子模式说明列表），改用紧凑多列网格或分栏布局；
  3. **收紧间距与控件高度**：在严守 `>= 12px` 字号红线与基本可点击性（`>= 32px`）的前提下，适度收紧手机端留白与控件高度以保证一屏完整呈现；
  4. **极端窗口兜底**：仅在低于三大标准视口的非常规极端窗口（如宽 `< 375px` 或高 `< 360px`）下由局部容器兜底防裁切，不得以此放宽标准视口的一屏零滚动红线。
- **顶部精简通用栏**：桌面/竖屏高 `44–48px`（矮横屏压薄至 `40px`），左置返回/标题或账号摘要，右置聊天（带红点）/邮件/设置/网络状态。
- **内容区响应式结构**：
  - 大厅首页全幅呼吸布局；
  - 列表型页面（选图、加入房间、我的战局、观战、回放等）：宽屏/平板/横屏采用 **左列表 + 右预览详情（Master-Detail 双栏）**；手机竖屏自动切为 **单列列表 → 点击进入详情视图/抽屉**。
- **桌面超宽屏限宽（D2.8）**：双栏列表页居中限宽 `max-w-7xl`，单栏配置/设置页居中限宽 `max-w-4xl`；战场与全屏地图预览保持 `100vw × 100dvh` 全幅。

### D2.3 战场常驻 HUD 三端自适应布局
- **桌面与平板**：顶栏（CO/回合/资金/能量/倒计时/视角/天气/聊天/可展开全员列表，回放模式含播控条）+ 右侧紧凑操作列（按需左侧出现 COP/SCOP/天赋/任务目标）+ 左下角地形/单位简报卡。
- **手机竖屏**：紧凑顶栏 + **左右零遮挡全幅棋盘** + **底部单手拇指操作 Dock**（上方贴合并式紧凑地形/单位简报薄条，下层放置高频行动键）。
- **手机矮横屏（`height <= 500px`）**：超薄顶栏（`36–40px`）+ 右侧贴边紧凑图标列（避开刘海安全区）+ 左下角迷你单行简报条，最大化垂直棋盘视野。
- **安全区动态联动**：三种形态均通过 `ResizeObserver` 实测真实 HUD 占用的 CSS 像素，调用 `UiBridges_BoardCameraBridge.setSafeAreaInsets({ ..., unit: "viewport" })` 动态校准棋盘边界滚动范围。

### D2.4 战场高频情境浮层定位（`BwUnitActionsPanel` & `BwDamagePreviewPanel`）
- **全端保持“就近跟随游标格子弹出”**，延续 TinyWars 原生空间连贯性，并强制落实两项手机竖屏护栏：
  1. **智能四向翻转 + 安全区钳制**：优先尝试格子左右两侧；宽度不足时（如 375px 竖屏中段格）自动翻至格子正上方或正下方，始终与目标格保留 `>= 12px` 间距（绝不遮盖目标单位），并严格钳制在「顶栏之下、底栏之上」可见安全区内；
  2. **动态相机追踪与限高滚动**：订阅 `BoardCameraBridge` 实时跟随棋盘拖拽/缩放；行动项较多时以安全区剩余高度为上限并支持内部平滑滚动。

### D2.5 弹层容器分级
- **轻量交互**（Alert / Confirm / Help / 单项输入）：三端统一居中弹窗。
- **中重度弹层**（造兵、筛选、各类复合选择器、单位/CO 详情、设置）：桌面端用居中中大号弹窗或右侧抽屉；手机竖屏用 **Bottom Sheet（`max-h-[85dvh]`）** 或 **全屏页（`100dvh`，用于复杂表单/多层列表）**。
- **手机矮横屏**：所有中重度弹层统一采用 **满高宽浮层（约 `94dvh`，固定头尾栏 sticky、中间内容区滚动）**，避免确认按钮被挤出视口。
- **统一弹层与面板顶底栏紧凑 Chrome 约束（以 `CommonHelpPanel` / `Modal` 为唯一基准）**：
  - 全部弹层容器（`Modal`、`Drawer`、`BottomSheet`、`AdaptiveOverlay`）必须复用共享 `OverlayChrome`（`OverlayHeader` / `OverlayFooter` / `getOverlayBodyClassName`，位于 `src/react/primitives/OverlayChrome.tsx`），禁止在单个弹层内手写 `py-2.5` / `py-3` 顶底栏，也禁止在 `BottomSheet` 顶部添加无交互的纯装饰拖拽手柄条。
  - **顶栏（`data-tw-overlay-header="true"`）**：`sticky top-0`，桌面/竖屏 `px-4 py-1.5` + `text-base` 标题 + `size-8` 关闭按钮（约 `45px`）；关闭按钮采用 `min-h-0 min-w-0 p-0 -mr-1 before:content-[''] before:absolute before:-inset-1.5` 外扩伪元素触控热区（保持 `44×44px` 可点击热区而不撑高顶栏）。矮横屏（`mobileLandscapeShort`）收紧为 `px-3.5 py-1` + `text-sm` + `size-7`（约 `37px`）。
  - **正文区**：`min-h-0 flex-1 overflow-y-auto`，桌面/竖屏 `px-4 py-3`（矮横屏 `px-3.5 py-2.5`）。
  - **底栏（`data-tw-overlay-footer="true"`）**：`sticky bottom-0`，统一 `px-4 py-1.5`（矮横屏 `px-3.5 py-1.5`），并在 `mobileLandscapeShort` 下为对话框容器挂上 `data-tw-modal-compact="true"`，使触屏粗指针控件高度收紧至 `2.125rem`（桌面/矮横屏约 `47px`，粗指针竖屏约 `57px` + 安全区）。
  - **业务弹层接入纪律**：所有业务弹层的主/次操作按钮必须放入 `footer` 槽位（不得堆放在可滚动正文内），并传入本地化 `closeButtonLabel={t(Lang_TextType.TextType.B0204)}` 与 `panelId`（输出 `data-panel-id`）。
  - **内联卡片 `Panel`**：带 `header` / `footer` 槽位的 `Panel` 原语同步采用紧凑内边距（`header`：`min-h-9 px-3.5 py-1.5`；`footer`：`px-3.5 py-1.5`）。

### D2.6 重型创作与管理界面（133 / 361 面板）
- 涵盖 `mapEditors`（36）、`warEvent`（86）、`mapManagement`（10）、`gm`（1）。
- **桌面/平板优先精雕，手机端复用通用响应式原语保证“清晰可用、无溢出”**（笔刷栏收纳进抽屉、表单自动纵向堆叠）。
- **面向未来精调的解耦纪律**：业务子模块（笔刷面板、工具栏、条件/动作表单）与外层桌面/手机容器壳严格解耦，且严禁埋入桌面死假设（禁 hover-only 关键按钮、禁纯右键无点击替代、禁写死大像素宽），确保后续按需精调手机创作体验时零业务返工。

### D2.7 聊天面板与移动端输入法
- **桌面端**：`ChatPanel` 采用 **非阻塞右侧抽屉（380–420px，不盖全屏黑幕）**，战局中可一边看棋盘坐标一边交流；输入框聚焦时自动屏蔽战局快捷键。
- **手机竖屏与矮横屏**：全屏页（`100dvh`）+ 共享 `useVisualViewportInset()` Hook 监听 `window.visualViewport` 让底部输入栏紧贴软键盘上方顶起（配合 `interactive-widget=resizes-visual`，绝不触发底层 Egret Canvas 重绘）。
- **iOS 防自动放大**：触屏端所有 `<input>` / `<textarea>` / `<select>` 强制字号 `>= 16px`。

### D2.8 PC 键鼠效率细节
- 在桌面键鼠环境（`@media (hover: hover) and (pointer: fine)`）下，按钮 Tooltip 与行动菜单项右侧显示克制快捷键提示（如 `[J]` / `[Esc]`）；触屏设备自动完全隐藏。

---

## 3. 维度三：功能边界与交互重构尺度（D3）

### D3.1 总红线
- **功能守恒、零后端/协议改动、零玩法规则变更、不删任何有效功能**（仅退役明确标注 `@deprecated` 的旧 `stageScale`）。
- 允许在前端**合并同质重复面板**（如 `Mcr/Ccr/Scr/Srr/Mfr/Mmr/Mrr/Atr` 选图/开房/房情合一、6 个大厅碎片合为 `<LobbyPage />`、13 个 `User*Settings` 弹窗整合为分组设置页）并适度减负交互流。

### D3.2 表单编辑范式
- **轻标量字段**（整数、滑块、开关、时长、短单行文本、少量枚举）改为表单**行内原生控件直接编辑 + 即时合法性校验**，消灭“改一个数弹一次窗”。
- **重型复合选择器**（CO 与配色、多选兵种、选地图、存档槽、三语长文本等）保留弹窗/抽屉选择器。
- React 侧仍完整实现 `UiBridges_AppUiBridge` 的全部通用输入/选择弹窗（复用同一套输入原语），保证桥接调用与混合过渡期无缝兼容。

### D3.3 大厅首页与模式入口
- 完整保留 `NavigationTypes.ts` 中的 `Lobby → LobbyMenu → 子路由` 状态机（零红点与混合同步兼容风险）。
- 合并 6 个大厅旧面板为统一 `<LobbyPage />`，并在首页增设 **“继续我的战局（直达 `MpwMyWarList` 并带行动红点）”** 等高频快捷入口，减少回流玩家进入战局的点击层级。

### D3.4 大规模同质面板模板化
- 抽离通用 **`<EntityPickerDialog<T>>`** 模板（支持单/多选、搜索、筛选、网格/列表、精灵预览、数量上下限校验），统一覆盖 ~25 个 `CommonChoose*` / `CommonShow*` 面板。
- 抽离 **`<WarEventNodeEditor>`** 声明式字段原语库（玩家/队伍/坐标/区域/地形/单位/Buff/表达式/比较器），统一重构 86 个 `warEvent` 条件/动作编辑面板，保持 100% 等价的 protobuf 读写语义同时压缩 60%–70% 重复代码。

### D3.5 多语言文案治理
- **单一真源、JSX 零业务硬编码**：优先复用已有 `Lang_TextType.TextType.*`，确需新增的极少数 React 控件词条统一在 `../TinyWarsExternals/utils/langTextGenerator` 补齐**中 / 英 / 西三语**并发布生成。
- 严守静态三段式写法 `Lang_TextType.TextType.XXXX`（禁止解构、别名、动态下标），确保通过 `tests/constant-map-inlining.test.mjs`。

---

## 4. 维度四：Egret 棋盘/地图预览与 React DOM 边界（D4）

### D4.1 静态缩略图 vs 交互地图预览
- 列表项与右侧详情区的地图展示统一采用 `VisualAssets_MapThumbnailRenderer` 静态高清图（纯 2D Canvas，零 Egret/WebGL 负担）。
- 点击地图卡片或“交互预览/放大”时，全屏唤起 Egret `Stages_MapPreviewHost`（可拖拽、双指缩放、90° 旋转、水平/垂直翻转），React 在 `#tw-modal-root`（z:30）叠加控制条并经 `MapPreviewBridge.setSafeAreaInsets` 回传安全区。不做“在滚动详情页内镂空露底层 Canvas”的脆弱方案。

### D4.2 精确渲染归属一刀切
| 渲染归属 | 包含内容 |
| :--- | :--- |
| **Egret Canvas（`internalBoard.ts`）** | 世界坐标棋盘（地形、单位、迷雾、移动/攻击范围、路径箭头、游标格框）、格内战斗/爆炸/补给/CO 爆发特效（`BwGridVisualEffectView`）、天气粒子（`Weathers_View`）、网格边框、全屏交互地图预览本体 |
| **React DOM（`#tw-ui-root` / `#tw-modal-root`）** | 全部非战场页面；战场顶栏、侧栏/手机底 Dock、地形/单位简报、行动菜单、伤害预测、造兵面板、`ActionPlannerPanel` 忽略阻挡开关、旋转翻转与标格工具；回合横幅（`BwBeginTurnPanel`）、剧情对话（`BwBig/Small/MapSimpleDialogue`）、占领进度；`persistentTextLines`（关闭 `BoardHost.setLegacyPersistentTextVisible(false)`）；全局 `FloatText`（React Toast）与全服跑马灯广播（`BroadcastPanel`）；棋盘外围深暗底色 |

### D4.3 `board` 分块加载、休眠与 WebGL 异常恢复
- 登录与大厅首屏零 Egret 下载、零 WebGL 初始化；进入大厅后在浏览器空闲期（`requestIdleCallback`，且避开 `navigator.connection.saveData` 省流模式）**仅静默预取 `board` JS 分块缓存**，绝不提前初始化 WebGL。
- 仅在进入战局或打开全屏交互地图预览时启动 `Stages_EgretHost`，离开即释放租约停止渲染循环。
- 订阅 `CanvasSurfaceBridge.webglContextState`：`lost` 时展示轻量非破坏性“正在恢复战场渲染…”提示，`unrecoverable` 时弹出含一键“刷新恢复对局”按钮的恢复弹窗。

### D4.4 事件隔离与 UI 短音效
- `#tw-ui-root` / `#tw-modal-root` 根容器保持 `pointer-events: none`，仅交互卡片/遮罩开启 `pointer-events: auto`。
- 阻塞模态弹窗打开即自动调用 `Helpers_InputGate.pushModalBlocker()`；非阻塞浮层（桌面聊天抽屉、展开玩家列表、行动菜单等）阻断指针点击与滚轮事件向 Canvas 冒泡；任意 React 输入框聚焦即自动调用 `Helpers_InputGate.pushKeyboardBlocker()` 隔离战局快捷键。
- React 基础 `Button` / `Tabs` / `Close` / 禁用态组件内置可选 `sfx` 属性，默认继承 `Sounds_SoundPlayer` 短音效（遵循音频设置开关）。

---

## 5. 维度五：混合启动壳切换与 7 阶段切片路线（D5）

### D5.1 启动壳与首次切线上策略
- 从 Slice 1 起即建立完整的 React-First 启动壳（`Main.ts` 支持入口开关/参数如 `?ui=react` 与 `?ui=legacy`，开发期并行验证，零干扰线上现网维护）。
- 等 **核心闭环（Slice 0 + Slice 1 + Slice 2 + Slice 3）** 全部完成并通过多端三语验收后，将默认生产入口切为 React-First 上线；剩余长尾模块（Slice 4–5）自动经 `LegacyRuntime.installHybridSceneSync()` / `installLazyBridgeFallback()` 懒加载旧壳承接，随后逐批清零。

### D5.2 垂直切片里程碑（高风险前置）

| 阶段 | 核心交付范围 | `sliceId` 回滚分组 | 出口验收标准 |
| :--- | :--- | :--- | :--- |
| **Slice 0** | 安装 React 19 + Tailwind v4 + Lucide + 无头原语 + Vitest；语义 Token CSS + 防漂移静态测试；核心 UI 原语（Button / Panel / Modal / Drawer / Sheet / Input / Select / Switch / Slider / Tabs / FactionChip / SpriteIcon / Skeleton / EmptyState / Toast）；**Dev-only UI 基础组件展厅** | — | 实机在 Chrome 审阅组件展厅（三视口 × 三语 × 9 势力色）并签收 |
| **Slice 1** | React-First 启动壳与路由分发；`AppUiBridge` 全局基础层（Toast / Alert / Confirm / Error / Block / Help / 基础输入与选择器 / 全屏 `MapPreviewHost` 控制条 / WebGL 恢复层）；`Broadcast` 公告条；`Login` / `Register` / `CompleteAccount`；统一 `Lobby` 首页（含续战直达）+ `LobbyMenu`；统一分组 `UserSettings`；`ChatPanel`（桌面非阻塞右抽屉 / 手机全屏）；`UserInfo` / `CoInfo` / `GameChart` / `ChangeLogs` / `ChangeVersion` | `appGlobal`, `login`, `lobby`, `settings`, `chat`, `profile` | 从打开网页到登录、大厅、设置、聊天全程 `0 KB legacy` + `0 KB board`；`?ui=legacy` 对照无功能缺失 |
| **Slice 2** | 统一 **War HUD**（覆盖 Mpw / Spw / Rw / Hrw 三端形态 + `ResizeObserver` 安全区校准）；四向翻转 `UnitActions` 与 `DamagePreview`；`ProduceUnit`；`ActionPlanner` 忽略阻挡开关；回合横幅、占领进度、剧情对话、`persistentTextLines`；战局信息/菜单/统计/标格/旋转/伤害计算器 | `warHud`, `warDialogs` | 桌面 / 手机竖屏单手 Dock / 手机矮横屏完整打完多人+单人+回放对局；DOM↔Canvas 穿透、键盘隔离、安全区边界零缺陷 |
| **Slice 3** | 多人联机与观战回放主干：`MpwMyWarList`、`MpwJoinRoomList`、`MpwMyRoomList`、`CreateMapList`、`CreateSettings`（行内表单）、`RoomInfo`、`PreviewMapList`、`WatchWar`、`RwReplayList`、`AutoTourneys`、`Leaderboard`、`Mail` | `rooms`, `watchReplay`, `tourney`, `leaderboardMail` | **核心闭环达成**，具备将生产默认入口切为 React-First 的上线条件 |
| **Slice 4** | 单人模式、战役与肉鸽：`SpmWarList`、`Campaigns`（创建/选关/管理）、`RogueLike`（列表/营地/战后确认/天赋选择/结算总结） | `spm`, `campaign`, `roguelike` | 全单人/战役/肉鸽游玩与存档闭环通过验收 |
| **Slice 5** | 重型创作与后台管理：`MapEditors`（36 面板，桌面主体验 + 手机抽屉兜底）、`WarEvent`（86 面板，声明式字段原语驱动）、`MapManagement`（10 面板）、`GM`（1 面板） | `mapEditor`, `warEvent`, `adminGm` | 所有创作与管理功能 100% 等价且隔离在 `react-editor` 懒分块内 |
| **Slice 6** | 彻底退场与清理：拆除 `src/internalLegacy.ts`、`src/gamePanels/`、旧 `AllSkins.json` 加载链路、`#TextInputContainer` / `#TransparentTouchLayer` 兼容层、`stageScale` 等废弃代码，回归纯粹 `React + Board` 终态 | — | 全量构建、单测、三端三语回归通过，`legacy` chunk 彻底清零 |

### D5.3 旧代码退役纪律
- Slice 0–5 期间**不零碎删除 `internalLegacy.ts` 中的旧面板**（React 路径零字节加载开销），全程保留 `?ui=legacy` 对比基准与服务端 `disabledReactSlices` 热回滚能力；至 Slice 6 统一彻底拆除。

---

## 6. 维度六：前端技术栈、架构与验收体系（D6）

### D6.1 依赖选型
- **核心框架**：`react` 19 + `react-dom` 19 + `@vitejs/plugin-react` + `tailwindcss` v4 + `@tailwindcss/vite`
- **图标与样式工具**：`lucide-react`、`clsx`、`tailwind-merge`
- **无头交互原语**：Dialog / Modal / Drawer / Sheet 壳自研（直连 `NavigationStore`、`#tw-modal-root`、`InputGate`，杜绝与 `NavigationBackController` 的 Esc 冲突）；Tabs / Select / Switch / Slider / Popover / Tooltip 引入轻量无头原语（优先 `@base-ui/react` 或按需单包 `@radix-ui/react-*`）。
- **虚拟列表**：`@tanstack/react-virtual`（用于选图、聊天、回放、排行、事件列表，并联动 `MapThumbnailRenderer` 租约释放）。

### D6.2 状态订阅与代码分块
- **零外部状态库**：编写轻量 `useExternalStoreSelector` 基于 React 原生 `useSyncExternalStore` 直连 `src/appSessions/*`；组件局部瞬态表单草稿使用 `useState` / `useReducer`。
- **目录骨架建议**（`src/react/`，严守 `tests/internal-modules.test.mjs` 规则：静态导入仅限 `src/react/**`、`src/internal.ts`、`src/proto/**` 或裸包名，严禁出现 `Egret_*` 标识符，仅允许动态 `import("../internalBoard.ts")` / `import("../internalLegacy.ts")`）：
  ```text
  src/react/
  ├── styles/         # tokens.css (@theme + 语义变量), base.css
  ├── hooks/          # useExternalStoreSelector, useVisualViewportInset, useViewportMode, useElementSafeArea, useModalBlocker
  ├── primitives/     # Button, Panel, Modal, Drawer, BottomSheet, Input, NumberInput, Select, Switch, Slider, Tabs, Badge, FactionChip, SpriteIcon, Skeleton, EmptyState, Toast, EntityPickerDialog
  ├── bridge/         # ReactAppUiBridge, ReactWarUiBridge, ReactPanelRegistry, WebGlRecoveryOverlay, MapPreviewOverlay
  ├── shell/          # ReactAppRoot, MainRouteView, AppHeader, BroadcastBar, LegacyHybridFallback
  ├── features/       # login/, lobby/, settings/, chat/, profile/, warHud/, rooms/, watchReplay/, spm/, editor/, warEvent/, admin/
  └── dev/            # GalleryApp.tsx (Dev-only 组件展厅)
  ```
- **Vite 8 路由级拆包**：配置 `react-vendor`、`react-shell`、`react-war-hud`、`react-rooms`、`react-spm`、`react-editor` 分块，通过 `React.lazy` 隔离重型模块（普通玩家永不下载 122 个编辑器面板）。

### D6.3 测试与实机验收体系
1. **静态与核心门禁（每次提交/交付必过）**：
   - `npm run check`（`tsc --noEmit`）
   - `npx eslint`
   - `npm test`（`node:test` 全量核心测试，含 `internal-modules.test.mjs`、`constant-map-inlining.test.mjs` 与新增的 `react-design-tokens.test.mjs`）
2. **React 关键枢纽组件单测（Vitest + `@testing-library/react` + `happy-dom`）**：
   - 不做低价值全页面快照堆砌，精准覆盖高风险公共枢纽：`AppUiBridge` 弹窗队列与并发结算、`NavigationStore`/焦点/输入框 `InputGate` 隔离、四向锚点翻转与安全区钳制算法、`WarHud` 关键状态切换与安全区上报、`EntityPickerDialog` 与行内表单校验。
3. **每切片真实浏览器实机验收矩阵（`chrome-devtools-local`）**：
   - 视口矩阵：**桌面 `1440×900` / 手机竖屏 `375×812` / 手机矮横屏 `844×390`**；
   - 语言矩阵：**中文 / English / Español**（重点核验西班牙语长文案无截断、无溢框、无重叠）；
   - **单屏视口与零整页滚动硬门禁（D2.2）**：在全部 `3 视口 × 3 语言` 组合下通过 DOM 几何实测核验：
     - `document.documentElement.scrollHeight <= window.innerHeight` 且 `document.documentElement.scrollWidth <= window.innerWidth`；
     - `MainRouteView` 外层 `<main>` 锁定 `overflow-hidden` 且 `main.scrollHeight <= main.clientHeight`；
     - A 类固定结构页：全部常驻模块与底栏边界完整落于视口内（`bottom <= window.innerHeight`，零裁切、零整页滚动）；
     - B 类长内容/列表页：外层壳体与头/筛选/底栏固定不动，仅受边界约束的内部数据或表单容器滚动。
   - 交互核验：无控制台报错、指针与滚轮无 Canvas 穿透、快捷键隔离正常、断线/WebGL 异常降级正常；并在 `3 视口 × 3 语言` 下核验各弹层 `[data-tw-overlay-header="true"]` / `[data-tw-overlay-footer="true"]` 高度与 `CommonHelpPanel` 严格一致（无重复拖柄、无过厚顶底栏、主操作按钮固定在底栏）。
