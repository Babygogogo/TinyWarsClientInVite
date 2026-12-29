# Phase 0D-5c：错误码与文本枚举构建期 AST 内联、多语言按语种拆包与 `ErrorText` 三语治理设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-5c**（双仓联动：Vite 生产构建期 TS AST 常量内联插件消除 `ServerErrorCode` / `ClientErrorCode` / `TextType` 运行时大对象、`langTextGenerator` 发布期校验与拆出 3 份纯单语 `CommonText.{0,1,2}.json`、删除旧单体 `CommonText.json`、客户端启动单语阻塞加载 + 后台静默预拉副语种 + `changeLanguageType` 异步原子切换与 latest-wins 防竞态、`LangStore` 暴露 `loadedLanguages` 与 `loadingLanguageType`、`ErrorText.ts` 全量 196 条补齐西班牙语译文并修正错误文案错配与三语回退链、`Helpers_Text.format` 去 `any` 与规范抛 `Error`，以及双测试套件 + 7 个既有测试适配 + 文档更新 + `dist/` 体积校验 + 本地真实 Chrome 多语种 E2E 验收）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-29 完成双仓只读审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ Phase 0E-3b、[phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md)（Phase 0D-5a）、[phase0d5b1-indexeddb-incremental-migration-and-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5b1-indexeddb-incremental-migration-and-hardening.md)（Phase 0D-5b1）、[phase0d5b2-private-slot-and-level-blob-chunk-sync.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5b2-private-slot-and-level-blob-chunk-sync.md)（Phase 0D-5b2）与 [phase0d5b3-client-error-reporting.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5b3-client-error-reporting.md)（Phase 0D-5b3）均已验收通过；后续 `0D-6a`、`0D-6b`、`0E-4a`、`0E-4b` 另立文档。

---

## 1. 背景、目标、已确认的 5 项核心决策与非目标（Goals & Non-Goals）

### 1.1 背景与实测数据

在进入 React + Tailwind 重构之前，对双仓 `ErrorCodeGenerator`、`langTextGenerator`、[src/lang/](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang)、[src/helpers/Text.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts) 及生产构建产物 `dist/assets/` 进行全量实测审计，确认存在以下 **4 项结构性问题**：

1. **三大枚举运行时字面量对象占据 `core-*.js` 约 20% 体积**：当前生产包 `dist/assets/core-*.js` 总计 **5,839.2 KB raw / 827.9 KB gzip**，其中三个不可 tree-shake 的运行时字面量对象合计 **1,169.0 KB raw（171.0 KB gzip）**：
   - [src/utils/ServerErrorCode.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/utils/ServerErrorCode.ts)（956.7 KB 源码，18,485 行 / 18,478 键）：在 `core-*.js` 中占 **830.2 KB raw / 113.8 KB gzip**；全仓 `src/` 仅引用 **127** 个唯一键（145 处），动态访问 **0 处**、别名引用 **0 处**。
   - [src/utils/ClientErrorCode.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/utils/ClientErrorCode.ts)（342.0 KB 源码，6,349 行 / 6,342 键）：在 `core-*.js` 中占 **298.4 KB raw / 39.4 KB gzip**；全仓 `src/` 引用 **1,141** 个唯一键（1,319 处），动态访问 **0 处**、别名引用 **0 处**。
   - [src/lang/TextType.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/TextType.ts)（65.4 KB 源码，3,646 行 / 3,635 键）：在 `core-*.js` 中占 **40.4 KB raw / 17.8 KB gzip**；全仓 `src/` 引用 **2,494** 个唯一键（9,048 处），动态访问 **0 处**、别名引用 **0 处**。
   - **已实测否定 `const enum` 路线**：在 Vite 8（Oxc 单文件转译）与 [tests/module-loader.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/module-loader.mjs)（`ts.transpileModule`）下，`export const enum`（如 `LanguageType`）会被编译为双向映射运行时对象，反而令体积翻倍。
2. **`CommonText.json` 单体三语全量拉取，首屏冗余下载约 66%**：当前 [src/lang/CommonText.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/CommonText.json)（2,951 键 × 3 语）高达 **1,192.9 KB raw / 266.2 KB gzip**，[src/lang/CommonText.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/CommonText.ts) 在启动时无条件全量拉取；拆成纯单语扁平字典后体积大幅下降：
   - `lang 0`（中文）：**361.8 KB raw / 83.3 KB gzip**
   - `lang 1`（英文）：**394.5 KB raw / 79.9 KB gzip**
   - `lang 2`（西班牙语）：**441.0 KB raw / 90.6 KB gzip**
   - **双语/跨语种依赖现状**：全仓共有 **42 个** `TextType` 键在 15 个文件（`LobbyBottomPanel`、8 个 `*MainMenuPanel`、`ChatPanel`、`WarRules_Utils_Instance`、`WarEvents_Events_Utils`、`Lang_Utils.getLanguageTypeName` 等）中被同步请求第二语种，且存在 **370 处**纯视图 `LanguageChanged` 监听（无 Core 状态副作用）。
3. **`ErrorText.ts` 西班牙语 100% 失效且存在文案错配与高频缺失**：[src/lang/ErrorText.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/ErrorText.ts)（789 行，39.9 KB 源码 / 7.2 KB gzip，共 **195 条** = 119 服务端 + 76 客户端）全部仅为 `[zh, en]` 2 元组，且 [src/lang/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/Utils.ts#L146-L152) 的 `getErrorText()` 直接 `textList[_languageType]` 索引无回退，导致西班牙语（`LanguageType.Spanish = 2`）下所有报错全部退化成 `A0153`（未知错误）；同时核对服务端 [NmhUserRegister.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserRegister.cs#L31-L48) 发现 `ExeUserRegister_ExeWithSocket_0001`（账号禁 `guest_` 前缀）与 `ExeUserRegister_ExeWithSocket_0004`（昵称禁 `guest_` 前缀）均错配为“该账号已被注册”，且 `0D-5a` 全量只读接口统一使用的 `Common_RequestTooFrequent_0001` 缺失映射。
4. **`Helpers_Text.format` 与 `langTextGenerator` 缺少健壮性护栏**：[src/helpers/Text.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts#L9-L64) 仍使用 `any` 并 `throw` 原始字符串（缺少 `Error` 堆栈，不利于 `AppSessions_ClientErrorReporter` 采集）；[langTextGenerator/src/index.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/index.ts)（36 行）直接 `JSON.stringify` 输出，缺少发布期结构校验及 292 条 `F*` 格式化文本的占位符语法/个数一致性校验。

### 1.2 已确认的 5 项核心决策（2026-12-29）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 错误码与 `TextType` 运行时瘦身 | **方案 A：Vite 生产构建期 TS AST 常量内联插件 + 零逃逸 AST 守卫** | 保留 `ErrorCodeGenerator` 与 `ServerErrorCode.ts` / `ClientErrorCode.ts` / `TextType.ts` 完整 TS 导出（零改调用点、保留完整 IDE 补全、兼容后续增删占位项或改显式编号）；新增 `utils/vite/inlineConstantMaps.ts` 在 `vite build` 阶段将三段成员访问替换为数字字面量并清空 3 个运行时大对象；配全仓 AST 守卫与 `dist/assets/core-*.js` 零残余键断言。 |
| 2 | `CommonText.json` 按语种拆包与双语键策略 | **方案 B：3 份纯单语 `CommonText.{0,1,2}.json` + 主语阻塞加载 + 副语后台静默预拉** | `langTextGenerator` 输出扁平 `Record<string, string>` 格式的 `CommonText.{0,1,2}.json`，彻底删除旧单体 `CommonText.json`；启动仅阻塞加载当前主语种（降首屏阻塞 ~66%），随后后台静默预拉 `getSecondaryLanguageType()` 副语种并在就绪后派发 `"LanguageChanged"` 刷新双语 UI；`getLanguageTypeName()` 优先读已加载字典 + 内置三语原生名兜底（`"中文"` / `"English"` / `"Español"`）；`getText(t, lang)` 在目标语种未加载时安全回退已加载语种不崩页。 |
| 3 | 切语言异步语义与 `LangStore` 契约 | **方案 A：`changeLanguageType` 返回 `Promise<boolean>` + latest-wins 防竞态 + Toast 容错** | 目标语种已加载时同步完成切换；未加载时先置 `LangStore.loadingLanguageType` 并 `await ensureLanguageLoaded`，加载成功且未被更新请求覆盖时才原子提交 `_languageType` / `LocalData_Storage` / `LangStore` 并派发 `"LanguageChanged"`；失败保持原语种与存储不变并用当前已加载语种弹 `Toast(A0014)`（不触碰无引用计数的 `CommonBlockPanel`）；后台副语种预拉失败仅 `Logger.warn` 不弹 Toast。 |
| 4 | `ErrorText` 三语治理范围 | **方案 B：保留前端单仓 `ErrorText.ts`，强制三元组补齐全部 196 条西语 + 三语回退链** | 类型收紧为 `readonly [zh: string, en: string, es: string]`；修正 `ExeUserRegister_ExeWithSocket_0001` / `0004` 文案错配，补齐 `Common_RequestTooFrequent_0001`（共 `195 + 1 = 196` 条），一次性补齐全部西班牙语译文；`getErrorText()` 实现回退链 `currentLang → English → Chinese → A0153`（保留 `NoError` 空串与 `UserGuestPrivilege_0000` 免前缀语义）。 |
| 5 | `Helpers_Text.format`、生成器校验、旧文件清理与验收 | **方案 A：全面收口 + 全量测试/构建/Chrome E2E 验收** | 改造 `Helpers_Text.format` 去 `any` 并抛 `Error`；`langTextGenerator` 增加发布期结构与 `F*` 占位符语法/个数校验；删除旧 `src/lang/CommonText.json` 并适配 6 个既有测试 + `network-lang-store.test.mjs`；同步更新 `AGENTS.md` 与 `tinywars-proto-config-pipeline/SKILL.md`；配齐 2 套新建单测/守卫、`dist/` 产物校验及本地真实 Chrome 多语种四场景 E2E。 |

### 1.3 显式非目标（Non-Goals）

以下事项均不属于 `0D-5c`，**施工时严禁顺手改动**：
- 不改动 `TinyWarsGameServerCs`（零服务端代码、配置或 `ServerErrorCode.cs` 变更）。
- 不改动 `CommonProto.proto`、`ErrorCodeGenerator`、`ConfigGenerator`、`UiSkinGenerator`（零 `.exml` / `AllSkins.json` / `default.res.json` 变更）。
- 不改动 `DomainReadModelRegistry` 注册清单（严格保持 **`84` 项**）；不增删任何客户端 Push 监听器（严格保持 **`23` 文件 / `97` 唯一 Push**）。
- 不安装 React / Tailwind / 任何新 npm 依赖；不手改任何生成产物（`CommonText.{0,1,2}.json` 与 `TextType.ts` 必须通过 `langTextGenerator/publish.bat` 生成）。
- **严禁整文件读取** `../TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts`（~35k 行）或 `CommonProto.proto`。
- 不修改任何仓库根 `README.md`；未经明确指令不执行 `git stage` / `git commit`。
- 不涉及后续阶段：`0D-6a`（HTTP `/api/bootstrap` + `/api/config/{ver}.bin`）、`0D-6b`（多标签会话一致性与跨 Tab 同步）、`0E-4a`（React-First 启动与跨栈模态/让位协议）、`0E-4b`（Board 视口/输入净化与 `SpriteManifest` 收口）。

---

## 2. 双仓现状全量审计表、既有守卫预警与目标架构图

### 2.1 双仓受影响文件精确审计表

| 仓库 | 文件路径 | 改动性质 | 现存状况与精确行号 | 0D-5c 处置方案 |
|------|----------|----------|--------------------|----------------|
| `TinyWarsExternals` | [utils/langTextGenerator/src/index.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/index.ts) | 修改 | 36 行；无校验直接输出单体 `CommonText.json` | 新增发布期 `validateCommonText`（结构/非空/`F*` 占位符语法与个数一致）；改为输出 `CommonText.{0,1,2}.json`（不再写旧 `CommonText.json`） |
| `TinyWarsExternals` | [utils/langTextGenerator/publish.bat](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/publish.bat) | 执行 | `call tsc` 后 `call node ./dist/index.js` | 执行重新生成 `src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json` |
| `TinyWarsClientInVite` | `utils/vite/inlineConstantMaps.ts` | 新建 | 不存在（置于 `src/` 外避免污染 Barrel） | 实现 `loadConstantMapsFromSources`、`transformConstantMapReferences` 与 Vite 构建期插件 `inlineConstantMapsPlugin` |
| `TinyWarsClientInVite` | [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts) | 修改 | 75 行；仅配置 `rolldownOptions.output.codeSplitting` | 挂载 `inlineConstantMapsPlugin(srcDir)`（`apply: "build"`、`enforce: "pre"`） |
| `TinyWarsClientInVite` | [src/appSessions/LangStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/LangStore.ts) | 修改 | 58 行；仅含 `languageType` / `isTextLoaded` / `revision` | 扩展 `loadedLanguages`（去重升序冻结数组）与 `loadingLanguageType`；新增 `markLanguageLoaded`、`setLoadingLanguageType` 并保持 `isTextLoaded` 兼容 |
| `TinyWarsClientInVite` | [src/lang/CommonText.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/CommonText.ts) | 修改 | 43 行；单一 `CommonText.json?url&no-inline` 全量加载 | 静态导入 3 份 `CommonText.{0,1,2}.json?url&no-inline`；实现按语种 single-flight `ensureLanguageLoaded`、`prefetchLanguageInBackground`、`isLanguageLoaded`、`init(initialLang)`、`resetForTest` |
| `TinyWarsClientInVite` | `src/lang/CommonText.{0,1,2}.json` | 生成 | 不存在 | 由 `langTextGenerator/publish.bat` 生成的扁平单语 JSON（禁止手改） |
| `TinyWarsClientInVite` | [src/lang/CommonText.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/CommonText.json) | 删除 | 1,192,874 B（2,951 键 × 3 语） | 彻底删除旧单体文件 |
| `TinyWarsClientInVite` | [src/lang/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/Utils.ts#L48-L152) | 修改 | L49 `init`、L60 `changeLanguageType`（同步 void）、L76 `getLanguageTypeName`、L125 `getText`（缺键即抛）、L146 `getErrorText`（无回退） | 增加原生语言名兜底表；`getText` 增加已加载语种回退；`changeLanguageType` 改异步 `Promise<boolean>` + latest-wins + 失败 Toast；`getErrorText` 改三语回退链；`init` 触发副语预拉；新增 `resetForTest` |
| `TinyWarsClientInVite` | [src/lang/ErrorText.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/ErrorText.ts) | 修改 | 789 行（40,835 B）；195 条均为 `[zh, en]`；L183/L195 错配；缺 `Common_RequestTooFrequent_0001` | 收紧 `ErrorTextEntry = readonly [zh: string, en: string, es: string]`；修正注册 `0001`/`0004`；补齐 `Common_RequestTooFrequent_0001`；补齐全部 196 条西班牙语译文 |
| `TinyWarsClientInVite` | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L183) | 修改 | L183 默认 `initLangText = () => Lang_CommonText.init()`；L399 复位 `LangStore` | 默认分支改为 `() => Lang_CommonText.init(LocalData_Storage.getLanguageType())`；`resetForTest()` 增加 `Lang_Utils.resetForTest()` |
| `TinyWarsClientInVite` | [src/helpers/Text.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Text.ts#L9-L64) | 修改 | `format()` 使用 `any` 并 `throw` 原始字符串（L30/L35/L63） | 去 `any`，3 处 `throw` 全部升级为 `new Error(...)`，保持完整 `printf` 语义 |
| `TinyWarsClientInVite` | [src/users/views/UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts#L333) | 修改 | L333 `Lang_Utils.changeLanguageType(languageType);` | 显式加 `void` 标注异步调用意图 |
| `TinyWarsClientInVite` | [src/users/views/UserMiscSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserMiscSettingsPanel.ts#L121) | 修改 | L121 `Lang_Utils.changeLanguageType(num);` | 显式加 `void` 标注异步调用意图 |
| `TinyWarsClientInVite` | `tests/constant-map-inlining.test.mjs` | 新建 | 不存在 | AST 内联正负例、TSX 支持、全仓零逃逸/零未知键守卫与 `dist/` 产物校验 |
| `TinyWarsClientInVite` | `tests/lang-split-and-error-text.test.mjs` | 新建 | 不存在 | 单语 JSON 完整性、旧文件已删、`CommonText` 单飞/重试/预拉、`changeLanguageType` 竞态与失败回退、`LangStore`、`ErrorText` 196 条校验与 `Helpers_Text.format` 单测 |
| `TinyWarsClientInVite` | 7 个既有测试文件 | 适配 | 见第 6.3 节精确清单 | 适配异步 `changeLanguageType`、新 `LangStore` 字段及拆包后的 `CommonText.{0,1,2}.json` 读取 |
| `TinyWarsClientInVite` | [AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md) & [SKILL.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/.agents/skills/tinywars-proto-config-pipeline/SKILL.md) | 修改 | 仍记载生成单体 `src/lang/CommonText.json` | 同步更新为 `src/lang/CommonText.{0,1,2}.json` 与构建期常量内联约定 |

### 2.2 既有守卫预警（6 条红线）

1. **三层 Barrel 边界与顺序零变化**（[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs)）：`utils/vite/inlineConstantMaps.ts` 必须置于 `src/` 之外，不进入任何 Barrel；[src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 保持现有导出清单与顺序零改动（`Lang_Constants` L250、`AppSessions_LangStore` L251、`Lang_TextType` L252、`Helpers_Text` L385、`Lang_CommonText` L391、`Utils_ClientErrorCode` L392、`Utils_ServerErrorCode` L393、`Lang_ErrorText` L394、`Lang_Utils` L395、`LocalData_Storage` L401），注意 `Lang_CommonText` 不得在模块顶层急切引用 `Lang_Utils` / `LocalData_Storage`（仅在函数体内调用以保证零 TDZ）。
2. **`AppCore.bootstrap()` 的 `initLangText` 失败短路断言**（[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L847-L868)）：当外部传入会抛错的 `options.initLangText` 时，测试断言 `events` 严格为 `[]`。因此默认语种解析**必须放在默认 `initLangText` 箭头函数内部**（`options.initLangText ?? (() => Lang_CommonText.init(LocalData_Storage.getLanguageType()))`），绝不能在调用 `options.initLangText()` 之前触发 `Networks_Manager.checkAndOverrideGameVersion()` 或 `Lang_Utils.init()`。
3. **既有测试对 `Lang_CommonText.CommonText[id]` 的直接赋值**（[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L1100-L1164) 等）：这些测试直接写入 3 元素数组 `['offline', 'offline', 'offline']`。因此运行时内存字典类型保持 `Record<number, (string | undefined)[]>`，保持 100% 向后兼容。
4. **切语言调用路径守卫**（[tests/network-lang-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs#L547-L560)）：强制断言 [UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts) 与 [UserMiscSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserMiscSettingsPanel.ts) 只能通过 `Lang_Utils.changeLanguageType(` 切换语言，不得直接调用 `setCurrentLanguageType`、`LocalData_Storage.setLanguageType` 或 `Notifications_Dispatcher.dispatch("LanguageChanged")`。
5. **Node VM 测试加载器对 `?url` 资源文件的磁盘存在性要求**（[tests/module-loader.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/module-loader.mjs#L69-L87)）：`SyntheticModule` 要求 `import ... from "./CommonText.0.json?url&no-inline"` 对应的物理文件已存在磁盘。因此 Phase 1 必须先执行 `langTextGenerator/publish.bat` 产出 3 份 JSON，再运行前端单测。
6. **生成器源与生成产物纪律**（[AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md)）：绝不整文件读取 `../TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts`；绝不手改 `src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json`。

### 2.3 目标架构图与关键时序图

```mermaid
flowchart LR
    subgraph Externals["TinyWarsExternals 生成期"]
        ECGen["ErrorCodeGenerator"] --> SrvTS["src/utils/ServerErrorCode.ts"]
        ECGen --> CliTS["src/utils/ClientErrorCode.ts"]
        LTGen["langTextGenerator (含 validateCommonText)"] --> TTypeTS["src/lang/TextType.ts"]
        LTGen --> CT0["CommonText.0.json (zh)"]
        LTGen --> CT1["CommonText.1.json (en)"]
        LTGen --> CT2["CommonText.2.json (es)"]
    end

    subgraph ViteBuild["Vite 8 生产构建 (apply: build, enforce: pre)"]
        AST["utils/vite/inlineConstantMaps.ts"]
        SrvTS --> AST
        CliTS --> AST
        TTypeTS --> AST
        Src["src/**/*.{ts,tsx} 三段常量引用"] --> AST
        AST --> CoreOut["dist/assets/core-*.js (-171 KB gz, 零大对象)"]
    end

    subgraph Runtime["客户端运行时"]
        CT0 -. "?url&no-inline 按需拉取" .-> CTMod["Lang_CommonText"]
        CT1 -. "?url&no-inline 按需拉取" .-> CTMod
        CT2 -. "?url&no-inline 按需拉取" .-> CTMod
        CTMod --> LangStore["AppSessions_LangStore"]
        LangUtils["Lang_Utils (原生名兜底 + 回退链 + latest-wins)"] --> CTMod
        LangUtils --> ErrText["Lang_ErrorText (196 条三元组)"]
        LangUtils --> LangStore
    end
```

```mermaid
sequenceDiagram
    participant App as "AppCore.bootstrap()"
    participant Storage as "LocalData_Storage"
    participant CT as "Lang_CommonText"
    participant Utils as "Lang_Utils"
    participant Store as "AppSessions_LangStore"
    participant UI as "Views / React"

    Note over App,UI: 阶段 1：启动加载（仅阻塞主语种）
    App->>Storage: "getLanguageType() (同步读 localStorage/Cookie)"
    App->>CT: "init(initialLang)"
    CT->>CT: "ensureLanguageLoaded(initialLang)"
    CT->>Store: "markLanguageLoaded(initialLang)"
    CT-->>App: "主语种就绪 (阻塞解除)"
    CT-)CT: "prefetchLanguageInBackground(secondaryLang)"
    CT-->>Store: "副语种就绪 -> markLanguageLoaded(secondaryLang)"
    CT--)UI: "dispatch(LanguageChanged) 刷新双语副标题"

    Note over App,UI: 阶段 2：切换至未缓存语种 (如首次切西班牙语)
    UI->>Utils: "changeLanguageType(Spanish)"
    Utils->>Utils: "gen = ++_switchGeneration"
    Utils->>Store: "setLoadingLanguageType(Spanish)"
    Utils->>CT: "await ensureLanguageLoaded(Spanish)"
    alt 网络成功且 gen 仍为最新
        CT-->>Utils: "resolved"
        Utils->>Store: "setLoadingLanguageType(null) + setLanguageType(Spanish)"
        Utils->>Storage: "setLanguageType(Spanish)"
        Utils--)UI: "dispatch(LanguageChanged)"
        Utils-)CT: "prefetchLanguageInBackground(English)"
        Utils-->>UI: "return true"
    else 失败且 gen 仍为最新
        CT--xUtils: "rejected"
        Utils->>Store: "setLoadingLanguageType(null)"
        Utils--)UI: "showToast(getText(A0014)) (保持原语种与存储不变)"
        Utils-->>UI: "return false"
    else 已被更新切换覆盖 (stale gen)
        CT-->>Utils: "resolved/rejected"
        Utils-->>UI: "return false (不覆写当前语言)"
    end
```

---

## 3. Vite 构建期 TS AST 常量内联插件与防回退守卫详细设计

### 3.1 模块落点与接口（`utils/vite/inlineConstantMaps.ts`）

该文件置于 `src/` 之外（与现有 `utils/publisher/`、`utils/fileCopier/` 同级），不进入三层 Barrel，可同时被 [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts) 和 `tests/constant-map-inlining.test.mjs` 直接导入。

**目标常量源映射表**（固定 3 项，禁止硬编码任何成员数值）：

| 命名空间（Barrel 导出名） | 对象名 | 源文件（相对 `src/`） | 空壳替代导出 |
|---------------------------|--------|------------------------|--------------|
| `Utils_ServerErrorCode` | `ServerErrorCode` | `utils/ServerErrorCode.ts` | `export const ServerErrorCode = Object.freeze({});` |
| `Utils_ClientErrorCode` | `ClientErrorCode` | `utils/ClientErrorCode.ts` | `export const ClientErrorCode = Object.freeze({});` |
| `Lang_TextType` | `TextType` | `lang/TextType.ts` | `export const TextType = Object.freeze({});` |

**导出函数签名**：
1. `loadConstantMapsFromSources(srcDir: string): ConstantMapRegistry`
   - 使用 `ts.createSourceFile` 解析上述 3 个生成源文件顶层 `export const <ObjName> = { ... } as const;` 语句；
   - 校验每个成员属性值为有限数字字面量（支持正数、负数与 `0`），记录 `Map<string, number>`；
   - 校验重复键或空对象直接抛 `Error`；保留各源文件的规范化绝对路径集合（小写、正斜杠），供 Vite `load(id)` 精确匹配。
2. `transformConstantMapReferences(filePath: string, sourceText: string, registry: ConstantMapRegistry): TransformResult`
   - 返回 `{ code: string; changed: boolean; replacementCount: number; violations: ConstantMapViolation[] }`；
   - **快速预筛**：若 `!/(Utils_ServerErrorCode|Utils_ClientErrorCode|Lang_TextType)/.test(sourceText)` 直接跳过 AST 解析，确保构建耗时几乎无感；
   - **ScriptKind 判定**：按 `.tsx` / `.ts` 自动选择 `ts.ScriptKind.TSX` / `ts.ScriptKind.TS`，天然兼容未来 `src/react/**/*.{ts,tsx}`；
   - **放行清单**（不替换、不报错）：
     - `ImportDeclaration` / `ImportSpecifier` / `ExportDeclaration`（`import { Utils_ServerErrorCode }`、`export * as ...`）；
     - 类型位置：`QualifiedName`、`TypeQueryNode`、`TypeReferenceNode` 内部（如 `Utils_ServerErrorCode.ServerErrorCode` 类型标注）；
     - `src/internal.ts` / `src/internalBoard.ts` / `src/internalLegacy.ts` Barrel 定义文件与 3 个源定义文件本身。
   - **严格替换规则**：
     - 仅匹配运行时三段 `PropertyAccessExpression`：`<Ns>.<Obj>.<Member>`；
     - 查 `registry.byNamespace.get(Ns).values.get(Member)`；若不存在，记录 `"unknownMember"` violation；
     - 记录区间 `[node.getStart(sf), node.getEnd(), String(value)]`，注意避免重复嵌套访问子节点。
   - **逃逸用法拦截（零白名单）**：
     - 动态下标访问：`NS.Obj[expr]`、`NS[expr]`；
     - 别名/解构/整对象传递：`const X = NS.Obj`、`Object.keys(NS.Obj)`、将两段 `NS.Obj` 或一段 `NS` 作为值传入函数或赋值；
     - 上述任一情形记录含精确 `file:line` 与代码片段的 `ConstantMapViolation`。
   - **逆序拼接替换**：按 `start` 降序应用 `[start, end, replacement]`，保证偏移精准且不破坏其余位置代码与行列结构（如需保留换行，仅原地替换表达式本身即可）。
3. `inlineConstantMapsPlugin(srcDir: string): Plugin`
   - `name: "tw-inline-constant-maps"`、`enforce: "pre"`、`apply: "build"`；
   - `buildStart()`：调用 `loadConstantMapsFromSources(srcDir)` 缓存 `registry`；
   - `load(id)`：跳过 `\0` 虚拟模块与查询参数后匹配 3 个生成源文件规范化路径，直接返回极简空壳 `export const <ObjName> = Object.freeze({});`（保留导出符号以防 Rolldown 报缺失导出）；
   - `transform(code, id)`：跳过非 `src/` 目录或非 `.ts` / `.tsx` 文件（含 `?` 静态资源 query 如 `?url&no-inline`）；执行 `transformConstantMapReferences`；若 `violations.length > 0` 则 `this.error(...)` 立即阻断生产构建；否则若 `changed` 则返回 `{ code, map: null }`。

### 3.2 `vite.config.ts` 接入方式

在 [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts) 顶部导入 `inlineConstantMapsPlugin` 并在 `defineConfig` 中追加 `plugins: [inlineConstantMapsPlugin(srcDir)]`，既有 `rolldownOptions.output.codeSplitting.groups`（`core` / `board` / `legacy`）完全保持不变。

> **为什么只在 `apply: "build"` 启用？**  
> 开发态（`vite dev`）和 Node VM 单测继续直接读完整 TS 对象，避免 HMR 修改生成文件时出现内存常量表缓存失配，且调试堆栈保持原始符号名；同时靠 `tests/constant-map-inlining.test.mjs` 对全仓 `src/**/*.{ts,tsx}` 跑同一套 AST 守卫，确保开发态能立即捕获任何动态访问或别名逃逸。

### 3.3 零白名单 AST 守卫与产物断言

- 静态守卫（`tests/constant-map-inlining.test.mjs`）：遍历 `src/**/*.{ts,tsx}`（排除 Barrel 与 3 个生成源文件本身），断言 `violations` 为 `[]`；并覆盖合成正例（普通访问、TSX JSX prop、类型位置混用）与合成负例（`NS.Obj[k]`、`const X = NS.Obj`、`Object.keys(NS.Obj)`、未知成员、单独传 `NS`）。
- 产物断言（Phase 3 执行 `npm run build` 后）：断言 `dist/assets/core-*.js` 中**不再包含** `ServerDisconnect0001`、`BwWar_BaseInit_00`、`A0000:` 字面量对象键，且记录减重前后的 raw / gzip 字节数。

---

## 4. `langTextGenerator` 按语种拆包与客户端异步语言体系详细设计

### 4.1 `TinyWarsExternals/utils/langTextGenerator/src/index.ts`

1. **保持 `TextType.ts` 生成逻辑完全不变**（`export const TextType = { ... } as const;` 与 `TextType` / `TextTypeKey` 类型导出）。
2. **新增发布期校验函数 `validateCommonText(commonText, textTypeMap)`**（在写盘前执行，任一失败抛 `Error` 阻断发布）：
   - 校验 `commonText` 为非空普通对象；
   - 逐条校验 key 匹配 `/^(0|[1-9]\d*)$/`；value 为长度严格等于 `3` 的非空字符串数组（`every(v => typeof v === "string" && v.length > 0)`）；
   - 校验 `F*` 格式化区间（`TextType.F0000 <= id < TextType.R0000`，当前共 **292 条**）：复用与客户端一致的 `printf` 词法规则解析三语占位符：
     - 普通字符 `^[^\x25]+` 与转义 `^%%`；
     - 占位符 `^\x25(?:(\d+)\$)?(\+)?(0|'[^$])?(-)?(\d+)?(?:\.(\d+))?([b-fosuxX])`；
     - 若存在无法识别的 `%` 序列直接抛错；
     - 校验三语占位符**个数严格一致**（注：已实测全库 2,951 条全部通过；仅 `F0026`（ID `3126`）中文为 `%s`、英/西为 `%d`，占位符个数均为 1 且调用方 `ChatPanel.ts:238` 传入数值 `cdTime`，按个数校验不会误报；同时若未来某条新增了参数个数不等的译文则会被立即拦截）。
3. **按语种拆包输出（替代旧单体 `CommonText.json`）**：
   - 循环 `lang = 0, 1, 2` 构建扁平对象 `Record<string, string>`，写入：
     - `../../../TinyWarsClientInVite/src/lang/CommonText.0.json`
     - `../../../TinyWarsClientInVite/src/lang/CommonText.1.json`
     - `../../../TinyWarsClientInVite/src/lang/CommonText.2.json`
   - 不再写出 `../../../TinyWarsClientInVite/src/lang/CommonText.json`（并在施工时删除客户端仓库内残留的旧单体文件）。
   - 发布日志打印各语种条目数与字节数，便于核验。

### 4.2 `src/appSessions/LangStore.ts`

扩展 `LangSnapshot`（保持 `ExternalStore` 不可变冻结与引用复用 / Structural Sharing）：

```ts
export type LangSnapshot = Readonly<{
    languageType        : Lang_Constants.LanguageType;
    isTextLoaded        : boolean;
    loadedLanguages     : readonly Lang_Constants.LanguageType[];
    loadingLanguageType : Lang_Constants.LanguageType | null;
    revision            : number;
}>;
```

- `_EMPTY_LOADED_LANGUAGES: readonly Lang_Constants.LanguageType[] = Object.freeze([]);`
- 语义约定：
  - `isTextLoaded` 保持兼容（当 `markLanguageLoaded` 标记任意语种后自动置 `true`；既有 `setTextLoaded(boolean)` 仍保留以兼容旧测试）；
  - `loadedLanguages` 为去重升序的冻结数组，重复标记已加载语种时返回原快照引用（不递增 `revision`、不触发订阅通知）；
  - `loadingLanguageType` 在未处于切换拉包中时为 `null`，同值写入短路返回原快照引用；
  - `reset()` 还原为 `_INITIAL_SNAPSHOT`（`languageType: Chinese`, `isTextLoaded: false`, `loadedLanguages: []`, `loadingLanguageType: null`, `revision: 0`）。
- 导出 API：`getSnapshot`、`subscribe`、`setLanguageType`、`setTextLoaded`、`markLanguageLoaded`、`setLoadingLanguageType`、`reset`。

### 4.3 `src/lang/CommonText.ts`

- 静态导入 3 份单语 JSON 的 Vite URL（`?url&no-inline`，不打进 `core-*.js`）：
  ```ts
  import commonTextZhUrl from "./CommonText.0.json?url&no-inline";
  import commonTextEnUrl from "./CommonText.1.json?url&no-inline";
  import commonTextEsUrl from "./CommonText.2.json?url&no-inline";
  ```
- 运行时内存字典保持向后兼容结构：
  `export const CommonText: Record<number, (string | undefined)[]> = {};`
- 模块级状态：
  - `_loadedLanguages = new Set<Lang_Constants.LanguageType>()`
  - `_loadPromises = new Map<Lang_Constants.LanguageType, Promise<void>>()`
  - `_resetGeneration = 0`（测试复位防异步串扰）
- 导出 API：
  1. `isLanguageLoaded(languageType: Lang_Constants.LanguageType): boolean`
  2. `ensureLanguageLoaded(languageType: Lang_Constants.LanguageType): Promise<void>`
     - 若 `_loadedLanguages.has(languageType)` 立即返回 `Promise.resolve()`；
     - 复用按语种 single-flight `_loadPromises.get(languageType)`；
     - Fetch 对应语种 URL；HTTP 非 `ok` 或 JSON 非非空普通对象、或任意 key 非 `/^(0|[1-9]\d*)$/`、或任意 value 非 `string` 时抛 `Error` 并清除 `_loadPromises` 条目以支持重试；
     - 校验当前 `generation === _resetGeneration` 后，将条目写入 `(CommonText[id] ??= [])[languageType] = text`，标记 `_loadedLanguages.add(languageType)`，调用 `AppSessions_LangStore.markLanguageLoaded(languageType)`。
     - 若 `generation !== _resetGeneration`（测试中途 reset），静默放弃写回。
  3. `prefetchLanguageInBackground(languageType: Lang_Constants.LanguageType, onNewlyLoaded?: () => void): void`
     - 若 `isLanguageLoaded(languageType)` 则立即返回；
     - 记录调用时 `generation = _resetGeneration` 并 fire-and-forget 调用 `ensureLanguageLoaded(languageType)`；
     - 仅当本次确实新加载完成（此前未加载）且 `generation === _resetGeneration` 时触发 `onNewlyLoaded?.()`；
     - 失败时仅 `Logger.warn(...)`，**绝不抛出 unhandledrejection、绝不弹 Toast**。
  4. `init(initialLanguageType: Lang_Constants.LanguageType = LocalData_Storage.getLanguageType()): Promise<void>`
     - **零顶层 TDZ**：`LocalData_Storage` 与 `Lang_Utils` / `Notifications_Dispatcher` 仅在函数体内引用（按 `internal.ts` 导出顺序 `Lang_CommonText` 位于 L391，`Lang_Utils` L395、`LocalData_Storage` L401 之后，但 ESM 仍应避免模块求值期访问后置模块）；
     - 校验/兜底合法语种后 `await ensureLanguageLoaded(targetLanguage)`；
     - 主语种就绪后立即触发 `prefetchLanguageInBackground(Lang_Utils.getSecondaryLanguageType(targetLanguage), () => { Notifications_Dispatcher.dispatch("LanguageChanged"); })`；
     - 注：如 `targetLanguage` 加载失败，异常继续上抛给 `AppCore.bootstrap()` 的 `onLangTextError` / `ClientErrorReporter.reportBootstrapError("langText", error)` 流程。
  5. `resetForTest(): void`
     - 递增 `_resetGeneration`、清空 `_loadedLanguages` 与 `_loadPromises`、删除 `CommonText` 对象上的所有自有属性。

### 4.4 `src/lang/Utils.ts`

1. **原生语言名兜底表**：
   ```ts
   const _NATIVE_LANGUAGE_NAMES: Readonly<Record<Lang_Constants.LanguageType, string>> = {
       [Lang_Constants.LanguageType.Chinese] : "中文",
       [Lang_Constants.LanguageType.English] : "English",
       [Lang_Constants.LanguageType.Spanish] : "Español",
   };
   ```
   `getLanguageTypeName(type)`: 优先读取 `Lang_CommonText.CommonText[B0624/B0625/B1435]?.[type]`，未加载或为空时返回 `_NATIVE_LANGUAGE_NAMES[type] ?? null`（注意：`CommonText` 中 `B0624/B0625/B1435` 原生槽位分别就是 `"中文"` / `"English"` / `"Español"`，零视觉差异且永不抛 `Lang_GetText_00`）。
2. **`getText(t, languageType = getCurrentLanguageType())` 安全回退**：
   - 查询顺序：`data[languageType]` → `data[_languageType]` → `data[English]` → `data[Chinese]` → `data` 中第一个非 `null/undefined` 的字符串；
   - 仅当 `data` 不存在或所有已加载语种均无该键时才抛出 `ClientErrorCode.Lang_GetText_00`。
   - **效果**：在副语种后台预拉尚未返回的极短窗口内（或预拉失败时），大厅/主菜单副标题优雅退化为当前主语种而非抛错崩页；一旦预拉完成，自动触发 `LanguageChanged` 无缝切回双语。
3. **`changeLanguageType(language): Promise<boolean>`（异步原子提交 + latest-wins）**：
   - 模块级变量 `let _switchGeneration = 0;`；
   - 若 `!checkIsValidLanguageType(language)`：直接返回 `false`；
   - `const generation = ++_switchGeneration;`；
   - **分支 A（目标 === 当前语种）**：清理 `AppSessions_LangStore.setLoadingLanguageType(null)`（取消可能仍在途的旧切换意图），返回 `true`（不写存储、不派发 `LanguageChanged`）；
   - **分支 B（目标语种已加载）**：同步清理 `loadingLanguageType(null)`、调用 `_commitLanguageChange(language)`（更新 `_languageType`、`LangStore.setLanguageType`、`LocalData_Storage.setLanguageType`、`Notifications_Dispatcher.dispatch("LanguageChanged")`）、后台预拉新副语种 `getSecondaryLanguageType(language)`，返回 `true`；
   - **分支 C（目标语种未加载）**：
     - `AppSessions_LangStore.setLoadingLanguageType(language);`
     - `await Lang_CommonText.ensureLanguageLoaded(language);`
     - 失败时：若 `generation !== _switchGeneration` 返回 `false`；否则 `setLoadingLanguageType(null)`、`Logger.warn(...)`、安全 `try { UiBridges_AppUiBridge.showToast(getText(Lang_TextType.TextType.A0014)); } catch {}`，**严禁修改 `_languageType` 与 `LocalData_Storage`**，返回 `false`；
     - 成功时：若 `generation !== _switchGeneration`（例如用户先点了西语又立刻切回中文/英文）直接返回 `false`（已加载好的西语包保留在内存缓存中不浪费，但不覆写当前语种）；否则 `setLoadingLanguageType(null)`、执行 `_commitLanguageChange(language)`、触发新副语种后台预拉，返回 `true`。
4. **`init()` 与 `resetForTest()`**：
   - `init()`：保持 `setCurrentLanguageType(LocalData_Storage.getLanguageType())`，并调用 `Lang_CommonText.prefetchLanguageInBackground(getSecondaryLanguageType(), () => Notifications_Dispatcher.dispatch("LanguageChanged"))`（幂等：若 `CommonText.init` 已拉起同一语种的 single-flight Promise，不会发第二次网络请求）。
   - `resetForTest()`：递增 `_switchGeneration`、重置 `_languageType = Lang_Constants.LanguageType.Chinese`（不触发外部通知或存储写入）。

### 4.5 `src/appSessions/AppCore.ts` 与 2 处 UI 调用方

- [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L183)：
  ```ts
  const initLangText = options.initLangText ?? (() => Lang_CommonText.init(LocalData_Storage.getLanguageType()));
  ```
  *(保持在默认箭头函数内部读取 `LocalData_Storage.getLanguageType()`，避免影响 [app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L847-L868) 的 `events === []` 断言。)*
- `AppCore.resetForTest()`：在 `AppSessions_LangStore.reset()` 旁同步调用 `Lang_Utils.resetForTest()`。
- [src/users/views/UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts#L333) 与 [src/users/views/UserMiscSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserMiscSettingsPanel.ts#L121)：仅改为 `void Lang_Utils.changeLanguageType(...)`，严格满足 `tests/network-lang-store.test.mjs:547` 守卫。

---

## 5. `ErrorText.ts` 全量三语补齐、回退链与 `Helpers_Text.format` 规范化详细设计

### 5.1 `src/lang/ErrorText.ts`

1. **强类型收紧**：
   ```ts
   export type ErrorTextEntry = readonly [zh: string, en: string, es: string];
   export const ErrorText: Readonly<Record<number, ErrorTextEntry>> = { ... };
   ```
   编译器强制所有 196 条记录均具备中、英、西 3 个字符串，防止后续新增条目再次漏写西班牙语。
2. **3 处明确语义修复与补齐**：

| 错误码 | 位置 / 依据 | 原文案（错配 / 缺失） | 新三语（zh / en / es） |
|--------|-------------|------------------------|------------------------|
| `ExeUserRegister_ExeWithSocket_0001` | [ErrorText.ts:183](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/ErrorText.ts#L183) / [NmhUserRegister.cs:31](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserRegister.cs#L31) | 误写为“该账号已被注册” | `"账号不能以“guest_”开头，请修改后再试"` / `"The account cannot start with \"guest_\"."` / `"La cuenta no puede comenzar con \"guest_\"."` |
| `ExeUserRegister_ExeWithSocket_0004` | [ErrorText.ts:195](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/ErrorText.ts#L195) / [NmhUserRegister.cs:46](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserRegister.cs#L46) | 误写为“该账号已被注册” | `"昵称不能以“guest_”开头，请修改后再试"` / `"The nickname cannot start with \"guest_\"."` / `"El apodo no puede comenzar con \"guest_\"."` |
| `Common_RequestTooFrequent_0001` | `0D-5a` 全量只读接口统一限流码（原缺失） | 缺失（退化为 `A0153`） | `"请求过于频繁，请稍后重试"` / `"Too many requests, please retry later."` / `"Demasiadas solicitudes. Por favor, inténtelo de nuevo más tarde."` |

3. **其余 193 条西语补齐与术语统一规范**（Phase 2 全量写入，施工后由 `tests/lang-split-and-error-text.test.mjs` 强校验）：
   - `NoError` 保留 `["", "", ""]`，其余 **195 条**三项全部非空（`trim().length > 0`）；
   - 保持与 `CommonText` 既有西语术语一致：
     - CO / 部队 / 势力 / 队伍：`CO`、`unidad`、`fuerza`、`equipo`；
     - AI / 模式：`IA`、`cooperativo`、`campaña`、`War Room`、`RogueLike`、`partida clasificatoria`、`repetición`；
     - 编辑器 / 规则 / 事件：`regla preestablecida`、`evento`、`acción`、`condición`、`nodo de condición`、`diálogo simple`、`objetivo de misión`、`expresión`、`función lambda`、`talento`；
     - 账号 / 房间 / 网络：`cuenta`、`contraseña`、`apodo`、`correo electrónico`、`invitado`、`sala`、`partida`、`sesión`、`mantenimiento`、`archivo de guardado`。

### 5.2 `src/lang/Utils.ts` `getErrorText()`

```ts
export function getErrorText(code: Utils_ServerErrorCode.ServerErrorCode | Utils_ClientErrorCode.ClientErrorCode): string {
    if (code === Utils_ServerErrorCode.ServerErrorCode.NoError) {
        return "";
    }
    const textList = Lang_ErrorText.ErrorText[code];
    const text = textList
        ? (
            textList[_languageType]
            || textList[Lang_Constants.LanguageType.English]
            || textList[Lang_Constants.LanguageType.Chinese]
            || null
        )
        : null;
    return code === Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0000
        ? `${text || getText(Lang_TextType.TextType.A0153)}`
        : `${getText(Lang_TextType.TextType.B0452)} ${code}: ${text || getText(Lang_TextType.TextType.A0153)}`;
}
```

- 精确行为：
  - `NoError` 直接返回 `""`（避免误显示 `Error 0: Please notify...`）；
  - 正常报错按 `当前语种 → 英文 → 中文 → A0153` 回退（跳过空串）；
  - `UserGuestPrivilege_0000` 保持不带 `Error <code>:` 前缀的既有特殊展示契约。

### 5.3 `src/helpers/Text.ts` `format()`

- 彻底移除 `any` 类型注解：收紧 `a`、`f`、`m`、`s`、`p`、`c`、`x` 与 `o` 的精确类型（`string` / `number` / `RegExpExecArray | null` / `string[]`）；
- 将 3 处原始字符串 `throw` 升级为 `Error` 实例，保证调用栈可被 `AppSessions_ClientErrorReporter` 完整采集：
  - `throw ('Too few arguments.')` → `throw new Error("Too few arguments.")`
  - `throw ('Expecting number but found ' + typeof (a))` → ``throw new Error(`Expecting number but found ${typeof a}`)``
  - `throw ('Huh ?!')` → ``throw new Error(`Invalid format string near: ${f}`)``
- 完整保留既有 `printf` 语法兼容：`%s`、`%d`、`%i`、`%f`、`%e`、`%b`、`%c`、`%o`、`%u`、`%x`、`%X`、`%%`、位置参数（如 `%1$s`）、`+` 正号、填充字符（`0` 或 `'char`）、`-` 左对齐、最小宽度与 `.precision` 精度（含字符串截断）。
- 注意检查边界：若 `args.length === 0` 或 `f == null` 时直接返回 `""` 或保持清晰行为，避免 `f` 为 `undefined` 时死循环或误判（现有 `while (f)` 在 `undefined` 下已会返回 `""`）。

---

## 6. 测试矩阵、静态防回退守卫、既有测试适配与关键坑点预警

### 6.1 新建测试 1：`tests/constant-map-inlining.test.mjs`

1. `loadConstantMapsFromSources` 正确解析全部 3 个生成源文件（校验键数量：服务端 > 18,000、客户端 > 6,000、`TextType` > 3,600，无重复与非数字值）。
2. 合成正例：普通 `.ts` 与 `.tsx`（JSX 属性表达式、模板字符串、对象键计算属性）中的 `Utils_ServerErrorCode.ServerErrorCode.*`、`Utils_ClientErrorCode.ClientErrorCode.*`、`Lang_TextType.TextType.*` 精确替换为数字字面量；`import` 与类型标注位置（`QualifiedName` / `TypeQueryNode` / `TypeReferenceNode`）原样放行不被破坏。
3. 合成负例：逐一拦截并报错：
   - 动态下标 `Utils_ServerErrorCode.ServerErrorCode[key]`；
   - 别名赋值 `const C = Utils_ClientErrorCode.ClientErrorCode;`；
   - 整对象传递 `Object.keys(Lang_TextType.TextType)`；
   - 未知键 `Lang_TextType.TextType.DOES_NOT_EXIST`；
   - 单独引用命名空间值 `console.log(Utils_ServerErrorCode)`。
4. 全仓 AST 守卫：扫描全量 `src/**/*.{ts,tsx}`（排除 Barrel 与 3 个生成源文件本身），断言 `violations` 严格为空（`0` 逃逸、`0` 未知键）。
5. 产物回归校验（当 `dist/assets/core-*.js` 存在时执行）：断言不含 `ServerDisconnect0001`、`BwWar_BaseInit_00`、`A0000:` 字面量对象键，确保内联插件真实生效。

### 6.2 新建测试 2：`tests/lang-split-and-error-text.test.mjs`

1. 磁盘产物完整性校验：断言 `src/lang/CommonText.json` **已不存在**；`CommonText.0.json`、`CommonText.1.json`、`CommonText.2.json` 均存在、格式为扁平 `Record<string, string>`、键集合完全一致且覆盖全部 2,951 键、无空串；并覆盖 `F*` 292 条占位符语法与个数一致性断言。
2. `CommonText` 按语种加载单飞与重试：并发两次 `ensureLanguageLoaded(1)` 仅发 1 次 `fetch`；失败时清除 in-flight Promise、不污染 `loadedLanguages`、支持后续重试成功；`resetForTest()` 后丢弃过期在途写回。
3. 后台副语种预拉：`init(Chinese)` 仅 `await` `CommonText.0.json` 即 resolve，随后后台自动发起 `CommonText.1.json` 并在完成后派发 1 次 `"LanguageChanged"`；预拉失败仅 `Logger.warn`、不抛异常、不弹 Toast。
4. `getLanguageTypeName` 与 `getText` 回退：在 3 份字典均未加载时 `getLanguageTypeName(0/1/2)` 分别返回 `"中文"` / `"English"` / `"Español"`；在副语种未加载时 `getText(key, secondaryLang)` 回退主语种不抛错，全语种均无该键时才抛 `Lang_GetText_00`。
5. `changeLanguageType` 完整状态机：
   - 已加载语种：同步切换、写存储、派发 `"LanguageChanged"`、返回 `true`；
   - 同语种：清 `loadingLanguageType`、短路不写存储不派发、返回 `true`；
   - 未加载语种成功：经历 `loadingLanguageType = target → null`、原子提交并预拉新副语种、返回 `true`；
   - latest-wins 竞态：先触发 `changeLanguageType(Spanish)`（hang）再触发 `changeLanguageType(English)`（已加载或先完成），旧西语请求晚返回时不得覆写为西语并返回 `false`；
   - 失败回滚语义：网络失败时清 `loadingLanguageType`、保持原 `_languageType` 与 `localStorage` 不变、弹 `Toast(A0014)`、返回 `false`。
6. `LangStore` 快照契约：重复 `markLanguageLoaded` / `setLoadingLanguageType` 保持引用不变与 `revision` 不变；`loadedLanguages` 始终升序去重且冻结。
7. `ErrorText` 完整性与回退链：断言总条目 === `196`、无重复键、所有条目长度 === `3`、`NoError` 为 `["", "", ""]`、其余 195 条中英西全部非空；断言 `ExeUserRegister_ExeWithSocket_0001` 与 `0004` 含义区分（账号 vs 昵称 `guest_` 前缀）；断言 `Common_RequestTooFrequent_0001` 存在；断言西语直接返回西语文案、人工置空测试项时按 `es → en → zh → A0153` 回退、`UserGuestPrivilege_0000` 无前缀、`NoError` 返回 `""`。
8. `Helpers_Text.format`：覆盖 `%s/%d/%i/%f/%e/%b/%c/%o/%u/%x/%X/%%`、位置参数 `%1$s`、宽度/补零/左对齐/精度/正号；断言 3 处异常分支抛出 `err instanceof Error`（非原始字符串）。

### 6.3 既有测试适配清单（精确 7 个文件）

| 测试文件 | 精确行号 | 原假设 | 适配方式 |
|----------|----------|--------|----------|
| [tests/network-lang-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs) | L374–L560 | `CommonText.init()` fetch 3 元组数组；`changeLanguageType` 同步执行；`LangStore` 仅 3 字段 | 适配扁平单语 JSON mock、`await langUtils.changeLanguageType(...)` 与 `loadedLanguages` / `loadingLanguageType` 快照断言，保留 L547 委托守卫 |
| [tests/talent-draw-in-battle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/talent-draw-in-battle.test.mjs#L33-L34) | L33–L34 | 直接读 `src/lang/CommonText.json` | 改为读取 `CommonText.{0,1,2}.json` 合并为 `{ [id]: [zh, en, es] }` 注入 |
| [tests/user-login-panel.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/user-login-panel.test.mjs#L353-L361) | L353–L361 | 断言 `CommonText.json` 含 `B1569` | 改为读取并合并 `CommonText.{0,1,2}.json` 校验三语 `B1569` |
| [tests/wea-set-player-state-co-board-cost-percentage-offset.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/wea-set-player-state-co-board-cost-percentage-offset.test.mjs#L23) | L23 | 直接读 `src/lang/CommonText.json` | 改为合并读取 `CommonText.{0,1,2}.json` |
| [tests/wea-set-player-state-co-max-board-count-offset.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/wea-set-player-state-co-max-board-count-offset.test.mjs#L23) | L23 | 直接读 `src/lang/CommonText.json` | 改为合并读取 `CommonText.{0,1,2}.json` |
| [tests/wea-set-player-state-co-zone-radius-offset.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/wea-set-player-state-co-zone-radius-offset.test.mjs#L23) | L23 | 直接读 `src/lang/CommonText.json` | 改为合并读取 `CommonText.{0,1,2}.json` |
| [tests/wea-set-player-state-overriding-base-energy.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/wea-set-player-state-overriding-base-energy.test.mjs#L23) | L23, L430 | 直接读 `src/lang/CommonText.json` | 改为合并读取 `CommonText.{0,1,2}.json`（含 L430 测试标题/注释同步更新） |

*(注：可在 `tests/helpers/` 新增一个小 helper 如 `loadCommonTextTriple()` 供上述 6 个测试共享，避免重复拼接逻辑。)*

### 6.4 关键坑点提前预警（8 条）

1. **禁止使用 `export const enum`**：已实测 Vite 8（Oxc）与 Node VM `ts.transpileModule` 都会生成双向运行时对象，必须走 AST 构建期插件内联。
2. **注意 `load(id)` 中 3 个源文件与 Barrel 导出对齐**：`internal.ts` 使用 `export * as Utils_ServerErrorCode from "./utils/ServerErrorCode.ts";`，空壳模块**必须**导出同名 `ServerErrorCode`（`ClientErrorCode`、`TextType`），否则 Rolldown 报 `missing export`。
3. **Vite `?url&no-inline` 静态资源 query 过滤**：`transform(code, id)` 必须剥离或跳过带 `?` 的资源模块 ID（如 `CommonText.0.json?url&no-inline`），否则误把 JSON/URL 模块当 TS 源码解析。
4. **注意 `AppCore.bootstrap()` 的 `events === []` 测试红线**：读取 `LocalData_Storage.getLanguageType()` 只能放在默认 `initLangText` 箭头函数内，绝不能提前到 `options.initLangText` 之前执行。
5. **警惕 `Lang_CommonText` → `Lang_Utils` / `LocalData_Storage` 的模块求值期 TDZ**：`internal.ts` 中 `Lang_CommonText` 在 L391，`Lang_Utils` 在 L395、`LocalData_Storage` 在 L401，模块顶层不得读取两者属性，仅可在函数体内调用。
6. **区分 `F0026` 类型差异与真实占位符缺失**：`F0026`（ID `3126`）中文 `%s`、英/西 `%d` 属于既有合法兼容写法，校验器应校验“三语语法合法 + 占位符个数相等”，避免误阻断 `publish.bat`。
7. **切语言竞态与 `CommonBlockPanel` 冲突**：`changeLanguageType` 绝不调用无引用计数的 `AppUiBridge.openBlock/closeBlock`；必须使用 `_switchGeneration` 实现 latest-wins，并在断网失败时保留原语种与 `localStorage` 不变。
8. **严禁手改生成产物与整文件读取 `CommonText.ts`**：`langTextGenerator/src/CommonText.ts` 约 35k 行，仅允许查看/修改 `langTextGenerator/src/index.ts` 并运行 `publish.bat`；Windows PowerShell 调用批处理需使用 `& $env:ComSpec /c publish.bat`（在 `utils/langTextGenerator` 目录下）。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：`langTextGenerator` 校验升级与按语种拆包输出（`TinyWarsExternals` + 删除旧单体）
- [x] 修改 `../TinyWarsExternals/utils/langTextGenerator/src/index.ts`：新增 `validateCommonText` 与 `CommonText.{0,1,2}.json` 扁平拆包输出。
- [x] 在 `../TinyWarsExternals/utils/langTextGenerator/` 下执行 `& $env:ComSpec /c publish.bat`，检查完整输出确认生成 `src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json` 且零报错。
- [x] 删除旧单体 `TinyWarsClientInVite/src/lang/CommonText.json`。
- [x] 核对 3 份生成 JSON 体积与 2,951 条键集合一致性。

### Phase 2：构建期内联插件、异步语言体系、`ErrorText` 三语补齐与 `Helpers_Text.format`（`TinyWarsClientInVite`）
- [x] 新建 `utils/vite/inlineConstantMaps.ts` 并在 `vite.config.ts` 挂载 `inlineConstantMapsPlugin(srcDir)`。
- [x] 改造 `src/appSessions/LangStore.ts`（增加 `loadedLanguages`、`loadingLanguageType`、`markLanguageLoaded`、`setLoadingLanguageType`）。
- [x] 改造 `src/lang/CommonText.ts`（3 份 `?url&no-inline` 导入、单飞加载、后台副语预拉、`init(initialLang)`、`resetForTest`）。
- [x] 改造 `src/lang/Utils.ts`（原生语言名兜底、`getText` 回退、`changeLanguageType` 异步 + latest-wins + 失败 Toast、`getErrorText` 三语回退链、`init`、`resetForTest`）。
- [x] 改造 `src/appSessions/AppCore.ts`（默认 `initLangText` 传主语种 + `resetForTest` 复位 `Lang_Utils`）与 2 个面板（`UserLoginBackgroundPanel.ts:333`、`UserMiscSettingsPanel.ts:121` 加 `void`）。
- [x] 全量更新 `src/lang/ErrorText.ts`（收紧 3 元组、修正注册 `0001`/`0004`、补 `Common_RequestTooFrequent_0001`、补齐全部 196 条西班牙语译文）。
- [x] 改造 `src/helpers/Text.ts`（去 `any`、3 处 `throw` 改 `new Error(...)`）。

### Phase 3：测试、守卫、文档同步与静态构建校验
- [x] 新建 `tests/constant-map-inlining.test.mjs` 与 `tests/lang-split-and-error-text.test.mjs`。
- [x] 适配第 6.3 节全部 7 个既有测试文件（视需要新增 `tests/helpers/load-common-text.mjs` 复用）。
- [x] 同步更新 `AGENTS.md` 与 `.agents/skills/tinywars-proto-config-pipeline/SKILL.md` 中关于 `CommonText.{0,1,2}.json` 与构建期常量内联的说明。
- [x] 运行 `npm run check`（`tsc --noEmit`）、全量 `npm test`、`npm run build`。
- [x] 记录 `dist/assets/core-*.js` 与 `CommonText.{0,1,2}.-*.json` 体积对比（对照基线：`core-*.js` **5,839.2 KB raw / 827.9 KB gz**、`CommonText-*.json` **1,164.9 KB raw / 266.2 KB gz**），确认零残余枚举对象键；如运行了本地临时检查脚本则清理。

### Phase 4：本地 Vite + `chrome-devtools-local` 真实 Chrome 四场景 E2E 验收
- [x] **首屏单语阻塞加载 + 副语后台预拉**：清理缓存并以中文/英文分别冷启动，检查 Network 面板首屏仅阻塞请求当前语种 `CommonText.{0|1}.*.json`（~80–84 KB gz），主语种就绪进入登录页后自动在后台静默拉取副语种，**不请求**第 3 语种 `CommonText.2.*.json`。
- [x] **双语副标题与原生语言名**：进入大厅与任意 `*MainMenuPanel`，确认主/副语双语副标题正常显示且无闪烁报错；打开语言切换列表确认 3 个原生语言名（`中文` / `English` / `Español`）正常显示。
- [x] **首次切西班牙语按需拉包 + 断网失败回退**：点击切换到西班牙语，确认触发并加载 `CommonText.2.*.json` 且界面立即切换；在 DevTools Offline / 拦截该请求条件下从干净缓存首次切未加载语种，确认弹出 `A0014` Toast，原语种、屏幕文案与 `localStorage` 均保持不变。
- [x] **西语报错原生显示与零异常**：在西班牙语状态下触发错误提示（例如调用 `getErrorText` 核验或触发登录校验/限流提示），确认直接展示原生西班牙语文案而非 `A0153`，且 Console 零未捕获报错。

---

## 8. Phase 3 验收结果记录（2026-12-29）

- **前序基线提交**：
  - `TinyWarsExternals`（`refactor_for_ui`）：`a62d5bd6e`（Phase 1：发布期校验与按语种拆包输出）
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`030146c3`（Phase 1：切换为 `CommonText.{0,1,2}.json` 并删除旧单体）、`b6102844`（Phase 2：构建期 AST 常量内联插件、异步单语加载、`ErrorText` 三语补齐与 `Helpers_Text.format` 加固）
- **`npm run check`（`tsc --noEmit`）**：exit `0`（`0` 错误）。
- **`npm test`（`node --experimental-vm-modules --test tests/*.test.mjs`，含 `dist/` 产物校验）**：exit `0`，**902 / 902** 通过（`0` 失败，`0` 取消，`0` 跳过，`0` todo，`148.44s`）；含新增 `tests/constant-map-inlining.test.mjs`（**6 / 6**，扫描 `src/**/*.{ts,tsx}` `10,466` 处替换 / `0` 违规 + `dist/` 产物零残余断言）、`tests/lang-split-and-error-text.test.mjs`（**8 / 8**，含 `2,951` 键与 `292` 条 `F*` 占位符校验、`196` 条 `ErrorText` 三语与回退链、`Helpers_Text.format` 全量断言）及已适配的全部 7 个既有测试文件（共享 `tests/helpers/load-common-text.mjs`）。
- **`npm run testEgretCircleRef`**：exit `0`，**7 / 7** 通过（`0` 失败，`0` 跳过，`29.84s`）。
- **`npm run build`（`tsc && vite build`）与产物对比**（exit `0`，`3237` 模块，built in `2.16s`；其余 chunk：`rolldown-runtime-XKyaHtl9.js` `0.7 KB raw / 0.4 KB gz`、`index-Cy8tmg_o.js` `3.0 KB raw / 1.4 KB gz`、`board-CAqJY8Ln.js` `456.2 KB raw / 121.4 KB gz`、`legacy-BmrqRFPY.js` `2,607.3 KB raw / 383.7 KB gz`；体积均以 `bytes / 1024` + Node `zlib.gzipSync` 实测，并附 Vite 十进制 reporter 输出）：
  - `core-*.js`（`core-DbZ-MRta.js`）：基线 `5,839.2 KB raw / 827.9 KB gz` → 实施后：`4,624.5 KB raw / 653.5 KB gz`（`4,735,497 B` raw / `669,216 B` `gzipSync`；`-1,214.7 KB raw / -174.4 KB gz`，约 `-20.8% raw / -21.1% gz`；Vite reporter 显示 `4,735.49 kB │ gzip: 672.20 kB`）。
  - `CommonText` 首屏主语种：基线 `1,164.9 KB raw / 266.2 KB gz` → 实施后（已确认无单体 `CommonText-*.json`）：
    - `CommonText.0-p6WwAco7.json`（zh）：`361.8 KB raw / 83.3 KB gz`（`370,510 B` / `85,273 B`，`-68.9% raw / -68.7% gz`）
    - `CommonText.1-DFvE5CBc.json`（en）：`394.5 KB raw / 79.9 KB gz`（`403,963 B` / `81,862 B`，`-66.1% raw / -70.0% gz`）
    - `CommonText.2-CIJNWnW2.json`（es）：`441.0 KB raw / 90.6 KB gz`（`451,595 B` / `92,729 B`，`-62.1% raw / -66.0% gz`）
  - 零残余键断言（`ServerDisconnect0001` / `BwWar_BaseInit_00` / `A0000:`）：全部 `false`（通过）。

---

## 9. Phase 4 验收结果记录（2026-12-29）

- **运行环境与零代码改动**：
  - 复用宿主机预存 MySQL `3306`（PID `6756`）、`vite dev` `5173`（PID `34116`）与调试 Chrome `9222`（PID `35712`，保留预存标签页 `4`）；
  - 临时启动 `vite preview --host 127.0.0.1 --port 4173 --strictPort`（PID `19536`，验证 Phase 3 AST 内联生产产物 `dist/`）与本地 `Twgs.MainServer`（`dotnet run --no-build`，WebSocket `4000` / Orleans `11111` & `30001`，PID `37876`）；
  - 通过 `chrome-devtools-local` `navigate_page` `initScript` 仅在浏览器内存中将 `wss://ws_legacy.tinywars.online` 重定向至 `ws://127.0.0.1:4000`（`window.WebSocket.__twLocalRedirected === true`），零源码 / `appsettings*.json` / 根 `README.md` 改动；四个场景使用独立 `isolatedContext` 标签页（`p0d5c-prod-zh`、`p0d5c-prod-en`、`p0d5c-dev-main`、`p0d5c-dev-offline`）。
- **场景 1（首屏单语阻塞加载 + 副语后台预拉）**：
  - **生产中文冷启动**（`vite preview :4173`，`p0d5c-prod-zh`，`localStorage.TinyWarsStorage_Legacy_Language = "0"`）：`core-DbZ-MRta.js`（`200`，`4,735,497 B` decoded / `669,216 B` encoded）加载正常；`CommonText.0-p6WwAco7.json`（`200`，`startTime: 174.2 ms` → `responseEnd: 182.6 ms`，`85,273 B` encoded / `370,510 B` decoded）完成后才发起 `CommonText.1-DFvE5CBc.json`（`200`，`startTime: 186.1 ms` → `responseEnd: 194.3 ms`，`81,862 B` encoded / `403,963 B` decoded）；`0` 次 `CommonText.2-*.json` 或单体 `CommonText-*.json` 请求；Console `error` `0` 条；截图确认中文登录页与 `中文` / `English` / `Español` 列表正常渲染。
  - **生产英文冷启动**（`vite preview :4173`，`p0d5c-prod-en`，空 `localStorage` 默认英文 `1`）：`CommonText.1-DFvE5CBc.json`（`200`，`startTime: 180.2 ms` → `responseEnd: 189.9 ms`，`81,862 B` encoded / `403,963 B` decoded）完成后才发起 `CommonText.0-p6WwAco7.json`（`200`，`startTime: 194.1 ms` → `responseEnd: 201.8 ms`，`85,273 B` encoded / `370,510 B` decoded）；`0` 次 `CommonText.2-*.json` 或单体请求；Console `error` `0` 条。
  - **开发服中文冷启动**（`vite dev :5173`，`p0d5c-dev-main`，`Language = "0"`）：Network 仅拉取 `/src/lang/CommonText.0.json?no-inline`（`200`, `reqid=3224`）与 `/src/lang/CommonText.1.json?no-inline`（`200`, `reqid=3226`），`0` 次 `CommonText.2.json` 请求；`AppSessions_LangStore.getSnapshot()` 为 `{ languageType: 0, isTextLoaded: true, loadedLanguages: [0, 1], loadingLanguageType: null, revision: 2 }`，`isLanguageLoaded(0/1/2)` 为 `true / true / false`；`UserLoginBackgroundPanel._listLanguage` 在未拉取西语包时渲染 `["中文", "English", "Español"]`；Console `error` `0` 条。
- **场景 2（双语副标题与 3 个原生语言名）**：
  - 经 `AppSessions_AuthController.loginAsGuest()` 登录本地 `Twgs.MainServer`（不记录任何 Token 或密码）进入大厅；
  - `LobbyBottomPanel` 双语标签：`["我的履历", "My Profile"]`、`["在线聊天", "Online Chat"]`、`["地图编辑", "Map Editor"]`、`["游戏数据", "Game Chart"]`；
  - `SpmMainMenuPanel` 双语标签：`["战役", "Campaign"]`、`["肉鸽", "RogueLike"]`、`["挑战模式", "War Room"]`、`["自定义模式", "Custom Mode"]`、`["继续战斗", "Continue"]`；
  - 打开 `UserMiscSettingsPanel` → `CommonChooseSingleNumberPanel` 语言选择框，选项文本及 `Lang_Utils.getLanguageTypeName(0/1/2)` 均为 `["中文", "English", "Español"]`，此时 `isLanguageLoaded(2)` 仍为 `false`（未触发西语拉包），Console `error` `0` 条。
- **场景 3（首次切西语按需拉包 + 断网失败回退与恢复重试）**：
  - **开发服 UI 切换**（`p0d5c-dev-main`）：在 `CommonChooseSingleNumberPanel` 双击确认西班牙语后，Network 按需拉取 `/src/lang/CommonText.2.json?no-inline`（`200`, `reqid=3237`）；`LangStore.getSnapshot()` 更新为 `{ languageType: 2, isTextLoaded: true, loadedLanguages: [0, 1, 2], loadingLanguageType: null, revision: 6 }`；`localStorage.TinyWarsStorage_Legacy_Language` 更新为 `"2"`；`LobbyBottomPanel` 切换为 `["Mi Perfil", "My Profile"]`、`["Chat En línea", "Online Chat"]`、`["Editor de Mapas", "Map Editor"]`、`["Tabla de Juego", "Game Chart"]`；`SpmMainMenuPanel` 切换为 `["Campaña", "Campaign"]`、`["RogueLike", "RogueLike"]`、`["Sala de Guerra", "War Room"]`、`["Modo Personalizado", "Custom Mode"]`、`["Continuar", "Continue"]`；Console `error` `0` 条。
  - **生产包画布点击切换**（`p0d5c-prod-en`）：在生产英文登录页向 `<canvas>` `Español` 项中心（`(106.67, 581.33)`）派发真实 `pointerdown` / `pointerup`，按需拉取 `CommonText.2-CIJNWnW2.json`（`200`，`startTime: 75883.9 ms` → `responseEnd: 75893.1 ms`，`92,729 B` encoded / `451,595 B` decoded），`localStorage` 变为 `"2"`，截图确认登录页切为 `Cuenta` / `Contraseña` / `Recordar Contraseña` / `Ingresar` / `Registrarse*` / `Visitantes`（注：`Export Map Cache` 仍为英文，属 `langTextGenerator/src/CommonText.ts` 既有源文案，不在 `0D-5c` 改动范围），Console `error` `0` 条。
  - **断网失败回滚与在线重试**（`p0d5c-dev-offline`）：干净缓存中文冷启动（`loadedLanguages: [0, 1]`、`isLanguageLoaded(2) === false`）后开启 `Offline` 网络模拟并调用 `Lang_Utils.changeLanguageType(2)` → 返回 `false`；Network 记录 `GET /src/lang/CommonText.2.json?no-inline` 失败（`net::ERR_INTERNET_DISCONNECTED`, `reqid=3233`，Console 产生该 1 条浏览器网络错误）；`FloatText` 弹出中文 `A0014` Toast（`"发生网络错误，请稍后再试。亦可尝试刷新浏览器。"`）；`currentLang` 保持 `0`、`LangStore` 为 `{ languageType: 0, isTextLoaded: true, loadedLanguages: [0, 1], loadingLanguageType: null, revision: 4 }`、`localStorage` 保持 `"0"`、登录按钮保持 `"登录"`；恢复在线后重试 `Lang_Utils.changeLanguageType(2)` 返回 `true`，`loadedLanguages` 更新为 `[0, 1, 2]`、`languageType: 2`、`localStorage: "2"`、登录按钮切换为 `"Ingresar"`。
- **场景 4（西语错误提示原生显示 + Console 零异常）**：
  - 在 `p0d5c-dev-main` 西语状态下核验全部 **196** 条 `Lang_ErrorText.ErrorText`：`NoError` 返回 `""`，其余 **195** 条均精确匹配原生西语 `[2]` 译文，**`0` 条**回退至 `A0153`（`"Por favor, notifique al equipo desarrollador."`）；抽查 `UserGuestPrivilege_0000` 为 `"No disponible para invitados. Por favor, regístrate. :)"`（无 `Error <code>:` 前缀），`Common_RequestTooFrequent_0001` 为 `"Error 3: Demasiadas solicitudes. Por favor, inténtelo de nuevo más tarde."`。
  - 登出后保持西语，触发客户端校验 `loginWithPassword("a", "b")` 弹出西语 `A0001` Toast（`"Cuenta no válida"`）；向本地 `Twgs.MainServer` 发起零落库 `guest_` 前缀注册校验：`ExeUserRegister_ExeWithSocket_0001`（`14842`）与 `ExeUserRegister_ExeWithSocket_0004`（`14845`）均精确返回对应错误码并在 `FloatText` 弹出原生西语 Toast（`"Error 14842: La cuenta no puede comenzar con \"guest_\"."`、`"Error 14845: El apodo no puede comenzar con \"guest_\"."`）；Console `error` `0` 条。
- **清理确认**：
  - 已关闭全部 4 个临时 Chrome 标签页（`28`/`29`/`30`/`31`），保留预存标签页 `4`；
  - 已停止临时启动的 `vite preview`（`4173`）与 `Twgs.MainServer`（`4000`/`11111`/`30001`），端口已释放，保留预存 `5173`/`3306`/`9222`；
  - 无额外临时脚本或截图落盘，三仓工作树干净（仅本次文档更新），零源码 / `appsettings*.json` / 根 `README.md` 改动，零密钥或 Token 写入文档。
