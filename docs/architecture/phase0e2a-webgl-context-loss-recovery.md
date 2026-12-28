# Phase 0E-2a：Egret WebGL Context Lost 恢复机制与宿主可观测性加固设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前纯前端 **Phase 0E-2a**（将原 0E-2 按嵌入式地图预览方案 A 拆分为 `0E-2a` WebGL 上下文恢复加固与 `0E-2b` Board 桥接收口 / `"viewport"` 实测）的全部设计与验收方案，包括：Egret 引擎层 `preventDefault()` 与监听去重、`$glID` 代际懒校验、共享 GPU 对象集中重建、`$sourceUrl` 单飞异步纹理重载与退避重试、`WebGLRenderContext → EgretHost → CanvasSurfaceBridge` 状态透传、`lost` 期间短路跳过绘制（保留 `SystemTicker` 与 `isCanvasActive`）、前台 8s 超时判定与 `DomHost` 纯 DOM 兜底刷新提示条，以及 Node VM 专项单测与真实 Chrome `WEBGL_lose_context` 四场景 E2E 验收标准。  
> **对齐状态**：已于 2026-12-28 完成单仓只读代码审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ 0E-1（含 [phase0e1-navigation-unification-and-back-protocol.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e1-navigation-unification-and-back-protocol.md)）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
在目标架构（React + Tailwind 负责全部 UI、不做 URL 路由，Egret 仅负责战场棋盘与全屏地图预览）下，DOM 覆层常驻、页面切显以及移动端前后台切换会比纯 Egret 时代更频繁地触发 GPU 回收与 WebGL Context Lost。单仓审计发现当前引擎与宿主层存在 **5 个结构性缺口**：

1. **缺少 `event.preventDefault()`**：[Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2927-L2929) `handleContextLost()` 未接收事件参数且未调用 `event.preventDefault()`，按 WebGL 规范浏览器不会触发 `webglcontextrestored`，一旦丢失即永久黑屏。
2. **恢复时重复绑定监听且未清理旧状态**：[Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2904-L2933) `handleContextRestored()` 直接重调 `initWebGL()`，导致 `webglcontextlost`/`webglcontextrestored` 监听重复叠加，且未重建 `vertexBuffer`/`indexBuffer`/`EgretWebGLProgram.programCache`/`_defaultEmptyTexture`/`bufferPool`/`hitTestTexture`/`TextAtlasRender`。
3. **旧 GPU 句柄无代际失效校验**：实测 Chrome 在 `restoreContext()` 后**复用同一个 JS `WebGLRenderingContext` 对象引用**，不能依赖 `texture.glContext === gl` 判定失效；当前 `BitmapData.webGLTexture`、`TextNode.$texture`、`GraphicsNode.$texture`、`WebGLRenderTarget`（含 `cacheAsBitmap` `DisplayList`）均未校验 `glID`，恢复后继续绑定或删除旧句柄会产生黑块与 WebGL 错误。
4. **`$deleteSource = true` 清源且 `WebImageLoader` 立即 `revokeObjectURL`**：[Egret.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Egret.ts#L4690) 默认上传 GPU 后释放 `bitmapData.source`，且 [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1102-L1178) 在 `_canUseBlob = true` 时将图片转为 `blob:` 并在 `onload` 立即 `revokeObjectURL`，导致上下文恢复后无法重新上传纹理；同时 `drawImage`/`drawMesh`（L3118、L3151）在 `!source && !webGLTexture` 时早退，不会进入重建链路。
5. **Core 侧无上下文状态可观测性与不可恢复 DOM 兜底**：[CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts) 与 [EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts) 未透传 WebGL 上下文健康度；且在旧壳下 `CommonAlertPanel`/`FloatText` 也绘制在 WebGL Canvas 上，GPU 彻底挂死时用户看不到任何提示。

### 1.2 已确认的 5 项核心决策（2026-12-28）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | `BitmapData` 纹理源恢复策略 | **方案 A：保留 `$deleteSource = true` + `$sourceUrl` 单飞异步重载** | 保持默认上传后释放 `source`（避免 `res02` 单套棋盘 ~93.5 MB 解码 RGBA 常驻加重移动端 OOM/杀页风险）；在 `WebImageLoader` / `BitmapData` 记录原始可重拉取的 `$sourceUrl`；恢复后遇过期纹理且 `source` 为空时，单飞异步从浏览器 HTTP 缓存重载并触发补帧重绘，内置有限指数退避重试（`1s → 2s → 4s`，每轮最多 3 次；在 `GameShown` / `NetworkConnected` / 新一轮 `restored` 时重置）。 |
| 2 | GPU 句柄失效判定与重建机制 | **方案 A：全资源 `$glID` 代际懒校验 + 共享对象集中重建** | 复用 `WebGLRenderContext.setContext()` 递增的 `glID` 作为代际号。恢复时集中清理/重建 Context 共享对象（`EgretWebGLProgram.programCache`、`vertexBuffer`/`indexBuffer`/`bindIndices`/`currentProgram`/`_defaultEmptyTexture`/`drawCmdManager`/`vao`/`activatedBuffer`、`WebGLRenderBuffer.bufferPool`、`WebGLRenderer.rendererBufferPool`、`hitTestTexture`、`TextAtlasRender`）；分散的 `BitmapData` / `TextNode` / `GraphicsNode` / `WebGLRenderTarget`（含 `cacheAsBitmap` `DisplayList`）通过 `$glID` 懒校验自愈，零强引用注册表、无泄漏且仅按需恢复当前可见资源。 |
| 3 | 状态透传与 `lost` 期间渲染循环 | **方案 A：透传到 `EgretHost` + Core `CanvasSurfaceBridge`；短路 GPU 绘制保 `SystemTicker`** | 通过 `WebGLRenderContext` 生命周期回调 → `Stages_EgretHost` → `UiBridges_CanvasSurfaceBridge` 透传 `webglContextState`（`"ok" \| "lost" \| "unrecoverable"`）、`contextLostCount`、`contextRestoredCount`。`lost` 期间仅在 `WebGLRenderer`/`WebGLRenderContext`/`WebGLRenderBuffer` 短路跳过 GPU 绘制与命令积压，**保留 `SystemTicker` 正常运行**（防 `BwBeginTurnPanel` 及 5 个 `*CreateSettingsPanel` 的 `Egret_Egret.setTimeout` 挂起）且**不改动 `isCanvasActive`**（防隐藏 canvas 阻碍浏览器恢复）；`restored` 及纹理重载完成时触发补帧。 |
| 4 | `unrecoverable` 判定与兜底策略 | **方案 A：前台 8s 超时 / 恢复失败置 `unrecoverable` + `DomHost` 纯 DOM 兜底条** | 仅在页面**前台可见态**（`!Helpers_Compatibility.getIsGameHidden()`）计时 **8000ms**（切后台暂停/清空，回前台重算，避免移动端切后台误报），超时或 `getContext("webgl")` 重建失败时置 `"unrecoverable"`（后续迟到 `restored` 仍照常回正 `"ok"`）；`Stages_DomHost` 在 `#tw-modal-root` 挂载极轻量纯 DOM 双语刷新提示条（带 `enableWebGlFallbackOverlay` 开关默认 `true`，未来 React 壳接管后传 `false` 关闭，恢复 `"ok"` 自动移除）。 |
| 5 | 验证与验收标准 | **方案 A：Node VM 专项单测 + 真实 Chrome `WEBGL_lose_context` 四场景 E2E** | 新建 `tests/egret-webgl-context-loss.test.mjs` 并扩展 `egret-host` / `canvas-surface-bridge` / `dom-host` 单测；在本地真实 Chrome（`chrome-devtools-local` MCP）通过标准 `canvas.getContext("webgl").getExtension("WEBGL_lose_context")` 实测 4 大场景，**零额外生产 `window` 调试钩子**。 |

### 1.3 显式非目标（Non-Goals）
以下事项不属于 Phase 0E-2a，**施工时严禁顺手改动**：
- **Phase 0E-2b**：清零业务面板最后 5 处 `asConcrete*`（`MeVisibilityPanel`、`MeTopPanel`、`BwDamagePreviewPanel`、`BwBoardTransformPanel`、`SpwTopPanel`）、`IBoardFieldView` 显隐提升、`BoardCameraBridge` 悬停格事件化、`"viewport"` 模式真机对齐、嵌入式地图预览方案 A ADR。
- **Phase 0E-3**：`SpwTopPanel`/`MeTopPanel` 协议副作用上提、`WarHudStore`/`MeEditorStore`、`BwCursorView` 快捷键剥离并接入 `warBackHandler`、`LocalGateway` 返回 `Promise`。
- **Phase 0D-5 / 后续三仓**：4 组 `1/100s` 大包分片/摘要改造、只读限流码拉齐、`CommonText.json` 按语言拆包、独立错误上报接口。
- 安装 React / Tailwind / 任何新 npm 依赖；修改 `index.html`、`DOM_IDS` / `DOM_Z_INDEX`、`AllSkins.json`、`CommonText.json`、`CommonProto.proto`、`TinyWarsGameServerCs`、`TinyWarsExternals` 或根 `README.md`。
- 新增 `src/internal*.ts` 模块或改变 tri-barrel 导出顺序；未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 现状代码审计总览与目标架构图

### 2.1 关键文件与实测现状表

> **纹理体量实测（佐证决策 1 方案 A）**：`res02` 单套棋盘 4 张图集磁盘体积约 **1.5 MB**，但解码为 RGBA 约 **93.5 MB**（`unit_res02_ver01` ~42.05 MB、`tileBase_res02_ver01` ~29.01 MB、`tileDecoration_res02_ver01` ~12.07 MB、`tileObject_res02_ver01` ~10.48 MB）；保持 `$deleteSource = true` 可避免长期多占近百 MB 内存诱发低端机 OOM。

| 文件与行号 | 模块 / 类 | 实测缺口与改造点 |
|---|---|---|
| [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L1086-L1190) | `WebImageLoader` | L1102–L1125 `_canUseBlob = true` 时转 `blob:` URL，L1176 `onload` 立即 `revokeObjectURL`，未向 `BitmapData` 记录原始 `$sourceUrl` |
| [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2671-L2770) | `WebGLRenderTarget` | 无 `glID` 字段；`activate`/`resize`/`enabledStencil`/`clear` 未校验上下文失效与重建 FBO |
| [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2773-L3070) | `WebGLRenderContext` | L2805–L2817 构造；L2861 `destroy` 未移除监听；L2904–L2926 `initWebGL` 每次 `.bind(this)` 重复监听；L2927–L2929 缺 `preventDefault()`；L2930–L2933 未重建共享对象；L2938–L2948 `setContext` 已递增 `glID`；L3001 `createCompressedTexture` 未标 `glID`；L3043 `getWebGLTexture` 无 `glID` 校验与 `$sourceUrl` 异步重载 |
| [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L3118) & [L3151](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L3151) | `drawImage` / `drawMesh` | `!renderImage.source && !renderImage.webGLTexture` 早退，会直接拦断 `$sourceUrl` 重载入口 |
| [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L3557-L3806) | `WebGLRenderBuffer` | L3558 `bufferPool` 持有旧目标引用；L3647 `resize` / L3735 `clear` 在 `contextLost` 时仍压栈 `drawCmdManager` |
| [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L3808-L4645) | `WebGLRenderer` | L3811 `rendererBufferPool`；L3818 `hitTestTexture`；L3819 `render` 未短路 `contextLost`；L3852–L3866 `drawDisplayObject` 未校验 `cacheAsBitmap` `DisplayList` 的 `glID`；L4428 `renderText` / L4507 `renderGraphics` 未校验 `$texture` 与 `hitTestTexture` 的 `glID` |
| [Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L5044-L5148) & [L5199-L5236](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L5199-L5236) | `TextAtlasRender` / `EgretWebGLProgram` | `programCache`、`_textAtlasRender__` 的 `book`/`textBlockMap`/`textAtlasTextureCache` 缺少恢复时清理入口 |
| [Sys.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L136-L179) & [L277-L283](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Sys.ts#L277-L283) | `createTexture` / `_createTexture` / `RenderHelper` | 未给新建纹理打标 `glID`，未在 `contextLost` 时早返回 |
| [Egret.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Egret.ts#L226-L296), [L1255-L1263](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Egret.ts#L1255-L1263), [L4454-L4469](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Egret.ts#L4454-L4469), [L4686-L4766](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Egret.ts#L4686-L4766) | `EngineWebGLTexture` / `DefinitionHelper` / `WebGLUtils` / `BitmapData` | 缺 `glID` 常量、`deleteWebGLTexture` 死句柄防护、`BitmapData.$sourceUrl` 与 `$isDisposed` |
| [EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts)、[CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts)、[DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts) | 宿主层与 Core 桥接 | 缺 `webglContextState`/计数透传、前台 8s 超时状态机、以及 `#tw-modal-root` 纯 DOM 兜底刷新提示 |

### 2.2 目标分层架构与恢复时序图

```mermaid
flowchart TD
    subgraph Engine["Egret 引擎层 (Board)"]
        IMG["WebImageLoader ($sourceUrl)"]
        CTX["WebGLRenderContext (glID / 单飞重载 / 共享重建)"]
        REN["WebGLRenderer (lost 短路 / Text·Graphics·DisplayList 懒自愈)"]
        RT["WebGLRenderTarget / Pools / ProgramCache / TextAtlas"]
    end

    subgraph BoardHost["Board 宿主层"]
        EH["Stages_EgretHost (状态机 / 前台 8s 计时 / 补帧)"]
    end

    subgraph Core["Core 桥接与 DOM 宿主层"]
        CSB["UiBridges_CanvasSurfaceBridge (webglContextState + 计数)"]
        DH["Stages_DomHost (纯 DOM 兜底提示条, 可开关)"]
        REACT["未来 React Shell (静态订阅 CSB)"]
    end

    IMG --> CTX
    CTX -->|"onContextLost / Restored / RestoreFailed / TextureReloaded"| EH
    CTX --> RT
    CTX --> REN
    EH --> CSB
    CSB --> DH
    CSB -.-> REACT
```

```mermaid
sequenceDiagram
    participant C as "Canvas / WebGL"
    participant CTX as "WebGLRenderContext"
    participant EH as "Stages_EgretHost"
    participant CSB as "CanvasSurfaceBridge"
    participant DH as "Stages_DomHost"

    C->>CTX: webglcontextlost (event)
    CTX->>CTX: preventDefault() + contextLost=true + 清 cmd/vao/program
    CTX->>EH: onContextLost()
    EH->>CSB: reportWebGlContextLost()
    Note over EH: 若前台可见则启动 8000ms 超时定时器 (切后台取消, 回前台重开)
    Note over CTX: lost 期间短路 GPU 绘制, 保留 SystemTicker 与 isCanvasActive

    alt 8s 内收到 webglcontextrestored
        C->>CTX: webglcontextrestored
        CTX->>CTX: 重取 gl + setContext(gl) 递增 glID + 重建共享对象/清缓存池
        CTX->>EH: onContextRestored()
        EH->>CSB: reportWebGlContextRestored() (state="ok")
        EH->>CTX: requestWebGlRedraw() (首帧立即重绘, 触发 Text/Graphics 同步自愈)
        CTX->>CTX: drawImage/getWebGLTexture 遇过期 BitmapData -> $sourceUrl 单飞重载
        CTX->>EH: onTextureReloaded()
        EH->>CTX: requestWebGlRedraw() (补帧回填棋盘/贴图)
    else 前台持续 lost 满 8s 或 getContext 失败
        EH->>CSB: reportWebGlContextUnrecoverable()
        CSB->>DH: 挂载纯 DOM 刷新提示条 (#tw-modal-root)
        opt 后续迟到 webglcontextrestored
            C->>CTX: webglcontextrestored
            CTX->>EH: onContextRestored()
            EH->>CSB: reportWebGlContextRestored() (state="ok")
            CSB->>DH: 自动卸载 DOM 兜底提示条并补帧
        end
    end
```

---

## 3. 改造项 1：Egret 引擎层 WebGL 恢复与 `$glID` 代际自愈

### 3.1 `src/egret/Egret.ts`
1. **`DefinitionHelper` 与 `EngineWebGLTexture`**：
   - 在 `DefinitionHelper`（L1255–L1263）新增：
     ```ts
     public static readonly glID: "glID" = 'glID';
     ```
   - 在 `EngineWebGLTexture`（L226–L232 / L293–L296）补充可选字段 `glID?: number;`。
2. **`WebGLUtils.deleteWebGLTexture` 安全守卫（L4454–L4469）**：
   - 新增静态可选校验钩子：`public static isTextureContextActive: ((texture: EngineWebGLTexture) => boolean) | null = null;`（由 `Web.ts` 的 `WebGLRenderContext` 注册）。
   - 删除前先检查：
     - 若 `WebGLUtils.isTextureContextActive != null && !WebGLUtils.isTextureContextActive(webglTexture)`，直接返回（不调 `gl.deleteTexture`）；
     - 若 `typeof gl.isContextLost === "function" && gl.isContextLost()`，直接返回。
3. **`BitmapData`（L4686–L4766）**：
   - 新增字段：
     ```ts
     public $sourceUrl: string | null = null;
     public $isDisposed: boolean = false;
     ```
   - `BitmapData.create`（L4739）中若 `img.src` 非空且不以 `"blob:"` 开头，写入 `bitmapData.$sourceUrl = img.src;`。
   - `$dispose()`（L4752）中设置 `this.$isDisposed = true;`、`this.$sourceUrl = null;`。

### 3.2 `src/egret/Sys.ts`
- **`createTexture`（L136–L153）与 `_createTexture`（L154–L171）**：
  - 入口守卫：若 `renderContext.contextLost` 为 `true`，直接返回 `undefined` / `null`（避免在丢失上下文中发起无效 GL 调用）。
  - 创建并校验 `texture` 后打标：
    ```ts
    if (renderContext.glID != null) {
        texture[Egret_Egret.DefinitionHelper.glID] = renderContext.glID;
    }
    ```
  - 保留 `renderContext.glID == null` 时不强制失败，兼容既有 `tests/egret-webgl-renderer-leak.test.mjs` 中的 mock `webglContext`。

### 3.3 `src/egret/Web.ts`
1. **`WebImageLoader`（L1086–L1190）**：
   - 新增 `private _originalUrl: string | null = null;`。
   - `load(url)` 开始时赋值 `this._originalUrl = url;`；`loadImage(src)` 若 `_originalUrl == null` 且 `!src.startsWith("blob:")` 则记录 `src`。
   - `onImageComplete` 构造 `new Egret_Egret.BitmapData(image)` 后写入 `this.data.$sourceUrl = this._originalUrl;`。
2. **`EgretWebGLProgram`（L5199–L5236）**：
   - 新增 `public static clearCache(): void { this.programCache = {}; }`。
3. **`WebGLRenderTarget`（L2671–L2770）**：
   - 新增 `public glID: number | null = null;`。
   - `initFrameBuffer()` 打标 `this.glID = WebGLRenderContext.instance?.glID ?? null;`。
   - 新增 `public syncContext(gl: WebGLRenderingContext, glID: number | null): boolean`：
     - 若 `this.glID === glID && this.gl === gl` 返回 `false`（无需重建）；
     - 若已持有 `frameBuffer`/`texture`/`stencilBuffer`，直接丢弃死引用置 `null`（**绝不向旧/丢失上下文调用 `delete*`**）；
     - 更新 `this.gl = gl; this.glID = glID;`；若 `this.useFrameBuffer` 为 `true`，调用 `this.initFrameBuffer()` 重建 FBO 并返回 `true`。
   - 在 `activate()`、`resize()`、`enabledStencil()`、`clear()` 中先检查 `WebGLRenderContext.instance?.contextLost`，非 lost 时确保 `syncContext` 有效。
4. **`WebGLRenderBuffer`（L3557–L3806）**：
   - 新增 `public static clearPoolOnContextReset(): void { WebGLRenderBuffer.bufferPool.length = 0; }`（丢弃旧目标引用而不向死上下文调 `delete*`）。
   - `resize()`（L3647）与 `clear()`（L3735）在 `this.context.contextLost` 时仅更新逻辑尺寸/主 canvas 尺寸，跳过 `drawCmdManager.pushResize` / `pushClearColor`。
5. **`TextAtlasRender`（L5044–L5148）**：
   - 新增 `public static clearOnContextReset(): void`：若 `TextAtlasRender.__textAtlasRender__` 存在，清空 `textBlockMap = {}`、`textAtlasTextureCache.length = 0` 并重建 `book`（或清空 `__textAtlasRender__ = null` 下次按需懒建）。
6. **`WebGLRenderContext`（L2773–L3165）**：
   - **生命周期监听器防重复与可观测 API**：
     - 保存 `private readonly _boundHandleContextLost` / `_boundHandleContextRestored` 与 `private _hasContextListeners = false;`；只在首次 `initWebGL()` 绑定一次，并在 `destroy()`（L2861）移除监听。
     - 定义接口与注册方法（支持多监听与返回幂等取消函数）：
       ```ts
       export interface WebGlContextLifecycleListener {
           onContextLost?          : () => void;
           onContextRestored?      : () => void;
           onContextRestoreFailed? : (error?: unknown) => void;
           onTextureReloaded?      : () => void;
       }
       ```
     - 注册 `Egret_Egret.WebGLUtils.isTextureContextActive = tex => this.isTextureValid(tex);`（仅当 `this.contextLost` 为 `true` 或 `this.glID != null && tex.glID != null && tex.glID !== this.glID` 时返回 `false`）。
   - **`handleContextLost(event?: Event)`**：
     - 调用 `event?.preventDefault?.();`（幂等置前，即使已处于 lost 态也必须阻止默认行为以保浏览器触发 restore）；
     - 若 `this.contextLost` 已为 `true`，直接返回；
     - 置 `this.contextLost = true;`；清空 `this.drawCmdManager.clear()`、`this.vao.clear()`、`this.activatedBuffer = null`、`this.currentProgram = undefined`；
     - 通知所有监听方 `onContextLost?.()`。
   - **`handleContextRestored(_event?: Event)`**：
     1. 通过 `Egret_Sys.getContextWebGL(this.surface)` 重取 `gl`；若抛出异常、`gl == null` 或 `gl.isContextLost?.() === true`，保持 `this.contextLost = true` 并通知 `onContextRestoreFailed?.(error)` 后返回；
     2. 调用 `this.setContext(gl)`（**递增 `glID`** 并恢复 WebGL 混合/深度/剔除/纹理单元初始状态）与能力/压缩纹理扩展查询（拆出纯初始化逻辑 `_initContextCapabilities(gl)`，绝不重绑 DOM 监听）；
     3. 集中清理/重建共享 GPU 对象：`EgretWebGLProgram.clearCache()`、`WebGLRenderBuffer.clearPoolOnContextReset()`、`WebGLRenderer.clearResourcesOnContextReset()`、`TextAtlasRender.clearOnContextReset()`、`this._defaultEmptyTexture = null`、`this.currentProgram = undefined`、`this.activatedBuffer = null`、`this.drawCmdManager.clear()`、`this.vao.clear()`、`this.bindIndices = false`；
     4. 重建 `this.vertexBuffer = gl.createBuffer()`、`this.indexBuffer = gl.createBuffer()` 并绑定 `ARRAY_BUFFER` / `ELEMENT_ARRAY_BUFFER`；
     5. 同步 `this.$bufferStack` 中已有 buffer 的 `rootRenderTarget`（root buffer 仅更新 `gl`/`glID`，离屏 buffer 调 `syncContext(gl, this.glID)`）；
     6. 调用 `this.resetTextureReloadFailures()` 清空上一轮退避计数；
     7. 置 `this.contextLost = false;`；调用 `this.onResize()` 与 `this.setGlobalCompositeOperation("source-over")`；置 `Egret_Sys.RenderHelper.$requestRenderingFlag = true;`；
     8. 通知所有监听方 `onContextRestored?.()`。
   - **`createCompressedTexture`（L3001）**：打标 `texture[Egret_Egret.DefinitionHelper.glID] = this.glID;`（`this.contextLost` 时早返回 `undefined`）。
   - **`isTextureValid(texture)`**：
     ```ts
     public isTextureValid(texture: Egret_Egret.EngineWebGLTexture | null | undefined): boolean {
         if (!texture || this.contextLost) {
             return false;
         }
         if (this.glID == null) {
             return true;
         }
         const texGlID = texture[Egret_Egret.DefinitionHelper.glID];
         return (texGlID == null) || (texGlID === this.glID);
     }
     ```
     *(注：严格来说真实 WebGL 路径下 `createTexture` / `_createTexture` / `createCompressedTexture` 均已打标 `glID`；对 `texGlID == null` 放行是仅兼容既有 Node VM mock 纹理——也可在 `isTextureValid` 内部区分 `glContext === this.context` 与 `texGlID`，避免误放行未打标但确实属于旧上下文的纹理。推荐做法：凡由 `createTexture`/`_createTexture`/`createCompressedTexture` 产出的纹理一律打标 `glID`，且 `isTextureValid` 对 `texGlID !== this.glID` 一律判失效，仅在 `this.glID == null` 时放行 mock。)*
   - **`getWebGLTexture(bitmapData)`（L3043）与 `$sourceUrl` 单飞异步重载**：
     - 若 `this.contextLost`，直接返回 `null`。
     - 若 `bitmapData.webGLTexture` 存在但 `!this.isTextureValid(bitmapData.webGLTexture)`，清为 `null`。
     - 若无 `webGLTexture`：
       - `bitmapData.source != null` 或 `bitmapData.hasCompressed2d()`：沿用既有同步创建与 `$deleteSource` 释放（**保留 `bitmapData.$sourceUrl`**）；
       - 否则若 `bitmapData.$sourceUrl` 非空且 `!bitmapData.$isDisposed`：调用 `_scheduleBitmapDataReload(bitmapData)` 并返回 `null`。
   - **`_scheduleBitmapDataReload(bitmapData)`**：
     - 维护 `_reloadingBitmapData = new Map<Egret_Egret.BitmapData, Promise<void>>()`（单飞去重）；
     - 维护 `_reloadFailureState = new Map<Egret_Egret.BitmapData, { attempts: number; nextRetryAt: number }>()`：退避延迟 `[1000, 2000, 4000]`（最多 `3` 次），冷却未到或已达上限时跳过；
     - 暴露 `public resetTextureReloadFailures(): void`（清空 `_reloadFailureState`）与测试注入钩子 `public setBitmapSourceLoaderForTest(...)`；
     - 加载成功且 `!bitmapData.$isDisposed`：清除失败记录、回填 `bitmapData.source = img`、`bitmapData.webGLTexture = null`、置 `Egret_Sys.RenderHelper.$requestRenderingFlag = true`、触发 `onTextureReloaded?.()`；
     - 加载失败：累加 `attempts` 并记录 `nextRetryAt = Date.now() + backoffMs`、`console.warn` 不抛未捕获异常。
   - **`drawImage`（L3118）与 `drawMesh`（L3151）**：
     - 将早退条件由 `else if (!renderImage.source && !renderImage.webGLTexture)` 改为：
       ```ts
       } else if (!renderImage.source && !renderImage.webGLTexture && !(image as Egret_Egret.BitmapData).$sourceUrl) {
           return;
       }
       ```
     - 若当前处于 `contextLost`，保持直接早退。
7. **`WebGLRenderer`（L3808–L4610）**：
   - `render()`（L3819）入口：若 `webglBuffer.context.contextLost`，直接 `webglBuffer.context.drawCmdManager.clear(); webglBuffer.context.vao.clear(); return 0;`（保持 `nestLevel` 平衡，零 GL 调用）。
   - 记录活跃实例并在 `clearResourcesOnContextReset()`（静态方法）内清空 `WebGLRenderer.rendererBufferPool.length = 0` 及所有活跃实例的 `hitTestTexture = null`。
   - `drawDisplayObject()`（L3855–L3862）：当 `displayList && !isStage` 时，检测 `displayList.renderBuffer` 的 `rootRenderTarget`；若其 `glID !== buffer.context.glID`，先 `syncContext` 并强制 `displayList.drawToSurface()` 重绘缓存纹理。
   - `renderText()`（L4428）与 `renderGraphics()`（L4507）：入口检查 `if (buffer.context.contextLost) return;`；校验 `node.$texture`（及 `forHitTest` 的 `this.hitTestTexture`），若 `!buffer.context.isTextureValid(tex)` 则清为 `null`，使 `needRender = true` 自动借 2D scratch canvas 同步重栅格化并 `createTexture`。

---

## 4. 改造项 2：`CanvasSurfaceBridge`、`EgretHost` 与 `DomHost` 协同

### 4.1 Core [CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts)
- 新增导出类型：
  ```ts
  export type WebGlContextState = "ok" | "lost" | "unrecoverable";
  ```
- `CanvasSurfaceSnapshot` 新增 3 个只读字段（初始 `"ok"`、`0`、`0`）：
  ```ts
  readonly webglContextState    : WebGlContextState;
  readonly contextLostCount     : number;
  readonly contextRestoredCount : number;
  ```
- 新增 3 个语义化更新函数（幂等、无变化不升 `revision`、保持未变数组引用）：
  - `reportWebGlContextLost(): CanvasSurfaceSnapshot`：若已 `"lost"` 或 `"unrecoverable"` 且无新丢失则视具体转换处理（首次从 `"ok"` → `"lost"` 时 `++contextLostCount` 并置 `"lost"`；若已 `"lost"`/`"unrecoverable"` 再收到新一次真实 lost 事件，保持/更新为 `"lost"` 避免计数丢失）；
  - `reportWebGlContextRestored(): CanvasSurfaceSnapshot`：置 `"ok"` 并 `++contextRestoredCount`；
  - `reportWebGlContextUnrecoverable(): CanvasSurfaceSnapshot`：若当前非 `"unrecoverable"` 则置 `"unrecoverable"`。
- `resetForTest()` 恢复全部字段回 `_INITIAL_SNAPSHOT`。

### 4.2 Board [EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts)
- 常量：`const UNRECOVERABLE_TIMEOUT_MS = 8_000;`
- `EgretHostSnapshot` 新增只读字段：`webglContextState`、`contextLostCount`、`contextRestoredCount`。
- `EgretHostRuntimeAdapter` 新增可选测试注入钩子（默认实现直连 `WebGLRenderContext.instance`、`Helpers_Compatibility`、`Notifications_Dispatcher`、`window.setTimeout/clearTimeout`、`UiBridges_CanvasSurfaceBridge`）：
  - `attachWebGlContextListeners?`
  - `requestWebGlRedraw?`（置 `Egret_Sys.RenderHelper.$requestRenderingFlag = true`，并在当前有活跃 render lease 时安全触发一次 `tickEgret()`）
  - `resetTextureReloadFailures?`
  - `isGameHidden?`
  - `addVisibilityListeners?`（订阅 `GameHidden` / `GameShown`）
  - `addNetworkConnectedListener?`（订阅 `NetworkConnected`）
  - `setTimeout?` / `clearTimeout?`
  - `reportWebGlContextLost?` / `reportWebGlContextRestored?` / `reportWebGlContextUnrecoverable?`
- **状态机与前台计时规则**：
  - `boot()` 成功后挂接 WebGL 生命周期监听、`GameHidden`/`GameShown`、`NetworkConnected`（幂等，在 `resetForTest()` 中完整解绑与清定时器）；
  - `onContextLost`：`webglContextState = "lost"`、`++contextLostCount`、`reportWebGlContextLost()`、发布快照；若 `!isGameHidden()` 则启动 `8000ms` 定时器；
  - `GameHidden`：若当前为 `"lost"`，取消 8s 定时器（**切后台绝不误报不可恢复**）；
  - `GameShown`：调用 `resetTextureReloadFailures()`；若当前为 `"lost"` 则重开 8s 定时器，否则请求补帧；
  - `NetworkConnected`：调用 `resetTextureReloadFailures()`；若当前非 `"lost"` 且已启动则请求补帧；
  - 8s 到期回调：若仍处于 `"lost"` 且 `!isGameHidden()`，置 `webglContextState = "unrecoverable"`、`Logger.error(...)`、`reportWebGlContextUnrecoverable()`、发布快照；
  - `onContextRestoreFailed(error)`：取消定时器、立即置 `"unrecoverable"`、`Logger.error(...)`、`reportWebGlContextUnrecoverable()`、发布快照；
  - `onContextRestored`（含从 `"unrecoverable"` 迟到恢复）：取消定时器、置 `"ok"`、`++contextRestoredCount`、`reportWebGlContextRestored()`、发布快照、调用 `requestWebGlRedraw()`；
  - `onTextureReloaded`：若已启动且 `webglContextState !== "lost"`，调用 `requestWebGlRedraw()`；
  - **显式不变量**：`lost` / `unrecoverable` 期间**绝不修改 `isCanvasActive` 与 `_renderLeases`**，确保 `.egret-player` 保持可见以免部分浏览器拒绝恢复 WebGL 上下文，且 `SystemTicker` 定时器不中断。

### 4.3 Core [DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts)
- **约束**：`DOM_IDS` 与 `DOM_Z_INDEX` **保持原样零改动**，避免破坏既有 `canvas-surface-bridge.test.mjs` 与 `dom-host.test.mjs` 契约。
- 新增 `DomHostInstallOptions` 与开关：
  ```ts
  export interface DomHostInstallOptions {
      readonly enableWebGlFallbackOverlay? : boolean;
  }
  export function install(options?: DomHostInstallOptions): () => void;
  export function setWebGlFallbackOverlayEnabled(enabled: boolean): void;
  ```
  - 默认 `enableWebGlFallbackOverlay = true`（未来 React 壳接管后传 `false` 即可关闭，无缝过渡）。
- `DomHostRuntimeAdapter` 新增可选方法：
  ```ts
  mountWebGlFallbackOverlay? : (onReload: () => void) => () => void;
  ```
  - 默认实现：在 `#tw-modal-root`（缺失时回退 `document.body`）挂载极轻量纯 DOM 居中深色提示卡（内联样式、`pointer-events: auto`、独立 `data-tw-webgl-fallback="true"`），文案：`图形渲染上下文暂时中断，请刷新页面恢复。` / `Graphics rendering context lost. Please reload to recover.`，附按钮 `刷新 / Reload` 点击调用 `_runtimeAdapter.reloadPage()`；返回幂等卸载函数。
- `_syncCanvasSurface(snapshot)` 同时驱动 `applyCanvasVisibility(snapshot.isCanvasActive)` 与兜底提示挂载/卸载：仅当 `_isWebGlFallbackOverlayEnabled && snapshot.webglContextState === "unrecoverable"` 时挂载，恢复 `"ok"`、开关切为 `false`、`uninstall()` 或 `resetForTest()` 时自动卸载清理。

---

## 5. 受影响既有测试、新增测试与关键坑点预警

### 5.1 受影响既有测试清单

| 测试文件 | 关注点 | 调整要点 |
|---|---|---|
| [tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs#L367) | L367 `assert.deepEqual({ ...egretHost.getSnapshot() }, ...)` | 补充 `webglContextState: "ok"`、`contextLostCount: 0`、`contextRestoredCount: 0`；新增 lost/restored/restoreFailed/前台 8s 超时/后台暂停回前台重算/迟到恢复/网络恢复重置纹理退避用例 |
| [tests/canvas-surface-bridge.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/canvas-surface-bridge.test.mjs) | 初始快照字段断言 | 补充 3 个新字段断言，新增 `reportWebGlContextLost`/`Restored`/`Unrecoverable` 转换、幂等去重与 `resetForTest` 用例 |
| [tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs) | `DOM_IDS` / `DOM_Z_INDEX` & `DomHost` 同步 | 保持 `DOM_IDS`/`DOM_Z_INDEX` 不变；补充 `unrecoverable` 挂载提示卡、迟到 `ok` 自动卸载、`enableWebGlFallbackOverlay: false` 禁用、重复切换幂等与 `uninstall`/`resetForTest` 清理用例 |
| [tests/egret-webgl-renderer-leak.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-webgl-renderer-leak.test.mjs) | `createMockWebGLBuffer` 未提供 `glID` | 确保 100% 既有断言零修改通过（兼容 `glID == null`） |

### 5.2 新增专项测试
- **`tests/egret-webgl-context-loss.test.mjs`**：覆盖全部 9 类引擎与恢复不变量：
  1. `handleContextLost(event)` 调用 `event.preventDefault()`、幂等、清空 `drawCmdManager`/`vao`/`currentProgram`/`activatedBuffer`；
  2. 重复 `initWebGL()` / `handleContextRestored()` 不重复绑定 `webglcontextlost`/`webglcontextrestored` 监听，`destroy()` 正确解绑；
  3. 同一 JS `gl` 对象引用下 `setContext(gl)` 递增 `glID`，`EgretWebGLProgram.programCache`、`_defaultEmptyTexture`、`vertexBuffer`/`indexBuffer`、`bufferPool`、`rendererBufferPool`、`hitTestTexture`、`TextAtlasRender` 全部清空重建；
  4. `WebGLUtils.deleteWebGLTexture` 在 `contextLost` 或旧 `glID` 死句柄上跳过 `gl.deleteTexture`；
  5. `WebImageLoader` 在 `_canUseBlob = true`（`blob:` 加载 + `revokeObjectURL`）路径下仍正确向 `BitmapData.$sourceUrl` 保存原始 URL，`BitmapData.$dispose()` 清空 `$sourceUrl` 且置 `$isDisposed = true`；
  6. `drawImage` / `drawMesh` 放行 `$sourceUrl` 纹理进入 `getWebGLTexture()`；单飞去重（多帧同时请求只加载 1 次）；成功回填并触发 `onTextureReloaded` + `$requestRenderingFlag = true`；已 `dispose` 的 `BitmapData` 回包丢弃；
  7. 失败退避重试（`1000ms → 2000ms → 4000ms`，最多 3 次）与 `resetTextureReloadFailures()` 解锁；
  8. `TextNode.$texture`、`GraphicsNode.$texture`（含 `forHitTest` 的 `hitTestTexture`）、`WebGLRenderTarget` 与 `cacheAsBitmap` `DisplayList` 在 `glID` 变更后自动失效并重栅格化/重建 FBO；
  9. `contextLost` 期间 `WebGLRenderer.render()` 返回 `0` 且不调用 GL API、`WebGLRenderBuffer.resize/clear` 不压栈 `drawCmdManager`、`handleContextRestored()` 在 `getContext` 返回 `null`/抛错时保持 `contextLost = true` 并派发 `onContextRestoreFailed`。

### 5.3 关键坑点提前预警（7 条）
1. **Chrome 复用同一个 JS `WebGLRenderingContext` 实例**：失效判定必须依赖递增的 `$glID`，绝不可用 `tex.glContext === gl`。
2. **`WebImageLoader` 默认走 `blob:` 并立即 `revokeObjectURL`**：必须在发起 blob 转换前保存 `$sourceUrl`，否则恢复时重载的将是已失效的 `blob:` URL。
3. **`drawImage` / `drawMesh` 早退漏放行**：[Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L3118) 与 [L3151](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L3151) 当前在 `!source && !webGLTexture` 时直接 `return`，不改这里就永远不会触发 `$sourceUrl` 异步重载。
4. **死句柄误删报错**：`WebGLUtils.deleteWebGLTexture` 与 `WebGLRenderTarget.syncContext` 必须保护已失效或已丢失上下文的句柄，避免控制台刷屏 `INVALID_OPERATION`。
5. **兼容既有 Node VM mock**：`tests/egret-webgl-renderer-leak.test.mjs` 中的 mock `webglContext` 未设 `glID` 字段，`isTextureValid` 须妥善处理 `this.glID == null` 情况；同时对新建纹理统一在 `createTexture`/`_createTexture`/`createCompressedTexture` 打标 `glID`。
6. **移动端切后台暂停恢复**：手机切后台时系统回收 GPU 但直到回前台才触发 `webglcontextrestored`，8s 定时器必须严格仅在 `!isGameHidden()` 前台可见时运行。
7. **严守仓库基座约束**：零新增 Barrel 模块、零改动 `index.html` 与 `DOM_IDS`/`DOM_Z_INDEX`、零向 `window` 暴露调试钩子。

---

## 6. 分阶段实施清单与全量验收方案

### Phase 1：Egret 引擎层恢复机制
1. 修改 `src/egret/Egret.ts`（`DefinitionHelper.glID`、`EngineWebGLTexture.glID`、`WebGLUtils.isTextureContextActive` 安全守卫、`BitmapData.$sourceUrl` 与 `$isDisposed`）。
2. 修改 `src/egret/Sys.ts`（`createTexture` / `_createTexture` 入口 `contextLost` 守卫与 `glID` 打标）。
3. 修改 `src/egret/Web.ts`（`WebImageLoader`、`EgretWebGLProgram.clearCache`、`WebGLRenderTarget.syncContext`、`WebGLRenderBuffer.clearPoolOnContextReset` + `lost` 守卫、`TextAtlasRender.clearOnContextReset`、`WebGLRenderContext` 监听去重 / `preventDefault` / 重建 / `$sourceUrl` 单飞退避重载 / `drawImage`·`drawMesh` 放行、`WebGLRenderer` `lost` 短路 / `hitTestTexture` / `renderText` / `renderGraphics` / `cacheAsBitmap` `DisplayList` 懒自愈）。

### Phase 2：Core 与宿主层协同
1. 修改 `src/uiBridges/CanvasSurfaceBridge.ts`（新增 `WebGlContextState`、3 个只读字段及 3 个上报函数）。
2. 修改 `src/stages/EgretHost.ts`（挂接生命周期与显隐/网络事件、前台 8s 超时状态机、透传 `CanvasSurfaceBridge`、补帧重绘）。
3. 修改 `src/stages/DomHost.ts`（`DomHostInstallOptions.enableWebGlFallbackOverlay`、纯 DOM 双语兜底刷新提示条自动挂载/卸载）。

### Phase 3：单测升级与专项单测
1. 更新 `tests/egret-host.test.mjs`、`tests/canvas-surface-bridge.test.mjs`、`tests/dom-host.test.mjs`。
2. 新建 `tests/egret-webgl-context-loss.test.mjs`。

### Phase 4：全量回归校验与真实 Chrome E2E 验收
1. 执行全量校验命令（PowerShell，目录 `d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   npm test
   npm run testEgretCircleRef
   npx eslint src/egret/Egret.ts src/egret/Sys.ts src/egret/Web.ts src/stages/EgretHost.ts src/stages/DomHost.ts src/uiBridges/CanvasSurfaceBridge.ts
   npm run build
   ```
   *(注：若 `src/egret/*` 含既有风格规则告警，仅核验本次改动行零新增错误与警告。)*
2. **真实 Chrome E2E 验收**（使用 `chrome-devtools-local` MCP，本地开发服 + 按需本地 `Twgs.MainServer`；通过标准 `document.querySelector(".egret-player canvas").getContext("webgl").getExtension("WEBGL_lose_context")` 触发，**零生产 `window` 钩子**）：
   - **场景 1（大厅/常规界面恢复）**：在含图片、文字、图形、滤镜的大厅界面调用 `ext.loseContext()` → 等待 `500ms` 确认页面不崩、控制台零 WebGL 报错 → 调用 `ext.restoreContext()`，截图核验图片/文字/图形/滤镜全部完整恢复。
   - **场景 2（真实战局棋盘恢复与交互）**：进入战局（含地形、单位、光标与 HUD），触发 `loseContext()` → `restoreContext()`，截图核验棋盘与 HUD 全部恢复，并执行一次光标点击/移动与缩放操作确认交互正常。
   - **场景 3（连续二次丢失恢复）**：在同一会话内连续两次 `loseContext()` → `restoreContext()`，验证 `contextLostCount === 2` / `contextRestoredCount === 2`（若从控制台观测快照或视觉/监听数确认），且无重复监听倍增、控制台零 WebGL error。
   - **场景 4（前台 8s 超时兜底 + 迟到恢复）**：调用 `ext.loseContext()` 后保持标签页前台可见等待 `8500ms`，截图确认 `#tw-modal-root` 下出现纯 DOM 双语兜底刷新提示条且按钮可点击；随后调用 `ext.restoreContext()`（不刷新），确认提示条自动消失且画面完整恢复正常。

### Phase 4 验收结果记录（2026-12-28）
- **Phase 4 代码核验结论**：全量回归与真机 Chrome 四场景 E2E 均一次性通过，零新增代码缺陷，无需额外源码修改。
- **5 项全量校验结果（均在最终状态验证）**：
  - `npm run check`（`tsc --noEmit`）：**0** 错误；
  - `npm test`（`node --experimental-vm-modules --test tests/*.test.mjs`）：**787 / 787** 通过、**0** 失败（顺序运行零失败；并行高负载下 `tests/domain-read-models-m4.test.mjs:354` 存在既有 25ms 计时敏感用例，单独 `12 / 12` 与全量顺序复跑 `787 / 787` 均 100% 通过）；
  - `npm run testEgretCircleRef`：**7 / 7** 通过；
  - `npx eslint src/egret/Egret.ts src/egret/Sys.ts src/egret/Web.ts src/stages/EgretHost.ts src/stages/DomHost.ts src/uiBridges/CanvasSurfaceBridge.ts`：`Egret.ts`、`Web.ts`、`EgretHost.ts`、`DomHost.ts`、`CanvasSurfaceBridge.ts` 均 **0** 错误、**0** 警告；`src/egret/Sys.ts` 本次改动行 **0** 新增错误与警告（仅含未触碰的既有 `Sys.ts:869` 处 4 条 `object-shorthand` 报错，按第 6 节约定未改动无关行）；
  - `npm run build`（`tsc && vite build`）：**1.79s** 构建成功（`index` / `board` / `legacy` / `core` 分包正常）。
- **真实 Chrome E2E 四场景验收结果**（`chrome-devtools-local` MCP + 本地 Vite `5173` + 本地 `Twgs.MainServer` `ws://127.0.0.1:4000` + MySQL `3306`；全程通过标准 `document.querySelector(".egret-player canvas").getContext("webgl").getExtension("WEBGL_lose_context")` 触发，零生产 `window` 调试钩子）：
  1. **场景 1（大厅常规界面 + 矢量图形/滤镜/`cacheAsBitmap` 恢复）**：在已登录 `Lobby`（`17` 个可见位图 / `26` 个带 `$sourceUrl` 且 `25` 个 `source === null`、`24` 个文本节点、`1` 个 `cacheAsBitmap`）执行 `ext.loseContext()` → 等待 `500ms` 确认 `contextLost: true`、`gl.isContextLost(): true`、`webglContextState: "lost"`、`contextLostCount: 1`、`isCanvasActive: true`、`isRenderLoopAttached: true`、控制台零 WebGL 报错 → `ext.restoreContext()` 后确认 `sameGlRef: true`、`glID: 0 → 1`、`contextRestoredCount: 1`、`reloadingSize: 0`、`failureSize: 0`，截图前后完全一致。另在大厅临时挂载矢量圆角矩形（`GlowFilter`）与 `cacheAsBitmap` 容器（红圆 + `"GFX"` 文本 + `ColorMatrixFilter`）复测一次（测后即移除）：`glID: 1 → 2`、`contextLostCount: 2`、`contextRestoredCount: 2`、截图前后像素一致、零 WebGL 报错。
  2. **场景 2（真实战局棋盘恢复与交互）**：通过 `MeWar.serializeForCreateSfwWithTemplateWarRule` + `Helpers_GameFlow.gotoSinglePlayerWar({ slotIndex: null })` 进入地图 `1`（`20×15`）真实 `SinglePlayerWar`（无 DB 存档写入；`isBoardActive: true`、`activeRenderLeaseCount: 2`、`activeLegacyForegroundPanelIds: ["ActionPlannerPanel","BwTileBriefPanel","BwUnitBriefPanel","SpwSidePanel","SpwTopPanel"]`）。触发 `loseContext()` → `500ms` 确认 `"lost"`（`contextLostCount: 3`、`isCanvasActive: true`、`isRenderLoopAttached: true`）→ `restoreContext()` 后 `sameGlRef: true`、`glID: 2 → 3`、`contextRestoredCount: 3`、`reloadingSize: 0`、`failureSize: 0`，截图核验地形、道路、河流、桥梁、山林、建筑、管道、单位、光标、CO 头像、HUD 与按钮全部完整恢复。恢复后向 `canvas` 派发 `PointerEvent` 点击，光标由 `(0, 0)` 移至 `(10, 6)` 且左下角 `BwTileBriefPanel` 更新为 `Plain x10 y6`；调用 `warView.zoomField` 两次将 `_contentsContainer.scaleX` 由 `1` 缩放至 `1.765`，截图确认画面与交互均正常、零 WebGL 报错。
  3. **场景 3（洁净会话连续二次丢失恢复）**：重载测试标签页 `18` 从初始 `glID: 0`、`contextLostCount: 0`、`contextRestoredCount: 0` 起步（重载后保存的 silent token 触发服务端 `18102` `ExeUserSilentLogin_0004`，为避免额外注册访客账号，场景 3 与场景 4 在 `Login` 页面执行），连续两次执行 `loseContext()` → `500ms` → `restoreContext()`：第 1 轮 `contextLostCount: 1`、`contextRestoredCount: 1`、`glID: 1`（`sameGlRef: true`）；第 2 轮 `contextLostCount: 2`、`contextRestoredCount: 2`、`glID: 2`（`sameGlRef: true`、`reloadingSize: 0`、`failureSize: 0`）。`EgretHost` 与 `CanvasSurfaceBridge` 双快照计数完全一致，证明零重复监听倍增，恢复截图完整一致、零 WebGL 报错。
  4. **场景 4（前台 8s 超时纯 DOM 兜底 + 迟到恢复）**：在前台可见态（`document.hidden === false`、`Helpers_Compatibility.getIsGameHidden() === false`、`fallbackBefore: false`）执行 `ext.loseContext()` 并保持前台等待 `8500ms`；双快照均切至 `webglContextState: "unrecoverable"`（`contextLostCount: 3`、`contextRestoredCount: 2`、`isCanvasActive: true`、`isRenderLoopAttached: true`），`#tw-modal-root [data-tw-webgl-fallback="true"]` 挂载可见（`pointerEvents: "auto"`、`1889×1997`），双语文案完整（`图形渲染上下文暂时中断，请刷新页面恢复。` / `Graphics rendering context lost. Please reload to recover.`），`刷新 / Reload` 按钮启用且经 `document.elementFromPoint` 命中确认可点击（截图核验清晰居中）。随后不刷新直接调用 `restoreContext()`，双快照回正 `webglContextState: "ok"`（`glID: 2 → 3`、`contextRestoredCount: 3`、`reloadingSize: 0`、`failureSize: 0`），`[data-tw-webgl-fallback="true"]` 自动卸载，截图确认登录界面完整恢复、零 WebGL 报错。
- **控制台与清理确认**：全流程控制台零 WebGL 报错与未捕获异常（仅含启动时重定向本地 `serverUrl` 前的远端 `wss://ws_legacy.tinywars.online/` 握手失败日志及场景 4 预期的 8000ms 超时 `Logger.error`：`[EgretHost] WebGL context stayed lost in foreground for 8000ms; marking unrecoverable.`）。已关闭测试标签页 `18`（保留原标签页 `4`），停止本次启动的 `Twgs.MainServer` 守护进程并确认端口 `4000` 已释放（保留预存 MySQL `3306`、Vite `5173` 与调试 Chrome `9222`）。未新增临时文件，未写入任何密码或 Token，未改动根 `README.md`，未执行 `git stage` / `git commit`。
