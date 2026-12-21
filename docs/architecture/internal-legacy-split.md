# TinyWars 模块边界双 Barrel 拆分（`internal.ts` 与 `internalLegacy.ts`）技术规格书

> **文档用途**：本文档为 TinyWars **引入 React + Tailwind 之前（1.1 档位 1）**「模块图双 Barrel 边界拆分、Core→Legacy 泄漏清零、`src/ui/` 棋盘图元与旧面板控件彻底分离、`Main.ts` 动态加载旧壳与双 Barrel AST 守卫」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖、零后端改动）。后续任意开发会话只需结合仓库根目录 [AGENTS.md](../../AGENTS.md) 与本文档，即可按里程碑 **M1–M4** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线、旧 `.exml` 皮肤、`index.html`、`vite.config.ts` 或 `package.json`）。
>
> **范围边界**：
> - **纳入范围（M1–M4）**：
>   1. **M1 — 清理 Core→Legacy 泄漏与拆出 `UiSkinAttrHelpers.ts`**：
>      - 在 `src/baseWar/view/BwCursorView.ts` 中将 5 处 `FloatText.show`/`showLang` 替换为 `UiBridges_AppUiBridge.showToast`/`showToastLang`，将 1 处 `GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, ...)` 替换为 `UiBridges_AppUiBridge.showConfirm(...)`，彻底移除其对 `FloatText`、`GamePanels_Dict`、`GamePanels_Manager` 的引用；
>      - 删除 `src/ui/components/UiLayer.ts` 和 `src/ui/interfaces/IUiLayer.ts` 中 0 调用的死方法 `closeAllPanels`（及其 `IUiPanel` 引用），并在 `src/ui/interfaces/IUiComponent.ts` 中增加可选方法 `resize?(width: number, height: number): void;`，使 `UiLayer.resize()` 改为调用 `child.resize?.(width, height)` 而不再做 `child instanceof Ui_Components_UiPanel.UiPanel` 判断，彻底移除 `UiLayer.ts` / `IUiLayer.ts` 对 `Ui_Components_UiPanel` 和 `Ui_Interfaces_IUiPanel` 的导入；
>      - 新增 `src/ui/utils/UiSkinAttrHelpers.ts`（约 75 行，留在 Core），承载 `getRevisedAttrValue`、`commonLoadSkinAttrs`、`commonLoadSkinAttrsForSizer` 三个纯皮肤属性辅助函数；
>      - 让 `src/ui/components/UiContainerBase.ts`、`src/ui/components/UiImage.ts`、`src/ui/components/UiLabel.ts` 改调 `Ui_Utils_UiSkinAttrHelpers`，同时在 `src/ui/utils/UiSkinHelpers.ts` 中透传重导出这三个函数，保证迁入 Legacy 的 ~60 个旧 UI 控件零代码修改。
>   2. **M2 — 拆分 `src/internalLegacy.ts` 与批量迁移 447 个 Legacy 模块导入路径**：
>      - 保留 `src/internal.ts` 为 Core + 棋盘/地图预览唯一有序 barrel（共 **831 个**模块：原 830 个 + 新增 `UiSkinAttrHelpers.ts`），核心 700+ 文件零 import 路径改动；
>      - 新增 `src/internalLegacy.ts`，开头 `export * from "./internal.ts";`，随后严格按原初始化顺序导出全部 **447 个** Legacy 模块（387 个旧面板/页面/渲染器/`gamePanels/*`/`FloatText.ts`/`uiBridges/Legacy*`/`BwWarHudCoordinator.ts`/`ActionPlannerPanel.ts`/`ChangeLogPanel.ts`/`LobbyModePanelHelpers.ts`/`WeModifyPanelHelpers.ts` + 60 个纯旧面板 `src/ui/` 控件与 `UiSkinHelpers.ts`）；
>      - 使用 TypeScript AST codemod 脚本（临时脚本放在仓库外并在验收后删除）将这 447 个 Legacy 文件中的 `from ".../internal.ts"` 批量改写为 `from ".../internalLegacy.ts"`。
>   3. **M3 — `Main.ts` 动态加载 `internalLegacy.ts` 与 Vite 8 分包实测验证**：
>      - 修改 `src/Main.ts` 改为动态 `await import("./internalLegacy.ts")` 启动 `UiBridges_LegacyUiShell.startLegacyApp()`，并在动态加载失败时在 `#loadingTxt` 提供可点击重试兜底；
>      - **不修改 `vite.config.ts`**，通过 `npm run build` 实测检查 `dist/assets/` 的 JS chunk 切分效果、模块归属及动态加载行为（见 §3.4 对 Vite 8 / Rolldown 分包机制的说明）。
>   4. **M4 — 测试加载器、双 Barrel AST 守卫与文档规范同步**：
>      - 在 `tests/helpers/load-modules.mjs` 中保持 `loadInternalModules()` 仅加载 `src/internal.ts`，新增 `loadLegacyInternalModules()` 加载 `src/internalLegacy.ts`；
>      - 盘点并更新全仓涉及 Legacy 模块的 ~25 个测试文件（区分运行时加载与静态/文本扫描），其余 70+ 核心单测继续走更轻快的 `loadInternalModules()`；
>      - 升级 `tests/internal-modules.test.mjs` 实现严格双 Barrel 守卫，并拆分 Core / Legacy 两段原生 ESM 初始化断言；
>      - 同步更新 `AGENTS.md` 与 `.agents/skills/tinywars-local-dev/SKILL.md` 中的 barrel 导入规则与测试加载器说明。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 或任何新 npm 依赖，不修改 `package.json`、`tsconfig.json` 或 `vite.config.ts`；
>   - 本次**不在 `tests/internal-modules.test.mjs` 中预留未来 React UI 目录豁免**（等正式引入 React 并确定目录命名后再增补豁免规则）；
>   - 不拆分 `Egret_*`、`stages/*` 或棋盘 `*View`（档位 2 留待首批纯 React 页面落地后按首屏包体需要推进）；
>   - 不改动 `src/helpers/AssetLoader.ts` 的 `import.meta.glob` 策略；
>   - 不触碰后端、`CommonProto.proto`、皮肤 `.exml`、`WarHudStore` 或 `CommonText.json` 拆包。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 7 条不变量为本次拆分的硬约束，实施与验收时必须全部满足：

1. **双 Barrel 完备且互斥覆盖**：
   - `src/internal.ts` 的命名空间导出集合 $C$（**831 个**模块）与 `src/internalLegacy.ts` 的自有命名空间导出集合 $L$（**447 个**模块）满足 $C \cap L = \emptyset$。
   - $C \cup L$ 严格等于 `src/` 下全部非 `proto/`、非 `.d.ts`、非 `Main.ts`、非双 barrel 本身的实现模块集合（当前合计 $831 + 447 = 1278$ 个，即原有 1,277 个 + 新增 `src/ui/utils/UiSkinAttrHelpers.ts`）。
2. **严格单向依赖（含 `import type`）**：
   - $C$ 中全部模块只能从 `src/internal.ts`（或 `src/proto/`）导入，**严禁任何对 `src/internalLegacy.ts` 的值导入或 `import type` 导入**。
   - $C$ 中全部模块不得出现对 $L$ 中任何命名空间标识的直接引用（无论值引用还是类型引用）。
3. **Legacy 侧单入口约束**：
   - `src/internalLegacy.ts` 必须通过首行 `export * from "./internal.ts";` 统一重导出 $C$。
   - $L$ 中全部模块只能从 `src/internalLegacy.ts`（或 `src/proto/`）导入（不得直接导入 `src/internal.ts` 或兄弟实现模块），保持原有类继承与 ESM 初始化顺序零回归。
4. **Core UI 最小闭环不变量**：
   - 留在 `src/internal.ts` 的 `src/ui/` 严格限定为棋盘与地图预览实际依赖的 **38 个文件**（37 个既有图元/接口/类型/工具 + 1 个新增 `src/ui/utils/UiSkinAttrHelpers.ts`）。
   - `UiSkinHelpers.ts`（含 `loadSkin` / `createUiByName`）及全部 60 个旧面板/表单/列表/滚屏控件全部位于 $L$。
5. **`UiSkinHelpers` 零破坏兼容**：
   - `src/ui/utils/UiSkinHelpers.ts` 必须继续透传导出 `getRevisedAttrValue`、`commonLoadSkinAttrs`、`commonLoadSkinAttrsForSizer`（转发自 `Ui_Utils_UiSkinAttrHelpers`），确保迁移进 $L$ 的 60 个控件与 362 个旧面板内部逻辑零修改。
6. **核心单测零 Legacy 依赖 & 运行提速**：
   - `tests/helpers/load-modules.mjs` 的 `loadInternalModules()` 仅评估 `src/internal.ts`，不再加载 447 个 Legacy 模块。
   - 只有明确需要运行旧面板/旧壳/旧控件的测试用例才显式调用 `loadLegacyInternalModules()`（或 `tests/module-loader.mjs` 中的 `loadModules("internalLegacy.ts")`）。
7. **`Main.ts` 动态加载与零回归启动**：
   - `src/Main.ts` 不再静态导入 `UiBridges_LegacyUiShell`，改为动态 `await import("./internalLegacy.ts")`。
   - 动态加载失败时保留 `#loadingTxt` 错误提示与可点击重试按钮，且正常路径下不影响现有 `startLegacyApp()` 启动时序。

---

## 2. 总体架构与依赖流图

```mermaid
flowchart TD
    Main["src/Main.ts\n(Sync loading icon + dynamic import)"]
    LegacyBarrel["src/internalLegacy.ts\n(export * from ./internal.ts + 447 Legacy exports)"]
    CoreBarrel["src/internal.ts\n(831 Core + Board exports)"]

    subgraph CoreModules["Core + Board (831 modules)"]
        Domain["Domain / Models / Proxies / Gateways / Providers"]
        AppSessions["AppSessions + Stores + Controllers"]
        UiBridgesCore["UiBridges (AppUiBridge / WarUiBridge / PanelOverrideRegistry / BoardCameraBridge / MapPreviewBridge / MapPreviewActions)"]
        EgretStages["Egret_* + Stages_* + ResManager"]
        BoardViews["Board Views (WarView / BwCursorView / BwGridVisualEffectView / CommonMapView / GridBorder / MapBorder)"]
        CoreUi["38 Core src/ui/* primitives + UiSkinAttrHelpers"]
    end

    subgraph LegacyModules["Legacy UI (447 modules)"]
        LegacyShell["UiBridges_Legacy* + BwWarHudCoordinator + FloatText"]
        GamePanels["GamePanels_Dict / GamePanels_Manager / GamePanels_Types"]
        Panels387["380+ Legacy Panels / Pages / Renderers / Helpers"]
        LegacyUi["60 Legacy src/ui/* widgets + UiSkinHelpers (loadSkin)"]
    end

    FutureReact["Future React + Tailwind UI\n(dashed: not in this spec)"]

    Main -->|"await import('./internalLegacy.ts')"| LegacyBarrel
    LegacyBarrel -->|"export * from './internal.ts'"| CoreBarrel
    CoreBarrel --> CoreModules
    LegacyBarrel --> LegacyModules
    LegacyModules -.->|"consumes via internalLegacy.ts"| CoreBarrel
    FutureReact -.->|"static import ONLY"| CoreBarrel
    FutureReact -.->|"optional dynamic fallback"| LegacyBarrel
```

---

## 3. 详细模块划分清单与逐项设计（M1–M4）

### 3.1 精确分类规则（Codemod 与 `internal-modules.test.mjs` 的单一事实来源）

以下规则已在当前 `src/internal.ts`（1,277 条导出）上全量实测校验，确保 Core→Legacy 除 M1 要清理的 6 个明确位置外**再无任何其他引用**。

#### A. 显式留在 `src/internal.ts` 的棋盘/地图预览 `view/views` 文件（6 个）
- `src/baseWar/view/WarView.ts`
- `src/baseWar/view/BwCursorView.ts`
- `src/baseWar/view/BwGridVisualEffectView.ts`
- `src/common/view/CommonMapView.ts`
- `src/maps/views/GridBorder.ts`
- `src/maps/views/MapBorder.ts`

> 说明：`src/visualAssets/MapThumbnailRenderer.ts` 本身不在 `view/` 下，为纯 Canvas2D 离屏缩略图渲染器，自然保留在 `src/internal.ts`。

#### B. 显式留在 `src/internal.ts` 的 `src/ui/` 文件（共 38 个：37 个既有 + 1 个新增）

| 分类 | 文件路径（相对 `src/`） |
| :--- | :--- |
| Components（7） | `ui/components/UiContainer.ts`, `ui/components/UiContainerBase.ts`, `ui/components/UiImage.ts`, `ui/components/UiLabel.ts`, `ui/components/UiLayer.ts`, `ui/components/UiZoomableComponent.ts`, `ui/components/UiZoomableMap.ts` |
| Interfaces（11） | `ui/interfaces/IUiComponent.ts`, `ui/interfaces/IUiContainer.ts`, `ui/interfaces/IUiContainerBase.ts`, `ui/interfaces/IUiEventAgent.ts`, `ui/interfaces/IUiImage.ts`, `ui/interfaces/IUiLabel.ts`, `ui/interfaces/IUiLayer.ts`, `ui/interfaces/IUiSizerInfo.ts`, `ui/interfaces/IUiSkinInfo.ts`, `ui/interfaces/IUiZoomableComponent.ts`, `ui/interfaces/IUiZoomableMap.ts` |
| Types（13） | `ui/types/UiAabbParams.ts`, `ui/types/UiCommonEventType.ts`, `ui/types/UiComponentType.ts`, `ui/types/UiHorizontalAlign.ts`, `ui/types/UiInputEventType.ts`, `ui/types/UiListener.ts`, `ui/types/UiSizerDimensionOptions.ts`, `ui/types/UiSizerHorizontalAlignOptions.ts`, `ui/types/UiSizerOptions.ts`, `ui/types/UiSizerVerticalAlignOptions.ts`, `ui/types/UiSkin.ts`, `ui/types/UiSkinAttrs.ts`, `ui/types/UiVerticalAlign.ts` |
| Utils（7） | `ui/utils/UiAabbCache.ts`, `ui/utils/UiEventAgent.ts`, `ui/utils/UiHelpers.ts`, `ui/utils/UiSizerHelpers.ts`, `ui/utils/UiSizerInfo.ts`, `ui/utils/UiSkinInfo.ts`, **`ui/utils/UiSkinAttrHelpers.ts`（新增）** |

#### C. 划入 `src/internalLegacy.ts` 的判定规则（共 447 个）

满足以下任一条件（且不在上述 A/B 保留集合中）即归入 Legacy：
1. `src/gamePanels/**`（3 个：`Dict.ts`、`Manager.ts`、`Types.ts`）
2. `src/FloatText.ts`
3. `src/uiBridges/Legacy*.ts`（`LegacyFloatText.ts`、`LegacyScenePanelSync.ts`、`LegacyUiBridgeAdapter.ts`、`LegacyUiShell.ts`）
4. `src/baseWar/view/BwWarHudCoordinator.ts`
5. `src/actionPlanners/ActionPlannerPanel.ts`
6. `src/changeLogs/ChangeLogPanel.ts`
7. 其余全部匹配 `/(^|\/)(view|views|panels)\//` 的文件（含 `LobbyModePanelHelpers.ts`、`WeModifyPanelHelpers.ts`、`WeConditionModifyPanel60.ts` 及所有 `*Panel.ts` / `*Page.ts` / `*Renderer.ts`）
8. 其余不在 B 集合中的 **60 个 `src/ui/` 文件**：
   - **Components（20）**：`UiButton.ts`, `UiCoInfo.ts`, `UiLayout.ts`, `UiLayoutBase.ts`, `UiList.ts`, `UiListItemRenderer.ts`, `UiMapInfo.ts`, `UiOpenableComponent.ts`, `UiPanel.ts`, `UiPlayerRuleRenderer.ts`, `UiProgressBar.ts`, `UiPromptedInput.ts`, `UiRadioButton.ts`, `UiScrollList.ts`, `UiScroller.ts`, `UiScrollerBase.ts`, `UiSwitch.ts`, `UiTab.ts`, `UiTabItemRenderer.ts`, `UiTextInput.ts`
   - **Interfaces（19）**：`IUiButton.ts`, `IUiCoInfo.ts`, `IUiLayout.ts`, `IUiLayoutBase.ts`, `IUiList.ts`, `IUiListItemRenderer.ts`, `IUiMapInfo.ts`, `IUiOpenableComponent.ts`, `IUiPanel.ts`, `IUiProgressBar.ts`, `IUiPromptedInput.ts`, `IUiRadioButton.ts`, `IUiScrollList.ts`, `IUiScroller.ts`, `IUiScrollerBase.ts`, `IUiSwitch.ts`, `IUiTab.ts`, `IUiTabItemRenderer.ts`, `IUiTextInput.ts`
   - **Types（15）**：`UiCoData.ts`, `UiCoInfoType.ts`, `UiInputEventListener.ts`, `UiItemTapEventData.ts`, `UiLayoutOptions.ts`, `UiLayoutOrientation.ts`, `UiListItemData.ts`, `UiMapInfoData.ts`, `UiOrientation.ts`, `UiPadding.ts`, `UiPointerEventListener.ts`, `UiRadioButtonData.ts`, `UiScrollerOptions.ts`, `UiSkinState.ts`, `UiTabData.ts`
   - **Utils（6）**：`UiLayoutHelpers.ts`, `UiScrollSpring.ts`, `UiSkinHelpers.ts`, `UiSlidingNumber.ts`, `UiSpring.ts`, `UiTrackPad.ts`

> 合计：$387\ (\text{规则 1–7}) + 60\ (\text{规则 8}) = 447$ 个 Legacy 模块；Core 合计 $1277 - 447 + 1 = 831$ 个模块。

---

### 3.2 M1 详细设计（清零 6 处 Core→Legacy 泄漏）

1. **`src/baseWar/view/BwCursorView.ts`**
   - 将导入列表中的 `FloatText`、`GamePanels_Dict`、`GamePanels_Manager` 替换为 `UiBridges_AppUiBridge`。
   - 将 5 处 Toast 调用改为桥接调用（行号以实施时实际搜索结果为准）：
     - ~L370：`FloatText.showLang(Lang_TextType.TextType.A0421)` → `UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0421)`
     - ~L376：`FloatText.showLang(Lang_TextType.TextType.A0273)` → `UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0273)`
     - ~L386：`FloatText.showLang(Lang_TextType.TextType.A0422)` → `UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0422)`
     - ~L393：`FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0304))` → `UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0304))`
     - ~L457：`FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0034))` → `UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0034))`
   - 将 1 处确认弹窗调用改为桥接调用：
     - ~L460：`GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, { ... })` → `UiBridges_AppUiBridge.showConfirm({ ... })`

2. **`src/ui/components/UiLayer.ts`、`src/ui/interfaces/IUiLayer.ts` 与 `src/ui/interfaces/IUiComponent.ts`**
   - 全仓扫描已确认 `closeAllPanels(...)` 为 **0 调用死方法**，直接删除 `IUiLayer.closeAllPanels` 接口签名和 `UiLayer.closeAllPanels` 方法实现。
   - 在 `src/ui/interfaces/IUiComponent.ts` 的 `IUiComponent` 接口中新增可选方法 `resize?(width: number, height: number): void;`。
   - 将 `UiLayer.resize(width, height)` 中遍历子节点时的 `const cls = Ui_Components_UiPanel.UiPanel; ... if (child instanceof cls) { child.resize(width, height); }` 替换为 `for (const child of this.getUiChildren()) { child.resize?.(width, height); }`，并彻底移除 `UiLayer.ts` 与 `IUiLayer.ts` 中的 `Ui_Components_UiPanel`、`Ui_Interfaces_IUiPanel` 导入（全仓 `src/ui/` 下仅 `UiLayer` 与 `UiPanel` 实现了 `resize`，且 `UiLayer` 不会嵌套在另一层 `UiLayer` 下，运行时行为与原 `instanceof UiPanel` 等价）。

3. **新增 `src/ui/utils/UiSkinAttrHelpers.ts`（留在 Core）**
   - 从 `src/ui/utils/UiSkinHelpers.ts` 原样抽离以下 3 个纯函数：
     - `getRevisedAttrValue`
     - `commonLoadSkinAttrs`
     - `commonLoadSkinAttrsForSizer`
   - 依赖严格限定在 Core 模块内：
     - `Helpers_Misc`
     - `Ui_Components_UiContainerBase`
     - `type Ui_Interfaces_IUiComponent`
     - `type Ui_Types_UiSkinAttrs`
     - `Ui_Utils_UiSizerHelpers`
   - 在 `src/internal.ts` 中的导出位置必须位于 `Ui_Components_UiContainerBase` 与 `Ui_Utils_UiSizerHelpers` 之后，且位于其消费者（`UiContainerBase` / `UiImage` / `UiLabel`）之前或与既有顺序兼容（注意三个函数均在运行时方法体内调用，无模块顶层 eager 执行，避免 TDZ）。

4. **更新 Core UI 消费者与 `UiSkinHelpers.ts` 兼容透传**
   - 将以下 3 个 Core 组件中的 `Ui_Utils_UiSkinHelpers` 导入及全部引用替换为 `Ui_Utils_UiSkinAttrHelpers`：
     - `src/ui/components/UiContainerBase.ts`（2 处）
     - `src/ui/components/UiImage.ts`（15 处）
     - `src/ui/components/UiLabel.ts`（23 处）
   - 在 `src/ui/utils/UiSkinHelpers.ts` 中改为导入 `Ui_Utils_UiSkinAttrHelpers`，删除本地重复实现，并透传导出：
     ```ts
     export const getRevisedAttrValue = Ui_Utils_UiSkinAttrHelpers.getRevisedAttrValue;
     export const commonLoadSkinAttrs = Ui_Utils_UiSkinAttrHelpers.commonLoadSkinAttrs;
     export const commonLoadSkinAttrsForSizer = Ui_Utils_UiSkinAttrHelpers.commonLoadSkinAttrsForSizer;
     ```
   - 由此确保所有迁入 `internalLegacy.ts` 的 60 个 UI 控件（`UiButton`、`UiTextInput`、`UiList`、`UiTab` 等）零内部逻辑修改。

5. **已确认无需修改的非模块匹配（避免误伤）**
   - `src/graphics/Constants.ts`（L29）：`DisplayLayerId.FloatText` 枚举成员名。
   - `src/stages/StageManager.ts`（L45）：`Graphics_Constants.DisplayLayerId.FloatText` 枚举使用。
   - `src/networks/Manager.ts`（L207、L357、L411、L423、L425）：均为被注释掉的历史代码。

---

### 3.3 M2 详细设计（双 Barrel 拆分与 AST Codemod）

1. **`src/internal.ts`**
   - 保持现有注释头不变，新增 `export * as Ui_Utils_UiSkinAttrHelpers from "./ui/utils/UiSkinAttrHelpers.ts";`。
   - 移除 §3.1 C 定义的全部 **447 条** Legacy `export * as ...` 行，其余 **830 条**导出严格保持原相对顺序不变。

2. **`src/internalLegacy.ts`**
   - 顶部统一重导出 Core：
     ```ts
     // Legacy UI barrel: re-exports core + board modules and adds all legacy panels/widgets.
     // Export order is significant: eager dependencies must precede their consumers.
     export * from "./internal.ts";
     ```
   - 紧随其后**严格按原 `src/internal.ts` 中的相对顺序**写入全部 447 条 Legacy `export * as ...` 声明（保证如 `UiOpenableComponent` → `UiPanel` → `*Panel`、`UiLayoutBase` → `UiLayout`、`UiScrollerBase` → `UiScroller` / `UiScrollList`、`UiListItemRenderer` → `*Renderer` 的类继承顺序零 TDZ 错误）。

3. **TypeScript AST Codemod（改写 447 个 Legacy 文件的 barrel 路径）**
   - 编写一次性 Node + `typescript` AST 脚本（**放置于仓库外部目录**，如系统临时目录或 scratch 目录，验收完成后删除）。
   - 对每个属于 $L$ 的 `.ts` 文件，查找其顶层 `ImportDeclaration` / `ExportDeclaration` 中解析结果等于 `src/internal.ts` 的 `moduleSpecifier`，将其文件名替换为 `internalLegacy.ts`，严格保留原有相对层级（例如 `./internal.ts` → `./internalLegacy.ts`、`../internal.ts` → `../internalLegacy.ts`、`../../internal.ts` → `../../internalLegacy.ts`）。
   - 仅改写字符串字面量路径，不重新格式化整文件，确保最小 diff 且符合现有 ESLint 风格（4 空格缩进、双引号、尾逗号、分号）。

---

### 3.4 M3 详细设计（`Main.ts` 动态加载与 Vite 8 构建验证）

1. **`src/Main.ts` 改造**
   - 保留同步设置 `#logoCon` 背景图逻辑（零首帧白屏/闪烁回归）。
   - 移除静态 `import { UiBridges_LegacyUiShell } from "./internal.ts";`。
   - 新增异步引导函数 `bootstrapLegacy()`，动态执行 `const { UiBridges_LegacyUiShell } = await import("./internalLegacy.ts");` 并调用 `await UiBridges_LegacyUiShell.startLegacyApp();`。
   - 包裹 `try / catch`：若动态 chunk 加载失败（例如弱网或部署更新后 chunk 404），记录 `console.error` 并在 `#loadingTxt` 渲染可读错误文案与可点击的 Retry 按钮（点击后禁用按钮并重新调用 `bootstrapLegacy()`，体验对齐 `LegacyUiShell._waitForLegacyUiReadyWithRetry`）。
   - 符合 `eslint.config.ts` 规范。

2. **Vite 8（Rolldown）分包验证说明（不改 `vite.config.ts`）**
   - 在当前仍为单一 Legacy 入口阶段，如果 `Main.ts` **完全不静态引用** `src/internal.ts`，Vite 8（Rolldown）的默认分包算法可能将 `internal.ts` 与 `internalLegacy.ts` 合并进同一个动态 chunk；如果未来 React 入口静态引用了 `src/internal.ts`，打包器就会自然把 `internalLegacy.ts` 拆为独立的 async chunk。
   - 本次 M3 执行 `npm run build` 后，记录并检查 `dist/assets/` 下产出的 JS chunk 文件清单、各自体积与关键符号分布（验证入口 `Main` chunk 极其轻量，且动态 `import("./internalLegacy.ts")` 在产物中确实生成了独立异步加载语句、无构建报错或循环警告）。
   - **不要**为了强制命名 chunk 而修改 `vite.config.ts`。

---

### 3.5 M4 详细设计（测试加载器、双 Barrel AST 守卫与规范文档）

1. **测试加载器**
   - `tests/helpers/load-modules.mjs`：
     - 保持 `loadInternalModules(globals = {})` 仅加载 `src/internal.ts`（使 70+ 纯核心单测直接脱钩 447 个旧面板）。
     - 新增 `loadLegacyInternalModules(globals = {})`，内部复用 `loadModules(fileURLToPath(new URL('../../src/internalLegacy.ts', import.meta.url)), { ... })`（与 `loadInternalModules` 保持相同默认 DOM mock）。
   - `tests/module-loader.mjs`：无需改动 API，需要 Legacy 的测试直接调用 `loadModules('internalLegacy.ts')` 即可。

2. **全仓 25 个涉及 Legacy 符号/路径的测试文件分类盘点**

   实施前已在当前仓内全量扫描确认以下 **25 个测试文件**提及了 $L$ 中的命名空间或路径，按实际依赖性质分两类处理：

   - **第一类：运行时需要加载 Legacy 模块（切换至 `loadLegacyInternalModules()` 或 `loadModules('internalLegacy.ts')`）**：
     - `tests/app-core-bootstrap.test.mjs`（引用 `UiBridges_LegacyUiBridgeAdapter`、`UiBridges_LegacyScenePanelSync`、`BaseWar_View_BwWarHudCoordinator` 等）
     - `tests/app-scene-store.test.mjs`（引用 `GamePanels_Dict`、`GamePanels_Manager`、`UiBridges_LegacyScenePanelSync`）
     - `tests/board-camera-bridge.test.mjs`（加载/引用 `BwUnitActionsPanel.ts` 等）
     - `tests/bw-war-hud-coordinator.test.mjs`（引用 `GamePanels_Dict`、`GamePanels_Manager`、`BwWarHudCoordinator.ts`）
     - `tests/common-input-panel.test.mjs`（引用 `FloatText`、`Ui_Components_UiPanel`、`CommonInputPanel.ts`）
     - `tests/internal-modules.test.mjs`（原 L69–76 实例化了 `UiScroller` 和 `UiLayout`，需拆分为 Core 与 Legacy 两段初始化测试）
     - `tests/map-preview-actions.test.mjs`（引用 `CommonShowMapPanel.ts` / `Ui_Components_UiPanel`）
     - `tests/panel-override-registry.test.mjs`（引用 `GamePanels_Dict`、`GamePanels_Manager`、`Ui_Components_UiPanel` 等）
     - `tests/roguelike-m5-ui.test.mjs`（引用 `GamePanels_*`、`Ui_Components_UiPanel`、`Ui_Components_UiListItemRenderer` 等）
     - `tests/roguelike-m6-regression.test.mjs`（引用 `GamePanels_*`、`FloatText`、`Ui_Components_UiPanel` 等）
     - `tests/roguelike-map-validation.test.mjs`（引用 `GamePanels_*`、`FloatText`、`Ui_Components_UiPanel` 等）
     - `tests/roguelike-stage-branching.test.mjs`（引用 `GamePanels_*`、`FloatText`、`Ui_Components_UiPanel` 等）
     - `tests/spw-player-talent-panel.test.mjs`（引用 `GamePanels_*`、`SpwPlayerTalentPanel`、`CommonCoListPanel.ts`）
     - `tests/talent-draw-in-battle.test.mjs`（引用 `GamePanels_*`、`Ui_Components_UiPanel` 等）
     - `tests/ui-bridges.test.mjs`（引用 `GamePanels_*`、`FloatText`、`Ui_Components_UiPanel` 等）
     - `tests/ui-text-input-mobile.test.mjs`（引用 `Ui_Utils_UiSkinHelpers`、`UiTextInput.ts`）
     - `tests/war-session-controller.test.mjs`（引用 `FloatText`、`HrwTopPanel.ts`、`MeTopPanel.ts`）
   - **第二类：仅做静态源码/正则检查或误命中（实施时逐个复核，多数无需切 loader，保持 `loadInternalModules()` 即可）**：
     - `tests/infra-egret-boundary.test.mjs`（检查禁用的 UI/host 标识符字符串；需复核新增 `UiSkinAttrHelpers.ts` 等不受误报，且边界扫描仍正确覆盖）
     - `tests/board-view-transform-storage.test.mjs`（核查 `FloatText` 命中是否仅为 mock / 字符串 / 断言）
     - `tests/visual-assets-color-tokens.test.mjs`（同上）
     - `tests/visual-assets-icon-layers.test.mjs`（同上）
     - `tests/co-skill-attack-range.test.mjs`（引用路径 `common/view/CommonDamageCalculatorPanel.ts`，若运行时通过 `module` 加载则切至 Legacy loader）
     - `tests/co-skill-self-unit-conditions.test.mjs`（同上）
     - `tests/co-skill-weather-immunity.test.mjs`（同上）
     - `tests/notifications-dispatcher.test.mjs`（核查 `Ui_Types_UiInputEventListener` / `Ui_Types_UiPointerEventListener` 是否仅为类型/文本命中）

   > 实施准则：**优先跑通测试验证实际报错**，对于纯 Core 测试（如误命中字符串或仅 mock 了 `FloatText` 的用例），尽量保持 `loadInternalModules()` 而不要无谓退回 `loadLegacyInternalModules()`。

3. **升级 `tests/internal-modules.test.mjs` 为双 Barrel AST 守卫**
   - 保留现有 `tile modules expose concrete classes without the removed interfaces` 断言。
   - 替换/升级单 barrel 断言为以下 4 条严格规则（**本次不添加任何未来 React 目录豁免**）：
     1. **语法规范**：
        - `src/internal.ts` 中每条语句必须为 `export * as <ns> from "./<rel>.ts";`。
        - `src/internalLegacy.ts` 中**首条语句**必须为 `export * from "./internal.ts";`，其余每条语句必须为 `export * as <ns> from "./<rel>.ts";`。
     2. **完备性与互斥性**：
        - `coreFiles ∩ legacyFiles === ∅`；
        - `coreFiles ∪ legacyFiles` 覆盖 `src/` 下除 `proto/`、`.d.ts`、`Main.ts`、`internal.ts`、`internalLegacy.ts` 外的全部 `.ts` 文件（缺失或重复均失败）。
     3. **Core 严格零反向依赖（含 `import type`）**：
        - `coreFiles` 中每个文件内的全部本地 `.ts` `ImportDeclaration` / `ExportDeclaration`（排除 `src/proto/`）必须严格解析到 `src/internal.ts`（禁止指向 `src/internalLegacy.ts` 或兄弟模块）；
        - 扫描 `coreFiles` 的 TS AST 标识符（跳过属性名/注释，仅校验真实标识符引用）或导入命名空间绑定，确认**零引用** `legacyNamespaces`（包括 `import type` 形式）。
     4. **Legacy 单入口约束**：
        - `legacyFiles` 中每个文件内的全部本地 `.ts` `ImportDeclaration` / `ExportDeclaration`（排除 `src/proto/`）必须严格解析到 `src/internalLegacy.ts`（禁止直接指向 `src/internal.ts` 或兄弟模块）；
        - 验证 `src/Main.ts` 不再静态导入 `internal.ts` 或 `internalLegacy.ts` 中的 Legacy UI 符号（允许动态 `import("./internalLegacy.ts")`）。
   - 拆分原生 ESM 初始化测试为两个独立 `test(...)`：
     - Core 初始化：`loadInternalModules()` → 验证 `UiContainer`、`UiLabel`、`SingleFreeWars_War`、`ReplayWar_Model_RwWar`、`Helpers_GameFlow` 正常实例化且不含 `GamePanels_Dict` / `UiPanel`；
     - Legacy 初始化：`loadLegacyInternalModules()` → 验证 `UiScroller`、`UiLayout`、`UiPanel`、`GamePanels_Dict` 正常实例化与继承。

4. **规范文档同步更新**
   - `AGENTS.md`：更新 `Client Conventions` 第一条，明确双 barrel 分工（Core/Board 实现走 `src/internal.ts`；Legacy 面板/旧 UI 控件走 `src/internalLegacy.ts`；严禁 Core 反向依赖 `internalLegacy.ts` 或新面板加回 `internal.ts`）。
   - `.agents/skills/tinywars-local-dev/SKILL.md`：同步补充 `loadLegacyInternalModules()` 的使用场景与双 barrel 测试说明。

---

## 4. 分里程碑实施与验收清单（M1–M4）

### M1 — 清理 Core→Legacy 泄漏与拆出 `UiSkinAttrHelpers.ts`
- **改动文件**：
  - `src/baseWar/view/BwCursorView.ts`
  - `src/ui/components/UiLayer.ts`
  - `src/ui/interfaces/IUiLayer.ts`
  - `src/ui/interfaces/IUiComponent.ts`
  - `src/ui/utils/UiSkinAttrHelpers.ts`（新增）
  - `src/ui/components/UiContainerBase.ts`
  - `src/ui/components/UiImage.ts`
  - `src/ui/components/UiLabel.ts`
  - `src/ui/utils/UiSkinHelpers.ts`
  - `src/internal.ts`（仅注册 `Ui_Utils_UiSkinAttrHelpers`）
- **验证命令**：
  - `npm run check`
  - `npx eslint src/ui/utils/UiSkinAttrHelpers.ts src/baseWar/view/BwCursorView.ts src/ui/components/UiLayer.ts src/ui/interfaces/IUiLayer.ts src/ui/interfaces/IUiComponent.ts src/ui/components/UiContainerBase.ts src/ui/components/UiImage.ts src/ui/components/UiLabel.ts src/ui/utils/UiSkinHelpers.ts`
  - `node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/ui-bridges.test.mjs tests/ui-text-input-mobile.test.mjs`
- **验收标准**：`tsc --noEmit` 与 ESLint 通过；Core 模块对 §3.1 C 的 447 个 Legacy 命名空间引用数降为 **0**。

### M2 — 拆分 `src/internalLegacy.ts` 与批量迁移 Legacy 导入路径
- **改动文件**：
  - `src/internal.ts`（移除 447 条 Legacy 导出，保留 831 条 Core 导出）
  - `src/internalLegacy.ts`（新增：`export * from "./internal.ts";` + 447 条原序 Legacy 导出）
  - 447 个 Legacy `.ts` 文件（仅替换 barrel 相对路径为 `internalLegacy.ts`）
  - `src/Main.ts`（M2 阶段暂可先切路径以保证中间态可编译，M3 再改动态 `import()`）
- **验证命令**：
  - `npm run check`
  - 确认临时 codemod 脚本已删除且未污染仓库
- **验收标准**：`tsc --noEmit` 全仓零错误；`git diff` 中除 barrel 拆分外无非预期的业务逻辑改动。

### M3 — `Main.ts` 动态加载 `internalLegacy.ts` 与 Vite 8 构建验证
- **改动文件**：
  - `src/Main.ts`
- **验证命令**：
  - `npm run check`
  - `npx eslint src/Main.ts`
  - `npm run build`
  - 检查 `dist/assets/` 下 JS chunk 列表与动态 import 产物
- **验收标准**：`Main.ts` 不含静态 `internalLegacy.ts` / `LegacyUiShell` 导入；失败路径具备 `#loadingTxt` 重试按钮；`npm run build` 成功且无循环依赖异常。

### M4 — 测试加载器、双 Barrel AST 守卫与文档规范同步
- **改动文件**：
  - `tests/helpers/load-modules.mjs`
  - `tests/internal-modules.test.mjs`
  - §3.5 列出的需切换 loader 的测试文件（按实际运行报错精准最小改动）
  - `AGENTS.md`
  - `.agents/skills/tinywars-local-dev/SKILL.md`
- **验证命令（全量收口）**：
  - `npm run check`
  - `npx eslint src/Main.ts src/ui/utils/UiSkinAttrHelpers.ts tests/helpers/load-modules.mjs tests/internal-modules.test.mjs`
  - `npm test`
  - `npm run build`
- **验收标准**：全部单测（`npm test`）、类型检查（`npm run check`）、生产构建（`npm run build`）全部通过；`tests/internal-modules.test.mjs` 的双 Barrel 4 条守卫全部通过；`tests/infra-egret-boundary.test.mjs` 全部通过。

---

## 5. 风险、踩坑点与后续演进衔接

1. **ESM 导出顺序与 TDZ 风险**：
   - `src/internalLegacy.ts` 必须严格沿用原 `src/internal.ts` 的相对导出顺序，切勿按字母重新排序。重点关注：`UiOpenableComponent` → `UiPanel` → 各业务 Panel，`UiLayoutBase` → `UiLayout`，`UiScrollerBase` → `UiScroller` / `UiScrollList`，`UiListItemRenderer` → 各 `*Renderer`。
   - `UiSkinAttrHelpers.ts` 在 `src/internal.ts` 中需放在 `Ui_Components_UiContainerBase` 与 `Ui_Utils_UiSizerHelpers` 之后，且其内部不存在模块顶层 eager 调用。
2. **`export * from "./internal.ts";` 在 Node VM loader 中的兼容性**：
   - `tests/helpers/load-modules.mjs` 与 `tests/module-loader.mjs` 均基于 `vm.SourceTextModule` 手工 `link` 模块；实施 M4 时必须重点验证 `export * from "./internal.ts";` 的命名空间透传与 `evaluate()` 顺序无异常。
   - `tests/internal-modules.test.mjs` 检查 `internalLegacy.ts` 语句格式时，必须显式放行首条 `export * from "./internal.ts";` 语句。
3. **ESLint 严格格式规则**：
   - 仓库 [eslint.config.ts](../../eslint.config.ts) 启用了 `object-shorthand: "never"`、`key-spacing`（冒号对齐）、4 空格缩进、双引号、多行尾逗号、`brace-style: 1tbs`。所有新增或手改文件（如 `UiSkinAttrHelpers.ts`、`Main.ts`、测试文件）在验收前必须执行 `npx eslint <touched-files>`。
4. **临时 Codemod 脚本清理**：
   - M2 批量修改 447 个文件导入路径的一次性 AST 脚本必须放置在仓库目录之外（如系统临时目录或 scratch 目录），验收通过后立即删除，严禁遗留或提交进仓库。
5. **与后续阶段的衔接**：
   - 完成本规格后，正式引入 React + Tailwind 时只需在 `tests/internal-modules.test.mjs` 为新 React 目录（如届时确定为 `src/webUi/` 或 `src/react/`）增补一条目录豁免规则，允许其按标准 ESM 互引并静态只依赖 `src/internal.ts`；仅在兜底未迁移旧面板时动态 `import("./internalLegacy.ts")`，此时 Vite 8 会天然将 Legacy UI 切分为独立 async chunk。
   - 待首批纯 React 页面（如 Login + Lobby）落地且确有首屏进一步瘦身需求时，再按档位 2 将 `Egret_*` 与棋盘 `*View` 拆分至独立 `internalBoard.ts`。
