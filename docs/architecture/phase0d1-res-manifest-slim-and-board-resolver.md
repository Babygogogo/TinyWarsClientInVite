# Phase 0D-1：`default.res.json` 瘦身、共享棋盘规则路由与 `defaultResUpdater` 双产出设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-1**（纯前端资源清单瘦身 + 上游 `defaultResUpdater` 双产出）的全部设计与实施细节，包括：Core 层共享棋盘图集规则解析器、`VisualAssets_SpriteManifest` 查表收口、`Egret_Res.ResourceConfig` 插件式动态兜底钩子、`ResManager` 接线、双仓 `tileObject_res02_ver00_json` 重名 Bug 修复、`defaultResUpdater/index.js` 双产出改造、全量 74,882 帧防漂移单测守卫与真机浏览器验收方案。  
> **对齐状态**：已于 2026-12-27 完成双仓只读审计并通过 `/grill-me` 确认全部 5 项设计决策，可直接进入实施。  
> **前置假设**：[phase0a-react-runtime-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0a-react-runtime-hardening.md)（Phase 0A）、[phase0b-auth-session-reconnect.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0b-auth-session-reconnect.md)（Phase 0B）与 [phase0c-core-board-split-and-react-prep.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0c-core-board-split-and-react-prep.md)（Phase 0C）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端正计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。  
当前 [default.res.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/assets/resource/default.res.json) 高达 **4,730,207 B（4.73 MB）**，其中 99.3% 是 16 张棋盘图集枚举的 73,568 个 `subkeys`，且实际业务 UI 资源（`background` / `common` / `co`）仅占 **~33 KB（0.7%）**。只要未来的 React 页面解析任意 1 个头像、勋章或 CO 图标，`VisualAssets_SpriteManifest` 就会被迫下载并解析整份 4.73 MB 索引；进入战局时 `ResManager` 还会让 Egret 再解析一遍。

Phase 0D-1 的目标是在不改动任何业务代码、不增加二次清单请求、不引入任何新依赖的前提下，将客户端 `default.res.json` 瘦身 **99.0%**（**4.73 MB → 47,512 B 格式化 / 38,889 B 压缩**），并从上游生成器根治膨胀与重名覆盖 Bug：

1. **共享确定性规则路由**：在 Core `VisualAssets_SpriteManifest` 内收口标准棋盘帧（10 个前缀 × `resXX_verYY`）到图集名的确定性解析函数，实测覆盖全部 73,376 个标准棋盘帧且零错配、零非棋盘误判。
2. **双轨无缝透明兼容**：通过 `Egret_Res.ResourceConfig` 插件式兜底解析钩子，让 `VisualAssets_SpriteManifest` 与 `Egret_Res` 共享同一份规则解析函数，`UiImage` / `MapThumbnailRenderer` / 未来 React 组件零调用方改动。
3. **上游双产出与存量 Bug 修复**：改造 `TinyWarsExternals` 中的 `defaultResUpdater/index.js`，修复双仓 `tileObject_res02_ver00_json` 重名 Bug 并加入重复 `name` 强校验；`UiSkinGenerator` 保留完整版以兼容 Egret Wing，同时直写瘦身版到 `TinyWarsClientInVite`。
4. **全量防漂移单测守卫**：在客户端测试套件中直接校验磁盘全部 116 张图集 74,882 帧 100% 可解析、零重名、且 `default.res.json` 体积严禁回退膨胀。

### 1.2 已确认的 5 项关键决策（2026-12-27）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 核心架构 | **方案 A：规则解析 + 单份瘦身清单** | 不拆出 4 份 ~1.1 MB `board_resXX_verYY.res.json`，而是剥离 16 张棋盘图集清单中的标准 `subkeys`，由 Core 层共享确定性规则解析器统一路由（`VisualAssets_SpriteManifest` 与 `Egret_Res` 共用），零二次清单请求，天然兼容 `V0`/`V1` 切换、缩略图渲染与 `AllSkins.json` 跨版本静态引用。 |
| 2 | 清单命名与上游维护 | **方案 2：原地瘦身 `default.res.json` + 同步改造 `TinyWarsExternals` 脚本** | 保持 `src/assets/resource/default.res.json` 文件名不变以零破坏兼容既有 `ResManager` / `SpriteManifest` / 测试契约，同步改造上游 `defaultResUpdater` 并增加单仓全量防漂移单测守卫。 |
| 3 | `defaultResUpdater` 生成策略 | **方案 A：双产出** | 修复 `tileDecoration_res02_ver00.json` 误写为重名 `tileObject_res02_ver00_json` 的存量 Bug；`UiSkinGenerator/resource/default.res.json` 保留完整 `subkeys`（兼容 Egret Wing 设计器预览全部 362 个 `.exml`），同时自动生成瘦身版直写 `../TinyWarsClientInVite/src/assets/resource/default.res.json`（与 `skinConverter/index.js` 直写 Vite 客户端的惯例一致）。 |
| 4 | 192 个遗留 `v00_`/`v01_` 与非标准棋盘帧 | **方案 A：规则仅覆盖标准 `*_resXX_verYY_*`，非标准键自动保留在 `subkeys`** | 确定性规则仅匹配 10 个标准棋盘前缀（`tileBase`/`tileDecoration`/`tileObject`/`tileBuff`/`unit`/`unitBuff`/`unitHp`/`unitYellowHp`/`unitPromotion`/`unitState` + `_resXX_verYY_`）；`defaultResUpdater` 写出客户端瘦身版时仅剥离命中该规则的 key，自动保留 `unit_res01_ver00`/`ver01` 中 192 个遗留 `v00_`/`v01_` 键（及未来可能混入棋盘图集的任何非标准 key），提供天然安全兜底。瘦身结果从 **4,730,207 B** 降至 **47,512 B（格式化）/ 38,889 B（压缩），-99.0%**。 |
| 5 | `Egret_Res` 接入方式 | **方案 A：`Egret_Res.ResourceConfig` 插件式兜底解析钩子** | 在 `src/egret/Res.ts` 的 `ResourceConfig` 新增 `setDynamicSubkeyResolver(resolver)`，在 `getResourceWithSubkey` 查 `alias` 与 `getResource` 均未命中时回退调用；由 `src/ResManager.ts` 在 `ensureConfigLoaded()` 注入 `VisualAssets_SpriteManifest.resolveBoardSheetName`（并在 `resetForTest()` 清理），`Egret_Res.hasRes` / `getRes` / `getResAsync` / `UiImage.loadSource` 100% 透明兼容零调用方改动。 |

### 1.3 显式非目标（Non-Goals）
以下事项均不属于 Phase 0D-1，**施工时严禁顺手改动**：
- 安装 `react` / `react-dom` / `tailwindcss` 或任何新增 npm 依赖。
- 处理 Phase 0D-2（大厅红点聚合协议 / `LobbyBadgeStore`）、Phase 0D-3（聊天 `sinceMessageId` / MPW 与房间批量接口）、`CommonText.json` 按语言拆包或 `AllSkins.json` / `.exml` 改动。
- 修改 `CommonProto.proto`、`TinyWarsGameServerCs`、`UiSkinGenerator/publish.bat`（保持专职 `skinConverter`）、`index.html`、`utils/publisher/index.js` 或根 `README.md`。
- 修改或同步搬运 `UiSkinGenerator/resource/assets/texture/` 里的贴图/图集源文件（两侧 4 张 `unit_*.json` 的 20 帧 `unitYellowHp_*` 差异因客户端瘦身版不写标准棋盘 `subkeys` 且优先扫描客户端目录而自然规避）。
- 未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 双仓现状审计总览

### 2.1 客户端 `default.res.json` 体积与构成实测

文件：[default.res.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/assets/resource/default.res.json)（总计 **4,730,207 B**，118 条资源：`groups` 为 `preload: ""` 与 `main: "bg_002"`；共 **74,882** 个 `subkeys`，与磁盘 116 份图集 JSON 的 `frames` 100% 对齐、`mismatchesCount = 0`、`dupSubkeysCount = 0`）。

| 分类 | 目录 / 范围 | 条目数 | `subkeys` 数 | 约占字节 | 占比 | 瘦身策略 |
|------|-------------|--------|-------------|----------|------|----------|
| 非棋盘背景 | `assets/texture/background/` | 2 (`image`) | 0 | 154 B | <0.01% | 原样保留 |
| 非棋盘通用 UI | `assets/texture/common/` | 8 (`sheet`) | 950 | 19,410 B | 0.41% | 完整保留 `subkeys` |
| 非棋盘 CO 头像/立绘 | `assets/texture/co/` | 92 (`sheet`) | 364 | 13,464 B | 0.28% | 完整保留 `subkeys` |
| 棋盘单位图集 | `assets/texture/unit/` (`res01`/`res02` × `ver00`/`ver01`) | 4 (`sheet`) | 23,592 | 1,231,668 B | 26.04% | 剥离标准键；保留 `unit_res01_ver00`/`ver01` 共 192 个遗留 `v00_`/`v01_` |
| 棋盘地基图集 | `assets/texture/tileBase/` (`res01`/`res02` × `ver00`/`ver01`) | 4 (`sheet`) | 15,120 | 1,013,524 B | 21.43% | 全部剥离（无 `subkeys`） |
| 棋盘物件图集 | `assets/texture/tileObject/` (`res01`/`res02` × `ver00`/`ver01`) | 4 (`sheet`) | 25,640 | 1,768,924 B | 37.39% | 全部剥离（无 `subkeys`） |
| 棋盘装饰图集 | `assets/texture/tileDecoration/` (`res01`/`res02` × `ver00`/`ver01`) | 4 (`sheet`) | 9,216 | 673,320 B | 14.23% | 全部剥离（无 `subkeys`） |
| **合计** | **全部 118 条资源** | **118** | **74,882** | **~4.73 MB** | **100%** | **瘦身后：47,512 B（格式化）/ 38,889 B（压缩），-99.0%** |

> **正则精确度实测**：标准规则 `/^(tileBase|tileDecoration|tileObject|tileBuff|unit|unitBuff|unitHp|unitYellowHp|unitPromotion|unitState)_(res\d+)_(ver\d+)_/` 在全部 74,882 个帧上验证结果：`matchedBoard = 73,376`、`unmatchedBoard = 192`（均为 `unit_res01_ver00.json` 96 个 `v00_c03_t99_*`/`v00_c07_t99_*` 与 `unit_res01_ver01.json` 96 个 `v01_c03_t99_*`/`v01_c07_t99_*`）、`wrongSheet = 0`、`falsePosNonBoard = []`。

### 2.2 存量问题、静态引用与调用点审计

| 审计项 | 位置 | 现状事实 |
|--------|------|----------|
| **重名 Bug（双仓皆有）** | 客户端 [default.res.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/assets/resource/default.res.json#L626) L626 & L684–686<br>上游 `UiSkinGenerator/resource/default.res.json`（同错）<br>[Processor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Processor.ts#L504) | `assets/texture/tileDecoration/tileDecoration_res02_ver00.json` 的 `"name"` 被误写为 `"tileObject_res02_ver00_json"`，与 L626 冲突，导致 `Egret_Processor.getLegacyResourceConfigProcessor()` 执行 `fsData[entry.name] = entry` 时后者覆盖前者，影响 `Modern (res02) + V0 (ver00)` 的 `tileObject` 解析。 |
| **跨版本旧皮肤静态引用** | [AllSkins.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/assets/resource/AllSkins.json) | 4 处跨版本/跨分辨率硬编码静态引用：<br>• `baseWar/BwDamagePreviewPanel.exml` → `tileObject_res01_ver00_theme00_type17_state00_shape00_skin00_frame00`<br>• `halfwayReplayWar/HrwTopPanel.exml` → `unit_res01_ver00_type01_state00_act00_skin01_frame01`<br>• `baseWar/BwWarInfoPanel.exml` → `unit_res01_ver01_type06_state00_act00_skin01_frame00`、`tileObject_res01_ver01_theme00_type16_state00_shape00_skin01_frame01`<br>• `baseWar/BwUnitListPanel.exml` & `BwUnitListPanel_res02.exml` → `v01_c03_t99_s02_f01..03`<br>方案 A 下全部透明命中（标准键走共享规则，3 个 `v01_*` 走保留的显式 `subkeys`）。 |
| **`Egret_Res` 调用点** | 除 `src/egret/` 外全仓扫描 | 仅 2 个文件调用：[ResManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ResManager.ts#L15-L30) 与 [UiImage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiImage.ts#L375-L377)。 |
| **上游脚本现状** | [defaultResUpdater/index.js](file:///d:/Project/TinyWars/TinyWarsExternals/utils/UiSkinGenerator/utils/defaultResUpdater/index.js) | 仅 24 行 CommonJS 脚本，使用 `require()` 原地读写 `UiSkinGenerator/resource/default.res.json`，无重复 `name` 校验、无客户端瘦身输出。 |
| **双仓图集差异** | `UiSkinGenerator/resource/assets/texture/unit/` vs 客户端同目录 | 仅 4 张 `unit_*.json` 上游比客户端少 20 帧 `unitYellowHp_*`（`6150` vs `6170` for `res01`、`5606` vs `5626` for `res02`）；其余 100 张非棋盘图集与 12 张地形图集完全一致。 |
| **模拟瘦身结果** | 对客户端 `default.res.json` 仿真计算 | 格式化 JSON：**47,512 B**（~46.4 KB）；压缩 JSON：**38,889 B**（~38.0 KB）；14 张棋盘图集无 `subkeys`，仅 `unit_res01_ver00_json` 与 `unit_res01_ver01_json` 各保留 96 个 `v00_`/`v01_` 遗留键。 |

### 2.3 目标双轨解析架构图

```mermaid
flowchart TD
    Updater["defaultResUpdater/index.js (双产出 + 重名强校验)"]
    ExtRes["UiSkinGenerator/resource/default.res.json (完整版 ~4.73 MB, 兼容 Egret Wing)"]
    CliRes["TinyWarsClientInVite/src/assets/resource/default.res.json (瘦身版 ~47.5 KB)"]

    Manifest["Core: VisualAssets_SpriteManifest (显式映射 + resolveBoardSheetName)"]
    ResMgr["Board: ResManager (ensureConfigLoaded 注入兜底钩子)"]
    EgretCfg["Board: Egret_Res.ResourceConfig (alias + DynamicSubkeyResolver)"]

    ReactUI["未来 React UI / MapThumbnailRenderer"]
    UiImg["Board: UiImage / Egret_Res APIs"]

    Updater -->|"产物 1: 全量 subkeys"| ExtRes
    Updater -->|"产物 2: 剥离标准棋盘键 (保留非标准键)"| CliRes
    CliRes --> Manifest
    CliRes --> ResMgr
    Manifest -.->|"共享同一纯函数 resolveBoardSheetName"| ResMgr
    ResMgr -->|"setDynamicSubkeyResolver"| EgretCfg
    ReactUI --> Manifest
    UiImg --> EgretCfg
```

---

## 3. 改造项 1：Core 共享规则解析器与 `VisualAssets_SpriteManifest` 升级

修改文件：[SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts)（**不新增文件、不修改 `src/internal.ts` Barrel**）。

### 3.1 精确规则常量与新增导出 API

```ts
type BoardSheetCategory = "tileBase" | "tileDecoration" | "tileObject" | "unit";

const BOARD_SPRITE_KEY_REGEX =
    /^(tileBase|tileDecoration|tileObject|tileBuff|unit|unitBuff|unitHp|unitYellowHp|unitPromotion|unitState)_(res\d+)_(ver\d+)_/;

const BOARD_PREFIX_TO_CATEGORY: Readonly<Record<string, BoardSheetCategory>> = {
    tileBase       : "tileBase",
    tileDecoration : "tileDecoration",
    tileObject     : "tileObject",
    tileBuff       : "tileObject",
    unit           : "unit",
    unitBuff       : "unit",
    unitHp         : "unit",
    unitYellowHp   : "unit",
    unitPromotion  : "unit",
    unitState      : "unit",
};

/**
 * 根据标准棋盘帧命名规则解析所属图集资源名（如 unit_res01_ver01_json）。
 * 非标准键（如非棋盘 UI key 或遗留 v00_/v01_ key）返回 null。
 */
export function resolveBoardSheetName(key: string): string | null {
    if (!key) {
        return null;
    }
    const match = BOARD_SPRITE_KEY_REGEX.exec(key);
    if (match == null) {
        return null;
    }
    const category = BOARD_PREFIX_TO_CATEGORY[match[1]!];
    if (category == null) {
        return null;
    }
    return `${category}_${match[2]}_${match[3]}_json`;
}

export function isStandardBoardSpriteKey(key: string): boolean {
    return resolveBoardSheetName(key) !== null;
}
```

> **纯函数不变量**：`resolveBoardSheetName` 与 `isStandardBoardSpriteKey` 无任何运行时状态、无 I/O、无副作用，无论是否已调用 `ensureInitialized()` 均可安全调用。

### 3.2 内部查表逻辑收口

在 [SpriteManifest.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/SpriteManifest.ts) 内新增私有助手 `_resolveSheetTargetForKey(key: string)`：

```ts
interface ResolvedSheetTarget {
    readonly sheetName        : string;
    readonly sheetVirtualPath : string;
}

function _resolveSheetTargetForKey(key: string): ResolvedSheetTarget | null {
    if (!key) {
        return null;
    }

    // 1. 优先查显式 subkeys 索引（1,314 非棋盘键 + 192 遗留 v00_/v01_ 键 + 所有显式声明项）
    const explicitSheetName = _sheetNameByKey.get(key);
    const explicitSheetPath = _sheetVirtualPathByKey.get(key);
    if ((explicitSheetName != null) && (explicitSheetPath != null)) {
        return {
            sheetName        : explicitSheetName,
            sheetVirtualPath : explicitSheetPath,
        };
    }

    // 2. 回退标准棋盘命名规则，且仅在目标图集确实已注册于当前加载的清单中时命中
    const inferredSheetName = resolveBoardSheetName(key);
    if (inferredSheetName == null) {
        return null;
    }
    const paths = _sheetVirtualPathsByName.get(inferredSheetName);
    if ((paths == null) || (paths.length === 0)) {
        return null;
    }
    return {
        sheetName        : inferredSheetName,
        sheetVirtualPath : paths[0]!,
    };
}
```

- **统一复用**：`hasKey(key)`、`getSheetNameForKey(key)`、`resolveSpriteAsync(key)`、`preloadSpriteKeys(keys)` 全部改为调用 `_resolveSheetTargetForKey(key)`（取代原先直读 `_sheetNameByKey` / `_sheetVirtualPathByKey`）。
- **`getLoadedSprite(key)`**：保持原实现不变（目标图集经 `_loadSheetByPath` 加载后，所有真实 `frames` 已写入 `_frameByKey`）。
- **明确语义边界（脏 key 契约）**：对于符合标准棋盘正则但图集 JSON 内实际不存在的脏 key（例如 `unit_res01_ver01_nonexistent_frame`），在清单已初始化且 `unit_res01_ver01_json` 已登记的前提下，`hasKey` 返回 `true`、`getSheetNameForKey` 返回 `"unit_res01_ver01_json"`；但 `resolveSpriteAsync` 在加载图集后会按既有分支 `Logger.warn(...)` 并返回 `null`。
- **未初始化与单测隔离不变量**：未调用 `ensureInitialized()` 或测试注入精简假清单（不含某棋盘图集）时，`_sheetVirtualPathsByName.get(...)` 为空，`_resolveSheetTargetForKey` 安全返回 `null`，不破坏既有单测契约。

---

## 4. 改造项 2：`Egret_Res` 插件式兜底解析钩子与 `ResManager` 接线

### 4.1 [src/egret/Res.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Res.ts)

1. 新增类型导出（置于模块顶层类型区）：
   ```ts
   export interface DynamicSubkeyResolution {
       readonly sheetName : string;
       readonly subkey    : string;
   }
   export type DynamicSubkeyResolver = (key: string) => DynamicSubkeyResolution | null;
   ```
2. 在 `ResourceConfig` 类（L249 起）新增字段与公开方法：
   ```ts
   private _dynamicSubkeyResolver: DynamicSubkeyResolver | null = null;

   public setDynamicSubkeyResolver(resolver: DynamicSubkeyResolver | null): void {
       this._dynamicSubkeyResolver = resolver;
   }

   public getDynamicSubkeyResolver(): DynamicSubkeyResolver | null {
       return this._dynamicSubkeyResolver;
   }
   ```
3. 更新 `ResourceConfig.getResourceWithSubkey(key: string): ResourceWithSubkey | null`（原 L320–332）：
   ```ts
   public getResourceWithSubkey(key: string): ResourceWithSubkey | null {
       if ((!this.config) || (!this.config.fileSystem)) {
           return null;
       }

       const resolvedKey: string = this.getKeyByAlias(key);
       const index: number = resolvedKey.indexOf("#");
       let subkey: string = "";
       let resourceKey: string = resolvedKey;
       if (index >= 0) {
           subkey = resolvedKey.substr(index + 1);
           resourceKey = resolvedKey.substr(0, index);
       }
       const r: ResourceInfo | null = this.getResource(resourceKey);
       if (r != null) {
           return {
               r      : r,
               key    : resourceKey,
               subkey : subkey,
           };
       }

       if ((index < 0) && (this._dynamicSubkeyResolver != null)) {
           const dynamic = this._dynamicSubkeyResolver(key);
           if (dynamic != null) {
               const sheetResource: ResourceInfo | null = this.getResource(dynamic.sheetName);
               if (sheetResource != null) {
                   return {
                       r      : sheetResource,
                       key    : dynamic.sheetName,
                       subkey : dynamic.subkey,
                   };
               }
           }
       }

       return null;
   }
   ```
4. **零调用方改动**：`Egret_Res.hasRes`、`getRes`、`getResAsync`、`getResByUrl` 与 [UiImage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiImage.ts#L375-L377) 全部保持原样、自动透明生效。

> **注意**：`getResourceWithSubkey` 必须在 `this.config` 或 `this.config.fileSystem` 为空时直接返回 `null`（规避 `loadConfig` 完成前误调抛 `TypeError`）。另外当入参 `key` 自身已含 `#`（显式 `sheet#subkey` 格式）时跳过动态 resolver，防止干扰既有行为。

### 4.2 [src/ResManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ResManager.ts)

> **Barrel 依赖核查**：`src/internalBoard.ts` 首行固定 `export * from "./internal.ts";`，`VisualAssets_SpriteManifest` 早于 `ResManager` 导出，**零 TDZ**。

1. 从 `./internalBoard.ts` 导入 `VisualAssets_SpriteManifest`。
2. 在 `ResManagerRuntimeAdapter`（L14–19）新增**可选**字段（保护既有 `tests/egret-host.test.mjs` 中的局部 mock adapter 零破坏）：
   ```ts
   setDynamicSubkeyResolver? : (resolver: Egret_Res.DynamicSubkeyResolver | null) => void;
   ```
   `_defaultRuntimeAdapter`（L26–31）补齐默认实现：
   ```ts
   setDynamicSubkeyResolver : resolver => Egret_Res.getConfig().setDynamicSubkeyResolver(resolver),
   ```
3. 定义共享回调：
   ```ts
   function _resolveBoardSubkey(key: string): Egret_Res.DynamicSubkeyResolution | null {
       const sheetName = VisualAssets_SpriteManifest.resolveBoardSheetName(key);
       return sheetName != null
           ? { sheetName : sheetName, subkey : key }
           : null;
   }
   ```
4. 在 `ensureConfigLoaded()`（L44–78）中：
   - 在 `await adapter.loadConfig(...)` 成功之后、`generation === _resetGeneration` 守卫内执行 `adapter.setDynamicSubkeyResolver?.(_resolveBoardSubkey);`（确保首次配置加载失败时不会泄露全局状态；重入已加载快速路径无需重复注册）。
5. 在 `resetForTest()`（L193–204）中：
   - 保存 `const previousAdapter = _runtimeAdapter;`，重置模块字段后调用 `previousAdapter.setDynamicSubkeyResolver?.(null);`，避免跨用例污染全局 `Egret_Res.getConfig()` 单例。

---

## 5. 改造项 3：`TinyWarsExternals` 上游工具 `defaultResUpdater` 双产出升级与双仓清单修复

### 5.1 涉及文件
- [../TinyWarsExternals/utils/UiSkinGenerator/utils/defaultResUpdater/index.js](file:///d:/Project/TinyWars/TinyWarsExternals/utils/UiSkinGenerator/utils/defaultResUpdater/index.js)
- [../TinyWarsExternals/utils/UiSkinGenerator/resource/default.res.json](file:///d:/Project/TinyWars/TinyWarsExternals/utils/UiSkinGenerator/resource/default.res.json)
- [src/assets/resource/default.res.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/assets/resource/default.res.json)

### 5.2 精确改造步骤与脚本规范

1. **修复上游源文件重名 Bug**：
   - 将 `UiSkinGenerator/resource/default.res.json` 中 `url === "assets/texture/tileDecoration/tileDecoration_res02_ver00.json"` 条目的 `"name"` 从 `"tileObject_res02_ver00_json"` 更正为 `"tileDecoration_res02_ver00_json"`。
2. **升级 `defaultResUpdater/index.js`**（纯 Node.js CommonJS，零新增依赖，弃用 `require()` 改用 `fs.readFileSync` + `JSON.parse`）：
   - 路径常量：
     ```js
     const EXT_RESOURCE_DIR        = path.resolve(__dirname, "../../resource");
     const EXT_DEFAULT_RES_PATH    = path.join(EXT_RESOURCE_DIR, "default.res.json");
     const CLIENT_RESOURCE_DIR     = path.resolve(__dirname, "../../../../../TinyWarsClientInVite/src/assets/resource");
     const CLIENT_DEFAULT_RES_PATH = path.join(CLIENT_RESOURCE_DIR, "default.res.json");
     ```
   - 规则常量（**必须与 `src/visualAssets/SpriteManifest.ts` 逐字一致**）：
     ```js
     const STANDARD_BOARD_KEY_REGEX =
         /^(tileBase|tileDecoration|tileObject|tileBuff|unit|unitBuff|unitHp|unitYellowHp|unitPromotion|unitState)_(res\d+)_(ver\d+)_/;
     const BOARD_SHEET_URL_REGEX =
         /^assets\/texture\/(unit|tileBase|tileObject|tileDecoration)\//;
     ```
   - **重复 `name` 强校验**：遍历 `sourceResData.resources`，用 `Set` 检查 `entry.name` 唯一性；若发现重复（或空 `name`）立即 `throw new Error(...)` 终止，绝不写出损坏清单。
   - **产物 1（`EXT_DEFAULT_RES_PATH` 完整版）**：
     - 保留 `groups` 与全部资源条目；
     - 对 `entry.url.endsWith(".json")` 读取 `path.join(EXT_RESOURCE_DIR, entry.url)`，将 `Object.keys(sheetJson.frames || {})` 以 `","` 拼接写入 `entry.subkeys`；
     - 以 `JSON.stringify(fullResData, null, 4)` 回写 `EXT_DEFAULT_RES_PATH`（兼容 Egret Wing 预览全部 362 个 `.exml`）。
   - **产物 2（`CLIENT_DEFAULT_RES_PATH` 瘦身版）**：
     - 深拷贝基础元数据生成 `slimResData`；
     - 对 `entry.url.endsWith(".json")` 优先读取 `path.join(CLIENT_RESOURCE_DIR, entry.url)`（若不存在再回退 `path.join(EXT_RESOURCE_DIR, entry.url)`，避免客户端比上游多出的帧被漏扫）；
     - 若命中 `BOARD_SHEET_URL_REGEX`：仅保留 `!STANDARD_BOARD_KEY_REGEX.test(key)` 的帧名（自动保留 192 个遗留 `v00_`/`v01_` 键及未来任何非标准键）；若过滤后数组为空则 `delete entry.subkeys`，否则写入 `keptKeys.join(",")`；
     - 若为非棋盘图集：写入完整 `subkeys`；
     - 以 `JSON.stringify(slimResData, null, 4)` 写出到 `CLIENT_DEFAULT_RES_PATH`（预期约 **47,512 B**）。
   - **执行日志**：控制台打印两份产物的绝对路径、资源条数、保留 `subkeys` 总数及输出字节数。
3. **运行约束**：
   - **不修改 `UiSkinGenerator/publish.bat`**（避免拖慢常规 `.exml` 皮肤编译，也避免意外产生清单 diff 噪音）；
   - 如需便捷触发，可在 `utils/defaultResUpdater/` 下记录/使用 `node index.js`（或可选配极简 `publish.bat`）。
4. **文档规则同步**：
   - 在施工收尾阶段更新 `TinyWarsExternals/AGENTS.md`（补充 `UiSkinGenerator/utils/defaultResUpdater/` 为允许读取/执行的生成器目录及其双产出职责）与 `TinyWarsClientInVite/.agents/skills/tinywars-proto-config-pipeline/SKILL.md`（补充简短清单更新流程）。严禁修改任何仓库的根 `README.md`。

---

## 6. 受影响既有测试、新增测试护栏与坑点排查清单

### 6.1 受影响与需增强的测试清单

| 测试文件 | 预计影响 | 具体新增 / 调整要点 |
|----------|----------|---------------------|
| [visual-assets-sprite-manifest.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs) | 现有用例全部绿灯（含 L233 `tileDecoration_res01_ver01_*`） | **补充核心用例与磁盘全量防漂移守卫**：<br>1. `resolveBoardSheetName` / `isStandardBoardSpriteKey` 纯函数矩阵（覆盖全部 10 个标准前缀、`v00_`/`v01_` 遗留键、非棋盘键、空串）；<br>2. 瘦身清单体积 `< 100 * 1024` 字节、零重复 `name`、零显式标准棋盘 `subkeys`；<br>3. 扫描磁盘全部 **116** 张图集 JSON 的全部 **74,882** 帧：`manifest.hasKey(key) === true` 且 `manifest.getSheetNameForKey(key)` 与清单条目 `name` **100% 精确一致**；<br>4. 脏棋盘 key（如 `unit_res01_ver01_nonexistent_frame`）在 `resolveSpriteAsync` 时 warn 并返回 `null`；<br>5. 遗留键 `v01_c03_t99_s02_f01` 通过显式 `subkeys` 正常命中 `unit_res01_ver01_json`；<br>6. 未初始化或假清单不含目标棋盘图集时 `hasKey` 返回 `false`、`getSheetNameForKey` 返回 `null`；<br>7. 与上游 `defaultResUpdater/index.js` 中的 `STANDARD_BOARD_KEY_REGEX` 正则源码一致（若跨仓路径存在时校验）。 |
| [visual-assets-icon-layers.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-icon-layers.test.mjs) | L548 既有全矩阵用例绿灯 | 因 `tileObject_res02_ver00_json` 重名 Bug 已修复，同步更新 L548 测试标题/注释，并继续断言 `tileObject_res02_ver00.json` 与 `tileDecoration_res02_ver00.json` 均各 fetch 1 次且全矩阵帧可解析。 |
| [egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs) | 既有 `ResManager` / `EgretHost` 单测因 `setDynamicSubkeyResolver?` 可选而零破坏 | 补充 `Egret_Res.ResourceConfig` 动态兜底解析与 `ResManager` 接线/清理单测：<br>• `loadConfig` 前调 `hasRes` 不抛错且返回 `false`；<br>• 命中标准棋盘键（`unit`/`tileObject`/`tileDecoration`/`tileBuff` 等）、命中 `v01_*` 遗留键、正确区分 `tileObject_res02_ver00_json` 与 `tileDecoration_res02_ver00_json`；<br>• 显式 `#` 语法跳过动态 resolver；<br>• `ResManager.resetForTest()` 清除已注册 resolver 且不影响其他测试。 |
| `map-thumbnail-renderer.test.mjs`、`infra-egret-boundary.test.mjs`、`internal-modules.test.mjs` | 零破坏回归 | 全量 `npm test` 确认绿灯。 |

### 6.2 关键坑点提前预警
1. **`Egret_Res.ResourceConfig.getResourceWithSubkey` 空配置保护**：`loadConfig` 完成前 `this.config` 或 `this.config.fileSystem` 可能尚未初始化，必须先判空返回 `null`，避免抛 `TypeError`。
2. **`SpriteManifest.hasKey` 未初始化不变量**：不得跳过 `_sheetVirtualPathsByName` 直接凭正则返回 `true`，否则会破坏未初始化语义及使用精简假清单的单测。
3. **`ResManagerRuntimeAdapter.setDynamicSubkeyResolver` 可选性与清理**：保持为可选字段以兼容既有局部 mock adapter；`resetForTest()` 中务必对**旧** `previousAdapter` 调用 `setDynamicSubkeyResolver?.(null)` 防止跨测试状态泄露。
4. **双仓重名 Bug 须先修源头**：`UiSkinGenerator/resource/default.res.json` 与客户端 `default.res.json` 均存在 `tileObject_res02_ver00_json` 重名，必须先修正源文件再运行 `defaultResUpdater/index.js`，同时由脚本的重复 `name` 强校验永久拦截。
5. **上游 `unit_*.json` 少 20 帧 `unitYellowHp_*`**：`defaultResUpdater` 生成客户端瘦身版时**必须优先读取客户端目录** `CLIENT_RESOURCE_DIR/${url}`，避免遗漏客户端独有帧。
6. **切勿挂载进 `UiSkinGenerator/publish.bat`**：保持皮肤生成与资源清单更新职责分离。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：Core 共享规则路由与 `Egret_Res` / `ResManager` 接线
1. 在 `src/visualAssets/SpriteManifest.ts` 新增 `BOARD_SPRITE_KEY_REGEX`、`BOARD_PREFIX_TO_CATEGORY`、`resolveBoardSheetName`、`isStandardBoardSpriteKey` 与 `_resolveSheetTargetForKey`，收口 `hasKey` / `getSheetNameForKey` / `resolveSpriteAsync` / `preloadSpriteKeys`。
2. 在 `src/egret/Res.ts` 新增 `DynamicSubkeyResolution`、`DynamicSubkeyResolver`，并在 `ResourceConfig` 增加 `setDynamicSubkeyResolver` / `getDynamicSubkeyResolver` 与 `getResourceWithSubkey` 兜底分支（含空配置守卫与 `#` 跳过）。
3. 在 `src/ResManager.ts` 接入 `VisualAssets_SpriteManifest.resolveBoardSheetName`，在 `ensureConfigLoaded()` 成功后注册、在 `resetForTest()` 时清理。

### Phase 2：上游 `defaultResUpdater` 双产出升级与双仓清单修复
1. 修复 `../TinyWarsExternals/utils/UiSkinGenerator/resource/default.res.json` 中 `tileDecoration_res02_ver00.json` 的重名 `name`。
2. 按第 5.2 节改写 `../TinyWarsExternals/utils/UiSkinGenerator/utils/defaultResUpdater/index.js`（使用 `fs.readFileSync` + 重复 `name` 强校验 + 双产出 + 优先扫客户端图集 + 汇总日志）。
3. 在 `../TinyWarsExternals/utils/UiSkinGenerator/utils/defaultResUpdater/` 下运行 `node index.js`，核查：
   - 上游 `UiSkinGenerator/resource/default.res.json` 保留完整 `subkeys` 且重名已消除；
   - 客户端 `src/assets/resource/default.res.json` 体积从 **4,730,207 B** 降至 **~47,512 B**，仅 `unit_res01_ver00_json` 与 `unit_res01_ver01_json` 各保留 96 个 `v00_`/`v01_` 遗留键，其余 14 张棋盘图集无 `subkeys`。

### Phase 3：测试护栏、规则文档与全量验收
1. 按第 6.1 节更新 `tests/visual-assets-sprite-manifest.test.mjs`、`tests/visual-assets-icon-layers.test.mjs` 与 `tests/egret-host.test.mjs`。
2. 同步更新 `../TinyWarsExternals/AGENTS.md` 与 `.agents/skills/tinywars-proto-config-pipeline/SKILL.md`（不改根 `README.md`）。
3. **全量自动化验证**（PowerShell，目录 `d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   npm test
   npm run testEgretCircleRef
   npx eslint src/visualAssets/SpriteManifest.ts src/ResManager.ts src/egret/Res.ts
   npm run build
   ```
4. **真实浏览器验收**（`chrome-devtools-local` MCP，本地 `npm run dev` 或 `npm run preview`）：
   - 打开 **Network** 面板确认 `default.res.json` 传输体积由 **4.73 MB** 降至 **~47.5 KB（gzip ~10 KB）** 且仅加载一次；
   - 分别验证 `Legacy`（`res01`）与 `Modern`（`res02`）以及 `V0` / `V1` 纹理版本切换下的战局棋盘渲染（重点确认 `Modern + V0` 的 `tileObject` 与 `tileDecoration` 均正常显示、零丢失）；
   - 打开 `BwUnitListPanel`（校验静态引用的 `v01_c03_t99_s02_f01..03`）与 `BwDamagePreviewPanel`（校验静态引用的 `tileObject_res01_ver00_*`）；
   - 验证 `MapThumbnailRenderer` 缩略图与全屏交互式地图预览（`MapPreviewHost`）渲染正常且控制台零报错。

---

### Phase 3 验收记录（2026-12-27）

- **前置基线提交**：Phase 1 `5390c259`、Phase 2 `ac0a19a5`（`TinyWarsClientInVite`）与 `d795bbefb`（`TinyWarsExternals`），`src/assets/resource/default.res.json` 已瘦身为 **47,512 B**（118 条资源、116 张图集、磁盘共 74,882 帧）。
- **Phase 3 落地文件**：
  - [tests/visual-assets-sprite-manifest.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-sprite-manifest.test.mjs)：新增瘦身清单全量防漂移守卫（`< 100 KiB`、唯一非空 `name`、`tileObject_res02_ver00_json` / `tileDecoration_res02_ver00_json` 路径核验、零显式标准棋盘 `subkeys`、16 张棋盘图集仅 `unit_res01_ver00_json` / `unit_res01_ver01_json` 各保留 96 个 `v00_`/`v01_` 键、磁盘 116 张图集 1:1 对齐及 74,882 帧 100% 精确解析零重名、`AllSkins.json` 7 个跨版本/遗留静态引用解析、真实清单脏 key 警告并返回 `null`）与跨仓 `BOARD_SPRITE_KEY_REGEX` / `STANDARD_BOARD_KEY_REGEX` 源码一致性守卫。
  - [tests/visual-assets-icon-layers.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/visual-assets-icon-layers.test.mjs)：更新 L548 测试标题与注释，补齐 `res02_ver00` 5 层 `sheetName` 精确断言（`base` → `tileBase_res02_ver00_json`、`decoration` → `tileDecoration_res02_ver00_json`、`object`/`buff` → `tileObject_res02_ver00_json`、`highlight` → `uncompressed_json`）。
  - [tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs)：补充显式 `#` 语法跳过动态 resolver（调用次数 `0`）断言，并新增真实瘦身 `default.res.json` 经 `LegacyResourceConfigProcessor` 解析后配合 `ResManager` 校验 10 个标准棋盘前缀、区分 `tileObject_res02_ver00_json` 与 `tileDecoration_res02_ver00_json`、`AllSkins.json` 静态引用、`v00_c03_t99_s02_f01`、非棋盘 UI 资源及 `resetForTest()` 清理单测。
  - 规则与技能文档：[TinyWarsExternals/AGENTS.md](file:///d:/Project/TinyWars/TinyWarsExternals/AGENTS.md)、[TinyWarsClientInVite/AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md) 与 [SKILL.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/.agents/skills/tinywars-proto-config-pipeline/SKILL.md)（未修改任何根 `README.md`）。
- **全量自动化验证**：
  - `npm run check` (`tsc --noEmit`)：exit `0`。
  - `npm test`：首轮 729 / 731 通过（新加测试的两处 fixture 预期笔误：`v00_c03_t99_s01_f00` → `v00_c03_t99_s02_f01`、`common_json` → `uncompressed_json`；116 张图集 74,882 帧防漂移守卫与跨仓正则同步守卫首轮即通过）；修正后复跑 `tests/egret-host.test.mjs` 与 `tests/visual-assets-icon-layers.test.mjs` **14 / 14 pass**（合计 **731 / 731 pass**，0 fail / 0 skipped）。
  - `npm run testEgretCircleRef`：**7 / 7 pass**。
  - ESLint：`src/visualAssets/SpriteManifest.ts` 与 `src/ResManager.ts` 零报错零告警；`src/egret/Res.ts` 存在 5 处**存量** `object-shorthand` 报错（L1126–1141 `ResHelper.getHost()`，非 Phase 1 改动范围，未修改 `src/`）。
  - `npm run build`（Vite `8.3.4`，耗时 `1.40s`，零循环 chunk 告警）：产出 `dist/assets/default.res-Bs0kwCB1.json` **47,512 B 原始 / 5,335 B gzip**。
- **真实浏览器验收**（`chrome-devtools-local` MCP）：
  - **Production Preview (`http://127.0.0.1:4173/`)**：`default.res-Bs0kwCB1.json` 仅请求 **1 次**（HTTP `200`，`decodedBodySize: 47,512 B`，`encodedBodySize: 5,335 B`，`transferSize: 5,635 B`，`duration: 3 ms`）；`#outLoadingLayer` 正常移除，登录页截图渲染完整；控制台仅预期离线 `wss://ws_legacy.tinywars.online/` 握手失败。
  - **Dev (`http://127.0.0.1:5173/`)**：
    1. **Legacy (`res01`) + `V0`/`V1` 实时切换**：`default.res.json` 由 `ResManager` 加载一次；`MeWar` 挂载后 `V0`（`unitVer00: 2`, `tileObjVer00: 5`, `tileBaseVer00: 300`, `tileDecoVer00: 20`, `brokenCount: 0`）与切换 `V1` 后（`unitVer01: 2`, `tileObjVer01: 5`, `tileBaseVer01: 300`, `tileDecoVer01: 20`, `brokenCount: 0`）均正常加载并经截图确认棋盘锐利无丢失。
    2. **`BwUnitListPanel`、`BwDamagePreviewPanel` 与 `AllSkins.json` 静态引用**：两面板均正常打开（`panelBrokenCount: 0` / `dmgBrokenCount: 0`）并经截图检查；全部 7 个静态引用（`v01_c03_t99_s02_f01..03` `10×12`、`tileObject_res01_ver00_theme00_type17_state00_shape00_skin00_frame00` `24×48`、`unit_res01_ver00_type01_state00_act00_skin01_frame01` `36×36`、`unit_res01_ver01_type06_state00_act00_skin01_frame00` `36×36`、`tileObject_res01_ver01_theme00_type16_state00_shape00_skin01_frame01` `24×48`）经 `Egret_Res.getResAsync` 全部命中有效纹理。
    3. **`MapThumbnailRenderer` 与 `MapPreviewHost`**：`(Dor/res01, V0/V1)` 与 `(Trilogy/res02, V0/V1)` 全部 4 组缩略图均返回 `300×240` blob URL，Network 确认 `tileObject_res02_ver00.json` 与 `tileDecoration_res02_ver00.json`（含 `.webp`）各自 HTTP `200`；`MapPreviewHost` 打开（`isOpen: true, isReady: true`）、旋转（`0 -> 1`）、复位（`1 -> 0`）与关闭（`isOpen: false`）均正常并经截图确认。
    4. **Modern / Trilogy (`res02`) 棋盘与显式 `Modern + V0 (res02 + ver00)`**：`48×48` 网格 `res02_ver01` 棋盘正常渲染（含 `8` HP 徽章、建筑、海岸、单位，截图已确认）；`Egret_Res.getConfig().config.fileSystem` 中 `tileObject_res02_ver00_json` 与 `tileDecoration_res02_ver00_json` 指向各自独立路径；5 组 `res02_ver00` key（`tileObject`/`tileBuff`/`tileDecoration`/`tileBase`/`unit`）经 `Egret_Res.getResAsync` 与真实 `Ui_Components_UiImage.UiImage.loadSource` 全部解析为有效且尺寸完全一致的纹理（`48×96`、`14×14`、`48×48`、`48×48`、`72×72`）。
    5. **备注**：测试脚本初次构建 `Trilogy` 单位时漏设 `currentHp`（默认 `0`），产生预期的 `unitHp_res02_ver01_type00_state00` 报错（该图集仅含 HP `1..9`）；补设 `currentHp`（`100`/`80`）后 `res02_ver01` 全部贴图与截图均正常（仅复用池中残留上次 `0` HP 调试用 `_source` 字段）。业务链路无任何新增运行时错误。
- **清理与卫生**：已关闭测试标签页并停止 `vite preview`、`vite` 后台进程；未改动 `src/` 或根 `README.md`；未在仓库内遗留临时文件；未执行 `git stage` / `git commit`。
