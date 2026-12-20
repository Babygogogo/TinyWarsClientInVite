# TinyWars 视觉资产基础设施（`src/visualAssets/`）技术规格书

> **文档用途**：本文档为 TinyWars **无 React 前置阶段**「视觉资产基础设施」的唯一权威技术规格与实施蓝图（零 React / Tailwind / Egret 依赖）。后续任意开发会话只需结合仓库根目录 `AGENTS.md` 与 `.agents/skills/tinywars-local-dev` 阅读本文档，即可按里程碑 **M1–M5** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：本文档**仅**规范 `VisualAssets_SpriteManifest`、`VisualAssets_ColorTokens`、`VisualAssets_TileIconLayers`、`VisualAssets_UnitIconLayers`、`VisualAssets_IconLayerResolver`、`Helpers_ImageSource` 可选 `resolutionId` 扩展、`Tiles_TileView` / `Units_UnitView` 单一数据源接入、`src/internal.ts` 导出及 `tests/infra-egret-boundary.test.mjs` 边界守护。**不**引入 React/Tailwind，**不**改动 `ResManager` / `Egret_Res`，**不**修改旧 Egret 面板视觉外观，**不**替换 `UiZoomableMap` 地图预览。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

在动手编码前，以下 6 条核心不变量必须全程严格遵守：

1. **集中目录与零 Egret / UI 依赖边界**：
   - 新建顶层 `src/visualAssets/` 目录，集中存放全部 5 个模块；所有实现导出均经 `src/internal.ts` 统一暴露（命名空间前缀 `VisualAssets_*`）。
   - 将 `'src/visualAssets/'` 加入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_PREFIXES`，并将 `'src/helpers/ImageSource.ts'` 加入 `BOUNDARY_EXACT`。
   - `src/visualAssets/**` 与 `src/helpers/ImageSource.ts` 严禁出现 `Egret_*`、`Ui_*`、`GamePanels_*`、`ResManager`、`Stages_*`、`FloatText`、`*_View_*`、`*_Views_*` 标识符（AST 守卫会扫描源码中**全部** `ts.isIdentifier`，包括 `import type` 中的标识符）。
2. **与 `ResManager` 完全独立并行共存**：
   - `VisualAssets_SpriteManifest` **不**修改 `src/ResManager.ts` 与 `src/egret/Res.ts`，**不**触碰 Egret `SheetProcessor` 或纹理生命周期缓存。
   - 网络下载复用浏览器 HTTP 缓存（同 URL 无重复流量），默认通过 `Helpers_AssetLoader.getAssetUrl()` 与标准 `globalThis.fetch` 加载资源；同时通过可注入 `SpriteAssetTransport` 接口支持 Node VM 单测（绕过 Vite 专属 `import.meta.glob`）与远期索引源替换。
3. **两阶段按需懒加载 + 宽容降级 + 失败可重试**：
   - 仓库实测数据：
     - `src/assets/resource/default.res.json` 约 **4.73 MB**，包含 **118 项资源**（`2` 张独立图 + `116` 份图集）与 **74,802 个 subkey**；
     - `116` 份图集 JSON 合计 **10.20 MB**（单张最大为 `tileObject_res02_ver01.json`，约 `1.17 MB`）；
     - `common.json` 与 `common2.json` 存在**同前缀跨图集**拆分（例如 `c04_t10_s04/05` 在 `common.json`，`c04_t10_s00~03` 在 `common2.json`），**严禁**跳过 `default.res.json` 靠硬编码前缀路由图集。
   - **阶段 1（索引初始化）**：异步拉取 `resource/default.res.json`，构建 `spriteKey -> sheetName`、`sheetName -> sheetVirtualPath` 与 `imageName -> imageVirtualPath` 内存索引。
   - **阶段 2（图集按需加载）**：查询具体 `spriteKey` 时再按需 fetch 并缓存对应单个图集 JSON，解析全部帧坐标后写入帧表。
   - **宽容降级与可重试**：运行时遇到空串、未知 key、网络抖动、HTTP 非 2xx 或 JSON 解析失败时，返回 `null` 并调用 `Logger.warn`，**绝不**抛未捕获异常触发 `AppCore` 全局 `unhandledrejection` 报错弹窗；同 sheet 并发请求共享同一个 in-flight Promise，**失败时必须立即移除 in-flight 占位**以便后续调用自动重试。
   - **开发期严检**：拼写错误由 Node 自动化测试直接校验 `TileIconLayers` / `UnitIconLayers` 生成的所有 key 真实存在于仓库 `default.res.json` 与对应图集 JSON 中。
4. **三类图源统一归一化**：
   - (a) **116 份图集子图**：实测全部图集 JSON 结构统一为 `{ file, frames }`、无 `scale9grid`、图片扩展名为 `.webp` 或 `.png`；其中 **52,299 帧**含 `offX/offY/sourceW/sourceH`，**22,503 帧**省略上述字段。解析时必须统一归一化为 `offX = 0, offY = 0, sourceW = w, sourceH = h`；
   - (b) **2 张 `default.res.json` 独立图**：`bg_001`、`bg_002`；
   - (c) **85 张不在 `default.res.json` 中的直接路径图**：如 `resource/assets/texture/background/dialogueBackground0001.png`（由 `Helpers_ImageSource.getBigDialogueBackgroundImage` 等函数返回）。
5. **权威基准色采样 + CSS Variable 契约沉淀进代码**：
   - `VisualAssets_ColorTokens` 覆盖 `ForceSkin (SkinId 0..8)`、`CoForce (1..6)`、`UserOnlineState ("online" | "away" | "offline")` 与通用语义色（对接 `Graphics_Constants.ColorValue`）。
   - 基准色在 **M2** 从 `src/assets/resource/assets/texture/common/uncompressed.webp` 对应帧像素精确采样，并校对文字可读性（WCAG 对比度）。
   - 语义槽位与 CSS Variable 映射函数（`getForceSkinCssVars` / `getCoForceCssVars`）直接固化在 `ColorTokens.ts` 源码和单测中——后续即便删除本文档，React + Tailwind 阶段仍可直接读取代码，零信息丢失。
   - 旧 `Helpers_ImageSource` 贴图名返回函数（`getCoHeadFrame`、`getSkinCircle`、`getSkinButtonBackground` 等）与旧 Egret 面板外观保持不动。
6. **Tile / Unit 叠层纯函数为唯一真相源（Single Source of Truth）**：
   - 底层纯函数严格零全局隐式依赖：分辨率（`resolutionId`）、纹理版本（`version`）、动画 tick（`tileAnimationTick` / `unitAnimationTick` / `stateIndicatorTick`）、翻转（`isFlippedX`）、闪烁（`showFlash`）均作为显式参数传入。
   - 同时拆出细粒度规则函数供现有 `Tiles_TileView` 与 `Units_UnitView` 直接复用（支持可选 cacheResolver 回调继续复用 `Common_Model_CommonModel.getCached*` 字符串缓存），确保棋盘与未来 React UI 100% 一致，且热路径不新增多余每帧数组分配。

---

## 2. 总体架构与模块依赖图

### 2.1 模块依赖与消费关系

```mermaid
flowchart LR
    subgraph Infra["既有基础设施 (零 Egret)"]
        AssetLoader["Helpers_AssetLoader"]
        Logger["Logger"]
        GraphicsConst["Graphics_Constants / Utils"]
        ForceSkinsConst["ForceSkins_Constants"]
        UnitsConst["Units_Constants"]
        CoSkillsConst["CoSkills_Constants"]
        ImageSource["Helpers_ImageSource\n(扩展可选 resolutionId?)"]
    end

    subgraph VisualAssets["src/visualAssets/ (零 Egret / 零 UI)"]
        SpriteManifest["SpriteManifest\n(两阶段按需图集索引)"]
        ColorTokens["ColorTokens\n(语义色 + CSS Vars)"]
        TileLayers["TileIconLayers\n(5 层规则纯函数)"]
        UnitLayers["UnitIconLayers\n(4 层 + 10 类角标纯函数)"]
        LayerResolver["IconLayerResolver\n(可选批量解析 helper)"]
    end

    subgraph LegacyViews["既有 Egret 棋盘视图 (复用规则)"]
        TileView["Tiles_TileView"]
        UnitView["Units_UnitView"]
    end

    subgraph FutureReact["未来 React + Tailwind Shell"]
        ReactSprite["GameSprite / TileIcon / UnitIcon"]
        TailwindTheme["Tailwind Theme / CSS Vars"]
    end

    SpriteManifest --> AssetLoader
    SpriteManifest --> Logger
    ColorTokens --> ForceSkinsConst
    ColorTokens --> GraphicsConst
    TileLayers --> GraphicsConst
    TileLayers --> ForceSkinsConst
    TileLayers --> ImageSource
    UnitLayers --> GraphicsConst
    UnitLayers --> CoSkillsConst
    UnitLayers --> UnitsConst
    UnitLayers --> ImageSource
    LayerResolver --> SpriteManifest

    TileView -->|"细粒度规则 + CommonModel 缓存"| TileLayers
    UnitView -->|"细粒度规则 + CommonModel 缓存"| UnitLayers

    ReactSprite --> SpriteManifest
    ReactSprite --> TileLayers
    ReactSprite --> UnitLayers
    ReactSprite --> LayerResolver
    TailwindTheme --> ColorTokens
```

### 2.2 文件清单与 `src/internal.ts` 导出位置

| 文件路径 | `internal.ts` 别名 | 核心职责 | 运行时直接依赖 |
|---|---|---|---|
| `src/visualAssets/SpriteManifest.ts` | `VisualAssets_SpriteManifest` | 两阶段懒加载图集索引、三类图源统一归一化、可注入 `SpriteAssetTransport` | `Helpers_AssetLoader`, `Logger` |
| `src/visualAssets/IconLayerResolver.ts` | `VisualAssets_IconLayerResolver` | 批量预加载并将 `SpriteLayerSpec[]` 映射为携带 `SpriteDescriptor \| null` 的结果数组 | `VisualAssets_SpriteManifest` |
| `src/visualAssets/ColorTokens.ts` | `VisualAssets_ColorTokens` | `ForceSkin (0..8)` / `CoForce (1..6)` / `OnlineState` / 语义色 Token、`hexToRgbNumber` 与 CSS Variable 映射 | `ForceSkins_Constants`, `Graphics_Constants` |
| `src/visualAssets/TileIconLayers.ts` | `VisualAssets_TileIconLayers` | 地形 5 层叠层规则与细粒度 `resolve*` 纯函数（对齐 `Tiles_TileView`） | `ForceSkins_Constants`, `Graphics_Constants`, `Graphics_Utils`, `Helpers_ImageSource`（`build*WithCurrentSettings` 函数体内惰性引用 `Common_Model_CommonModel`、`Users_Model`） |
| `src/visualAssets/UnitIconLayers.ts` | `VisualAssets_UnitIconLayers` | 单位 4 层叠层、锚点翻转与 10 类角标顺序纯函数（对齐 `Units_UnitView`） | `CoSkills_Constants`, `Graphics_Constants`, `Graphics_Utils`, `Helpers_ImageSource`, `Units_Constants`（`build*WithCurrentSettings` 函数体内惰性引用 `Common_Model_CommonModel`、`Users_Model`） |

**`src/internal.ts` 导出顺序约束**（基于当前实测行号）：

- 现有依赖位置：`Logger`（17）、`Helpers_AssetLoader`（21）、`Graphics_Constants`（30）、`Players_Constants`（177）、`CoSkills_Constants`（242）、`Common_Model_CommonModel`（303）、`ForceSkins_Constants`（488）、`Graphics_Utils`（510）、`Helpers_ImageSource`（524）、`Tiles_TileViewData`（776）、`Tiles_TileView`（777）、`Units_Constants`（784）、`Units_UnitView`（921）、`Units_UnitViewData`（922）、`Users_Model`（931）。
- 推荐插入位置：
  - `VisualAssets_SpriteManifest`、`VisualAssets_IconLayerResolver`、`VisualAssets_ColorTokens`、`VisualAssets_TileIconLayers`：紧跟 `Helpers_ImageSource`（第 524 行）之后、且在 `Tiles_TileView`（第 777 行）之前；
  - `VisualAssets_UnitIconLayers`：紧跟 `Units_Constants`（第 784 行）之后、且在 `Units_UnitView`（第 921 行）之前。
- `TileIconLayers` / `UnitIconLayers` 对 `Tiles_TileViewData.ITileViewData` / `Units_UnitViewData.IUnitViewData` **仅使用 `import type`**，不产生运行时顺序环。
- 改完后必须通过 `npm run testEgretCircleRef` 校验无循环引用。

---

## 3. `VisualAssets_SpriteManifest` 详细设计（`src/visualAssets/SpriteManifest.ts`）

### 3.1 完整 TypeScript 类型契约

```ts
export interface SpriteSheetFrameDescriptor {
    readonly kind       : "sheetFrame";
    readonly key        : string;
    readonly sheetName  : string;
    readonly sheetUrl   : string;
    readonly imageUrl   : string;
    readonly x          : number;
    readonly y          : number;
    readonly w          : number;
    readonly h          : number;
    readonly offX       : number;
    readonly offY       : number;
    readonly sourceW    : number;
    readonly sourceH    : number;
}

export interface StandaloneImageDescriptor {
    readonly kind       : "standaloneImage";
    readonly key        : string;
    readonly imageUrl   : string;
}

export type SpriteDescriptor = SpriteSheetFrameDescriptor | StandaloneImageDescriptor;

export interface SpriteAssetTransport {
    resolveAssetUrl : (virtualPath: string) => string;
    fetchJson       : <T>(url: string) => Promise<T | null>;
}
```

内部解析 `default.res.json` 与图集 JSON 的结构类型：

```ts
interface DefaultResEntry {
    name     : string;
    type     : string;
    url      : string;
    subkeys? : string;
}

interface DefaultResConfig {
    resources : DefaultResEntry[];
}

interface RawSheetFrame {
    x        : number;
    y        : number;
    w        : number;
    h        : number;
    offX?    : number;
    offY?    : number;
    sourceW? : number;
    sourceH? : number;
}

interface RawSheetConfig {
    file   : string;
    frames : Record<string, RawSheetFrame>;
}
```

### 3.2 路径归一化与三类图源解析规则

1. **常量与默认 Transport**：
   - `DEFAULT_RES_VIRTUAL_PATH = "resource/default.res.json"`
   - `RES_ROOT_PREFIX = "resource/"`
   - 默认 `transport`：
     - `resolveAssetUrl`: `(virtualPath) => Helpers_AssetLoader.getAssetUrl(virtualPath)`
     - `fetchJson`: 调用 `globalThis.fetch(url)`，若 `!response.ok` 则 `Logger.warn` 并返回 `null`；异常捕获后 `Logger.warn` 并返回 `null`。
2. **`default.res.json` 资源条目路径**：
   - 条目 `url` 相对 `resource/`（如 `assets/texture/co/coHead.json` → `resource/assets/texture/co/coHead.json`）；
   - `type === "sheet"` 时：记录 `sheetVirtualPathByName.set(entry.name, fullVirtualPath)`；按逗号切分 `entry.subkeys`（过滤空串与首尾空白），逐一写入 `sheetNameByKey.set(subkey, entry.name)`；
   - `type === "image"` 时：记录 `imageVirtualPathByName.set(entry.name, fullVirtualPath)`（覆盖 `bg_001`、`bg_002`）。
3. **图集 JSON 内 `file` 字段路径**：
   - 从 `sheetVirtualPath` 提取目录前缀 `dir`（例如 `resource/assets/texture/co/`），拼接 `dir + sheetConfig.file` 得到贴图虚拟路径（如 `resource/assets/texture/co/coHead.webp`）；
   - 经 `transport.resolveAssetUrl(...)` 转为最终 `imageUrl`；若返回空串，视为该图集解析失败并 `Logger.warn`。
4. **直接路径图（Direct Path Image）判定**：
   - 当 `key` 未命中 `sheetNameByKey` 与 `imageVirtualPathByName` 时，若满足 `key.includes("/") || /\.(png|webp|jpg)$/i.test(key)`：
     - 调用 `transport.resolveAssetUrl(key)`；
     - 若返回非空 URL，返回冻结的 `StandaloneImageDescriptor { kind: "standaloneImage", key, imageUrl }`（并可写入独立图缓存）；
     - 否则 `Logger.warn` 并返回 `null`。
5. **帧字段归一化**：
   - `offX = frame.offX ?? 0`
   - `offY = frame.offY ?? 0`
   - `sourceW = frame.sourceW ?? frame.w`
   - `sourceH = frame.sourceH ?? frame.h`
   - 每个 `SpriteDescriptor` 使用 `Object.freeze(...)` 返回，防止调用方误改缓存。

### 3.3 状态机、并发去重与导出 API

```ts
export function setAssetTransport(transport: SpriteAssetTransport | null): void;
export function resetForTest(): void;

export function ensureInitialized(): Promise<boolean>;
export function isInitialized(): boolean;

export function hasKey(key: string): boolean;
export function getSheetNameForKey(key: string): string | null;

export function getLoadedSprite(key: string): SpriteDescriptor | null;
export function resolveSpriteAsync(key: string): Promise<SpriteDescriptor | null>;

export function preloadSheets(sheetNames: readonly string[]): Promise<void>;
export function preloadSpriteKeys(keys: readonly string[]): Promise<void>;
```

关键行为约定：

- **`ensureInitialized()`**：
  - 已成功初始化 → 立即 `Promise.resolve(true)`；
  - 正在初始化 → 复用 `_initPromise`；
  - 失败（`resolveAssetUrl` 为空或 `fetchJson` 返回 `null` 或结构非法）→ **清空 `_initPromise = null`**，保持 `_isInitialized = false`，`Logger.warn` 并 resolve `false`，下次调用可重试。
- **`_loadSheet(sheetName)`**：
  - 已加载成功 → 直接返回 `true`；
  - 正在加载 → 复用 `_sheetInFlight.get(sheetName)`；
  - 失败 → **在 `finally`/错误分支删除 `_sheetInFlight.delete(sheetName)`**，不写入 `_loadedSheetNames`，`Logger.warn` 并 resolve `false`，后续可重试。
- **`hasKey(key)`**：
  - 空串返回 `false`；
  - 命中 `sheetNameByKey` 或 `imageVirtualPathByName` 返回 `true`；
  - 若是直接路径图，以 `transport.resolveAssetUrl(key) !== ""` 判定。
- **`getLoadedSprite(key)`**：
  - 纯同步、**不触发网络请求**；
  - 命中已解析 `frameByKey` → 返回冻结的 `SpriteSheetFrameDescriptor`；
  - 命中 `imageVirtualPathByName`（或直接路径图且 `resolveAssetUrl` 非空）→ 返回冻结的 `StandaloneImageDescriptor`；
  - 其余情况（未初始化、对应 sheet 尚未加载、未知 key）→ 返回 `null`。
- **`resolveSpriteAsync(key)`**：
  - 空串直接返回 `null`（不打 warn，兼容旧逻辑空图名）；
  - 调用 `ensureInitialized()`；
  - 若为 `imageVirtualPathByName` 或直接路径图，立即返回 `StandaloneImageDescriptor`（无需等其他 sheet）；
  - 若命中 `sheetNameByKey`，`await _loadSheet(sheetName)`，成功后返回 `frameByKey.get(key) ?? null`；
  - 若初始化失败或加载失败或 key 不存在 → `Logger.warn` 并返回 `null`。
- **`preloadSheets(sheetNames)`**：
  - `await ensureInitialized()`；去重过滤已知 `sheetName` 后 `Promise.all` 并发加载；单项失败吞掉并 warn，不阻塞其余图集。
- **`preloadSpriteKeys(keys)`**：
  - `await ensureInitialized()`；收集所有 `key` 对应的唯一 `sheetName`（忽略独立图与空串），委托给 `preloadSheets`。
- **`setAssetTransport(transport)` / `resetForTest()`**：
  - 切换 `transport` 时自动清空所有索引、缓存、in-flight Promise 与 `_isInitialized` 标记，避免测试间状态串扰。

### 3.4 未来 React / CSS 渲染消费范式（备忘）

`SpriteSheetFrameDescriptor` 不包含 `sheetWidth` / `sheetHeight`，推荐未来 React `<GameSprite />` 使用**零图集总宽高依赖**的 1:1 裁切 + 外层缩放模式：

- 外层容器：尺寸为 `sourceW * scale × sourceH * scale`（`position: relative; overflow: hidden`）；
- 内层精灵节点：固定 `width: w`、`height: h`、`backgroundImage: url(imageUrl)`、`backgroundRepeat: "no-repeat"`、`backgroundPosition: -${x}px -${y}px`、`transform: translate(${offX * scale}px, ${offY * scale}px) scale(${scale})`、`transformOrigin: "top left"`、`imageRendering: "pixelated"`。

---

## 4. `VisualAssets_ColorTokens` 详细设计（`src/visualAssets/ColorTokens.ts`）

### 4.1 覆盖范围与 M2 像素采样基准表

M2 实现阶段从 `src/assets/resource/assets/texture/common/uncompressed.webp`（坐标查自同目录 `uncompressed.json`）采样基准色，并校验文字对比度（目标 WCAG AA：`>= 4.5:1`，最低大字/徽章 `>= 3:1`）：

| 类别 | ID 枚举 / 键 | `Helpers_ImageSource` 现有贴图参照 |
|---|---|---|
| `ForceSkin` | `SkinId.Neutral (0)` | 按钮底 `uncompressedRectangle0013` / 头像框 `uncompressedRectangle0006` |
| `ForceSkin` | `SkinId.First (1)`（Red） | 按钮底 `uncompressedRectangle0024` / 头像框 `uncompressedRectangle0002` / 眼神底 `uncompressedTriangle0001` |
| `ForceSkin` | `2`（Blue） | 按钮底 `uncompressedRectangle0015` / 头像框 `uncompressedRectangle0003` / 眼神底 `uncompressedTriangle0002` |
| `ForceSkin` | `3`（Yellow） | 按钮底 `uncompressedRectangle0018` / 头像框 `uncompressedRectangle0004` / 眼神底 `uncompressedTriangle0003` |
| `ForceSkin` | `4`（Green） | 按钮底 `uncompressedRectangle0014` / 头像框 `uncompressedRectangle0008` / 眼神底 `uncompressedTriangle0004` |
| `ForceSkin` | `5`（Black / Dark） | 按钮底 `uncompressedRectangle0025` / 头像框 `uncompressedRectangle0005` / 眼神底 `uncompressedTriangle0005` |
| `ForceSkin` | `6`（Grey） | 按钮底 `uncompressedRectangle0019` / 头像框 `uncompressedRectangle0010` / 眼神底 `uncompressedTriangle0007` |
| `ForceSkin` | `7` | 按钮底 `uncompressedRectangle0022` / 头像框 `uncompressedRectangle0011` / 眼神底 `uncompressedTriangle0008` |
| `ForceSkin` | `8` | 按钮底 `uncompressedRectangle0023` / 头像框 `uncompressedRectangle0012` / 眼神底 `uncompressedTriangle0009` |
| `CoForce` | `1` ~ `6` | 头像底 `uncompressedColorRed0001`、`Blue0000`、`Yellow0002`、`Green0001`、`Black0000`、`Grey0000`；眼神底 `uncompressedTriangle0001/0002/0003/0004/0005/0007` |
| `OnlineState` | `"online"` | `uncompressedColorGreen0000`（在线且 `serverTimestamp - lastActivityTimestamp <= 60`） |
| `OnlineState` | `"away"` | `uncompressedColorYellow0000`（在线且 `serverTimestamp - lastActivityTimestamp > 60`） |
| `OnlineState` | `"offline"` | `uncompressedColorRed0000`（`state == null \|\| !state.isOnline`） |
| 通用语义色 | `red / white / yellow / green / dark` | 直接对应 `Graphics_Constants.ColorValue`（`#FF0000` / `#FFFFFF` / `#FFFF00` / `#00FF00` / `#C9D3DF`） |

> [!NOTE]
> 旧 `Helpers_ImageSource` 中的 `getCoHeadFrame`、`getCoEyeBackground`、`getCoHeadBackgroundByCoId`、`getSkinCircle`、`getSkinButtonBackground`、`getUserOnlineState` 保持原样不改动，确保现有 30+ 个旧 Egret 面板零回归。

### 4.2 完整 TypeScript 类型与 CSS Variable 契约

```ts
export type HexColor = `#${string}`;

export interface ForceSkinColorToken {
    readonly skinId        : number;
    readonly key           : string;
    readonly primary       : HexColor;
    readonly primaryHover  : HexColor;
    readonly surface       : HexColor;
    readonly surfaceStrong : HexColor;
    readonly border        : HexColor;
    readonly badge         : HexColor;
    readonly accent        : HexColor;
    readonly textOnPrimary : HexColor;
    readonly textOnSurface : HexColor;
}

export interface CoForceColorToken {
    readonly forceId       : number;
    readonly key           : string;
    readonly primary       : HexColor;
    readonly surface       : HexColor;
    readonly border        : HexColor;
    readonly textOnPrimary : HexColor;
}

export type OnlineStateId = "online" | "away" | "offline";

export interface OnlineStateColorToken {
    readonly stateId : OnlineStateId;
    readonly color   : HexColor;
    readonly label   : string;
}

export type ForceSkinCssVarName =
    | "--tw-skin-primary"
    | "--tw-skin-primary-hover"
    | "--tw-skin-surface"
    | "--tw-skin-surface-strong"
    | "--tw-skin-border"
    | "--tw-skin-badge"
    | "--tw-skin-accent"
    | "--tw-skin-text-on-primary"
    | "--tw-skin-text-on-surface";

export type CoForceCssVarName =
    | "--tw-co-force-primary"
    | "--tw-co-force-surface"
    | "--tw-co-force-border"
    | "--tw-co-force-text-on-primary";
```

### 4.3 导出 API 清单

```ts
export const FORCE_SKIN_COLOR_TOKENS: ReadonlyMap<number, ForceSkinColorToken>;
export function getForceSkinColorToken(skinId: number): ForceSkinColorToken; // 非法 skinId 显式回退至 SkinId.Neutral

export const CO_FORCE_COLOR_TOKENS: ReadonlyMap<number, CoForceColorToken>;
export function getCoForceColorToken(forceId: number): CoForceColorToken | null;

export const ONLINE_STATE_COLOR_TOKENS: Readonly<Record<OnlineStateId, OnlineStateColorToken>>;
export function getOnlineStateId(
    state           : { isOnline?: boolean; lastActivityTimestamp?: number } | null | undefined,
    serverTimestamp : number,
): OnlineStateId;
export function getOnlineStateColorToken(stateId: OnlineStateId): OnlineStateColorToken;

export const SEMANTIC_COLOR_TOKENS: {
    readonly danger  : HexColor;
    readonly light   : HexColor;
    readonly warning : HexColor;
    readonly success : HexColor;
    readonly muted   : HexColor;
};

export function hexToRgbNumber(hex: HexColor): number;

export function getForceSkinCssVars(skinId: number): Readonly<Record<ForceSkinCssVarName, HexColor>>;
export function getCoForceCssVars(forceId: number): Readonly<Record<CoForceCssVarName, HexColor>> | null;
```

### 4.4 M2 像素采样执行说明

- 在仓库目录**之外**编写临时采样脚本，读取 `src/assets/resource/assets/texture/common/uncompressed.webp` 与 `uncompressed.json`，按 §4.1 表内帧的中心区域提取代表色；
- 基于采样主色推导同色系 `primaryHover`、`surface`、`surfaceStrong`、`border`、`badge`、`accent`、`textOnPrimary`、`textOnSurface` 并验证文本对比度；
- 完成后**立即删除临时脚本**（遵循 `AGENTS.md` 规范）。

---

## 5. `Tile / Unit` 图标叠层纯函数与 `Helpers_ImageSource` 扩展详细设计

### 5.1 `Helpers_ImageSource` 最小向后兼容扩展（`src/helpers/ImageSource.ts`）

为以下 **10 个**函数新增可选参数 `resolutionId?: Graphics_Constants.TextureResolutionId`（缺省时仍回落至 `GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId`，**全部现有调用方零改动**）：

- Tile 类：`getTileBase`、`getTileDecoration`、`getTileObject`、`getTileBuff`
- Unit 类：`getUnit`、`getUnitFlash`、`getUnitHp`、`getUnitCornerStateIcon`、`getUnitPromotion`、`getUnitBuff`

统一实现模式：

```ts
const resId = resolutionId ?? GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId;
const textForResolution = `res${Helpers_Text.getNumText(resId)}`;
```

### 5.2 共享叠层数据结构

```ts
export interface SpriteLayerSpec {
    readonly kind          : string;
    readonly spriteKey     : string;
    readonly x             : number;
    readonly y             : number;
    readonly anchorOffsetX : number;
    readonly anchorOffsetY : number;
    readonly scaleX        : number;
    readonly alpha         : number;
    readonly width?        : number;
    readonly height?       : number;
}
```

### 5.3 `VisualAssets_TileIconLayers`（`src/visualAssets/TileIconLayers.ts`）

严格对齐 `src/tiles/TileView.ts` 的 **5 层渲染顺序**、显隐判据与几何偏移：

| 顺序 | `kind` | 显隐判据 | `skinId` | 坐标 / 锚点 / 透明度 |
|---|---|---|---|---|
| 1 | `"base"` | `baseTypeId > 0 && baseShapeId >= 0` | `ForceSkins_Constants.SkinId.Neutral` | `x=0, y=0, anchorOffsetX=0, anchorOffsetY=0, alpha=1` |
| 2 | `"decoration"` | `decorationTypeId > 0 && decorationShapeId >= 0` | `ForceSkins_Constants.SkinId.Neutral` | `x=0, y=0, anchorOffsetX=0, anchorOffsetY=0, alpha=1` |
| 3 | `"object"` | `objectTypeId >= 0 && objectShapeId >= 0 && !(objectTypeId === 0 && objectShapeId === 0)` | `viewData.skinId` | `x=0, y=0, anchorOffsetX=0, anchorOffsetY=gridHeight, alpha=1`（高建筑向上溢出 1 格） |
| 4 | `"buff"` | `buffSpriteKeys.length > 0` | N/A | `x=0, y=0, anchorOffsetX=0, anchorOffsetY=0, alpha=1`（取 `stateIndicatorTick % len`） |
| 5 | `"highlight"` | `isHighlighted === true` | N/A | `spriteKey="uncompressedColorWhite0000", x=0, y=0, width=gridWidth, height=gridHeight, alpha=0.6` |

> [!WARNING]
> **切勿**将 `object` 的显隐条件简写为 `objectTypeId <= 0`：`objectTypeId === 0 && objectShapeId > 0` 在现有 `TileView.ts:132-135` 中是**合法可见**的。

导出契约：

```ts
export type TileSpriteLayerKind = "base" | "decoration" | "object" | "buff" | "highlight";

export interface TileSpriteLayerSpec extends SpriteLayerSpec {
    readonly kind : TileSpriteLayerKind;
}

export interface TileIconRenderContext {
    readonly resolutionId       : Graphics_Constants.TextureResolutionId;
    readonly version            : Graphics_Constants.TextureVersionId;
    readonly tileAnimationTick  : number;
    readonly stateIndicatorTick : number;
}

export interface TileIconComposite {
    readonly gridWidth      : number;
    readonly gridHeight     : number;
    readonly overflowTop    : number; // 存在可见 object 层时为 gridHeight，否则为 0
    readonly layers         : readonly TileSpriteLayerSpec[];
    readonly buffSpriteKeys : readonly string[];
}

export interface TileSpriteKeyResolvers {
    resolveBase?       : (args: { version: Graphics_Constants.TextureVersionId; themeType: number; skinId: number; shapeId: number; baseType: number; isDark: boolean; tickCount: number }) => string;
    resolveDecoration? : (args: { version: Graphics_Constants.TextureVersionId; themeType: number; skinId: number; tileDecorationType: number; shapeId: number; isDark: boolean; tickCount: number }) => string;
    resolveObject?     : (args: { version: Graphics_Constants.TextureVersionId; themeType: number; skinId: number; shapeId: number; objectType: number; isDark: boolean; tickCount: number }) => string;
    resolveBuff?       : (args: { version: Graphics_Constants.TextureVersionId; buffType: number; isDark: boolean }) => string;
}

export function resolveTileBaseSpriteKey(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "baseTypeId" | "baseShapeId" | "themeTypeId" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version" | "tileAnimationTick">,
    resolver? : TileSpriteKeyResolvers["resolveBase"],
): string | null;

export function resolveTileDecorationSpriteKey(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "decorationTypeId" | "decorationShapeId" | "themeTypeId" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version" | "tileAnimationTick">,
    resolver? : TileSpriteKeyResolvers["resolveDecoration"],
): string | null;

export function resolveTileObjectSpriteKey(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "objectTypeId" | "objectShapeId" | "themeTypeId" | "skinId" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version" | "tileAnimationTick">,
    resolver? : TileSpriteKeyResolvers["resolveObject"],
): string | null;

export function resolveTileBuffSpriteKeys(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "buffTypeIdList" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version">,
    resolver? : TileSpriteKeyResolvers["resolveBuff"],
): string[];

export function pickCycleSpriteKey(keys: readonly string[], tick: number): string | null;

export function buildTileIconComposite(
    viewData   : Tiles_TileViewData.ITileViewData,
    context    : TileIconRenderContext,
    resolvers? : TileSpriteKeyResolvers,
): TileIconComposite;

export function buildTileIconCompositeWithCurrentSettings(
    viewData  : Tiles_TileViewData.ITileViewData,
    overrides?: Partial<TileIconRenderContext>,
): TileIconComposite;
```

### 5.4 `VisualAssets_UnitIconLayers`（`src/visualAssets/UnitIconLayers.ts`）

严格对齐 `src/units/UnitView.ts` 的 **4 层渲染顺序**、精确几何锚点与 **10 类角标优先级**：

| 顺序 | `kind` | 显隐判据 | 坐标 / 锚点 / 翻转 / 透明度 |
|---|---|---|---|
| 1 | `"unit"` | 始终可见 | `x = gridWidth * 2 / 4, y = 0, anchorOffsetX = gridWidth * 3 / 4, anchorOffsetY = gridHeight / 2, scaleX = isFlippedX ? -1 : 1, alpha = 1` |
| 2 | `"flash"` | `animationTypeId === Stand && isActiveCoSkillReady && showFlash` | 同 `"unit"` 坐标 / 锚点 / 翻转，`alpha = 0.3` |
| 3 | `"cornerIcon"` | `cornerIconSpriteKeys.length > 0` | `x = 0, y = gridHeight - imgUnitStateHeight, anchorOffsetX = 0, anchorOffsetY = 0, scaleX = 1, alpha = 1`（取 `stateIndicatorTick % len`） |
| 4 | `"hp"` | `normalizedHp < 10` | `x = gridWidth - imgUnitStateWidth - 1, y = gridHeight - imgUnitStateHeight, anchorOffsetX = 0, anchorOffsetY = 0, scaleX = 1, alpha = 1` |

**默认水平翻转规则**：`getUnitDefaultFlippedX(playerIndex) => playerIndex % 2 === 0`。

**10 类角标收集顺序**（严格对齐 `src/units/UnitView.ts:551-686`）：

1. **CO 技能发动中**：`coSkillTypeIdInUse === Power` → `ActivatingCoPower`；`SuperPower` → `ActivatingCoSuperPower`
2. **登乘 CO / 晋升星级（互斥）**：`isCoOnboard` → `CoOnboard`；**否则**若 `promotion > 0` → `getUnitPromotion`
3. **燃料不足**：`isFuelInShort` → `LowFuel`
4. **弹药不足**：`isAmmoInShort` → `LowPrimaryAmmo`
5. **潜水状态**：`isDived` → `Diving`
6. **占领中**：`isCapturingTile` → `CapturingTile`
7. **建造中**：`isBuildingTile` → `BuildingTile`
8. **已装载单位**：`hasLoadedUnits` → `LoadingUnits`
9. **材料不足**：`isMaterialInShort` → `LowBuildMaterial`
10. **单位 Buff 列表**：按 `buffTypeIdList` 顺序逐项展开 `getUnitBuff`

导出契约：

```ts
export type UnitSpriteLayerKind = "unit" | "flash" | "cornerIcon" | "hp";

export interface UnitSpriteLayerSpec extends SpriteLayerSpec {
    readonly kind : UnitSpriteLayerKind;
}

export interface UnitIconRenderContext {
    readonly resolutionId       : Graphics_Constants.TextureResolutionId;
    readonly version            : Graphics_Constants.TextureVersionId;
    readonly unitAnimationTick  : number;
    readonly stateIndicatorTick : number;
    readonly showFlash          : boolean;
    readonly isFlippedX?        : boolean; // 缺省取 getUnitDefaultFlippedX(viewData.playerIndex)
}

export interface UnitIconComposite {
    readonly gridWidth            : number;
    readonly gridHeight           : number;
    readonly layers               : readonly UnitSpriteLayerSpec[];
    readonly cornerIconSpriteKeys : readonly string[];
}

export interface UnitSpriteKeyResolvers {
    resolveUnit?  : (args: { version: Graphics_Constants.TextureVersionId; skinId: number; unitType: number; isDark: boolean; animationType: Units_Constants.AnimationTypeId; tickCount: number }) => string;
    resolveFlash? : (args: { version: Graphics_Constants.TextureVersionId; skinId: number; unitType: number }) => string;
}

export function getUnitDefaultFlippedX(playerIndex: number): boolean;

export function resolveUnitBaseSpriteKey(
    viewData  : Pick<Units_UnitViewData.IUnitViewData, "unitTypeId" | "skinId" | "isDark" | "animationTypeId">,
    context   : Pick<UnitIconRenderContext, "resolutionId" | "version" | "unitAnimationTick">,
    resolver? : UnitSpriteKeyResolvers["resolveUnit"],
): string;

export function resolveUnitFlashSpriteKey(
    viewData  : Pick<Units_UnitViewData.IUnitViewData, "unitTypeId" | "skinId" | "animationTypeId" | "isActiveCoSkillReady">,
    context   : Pick<UnitIconRenderContext, "resolutionId" | "version" | "showFlash">,
    resolver? : UnitSpriteKeyResolvers["resolveFlash"],
): string | null;

export function resolveUnitHpSpriteKey(
    viewData : Pick<Units_UnitViewData.IUnitViewData, "normalizedHp" | "isDark">,
    context  : Pick<UnitIconRenderContext, "resolutionId" | "version">,
): string | null;

export function resolveUnitCornerIconSpriteKeys(
    viewData : Pick<Units_UnitViewData.IUnitViewData,
        | "skinId"
        | "isDark"
        | "coSkillTypeIdInUse"
        | "isCoOnboard"
        | "promotion"
        | "isFuelInShort"
        | "isAmmoInShort"
        | "isDived"
        | "isCapturingTile"
        | "isBuildingTile"
        | "hasLoadedUnits"
        | "isMaterialInShort"
        | "buffTypeIdList"
    >,
    context  : Pick<UnitIconRenderContext, "resolutionId" | "version">,
): string[];

export function buildUnitIconComposite(
    viewData   : Units_UnitViewData.IUnitViewData,
    context    : UnitIconRenderContext,
    resolvers? : UnitSpriteKeyResolvers,
): UnitIconComposite;

export function buildUnitIconCompositeWithCurrentSettings(
    viewData  : Units_UnitViewData.IUnitViewData,
    overrides?: Partial<UnitIconRenderContext>,
): UnitIconComposite;
```

### 5.5 `VisualAssets_IconLayerResolver`（`src/visualAssets/IconLayerResolver.ts`）

轻量、可选的衔接层（不强耦合 `TileIconLayers` / `UnitIconLayers`），供未来 React `<TileIcon />` / `<UnitIcon />` 与离屏 Canvas 地图缩略图直接复用：

```ts
export interface SpriteLayerRef {
    readonly spriteKey : string;
}

export interface ResolvedSpriteLayer<T extends SpriteLayerRef = SpriteLayerRef> {
    readonly layer  : T;
    readonly sprite : VisualAssets_SpriteManifest.SpriteDescriptor | null;
}

export function getLoadedSpriteLayers<T extends SpriteLayerRef>(
    layers : readonly T[],
): ResolvedSpriteLayer<T>[];

export async function resolveSpriteLayersAsync<T extends SpriteLayerRef>(
    layers : readonly T[],
): Promise<ResolvedSpriteLayer<T>[]>;
```

- `resolveSpriteLayersAsync` 内部先收集所有 `layer.spriteKey` 调用一次 `VisualAssets_SpriteManifest.preloadSpriteKeys(...)`，再逐层映射 `getLoadedSprite(layer.spriteKey)`（保证多图集只触发一次并行加载）。
- 通过结构化约束 `SpriteLayerRef`，`IconLayerResolver` 仅依赖 `VisualAssets_SpriteManifest`，与 `TileIconLayers` / `UnitIconLayers` 保持零耦合。

---

## 6. 现有代码改造清单

| 文件路径 | 改动范围 | 禁止事项 |
|---|---|---|
| `src/helpers/ImageSource.ts` | 为 §5.1 列出的 10 个函数增加可选 `resolutionId?: Graphics_Constants.TextureResolutionId` | 不改默认行为、不改任何贴图名格式、不改旧色彩/边框函数 |
| `src/tiles/TileView.ts` | `_refreshAnimation()`、`_refreshBuffIconSources()`、`_refreshImgBuff()` 改调 `VisualAssets_TileIconLayers` 细粒度 `resolve*` 与 `pickCycleSpriteKey`（传入 `Common_Model_CommonModel.getCachedTile*` 作为 `resolver`） | 不在动画 tick 热路径调用 `buildTileIconComposite` 分配大数组；不改池化逻辑与位置偏移 |
| `src/units/UnitView.ts` | `_refreshAnimation()`、`_refreshImageHp()`、`_refreshCornerIconSources()`、`_refreshCornerIcon()`、`updateOnNotifyUnitFlashTick()`、`_refreshImgUnitFlippedX()` 改调 `VisualAssets_UnitIconLayers` 细粒度纯函数（传入 `Common_Model_CommonModel.getCachedUnit*` 作为 `resolver`） | 不改动 `moveAlongPath`、`Tween`、音效与对象池逻辑；不在 tick 热路径分配多余数组 |
| `src/internal.ts` | 按 §2.2 拓扑顺序新增 5 个 `VisualAssets_*` 命名空间导出 | 不重排既有导出顺序 |
| `tests/infra-egret-boundary.test.mjs` | `BOUNDARY_PREFIXES` 新增 `'src/visualAssets/'`，`BOUNDARY_EXACT` 新增 `'src/helpers/ImageSource.ts'`，并确认非空覆盖断言通过 | 不放宽任何既有守卫规则 |

---

## 7. 分里程碑实施计划（M1–M5）

| 里程碑 | 交付内容 | 新增/更新测试 | 独立验收点 |
|---|---|---|---|
| **M1** | 实现 `src/visualAssets/SpriteManifest.ts` + `src/internal.ts` 导出 | `tests/visual-assets-sprite-manifest.test.mjs` | 覆盖三类图源、真实 `default.res.json` 与图集结构、22,503 缺省 `offX/offY/sourceW/sourceH` 归一化、并发去重、失败返回 `null` + 清 in-flight 后重试、`resetForTest` 隔离 |
| **M2** | 从 `uncompressed.webp` 采样基准色并实现 `src/visualAssets/ColorTokens.ts` + `src/internal.ts` 导出 | `tests/visual-assets-color-tokens.test.mjs` | 覆盖 `skinId 0..8`、`coForce 1..6`、`onlineState` 阈值、非法 `skinId` 回退 `Neutral`、HEX 格式与 `hexToRgbNumber`、CSS Variable 全量键名、WCAG 对比度校验 |
| **M3** | 扩展 `Helpers_ImageSource` 可选 `resolutionId?`，实现 `TileIconLayers.ts`、`UnitIconLayers.ts`、`IconLayerResolver.ts` + `src/internal.ts` 导出 | `tests/visual-assets-icon-layers.test.mjs` | 覆盖双分辨率（`Dor` vs `Trilogy`）、地形 5 层及 `objectTypeId=0 && objectShapeId>0` 边界、单位 4 层与锚点翻转、10 类角标顺序与 `isCoOnboard`/`promotion` 互斥、**真实 `default.res.json` key 存在性严检** |
| **M4** | `Tiles_TileView` 与 `Units_UnitView` 接入共享细粒度纯规则函数（继续复用 `CommonModel` 缓存） | 现有测试 + 新增视图/纯函数一致性断言 | 确认棋盘与 `build*IconComposite` 产出 spriteKey、显隐、翻转、锚点、角标顺序 100% 一致，且热路径无多余分配 |
| **M5** | 扩充 `tests/infra-egret-boundary.test.mjs`，全量收口校验 | `tests/infra-egret-boundary.test.mjs` | `npm run check`、`npm test`、`npm run testEgretCircleRef`、`npm run build` 全部通过 |

---

## 8. 测试与验收矩阵 & 常见陷阱（Pitfalls）

### 8.1 验收命令清单

```powershell
# 1. TypeScript 类型检查
npm run check

# 2. 新增模块专项测试
node --experimental-vm-modules --test tests/visual-assets-sprite-manifest.test.mjs
node --experimental-vm-modules --test tests/visual-assets-color-tokens.test.mjs
node --experimental-vm-modules --test tests/visual-assets-icon-layers.test.mjs

# 3. 边界守卫与循环引用检查
node --experimental-vm-modules --test tests/infra-egret-boundary.test.mjs
npm run testEgretCircleRef

# 4. 全量测试与构建验证
npm test
npm run build
```

### 8.2 常见陷阱（Pitfalls）

1. **AST 边界扫描覆盖 `import type`**：`tests/infra-egret-boundary.test.mjs` 会遍历源码中**所有** `ts.isIdentifier`（包括类型导入与类型注解）。因此 `src/visualAssets/` 内不得出现任何 `Egret_*`、`Ui_*`、`GamePanels_*`、`ResManager`、`Stages_*`、`FloatText`、`*_View_*`、`*_Views_*` 标识符。
2. **Vite `import.meta.glob` 在 Node 单测中不可用**：`Helpers_AssetLoader.ts` 依赖 Vite 构建期转换。`SpriteManifest` 必须通过 `SpriteAssetTransport` 解耦，单测中注入基于 `node:fs` 或内存 mock 的 transport，绝不直接耦合 Vite 运行时。
3. **同前缀跨图集陷阱**：`common.json` 与 `common2.json` 共享前缀（如 `c04_t10_*`）。严禁为省解析时间而用硬编码前缀路由表替代 `default.res.json` 查表。
4. **热路径 GC 回归陷阱**：`TileView` / `UnitView` 接入共享规则时，**不要**在 `updateOnNotify*AnimationTick` / `updateOnNotifyUnitFlashTick` 每帧调用整组 `build*IconComposite(...)`；应调用细粒度 `resolve*` 函数并传入现有 `Common_Model_CommonModel.getCached*` 缓存回调。
5. **`TileView` object 层显隐边界**：正确判据为 `objectTypeId >= 0 && objectShapeId >= 0 && !(objectTypeId === 0 && objectShapeId === 0)`；不可误写成 `objectTypeId > 0`。
6. **`UnitView` 状态互斥与 HP 阈值**：`isCoOnboard === true` 时压制 `promotion` 角标；`normalizedHp >= 10` 时隐藏 `hp` 层；`flash` 层仅在 `animationTypeId === Stand && isActiveCoSkillReady && showFlash` 时可见。
7. **`internal.ts` 导出顺序与循环引用**：必须确保 `VisualAssets_*` 位于其静态依赖（如 `Helpers_ImageSource`、`Units_Constants`）之后、位于其消费方（`Tiles_TileView`、`Units_UnitView`）之前，并用 `npm run testEgretCircleRef` 校验。
