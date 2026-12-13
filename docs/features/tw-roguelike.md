# TinyWars RogueLike 模式（RLW）需求规格与技术执行方案

> **文档用途**：本文档为 TinyWars 新增 **RogueLike 单人闯关模式（简称 RLW）** 的唯一权威需求规格与工程执行蓝图。后续任意开发会话只需结合仓库根目录 `AGENTS.md` 及 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-war-architecture`、`tinywars-local-dev`）阅读本文档，即可按里程碑 **M1–M6** 无歧义推进跨仓库实现与验证。
>
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：
> - `TinyWarsExternals`：Protobuf 协议源、Excel 配置源、错误码/多语言/UI 皮肤生成器
> - `TinyWarsGameServerCs`：.NET 10 + Microsoft Orleans 9.1.2 服务端与 MySQL 存储
> - `TinyWarsClientInVite`：Vite 8 + TypeScript 6 ESM 客户端

---

## 1. 模式定位与核心不变量（Non-Negotiable Invariants）

在动手编码前，以下顶层业务与架构不变量必须全程严格遵守：

1. **线性关卡序列 + 在线多剧本镜像 Campaign**：
   - 完整镜像战役（Campaign）的多剧本在线管理架构。支持创建/启停多个 RogueLike 剧本（`rlwCampaignId`）；每个剧本维护有序 `allLevelIdArray`、`enabledLevelIdArray`、`designerUserIdArray` 与独立排行榜。
   - 新增独立管理权限 `UserPrivilege.isRogueLikeManager`（仅管理员可授），指定设计师在客户端地图编辑器内直接在线制作并保存关卡，沿用战役「单文件覆盖 + `revision + 1` + 自动禁用 + 时间戳广播 + 客户端 IndexedDB 按需拉取缓存」链路。
2. **单关 1–4 难度自选 + 自由定制颜色**：
   - 每张关卡地图通过 `MapRawData.templateWarRuleArray` 关联 **1–4 个互不重复的难度规则**（可选 **简单（1）/ 一般（2）/ 困难（3）/ 噩梦（4）**），每个已启用的难度由设计师在地图元数据中独立配置 `templateWarRuleId`、标准回合数、标准动作数、得分百分比倍率、保底得分及可选稀有度覆盖倍率。
   - 玩家在营地预览下一关时可切换查看该关已配置的 1–4 套难度规则与敌方情报，在进入每关前自由选择本关可选难度；**并可在开战前自由指定所有势力（含己方与 AI）的颜色皮肤 `unitAndTileSkinId`**（参考 `src/singleRankRoom/view/SrrCreateQuickSettingsPanel.ts`，各非中立势力颜色互不重复）。
3. **开局 CO 锁定 + 无限天赋槽 + 营地商店（无 CO 商品）**：
   - 新开 Run 时，玩家从 `CoBasicCfg.isEnabledForRlw` 白名单中**自由任选 1 名初始 CO**，该 CO 贯穿整局直至通关（中途不可更换 CO），同时锁定本局能量体系 `lockedCoEnergyTypeId`（`1 = DoR` 或 `2 = Trilogy`）。
   - **商店不出售 CO**，仅保留「随机天赋货架（支持递增费用重随）+ 已拥有天赋栏（直接花金币再买一层 / 每次出售 1 层）」。
   - **天赋槽数量不设上限**，移除旧 `level` / `groupId` / 升阶链设计，采用「**多次获得同一天赋、属性自然累加**」：同一天赋可在 `maxStackCount`（`0` = 不限）与额外 CO 技能上限（`AdditionalCoSkillIdList.MaxCount = 100`）内重复获取，所有天赋效果仍严格收口到现有 `PlayerAttributeBonus` 8 个字段。
4. **单槽云端存档 + 禁悔棋 + 固定种子重开**：
   - **独立于 `StoreForSpmWarSaveSlot` 的 10 个常规单人槽位**，全模式所有 RogueLike 剧本共用 **唯一 1 个云端 Run 存档槽**（`StoreForRlwUserSave`：`WorldSave` + `WarSave`，客户端同步缓存在 IndexedDB `StoreRlwUserSave`）。任意剧本新开 Run 均弹窗确认并清除现有 `WorldSave` 与 `WarSave`。
   - 客户端战局复用 `ProviderForDualWars` 双战局架构（无视图权威 `innerWar` + 迷雾过滤可见 `outerWar`），**禁用悔棋**。
   - 允许**不限次数**读取 `WarSave`（回到战中存档点）与读取 `WorldSave`（回到当前关 Turn 1 重开，不能回退到上一关；**重开本关允许重新改选难度与势力颜色**）。
   - 读 `WorldSave` 重开本关时，服务端**复用当前关初次开战生成的固定 `currentLevelSeedRandomState`**（防止反复重开刷运气/AI 随机），递增 `currentAttemptIndex`，换发新的 `activeWarSignature` 并立即清空旧 `WarSave`。
5. **无需新建 `GrainRlwUser` + 验证队列防 CPU 爆满 + 两阶段过关确认**：
   - 用户级 RLW 状态读写与状态机操作直接挂在现有 `GrainUser` 上，**不新建 `GrainRlwUser`**。
   - 耗 CPU 的战局重演验算参照 `SrwValidator` / `CawValidator` 架构，全部下沉到 `Twgs.MainServer` 进程外的持久化单并发队列 `StoreForRlwValidation` + `RlwValidator` 消费循环（任意时刻仅 1 个重演在跑，绝不打爆 CPU，也完全不阻塞 `GrainUser`），完成后通过常规推送协议 `MsgRlwLevelClearValidated.S` 通知客户端。
   - **两阶段确认**：
     - **阶段一（验算入队 → 后台串行重演 → 落盘凭证）**：玩家单关胜利后上传操作日志入队；`RlwValidator` 同步重演验算通过后，调用 `GrainUser.setRlwPendingLevelClear(expectedWarSignature, pendingLevelClear)` 做毫秒级 CAS 落盘（写 `WorldSave.pendingLevelClear`），**此时绝不推进关序、不清空 `WarSave`、不生成免费天赋 N 选 1 与商店随机项**；断线重进可恢复确认弹窗。
     - **阶段二（确认推进 或 放弃重刷）**：玩家点击确认 → `MsgRlwConfirmLevelClear` 直接消费 `PendingLevelClear`（免二次重演），推进 `WorldSave`、清空 `WarSave`、累加总分与等额金币、**将 `PendingLevelClear.gainedTalentArray` 合入 `WorldSave.ownedTalentArray`**，并立即抽样锁定战后奖励；玩家点击暂不推进 → `MsgRlwDiscardPendingLevelClear` 清除凭证，原 `WorldSave`/`WarSave` 保留以便继续刷高分或换难度。
   - **实时锁档防刷随机**：免费 N 选 1 领奖/跳过、商店买天赋、直接升级、出售与重随均实时请求服务端覆写 `WorldSave`，任何操作均不可通过读档反悔或刷新随机池；若在有战中存档（`InWar`）时购买、升级或出售天赋，服务端会同步清除当前关 `WarSave` 并重置为 `LevelReady`。

---

## 2. 系统架构与全生命周期状态机

### 2.1 跨仓库模块关系图

```mermaid
flowchart LR
    subgraph Externals["TinyWarsExternals (Authoritative Sources)"]
        Proto["CommonProto.proto\n(ProtoGenerator)"]
        Excel["FullConfig*.xlsx\n(ConfigGenerator)"]
        ErrLang["ErrorCode / langText /\nUiSkin (.exml)"]
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9)"]
        direction TB
        NMH["NetMessageHandler\n(rogueLike / rlwManagement)"]
        GCM["GrainRlwCampaignManager (0)"]
        GC["GrainRlwCampaign (campaignId)"]
        GLB["GrainRlwLeaderboard (campaignId)"]
        GU["GrainUser (userId)\n(Run State Machine & CAS)"]
        Val["Twgs.MainServer\nRlwValidator Queue Worker"]
        Common["Twgs.Common\nRlwWar + Score/Bonus/Sampling"]
        DB[("MySQL Stores:\nRlwCampaignInfo\nLeaderboardRlw\nRlwUserSave\nRlwValidation")]
        Disk[("Resource/Map/RogueLike/\n(Single-file overwrite)")]
    end

    subgraph Client["TinyWarsClientInVite (Vite 8 + TS 6)"]
        direction TB
        UI["UI Panels:\nSpmMainMenu / RlwCamp /\nRlwConfirm / RlwReward /\nRlwLeaderboard / MeRlwMapData"]
        Prov["rogueLike/mains & managements\n(Gateway + Provider + IndexedDB)"]
        Dual["ProviderForDualWars\n(innerWar + outerWar)"]
        RlwWar["RogueLike_Wars_War\n(No Retract + Custom Score)"]
    end

    Proto --> Server
    Proto --> Client
    Excel --> Server
    Excel --> Client
    ErrLang --> Server
    ErrLang --> Client

    UI --> Prov
    Prov <--> NMH
    UI --> Dual --> RlwWar
    NMH --> GCM & GC & GLB & GU
    NMH --> Val
    Val --> GU & GC & Common & DB
    GU --> GC & GLB & Common & DB
    GC --> DB & Disk
    GLB --> DB
```

### 2.2 Run 完整状态机

```mermaid
stateDiagram-v2
    [*] --> Idle: "无存档 / 主动放弃"
    Idle --> LevelReady: "MsgRlwStartRun (选剧本 + 白名单自由选CO，锁定能量体系)"
    LevelReady --> InWar: "MsgRlwStartLevel (选可选难度与势力颜色，签发固定种子+新签名)"
    InWar --> InWar: "MsgRlwSaveWar (校验warSignature，覆盖云端WarSave)"
    InWar --> LevelReady: "读WorldSave重开/换难度 (复用固定种子，attemptIndex+1，清旧WarSave)"
    InWar --> ValidatingQueue: "MsgRlwSubmitLevelClear (入队 StoreForRlwValidation)"
    ValidatingQueue --> PendingConfirm: "RlwValidator重演通过 -> CAS写PendingLevelClear + 推MsgRlwLevelClearValidated"
    ValidatingQueue --> InWar: "RlwValidator验算失败 -> 推MsgRlwLevelClearValidated(失败错误码)，保留原档"
    PendingConfirm --> LevelReady: "MsgRlwDiscardPendingLevelClear (清凭证，留WorldSave/WarSave继续刷分)"
    PendingConfirm --> PostBattleReward: "MsgRlwConfirmLevelClear (非末关：推进关序、加分与等额金币、清WarSave、生成N选1)"
    PendingConfirm --> Completed: "MsgRlwConfirmLevelClear (末关：置Completed、清WarSave、校验入榜)"
    PostBattleReward --> LevelReady: "MsgRlwClaimTalentReward (领天赋或0金币跳过 -> 立即生成商店货架)"
    LevelReady --> LevelReady: "MsgRlwShopBuyTalent / Upgrade / Sell / Reroll (每步即时覆写WorldSave)"
    InWar --> InWar: "MsgRlwShopReroll (仅重随商店货架，保留当前WarSave)"
    InWar --> LevelReady: "MsgRlwShopBuyTalent / Upgrade / Sell (变更天赋：清WarSave、清空activeWarSignature)"
    Completed --> LevelReady: "MsgRlwStartRun (确认覆盖旧Completed存档新开Run)"
```

---

## 3. 核心数值公式与筛选算法

### 3.1 单关得分与金币公式（前后端整数运算 100% 等价）

地图设计者为每张地图的每个难度规则（`Map.RlwDifficultyRuleData`）配置 4 项计分参数：
- `standardTurns`（标准通关回合数）
- `standardOperationsCount`（标准通关动作数）
- `scoreMultiplierPct`（得分百分比倍率，如 `100` 表示 `1.0x`）
- `guaranteedScore`（保底得分）

单关得分与局内金币产出计算如下：

$$\text{rawDelta} = (\text{standardTurns} - \text{turns}) \times 100 + \text{standardOperationsCount} - \text{executedOperationsCount} + \text{taskObjectiveScore}$$

$$\text{bonusScore} = \begin{cases} \left\lfloor \dfrac{\text{rawDelta} \times \text{scoreMultiplierPct}}{100} \right\rfloor & \text{if } \text{rawDelta} > 0 \\ 0 & \text{otherwise} \end{cases}$$

$$\text{levelScore} = \text{bonusScore} + \text{guaranteedScore}, \qquad \text{goldEarned} = \text{levelScore}$$

- **字段来源**：
  - `turns` = `war.getTurnManager().getTurnIndex()`（从 `1` 起算）
  - `executedOperationsCount` = `war.getExecutedOperationManager().getExecutedOperationsCount()`
  - `taskObjectiveScore` = `war.getTaskObjectiveManager().getScore()`
- **实现一致性要求**：由于仅在 `rawDelta > 0`（且 `scoreMultiplierPct >= 0`）时执行整除，TypeScript 的 `Math.floor((rawDelta * scoreMultiplierPct) / 100)` 与 C# 的整数除法 `(int)((long)rawDelta * scoreMultiplierPct / 100)`（注意用 `long` 防中间乘法溢出）结果完全相同。
- **整局总分**：$\text{runTotalScore} = \sum \text{clearedLevel}.\text{score}$，读档或重开不扣分。

---

### 3.2 `PlayerAttributeBonus` 合成与 DoR/Trilogy 兼容边界

服务端开战签发与同步重演验算时，均通过纯函数 `RlwAttributeBonusHelper.buildFromTalents(gcData, ownedTalentArray)` 从 `ownedTalentArray`（`{ talentId, count }`）确定性合成 `SerialPlayer.playerAttributeBonus`（数值偏移量按 `count` 倍累加、额外技能列表按 `count` 次拼接、覆写能量取最小值且可通过 `maxStackCount = 1` 限制不可叠加）：

| `PlayerAttributeBonus` 字段 | 合成策略 | 体系兼容性与边界说明 |
| :--- | :--- | :--- |
| `coMaxBoardCountOffset` | 全部天赋累加求和 | **仅 DoR 生效**（`Player.getCoMaxBoardCount()` 对 Trilogy 固定返回 `0` 且已钳位 $\ge 0$）。建议配 `coEnergyTypeId = 1` |
| `coBoardCostPercentageOffset` | 全部天赋累加求和 | **仅 DoR 生效**，按 `Players_Utils_Common` 区间钳位。建议配 `coEnergyTypeId = 1` |
| `coZoneRadiusOffset` | 全部天赋累加求和 | **仅 DoR 生效**（`Player.getCoZoneRadius()` 已钳位 $\ge 0$）。建议配 `coEnergyTypeId = 1` |
| `copOverridingBaseEnergy` | 取所有非空覆写值中的**最小值**（最优惠） | **DoR 与 Trilogy 均生效**（Trilogy 由 `Player.checkCanUseCoSkill` 发动；DoR 由 `Unit.checkCanUseCoSkill` 在 CO 单位上发动） |
| `scopOverridingBaseEnergy` | 取所有非空覆写值中的**最小值**（最优惠） | **DoR 与 Trilogy 均生效** |
| `additionalPassiveSkillIdList` | 按 `ownedTalentIdArray` 顺序拼接合并 | **DoR 与 Trilogy 均生效** |
| `additionalCopSkillIdList` | 按 `ownedTalentIdArray` 顺序拼接合并 | **DoR 与 Trilogy 均生效**（可让原本无 COP 的 CO 获得 COP） |
| `additionalScopSkillIdList` | 按 `ownedTalentIdArray` 顺序拼接合并 | **DoR 与 Trilogy 均生效**（可让原本无 SCOP 的 CO 获得 SCOP） |

> **关键代码核实锚点**：
> - Trilogy 发动技能入口：`TinyWarsClientInVite/src/players/Player.ts`（`checkCanUseCoSkill`）
> - DoR 发动技能入口：`TinyWarsClientInVite/src/units/Unit.ts`（`checkCanUseCoSkill`，同样读取 `player.getCoSkills(skillType)`、`getCoPowerEnergy()` 与 `getCoSuperPowerEnergy()`）

---

### 3.3 天赋筛选、加权抽样、Override 与回填算法

#### Step 1：通用硬性资格过滤 `filterEligibleTalents(gcData, worldSave)`
遍历 `FullConfig.RogueLikeTalent`，保留同时满足以下全部条件的天赋 $t$：
1. `t.isEnabled == true` 且 `t.baseWeight > 0`；
2. `t.coEnergyTypeId == 0`（通用）或 `t.coEnergyTypeId == worldSave.lockedCoEnergyTypeId`；
3. 互斥组过滤：若 `t.mutexGroupId != 0`，则玩家当前已拥有天赋中**不存在** `owned.mutexGroupId == t.mutexGroupId && owned.talentId != t.talentId`（同一 `talentId` 继续叠加不受自身互斥组阻挡）；
4. 堆叠上限与额外 CO 技能上限过滤（设玩家当前已拥有该 `talentId` 的层数为 `ownedCount`，未拥有记为 `0`）：
   - 若 `t.maxStackCount > 0`，要求 `ownedCount < t.maxStackCount`；
   - 若获取 +1 层 `t` 会使 `additionalPassiveSkillIdList` / `additionalCopSkillIdList` / `additionalScopSkillIdList` 总长度超过 `Players.Constants.AdditionalCoSkillIdList.MaxCount (100)`，则从抽样池排除（且在玩家手动选奖/购买/再买一层时拦截并提示 `A1044` / `GrainUser_Rlw_0050`）。

#### Step 2：统一加权抽样与回填核心算法 `sampleTalentsWithBackfill(...)`
**战后免费 N 选 1** 与 **营地商店天赋货架** 共用同一套单阶段整数加权公式：

$$\text{effectiveWeight}(t, \text{table}) = t.\text{baseWeight} \times \text{table}[t.\text{rarity}]$$

其中 `table` 为长度 4 的倍率数组（索引 `0..3` 分别对应 `rarity = 1..4`：普通、稀有、史诗、传说）：
- 若传入非空的关卡覆盖表 `overrideTable`（如 `[0, 0, 0, 100]`），其中 `0` 严格表示该稀有度禁出（权重为 `0`），可实现如「某关特定难度必出全传说」。
- **主抽样阶段**：
  - 使用 `primaryTable = overrideTable.length > 0 ? overrideTable : globalTableForClearedDifficulty`。
  - 取 `eligiblePool` 中 `effectiveWeight(t, primaryTable) > 0` 的候选组成主池，逐个无放回加权抽取。
  - **同屏防冲突**：每抽中 1 个天赋 $t$，立即将池中所有 `x.groupId == t.groupId` 以及（若 `t.mutexGroupId != 0`）`x.mutexGroupId == t.mutexGroupId` 的项全部剔除，直到抽满目标数量 `targetCount` 或主池耗尽。
- **回填兜底阶段（Backfill Mode）**：
  - 若 `overrideTable.length > 0` 且主抽样数量 $< \text{targetCount}$：保留已抽中的高优先候选，使用 `globalTableForClearedDifficulty` 对剩余尚未被已选 `groupId` / 非零 `mutexGroupId` 排除的 `eligiblePool` 重新计算权重（取 `> 0` 项），继续无放回抽取并执行同样同屏冲突剔除，补齐至 `targetCount` 或全部合法池耗尽。
- **特殊边界**：
  - **战后免费 N 选 1**：传入 `rewardRarityWeightMultiplierOverride` 与 `RogueLikeGlobalCfg` 的对应难度战后倍率表（Tags `10..13`），`targetCount = postBattleTalentChoiceCount`。若最终抽出 `0` 个，则直接跳过 `PostBattleReward` 阶段并立即生成商店货架进入 `LevelReady`。玩家点击跳过（`talentId = 0`）**不给金币**。
  - **营地商店天赋货架**：在玩家完成战后 N 选 1（领取或跳过）**之后**立即首次生成，传入 `shopRarityWeightMultiplierOverride` 与 `RogueLikeGlobalCfg` 的对应难度商店倍率表（Tags `20..23`），`targetCount = shopTalentSlotCount`。
  - **商店重随软排重（Soft Exclusion）**：重随时记录上一轮货架上**未售出**项的 `groupId` 集合 `prevUnsoldGroupIds`；优先仅在 `groupId ∉ prevUnsoldGroupIds` 的子池上运行上述主抽样+回填；若结果不足 `shopTalentSlotCount`，再放开 `prevUnsoldGroupIds` 备用子池继续补抽（同一货架仍保持 `groupId` 与非零 `mutexGroupId` 唯一）。

#### Step 3：商店两条升级路径定价与防套利规则
1. **方式 1 · 商店随机货架购买同 `groupId` 高阶天赋（`MsgRlwShopBuyTalent`）**：
   $$\text{payPrice}_1 = \max(0,\ \text{target.buyPrice} - \text{owned.buyPrice})$$
   - 未拥有同 `groupId` 时 `owned.buyPrice = 0`，付全价；已拥有低阶（支持跨阶，如 Lv1 买 Lv3）时按原价 100% 抵扣差价并用 `target` 替换 `owned`。
2. **方式 2 · 已拥有天赋栏直接升至 `nextLevelTalentId`（`MsgRlwShopUpgradeTalent`）**：
   $$\text{payPrice}_2 = \max(0,\ \text{next.buyPrice} - \text{owned.sellPrice})$$
   - 已移除冗余的 `upgradePrice` 字段，两种升级路径均直接由 `buyPrice` 与 `sellPrice` 推导；在 `0 <= sellPrice < buyPrice` 下天然保证 $\text{payPrice}_1 < \text{payPrice}_2$。
3. **商店重随费用**：
   $$\text{rerollPrice} = \text{rerollBasePrice} + \text{shopRerollCount} \times \text{rerollPriceIncrement}$$
   - `shopRerollCount` 每次重随 `+1`，进入下一关营地（`ConfirmLevelClear`）时清零。
4. **配置防套利校验（`PhCfgFullConfig` & `GcData` 启动强校验）**：
   - 任意有效天赋：`0 <= sellPrice < buyPrice`；
   - 沿每条 `groupId` 升级链从 `Lv k` 到 `Lv k+1`：`(next.sellPrice - curr.sellPrice) < (next.buyPrice - curr.buyPrice)`。

---

### 3.4 防作弊校验与在线改图降级规则

1. **`warSignature` 计算输入（`GhWarMisc.generateRlwWarSignature`）**：
   - 参数包含：`rlwCampaignId`、`levelId`、`levelRevision`、`difficultyId`、`templateWarRuleId`、`attemptIndex`、`configVersion`、`seedRandomInitialState`、`requesterUserId`、`coId`、**按 `talentId` 排序后的 `ownedTalentArray`（`{talentId}x{count}`）**、以及所有非中立势力的 `(playerIndex, unitAndTileSkinId)`。
2. **同步验算权威重建（`RlwValidator.doValidateRlw`）**：
   - 完全丢弃客户端上传 `SerialWar` 中的 `PlayerAttributeBonus`、`coId`、`SettingsForRlw` 计分参数与地图实体数据；
   - 通过 `GrainRlwCampaign.getEnabledEncodedMapRawData(levelId, levelRevision)` 加载权威地图，结合 `WorldSave` 快照中的 `configVersion`、`coId`、`ownedTalentArray`、`currentDifficultyId`、`currentAttemptIndex`、`currentLevelSeedRandomState`、`activeUnitAndTileSkinIdArray` 重建初始 `RlwWar`，核对 `warSignature` 一致；
   - 顺序调用 `Reviser.revise` 与 `Utils.getNextSystemOrBotOperation` 重演全部 `executedOperationArray`（禁止客户端伪造系统操作），校验 `war.getIsEnded() == true`、真人玩家胜利、且重算得分等于客户端上报 `totalScore`（同时 `settingsForRlw.getTotalScore()` 合法）；
   - 通过后调用 `GrainUser.setRlwPendingLevelClear(expectedWarSignature, pendingLevelClear)` 做 **CAS 检查**：仅当 `worldSave.phase == InWar && worldSave.activeWarSignature == expectedWarSignature` 时写入 `pendingLevelClear`，否则丢弃过期验算结果。
3. **在线改图与版本更新降级处理**：
   - **当前正在打的关卡被修改或禁用**：`getEnabledEncodedMapRawData(levelId, levelRevision)` 返回 `null`，`WarSave` 无法保存或验算直接报错提示；玩家读 `WorldSave` 时服务端按最新 `enabled` 地图及新 `revision` 重新初始化本关（若该关当前仍处于禁用状态，提示等待设计师启用或放弃 Run）。
   - **已过关卡 `revision` 过期或 `configVersion` 非最新**：末关 `ConfirmLevelClear` 时检查：
     1. `worldSave.configVersion == GcManager.getLatestConfigVersion()`；
     2. `worldSave.clearedLevelRecordArray` 的 `(levelId, levelRevision)` 列表与 `GrainRlwCampaign.getAllEnabledLevelIdAndRevisions()` **长度及每一项逐一匹配**。
     - 若任一不满足：Run 仍正常进入 `Completed` 状态、保存玩家历史回顾，但**不写入** `GrainRlwLeaderboard` 与最新版高分统计（客户端弹窗明确告知“因配置或地图版本已更新，本次成绩不计入最新排行榜”）。

---

## 4. 协议与数据模型规范（`TinyWarsExternals`）

### 4.1 `CommonProto.proto` 完整变更草案

> **文件**：`TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，严格禁止复用已有 tag，移除字段必须用数字 `reserved`）。

#### (1) `Config` 新增与扩展（L184–L651）
- **`Config.CoBasicCfg`（L184–L213）**追加：
  ```protobuf
  bool isEnabledForRlw = 29 [default = false];
  ```
- **`Config.RogueLikeTalentCfg`（L614–L627）**扩展（保留既有 `1..3`，将原未上线占位的属性字段 `11..18` 重排至 `30..37`，`11..16` 用于投放与经济参数，`17..29` 留空预留）：
  ```protobuf
  message RogueLikeTalentCfg {
      int32           talentId                        = 1 [default = 0];
      int32           nameTextId                      = 2 [default = 0];
      int32           descTextId                      = 3 [default = 0];
      bool            isEnabled                       = 4 [default = false];
      reserved 5, 6, 7;
      int32           mutexGroupId                    = 8 [default = 0];
      int32           coEnergyTypeId                  = 9 [default = 0];   // 0=通用, 1=DoR, 2=Trilogy
      int32           rarity                          = 10 [default = 0];  // 1=普通, 2=精良, 3=稀有, 4=史诗, 5=传说

      int32           baseWeight                      = 11 [default = 0];
      reserved 12, 13, 14;
      int32           buyPrice                        = 15 [default = 0];
      int32           sellPrice                       = 16 [default = 0];
      int32           conMinCoZoneRadius              = 17;
      int32           conMaxCoZoneRadius              = 18;
      int32           maxStackCount                   = 19 [default = 0];  // 0=不限，>0=最大堆叠层数
      int32           buyPriceIncrement               = 20 [default = 0];  // 每多拥有1层时的购买递增差价（0=不递增）
      int32           buyOwnedPriceMultiplierPct      = 21;                 // 留空表示不能在商店直接多买一层；非空时为相对随机刷出购买费用的百分比倍率（如150表示1.5倍）

      int32           coMaxBoardCountOffset           = 30 [default = 0];
      int32           coBoardCostPercentageOffset     = 31 [default = 0];
      int32           copOverridingBaseEnergy         = 32;
      int32           scopOverridingBaseEnergy        = 33;
      int32           coZoneRadiusOffset              = 34 [default = 0];
      repeated int32  additionalPassiveSkillIdList    = 35;
      repeated int32  additionalCopSkillIdList        = 36;
      repeated int32  additionalScopSkillIdList       = 37;
  }

  message RogueLikeGlobalCfg {
      int32           postBattleTalentChoiceCount             = 1 [default = 0];
      int32           shopTalentSlotCount                     = 2 [default = 0];
      int32           rerollBasePrice                         = 3 [default = 0];
      int32           rerollPriceIncrement                    = 4 [default = 0];

      repeated int32  easyRewardRarityWeightMultipliers       = 10; // 长度=4，对应 rarity 1..4
      repeated int32  normalRewardRarityWeightMultipliers     = 11;
      repeated int32  hardRewardRarityWeightMultipliers       = 12;
      repeated int32  nightmareRewardRarityWeightMultipliers  = 13;

      repeated int32  easyShopRarityWeightMultipliers         = 20;
      repeated int32  normalShopRarityWeightMultipliers       = 21;
      repeated int32  hardShopRarityWeightMultipliers         = 22;
      repeated int32  nightmareShopRarityWeightMultipliers    = 23;
  }
  ```
- **`Config.FullConfig`（L629–L650）**追加：
  ```protobuf
  repeated RogueLikeGlobalCfg RogueLikeGlobal = 31;
  ```

#### (2) `Map`、`WarRule` 与 `WarSettings`（L709–L736, L1692–L1726, L1845–L1851）
- **`Map`** 新增并挂入 `MapRawData`：
  ```protobuf
  message RlwDifficultyRuleData {
      int32           difficultyId                            = 1 [default = 0]; // 1=Easy, 2=Normal, 3=Hard, 4=Nightmare
      int32           templateWarRuleId                       = 2 [default = 0];
      int32           standardTurns                           = 3 [default = 0];
      int32           standardOperationsCount                 = 4 [default = 0];
      int32           scoreMultiplierPct                      = 5 [default = 0];
      int32           guaranteedScore                         = 6 [default = 0];
      repeated int32  rewardRarityWeightMultiplierOverride    = 7; // 空=走全局表；非空=[普通,稀有,史诗,传说]（0=禁出）
      repeated int32  shopRarityWeightMultiplierOverride      = 8; // 空=走全局表；非空=[普通,稀有,史诗,传说]（0=禁出）
  }

  message RogueLikeMapData {
      int32                           rlwCampaignId           = 1 [default = 0];
      int32                           levelId                 = 2 [default = 0];
      int32                           revision                = 3 [default = 0];
      repeated RlwDifficultyRuleData  difficultyRuleArray     = 4;
  }
  ```
  `Map.MapRawData` 新增：`RogueLikeMapData rogueLikeMapData = 20;`。
- **`WarRule.PlayerRule`**（L1725 后）仅新增 1 个字段（不加 `[default = 0]` 以保持 presence 语义）：
  ```protobuf
  int32 rlwAiCoId = 42; // 只在RogueLike模式生效，用于指定AI使用的co；非空表示AI控制，为空表示真人控制；无视bannedCoIdArray与isEnabled
  ```
- **`WarSettings.SettingsForRlw`**（L1845–L1851）：
  ```protobuf
  message SettingsForRlw {
      int32  levelId                  = 1 [default = 0];
      int32  levelRevision            = 2 [default = 0];
      string warSignature             = 3;
      int32  rlwCampaignId            = 4 [default = 0];
      int32  difficultyId             = 5 [default = 0];
      int32  templateWarRuleId        = 6 [default = 0];
      int32  attemptIndex             = 7 [default = 0];

      int32  totalScore               = 10;
      int32  standardTurns            = 11 [default = 0];
      int32  standardOperationsCount  = 12 [default = 0];
      int32  scoreMultiplierPct       = 13 [default = 0];
      int32  guaranteedScore          = 14 [default = 0];
  }
  ```

#### (3) `User` 与 `Leaderboard`（L3439–L3685）
- **`User.UserPrivilege`**：新增 `bool isRogueLikeManager = 16 [default = false];`
- **`User.UserWarStatistics`**：新增：
  ```protobuf
  message UserRlwStatistics {
      int32                                   rlwCampaignId           = 1 [default = 0];
      string                                  configVersion           = 2;
      int32                                   highScore               = 3 [default = 0];
      int32                                   coId                    = 4 [default = 0];
      reserved 5;
      repeated RogueLike.ClearedLevelRecord   clearedLevelRecordArray = 6;
      uint32                                  completedTimestamp      = 7 [default = 0];
      repeated RogueLike.OwnedTalentData      ownedTalentArray        = 8;
  }
  ```
  在 `UserWarStatistics` 中新增 `repeated UserRlwStatistics rlwArray = 4;`。
- **`Leaderboard`**：新增：
  ```protobuf
  message LbRlwCampaign {
      message SingleData {
          int32                                   score                   = 1 [default = 0];
          int32                                   userId                  = 2 [default = 0];
          int32                                   coId                    = 3 [default = 0];
          reserved 4;
          repeated RogueLike.ClearedLevelRecord   clearedLevelRecordArray = 5;
          uint32                                  completedTimestamp      = 6 [default = 0];
          repeated RogueLike.OwnedTalentData      ownedTalentArray        = 7;
      }

      string              configVersion   = 1;
      int32               rlwCampaignId   = 2 [default = 0];
      repeated SingleData dataArray       = 3; // 按 score 降序、同分按 completedTimestamp 升序排列
  }
  ```

#### (4) `RogueLike` 核心结构（L3690–L3698）
```protobuf
message RogueLike {
    message RlwCampaignInfo {
        int32                           rlwCampaignId           = 1 [default = 0];
        bool                            isEnabled               = 2 [default = false];
        repeated int32                  designerUserIdArray     = 3;
        int32                           nextLevelId             = 4 [default = 0]; // 从0开始自增
        repeated int32                  allLevelIdArray         = 5; // 同时也表示线性关卡顺序
        repeated int32                  enabledLevelIdArray     = 6;
        repeated Structure.LanguageText nameArray               = 7;
        repeated Structure.LanguageText descArray               = 8;
        string                          extraLink               = 9;
    }

    message ClearedLevelRecord {
        int32 levelId           = 1 [default = 0];
        int32 levelRevision     = 2 [default = 0];
        int32 difficultyId      = 3 [default = 0];
        int32 score             = 4 [default = 0];
    }

    message PendingLevelClear {
        int32                    levelId          = 1 [default = 0];
        int32                    levelRevision    = 2 [default = 0];
        int32                    difficultyId     = 3 [default = 0];
        int32                    score            = 4 [default = 0]; // = 将发放的金币
        string                   warSignature     = 5;
        int32                    turns            = 6 [default = 0];
        int32                    operationsCount  = 7 [default = 0];
        repeated OwnedTalentData gainedTalentArray = 8; // 本关局内通过事件抽奖新增的天赋层数增量
    }

    message ShopTalentItem {
        int32 talentId          = 1 [default = 0];
        bool  isSold            = 2 [default = false];
    }

    message OwnedTalentData {
        int32 talentId          = 1 [default = 0];
        int32 count             = 2 [default = 0];
    }

    message WorldSave {
        int32                       rlwCampaignId                   = 1 [default = 0];
        string                      configVersion                   = 2;
        int32                       phase                           = 3 [default = 0]; // 1=LevelReady, 2=InWar, 3=PostBattleReward, 5=Completed (4=CampShop removed)
        uint32                      timestamp                       = 4 [default = 0];

        int32                       coId                            = 10 [default = 0];
        int32                       lockedCoEnergyTypeId            = 11 [default = 0]; // 1=DoR, 2=Trilogy
        int32                       gold                            = 12 [default = 0];
        int32                       totalScore                      = 13 [default = 0];
        reserved 14;
        repeated OwnedTalentData    ownedTalentArray                = 15;

        int32                       currentLevelId                  = 20 [default = 0];
        int32                       currentLevelRevision            = 21 [default = 0];
        int32                       currentDifficultyId             = 22 [default = 0];
        int32                       currentAttemptIndex             = 23 [default = 0];
        string                      activeWarSignature              = 24;
        Structure.SeedRandomState   currentLevelSeedRandomState     = 25;
        repeated int32              activeUnitAndTileSkinIdArray    = 26; // 按 playerIndex 1..N 顺序存储，供验算重建

        PendingLevelClear           pendingLevelClear               = 30;
        repeated ClearedLevelRecord clearedLevelRecordArray         = 31;

        repeated int32              postBattleTalentOfferArray      = 40;
        repeated ShopTalentItem     shopTalentItemArray             = 41;
        int32                       shopRerollCount                 = 42 [default = 0];
        int32                       lastClearedDifficultyId         = 43 [default = 0];
        int32                       lastClearedLevelId              = 44 [default = 0];
        int32                       lastClearedLevelRevision        = 45 [default = 0];
    }

    message WarSave {
        uint32                                   timestamp          = 1 [default = 0];
        string                                   warSignature       = 2;
        bytes                                    compressedWarData  = 3; // Zlib 压缩的 SerialWar
        SinglePlayerMode.SpmWarSaveSlotExtraData extraData          = 4;
    }

    message LevelTimestampInfo {
        int32  levelId      = 1 [default = 0];
        uint32 timestamp    = 2 [default = 0];
    }
}
```

#### (5) `NetMessage.MessageContainer` 协议清单（L4035 之后）

**在线剧本与地图管理（`540–554`，镜像 `MsgCm*`）**：

| Tag | 消息名 | `C` 关键字段 | `S` 关键字段（除 `errorCode`） |
| :--- | :--- | :--- | :--- |
| `540` | `MsgRmGetAllCampaignIdArray` | （空） | `repeated int32 rlwCampaignIdArray` |
| `541` | `MsgRmGetDesigningCampaignIdArray` | （空） | `repeated int32 rlwCampaignIdArray` |
| `542` | `MsgRmCreateCampaign` | （空） | `int32 rlwCampaignId`, `RlwCampaignInfo campaignInfo` |
| `543` | `MsgRmCreateLevel` | `int32 rlwCampaignId` | `int32 rlwCampaignId`, `int32 levelId` |
| `544` | `MsgRmSetCampaignName` | `int32 rlwCampaignId`, `repeated LanguageText nameArray` | 同左 |
| `545` | `MsgRmSetCampaignDesc` | `int32 rlwCampaignId`, `repeated LanguageText descArray` | 同左 |
| `546` | `MsgRmSetCampaignEnabled` | `int32 rlwCampaignId`, `bool isEnabled` | 同左 |
| `547` | `MsgRmSetLevelEnabled` | `int32 rlwCampaignId`, `int32 levelId`, `bool isEnabled` | 同左 |
| `548` | （`reserved 548`，原 `MsgRmSetLevelOrder` 已移除） | — | — |
| `549` | `MsgRmSetLevelMapRawData` | `MapRawData mapRawData` | `MapRawData mapRawData`（`revision + 1` 并自动禁用） |
| `550` | `MsgRmSetLevelMapExtraText` | `int32 rlwCampaignId`, `int32 levelId`, `MapExtraText mapExtraText` | 同左 |
| `551` | `MsgRmSetLevelMapName` | `int32 rlwCampaignId`, `int32 levelId`, `repeated LanguageText mapNameArray` | 同左 |
| `552` | `MsgRmSetLevelMapWarEventAction` | `int32 rlwCampaignId`, `int32 levelId`, `WarEventAction action` | 同左 |
| `553` | `MsgRmUpdateCampaignDesigners` | `int32 rlwCampaignId`, `repeated int32 designerUserIdArray` | 同左 |
| `554` | `MsgRmSetExtraLink` | `int32 rlwCampaignId`, `string extraLink` | 同左 |

**玩家读取、Run 状态机、队列验算与推送（`560–582`）**：

| Tag | 消息名 | `C` 关键字段 | `S` 关键字段（除 `errorCode`） |
| :--- | :--- | :--- | :--- |
| `560` | `MsgRlwGetEnabledCampaignIdArray` | （空） | `repeated int32 rlwCampaignIdArray` |
| `561` | `MsgRlwGetCampaignInfo` | `int32 rlwCampaignId` | `int32 rlwCampaignId`, `RlwCampaignInfo campaignInfo` |
| `562` | `MsgRlwGetAllMapTimestampArray` | `int32 rlwCampaignId` | `int32 rlwCampaignId`, `repeated LevelTimestampInfo infoArray` |
| `563` | `MsgRlwGetMapTimestamp` | `int32 rlwCampaignId`, `int32 levelId` | `int32 rlwCampaignId`, `int32 levelId`, `uint32 timestamp`（兼广播） |
| `564` | `MsgRlwGetMapRawDataArray` | `int32 rlwCampaignId`, `repeated int32 levelIdArray` | `int32 rlwCampaignId`, `repeated MapRawData mapRawDataArray` |
| `565` | `MsgRlwGetMapRawData` | `int32 rlwCampaignId`, `int32 levelId` | `int32 rlwCampaignId`, `int32 levelId`, `MapRawData mapRawData` |
| `566` | `MsgRlwGetLeaderboard` | `int32 rlwCampaignId` | `int32 rlwCampaignId`, `LbRlwCampaign leaderboard` |
| `567` | `MsgRlwGetUserSaveTimestamps` | （空） | `uint32 worldSaveTimestamp`, `uint32 warSaveTimestamp` |
| `568` | `MsgRlwGetUserSaveFullData` | `bool needWorldSave`, `bool needWarSave` | `WorldSave worldSave`, `WarSave warSave` |
| `569` | `MsgRlwStartRun` | `int32 rlwCampaignId`, `int32 coId` | `WorldSave worldSave` |
| `570` | `MsgRlwAbandonRun` | （空） | （空，成功即双清 `WorldSave` & `WarSave`） |
| `571` | `MsgRlwStartLevel` | `int32 difficultyId`, `repeated int32 unitAndTileSkinIdArray`, `SpmWarSaveSlotExtraData slotExtraData` | `WorldSave worldSave`, `SerialWar warData`, `WarSave warSave` |
| `572` | `MsgRlwSaveWar` | `bytes compressedWarData`, `SpmWarSaveSlotExtraData extraData` | `uint32 warSaveTimestamp`, `SpmWarSaveSlotExtraData extraData` |
| `573` | `MsgRlwSubmitLevelClear` | `SerialWar warData` | （仅 `errorCode`，入队成功即立即响应“已进入验算队列”） |
| `574` | `MsgRlwConfirmLevelClear` | （空） | `WorldSave worldSave`, `bool isLeaderboardEligible` |
| `575` | `MsgRlwDiscardPendingLevelClear` | （空） | `WorldSave worldSave` |
| `576` | `MsgRlwClaimTalentReward` | `int32 talentId`（`0`=跳过且不给金币） | `WorldSave worldSave` |
| `577` | `MsgRlwShopBuyTalent` | `int32 slotIndex` | `WorldSave worldSave` |
| `578` | （`reserved 578`，原 `MsgRlwShopUpgradeTalent` 已移除） | — | — |
| `579` | `MsgRlwShopSellTalent` | `int32 talentId` | `WorldSave worldSave` |
| `580` | `MsgRlwShopReroll` | （空） | `WorldSave worldSave` |
| `581` | （`reserved 581`，原 `MsgRlwLeaveCamp` 已移除） | — | — |
| `582` | `MsgRlwLevelClearValidated` | （无 `C`，服务端单向推送） | `WorldSave worldSave`（含 `PendingLevelClear`）或错误 `errorCode` |
| `583` | `MsgRlwShopBuyOwnedTalent` | `int32 talentId` | `WorldSave worldSave` |

---

### 4.2 Excel 配置表结构（`TinyWarsExternals/utils/ConfigGenerator/configSrc/`）

需同步迁移全部 **7 份** 活跃工作簿：`FullConfigA0000000.xlsx`、`FullConfigB0000000.xlsx`–`FullConfigB0000003.xlsx`、`FullConfigC0000000.xlsx`、`FullConfigD0000000.xlsx`（绝不修改 `oldConfigSrc/` 或 `~$*` 锁文件）。

1. **`CoBasic` Sheet**新增列：
   - Key：`isEnabledForRlw` ｜ Type：`bool`（`1` / `0`）
2. **`RogueLikeTalent` Sheet**列名与类型：
   - `talentId` (`int`), `nameTextId` (`int`), `descTextId` (`int`), `isEnabled` (`bool`), `mutexGroupId` (`int`), `coEnergyTypeId` (`int`), `conMinCoZoneRadius` (`int`), `conMaxCoZoneRadius` (`int`), `rarity` (`int`)
   - `baseWeight` (`int`), `maxStackCount` (`int`), `buyPrice` (`int`), `buyPriceIncrement` (`int`), `buyOwnedPriceMultiplierPct` (`int`), `sellPrice` (`int`)
   - `coMaxBoardCountOffset` (`int`), `coBoardCostPercentageOffset` (`int`), `copOverridingBaseEnergy` (`int`), `scopOverridingBaseEnergy` (`int`), `coZoneRadiusOffset` (`int`), `additionalPassiveSkillIdList` (`int[]`), `additionalCopSkillIdList` (`int[]`), `additionalScopSkillIdList` (`int[]`)
3. **新增 `RogueLikeGlobal` Sheet**（1 行数据，列名与类型）：
   - `postBattleTalentChoiceCount` (`int`), `shopTalentSlotCount` (`int`), `rerollBasePrice` (`int`), `rerollPriceIncrement` (`int`)
   - `easyRewardRarityWeightMultipliers` (`int[]`), `normalRewardRarityWeightMultipliers` (`int[]`), `hardRewardRarityWeightMultipliers` (`int[]`), `nightmareRewardRarityWeightMultipliers` (`int[]`)
   - `easyShopRarityWeightMultipliers` (`int[]`), `normalShopRarityWeightMultipliers` (`int[]`), `hardShopRarityWeightMultipliers` (`int[]`), `nightmareShopRarityWeightMultipliers` (`int[]`)
4. **生成器执行顺序与注意点**：
   - Windows PowerShell 下在各自目录运行 `& $env:ComSpec /c publish.bat`。
   - **严格先运行 `ProtoGenerator\publish.bat`，再运行 `ConfigGenerator\publish.bat`**（`ConfigGenerator` 会直接读取 `CommonProto.proto` 编译 `.bin` 并同时复制到客户端与服务端）。
   - 若修改了 `ProtoGenerator/index.ts`、`ConfigGenerator/index.ts` 或 `UiSkinGenerator/utils/skinConverter/index.ts`，必须先手动执行 `tsc` 再跑 `publish.bat`。

---

## 5. 服务端实现蓝图（`TinyWarsGameServerCs`）

### 5.1 公共逻辑层（`Twgs.Common`）

1. **枚举与地图工具**：
   - `Twgs.Common/src/WarTypes/Constants.cs`：新增 `RlwStd = 23`、`RlwFog = 24`。
   - `Twgs.Common/src/Maps/Utils/MapHelpers.cs`：新增 `getRlwMapFilePath(int rlwCampaignId, int levelId)` -> `Resource/Map/RogueLike/{rlwCampaignId}/{levelId}.bin`；在 `MapRawData` 校验扩展 RLW 检查：
     - `rogueLikeMapData` 存在，包含 **1–4 条** `difficultyId` 属于 `{1, 2, 3, 4}` 且**互不重复**的 `RlwDifficultyRuleData`；
     - 每条规则关联的 `templateWarRuleId` 均存在于 `templateWarRuleArray`，且对应规则均通过 RLW 规则校验（至少 1 个 `rlwAiCoId == null` 的真人势力且所有真人势力同 `teamIndex`、至少 1 个不同队且 `rlwAiCoId != null` 的 AI 势力）；
     - `standardTurns >= 1`、`standardOperationsCount >= 0`、`scoreMultiplierPct >= 0`、`guaranteedScore >= 0`；
     - 若 `rewardRarityWeightMultiplierOverride` 或 `shopRarityWeightMultiplierOverride` 非空，长度必须等于 `4` 且每一项 `>= 0`。
2. **配置强校验（`ProtoHelpers/PhCfgFullConfig.cs` & `GameConfig/GcData.cs`）**：
   - 索引 `RogueLikeTalentCfg`（按 `talentId`、`groupId`）与唯一 `RogueLikeGlobalCfg`。
   - 校验：每条天赋 `0 <= sellPrice < buyPrice`、`maxStackCount >= 0`、`buyPriceIncrement >= 0`、`buyOwnedPriceMultiplierPct` 留空表示禁止在商店中直接多买一层，非空时必须 `> 0`（且可叠加天赋的直接再买一层价格 `floor((buyPrice + buyPriceIncrement) * buyOwnedPriceMultiplierPct / 100) > sellPrice`）；`additional*SkillIdList` 技能 ID 存在；`RogueLikeGlobalCfg` 数据合法。
3. **RLW 核心算法与战局（新建 `Twgs.Common/src/RogueLike/`）**：
   - `Wars/War.cs`：继承 `SinglePlayerWar`，实现 `calculateTotalScore()` 使用第 3.1 节公式。
   - `Utils/RlwAttributeBonusHelper.cs`：`buildFromTalents(gcData, talentIdArray)`。
   - `Utils/RlwScoreHelper.cs`：`calculateLevelScore(standardTurns, standardOps, turns, ops, taskScore, multiplierPct, guaranteedScore)`。
   - `Utils/RlwSamplingHelper.cs`：实现第 3.3 节完整过滤、N 选 1 + 回填、商店 + 重随软排重 + 同系差价计算。
4. **建局与签名（`gameHelpers/GhWarMisc.cs` & `GhWarData.cs`）**：
   - `GhWarMisc.generateRlwWarSignature(rlwCampaignId, levelId, levelRevision, difficultyId, templateWarRuleId, attemptIndex, configVersion, seedRandomState, players, coId, sortedTalentIds)`。
   - `GhWarData.createInitialDataForRlw(...)` 与 `GhWarData.trimRlwData(...)`（清洗客户端提交的冗余字段用于验算入队）。

### 5.2 MySQL 存储层（`Twgs.Common/src/Stores/`，注册于 `StoreManager.cs`）

1. **`StoreForRlwCampaignInfo.cs`**：表 `RlwCampaignInfo (rlwCampaignId INT PRIMARY KEY, campaignInfo MEDIUMBLOB NOT NULL)`（镜像 `StoreForCampaignInfo.cs`）。
2. **`StoreForLeaderboardRlw.cs`**：表 `LeaderboardRlw (rlwCampaignId INT PRIMARY KEY, leaderboardData MEDIUMBLOB NOT NULL)`（镜像 `StoreForLeaderboardCampaign.cs`）。
3. **`StoreForRlwUserSave.cs`**：表 `RlwUserSave`：
   ```sql
   CREATE TABLE IF NOT EXISTS RlwUserSave (
       userId              INT PRIMARY KEY,
       worldSave           MEDIUMBLOB NULL,
       warSave             MEDIUMBLOB NULL,
       worldSaveTimestamp  INT UNSIGNED NOT NULL DEFAULT 0,
       warSaveTimestamp    INT UNSIGNED NOT NULL DEFAULT 0
   );
   ```
   提供独立读写 `WorldSave`、`WarSave`、清 `WarSave`、以及原子清空双档的方法。
4. **`StoreForRlwValidation.cs`**：表 `RlwValidation`（镜像 `StoreForCawValidation.cs`）：
   ```sql
   CREATE TABLE IF NOT EXISTS RlwValidation (
       validationId    INT AUTO_INCREMENT PRIMARY KEY,
       userId          INT NOT NULL,
       warSignature    VARCHAR(128) NOT NULL,
       encodedWarData  MEDIUMBLOB NOT NULL,
       UNIQUE KEY uk_user (userId),
       UNIQUE KEY uk_sig (warSignature)
   );
   ```
   （按 `userId` 唯一索引防单人重复刷队；消费完成后删除，服务端启动时自动拉起未消费记录）。

### 5.3 Orleans Grains 与 `RlwValidator`

1. **`IGrainRlwCampaignManager` / `GrainRlwCampaignManager`**（Key `0`，镜像 `GrainCampaignManager`）：维护 `allRlwCampaignIdArray`、`enabledRlwCampaignIdArray`。
2. **`IGrainRlwCampaign` / `GrainRlwCampaign`**（Key `rlwCampaignId`，镜像 `GrainCampaign`）：
   - 维护 `RlwCampaignInfo` 与磁盘地图缓存；`exeRmSetLevelMapRawData` 保存后自动从 `enabledLevelIdArray` 移除、`revision + 1`、覆盖单文件、广播 `MsgRlwGetMapTimestamp`；
   - 提供 `getEnabledEncodedMapRawData(levelId, revision)`、`getAllEnabledLevelIdAndRevisions()` 及 `getNextEnabledLevelId(afterLevelId)`。
3. **`IGrainRlwLeaderboard` / `GrainRlwLeaderboard`**（Key `rlwCampaignId`，镜像 `GrainCampaignLeaderboard`）：按 `latestConfigVersion` 维护 Top-N 总分榜，保存每名上榜玩家的最高 `LbRlwCampaign.SingleData`（含 Build 与每关难度/得分快照）。
4. **`GrainUser` 扩展 RLW 方法**（不新建 `GrainRlwUser`）：
   - 内存缓存 `_rlwWorldSave` / `_rlwWarSaveTimestamps`（按需从 `StoreForRlwUserSave` 加载）；
   - 提供毫秒级权威状态流转方法：
     - `getRlwWorldSaveSnapshot()`（供 `NmhRlwSubmitLevelClear` 与 `RlwValidator` 读取）
     - `exeRlwStartRun` / `exeRlwAbandonRun` / `exeRlwStartLevel` / `exeRlwSaveWar`
     - `setRlwPendingLevelClear(expectedWarSignature, pendingLevelClear)`（**CAS 校验**：仅在 `phase == InWar && activeWarSignature == expectedWarSignature` 时写盘）
     - `exeRlwConfirmLevelClear` / `exeRlwDiscardPendingLevelClear`
     - `exeRlwClaimTalentReward` / `exeRlwShopBuyTalent` / `exeRlwShopBuyOwnedTalent` / `exeRlwShopSellTalent` / `exeRlwShopReroll`
     - `updateOnRlwCompleted(UserRlwStatistics)`（写入 `UserComplexInfo.UserWarStatistics.RlwArray`）
5. **`Twgs.MainServer/src/Helpers/RlwValidator.cs`**（镜像 `CawValidator.cs`）：
   - 静态锁 `_isValidating` 单并发消费 `StoreForRlwValidation`（服务端启动 `Program.cs` 初始化完成后同样触发一次恢复检查）；
   - 逐条拉取 `GrainUser.getRlwWorldSaveSnapshot()` + `GrainRlwCampaign.getEnabledEncodedMapRawData(levelId, levelRevision)`；
   - 在 `Twgs.MainServer` 线程池执行 `doValidateRlw`（零阻塞 `GrainUser`）；
   - 成功则调用 `GrainUser.setRlwPendingLevelClear` 落盘并 `netService.send(userId, ...)` 推送 `MsgRlwLevelClearValidated.S`；失败同样推送错误码；最后删除该队列项并递归拉起下一条。

### 5.4 `Twgs.MainServer/src/netMessageHandler/` 路由与限流
- 新建 `rlwManagement/`（处理 `MsgRm*`，校验登录态 + `isRogueLikeManager` 或 `designerUserIdArray`）与 `rogueLike/`（处理 `MsgRlw*`，校验登录态与非游客）。
- 在 `NmhPublics.cs` 注册全部路由，并在 `NetRequestLimiter` 为高频/验算消息配置限流（尤其 `MsgRlwSubmitLevelClear` 与 `MsgRlwSaveWar`）。

---

## 6. 客户端实现蓝图（`TinyWarsClientInVite` & `UiSkinGenerator`）

### 6.1 核心枚举、战局工厂与本地缓存

| 目标文件 | 变更内容 |
| :--- | :--- |
| [src/warTypes/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/warTypes/Constants.ts) | `WarTypeId` 新增 `RlwStd = 23`、`RlwFog = 24` |
| [src/gameModes/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameModes/Constants.ts) | `ModeId` 新增 `SingleRogueLike = 11` |
| [src/helpers/protoSchema/warSerialization/SerialWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/protoSchema/warSerialization/SerialWar.ts) | `getWarTypeId()` 新增 `warData.getSettingsForRlw()` 分支 |
| [src/singlePlayerWars/ProviderForDualWars.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/ProviderForDualWars.ts) | `createWarByWarData()` 新增 `warData.getSettingsForRlw()` 分支 → `new RogueLike_Wars_War.War(isNeedView)` |
| [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts) | IndexedDB 新增 `StoreRlwMapRawData`（按 `(rlwCampaignId, levelId)` 存）与 `StoreRlwUserSave`（按 `userId` 存） |
| [src/gameConfigs/GameConfig.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/GameConfig.ts) | 新增 `getRogueLikeTalentCfg`、`getAllRogueLikeTalentCfgArray`、`getRogueLikeGlobalCfg`、`getEnabledRlwInitialCoIdArray` |
| `src/internal.ts` | 按依赖顺序导出所有 `RogueLike_*` 模块（基础类型/常量先行，Provider/UI 在后） |

### 6.2 `src/rogueLike/` 模块目录结构

```text
src/rogueLike/
├── Constants.ts                  # DifficultyId(1..4), RunPhase(1..5), RarityId(1..4)
├── Utils.ts                      # calculateLevelScore()（与服务端一致）、差价计算、PlayerAttributeBonus 预览聚合
├── wars/
│   └── War.ts                    # 继承 SinglePlayerWars_War.War；重写 calculateTotalScore()、禁用悔棋、serializeForValidation()
├── mains/
│   ├── Gateway.ts                # MsgRlw* 网络请求发送封装
│   └── Provider.ts               # IndexedDB 缓存同步、WorldSave/WarSave 本地态、胜负监听与 MsgRlwLevelClearValidated 处理
├── managements/
│   ├── Gateway.ts                # MsgRm* 管理请求发送封装
│   ├── Provider.ts               # 设计师/管理员在线管理状态同步
│   └── views/
│       ├── RmCampaignListPanel.ts
│       ├── RmCampaignMapsPanel.ts      # 含关卡列表、启用/禁用
│       ├── RmCampaignDesignersPanel.ts
│       └── RmCampaignCommandsPanel.ts
└── views/
    ├── RlwCampaignListPanel.ts         # 剧本选择 + 唯一槽状态（继续当前 Run / 确认覆盖新开）+ 榜单入口
    ├── RlwInitialCoSelectPanel.ts      # 自由选初始 CO（显示 DoR/Trilogy 标识、CO 区域与基础技能）
    ├── RlwCampPanel.ts                 # 营地核心中枢（详见 6.3）
    ├── RlwPostBattleConfirmPanel.ts    # 两阶段确认窗（展示服务端验算结果，确认推进 vs 放弃重试）
    ├── RlwTalentRewardPanel.ts         # 免费 N 选 1 领奖或 0 金币跳过
    ├── RlwRunSummaryPanel.ts           # Completed 回顾页（总分、CO、天赋、各关难度/得分、入榜结果）
    └── RlwLeaderboardPanel.ts          # 综合总分榜（点击条目可展开查看 CO、天赋 Build 与每关明细）
```

### 6.3 关键 UI 交互与编辑器集成要点
1. **单人菜单入口**（[src/singlePlayerMode/view/SpmMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/view/SpmMainMenuPanel.ts)）：新增 RogueLike 入口按钮；若存在未完成 `WorldSave` 或待确认 `PendingLevelClear` 显示状态提示。
2. **营地与战前准备面板（`RlwCampPanel`）**：
   - **顶部/左侧**：当前剧本进度（第 $k$ / $M$ 关）、锁定 CO 信息、当前金币、累计总分、「主动放弃 Run」按钮。
   - **已拥有天赋栏**：合并显示每个已拥有天赋及其层数（`已拥有 x N`）及总 `PlayerAttributeBonus` 汇总；在营地中（`LevelReady` 或 `InWar` 且无 `pendingLevelClear`）可对未达堆叠上限且配置了 `buyOwnedPriceMultiplierPct` 的天赋点击「再买一层」（显示直接购买价格 $\lfloor (\text{buyPrice} + \text{ownedCount} \times \text{buyPriceIncrement}) \times \text{buyOwnedPriceMultiplierPct} / 100 \rfloor$，留空时隐藏该按钮）或每次「出售」1 层（返还 `sellPrice`），若存在有效 `WarSave` 则弹窗确认会清除战中存档；若将超出 `AdditionalCoSkillIdList.MaxCount (100)` 则提示阻止。
   - **商店天赋货架**：打完至少 1 关后（`lastClearedDifficultyId > 0`），玩家可在营地中随时切换商店与下一关预览；货架展示 `shopTalentSlotCount` 个候选天赋，若玩家已拥有该天赋则显示 `已拥有 x N` 并按 $\text{buyPrice} + \text{ownedCount} \times \text{buyPriceIncrement}$ 计价，提供「重随」按钮显示动态递增费用。
   - **下一关情报预览与开战区**：展示下一关地图缩略图、迷雾/天气、TaskObjectives，按本关配置动态显示 **1–4 个可选难度切换 Tab（简单/一般/困难/噩梦）** 实时显示各自 AI CO 阵容、标准回合数、标准动作数、得分倍率与保底分；**并提供与 [SrrCreateQuickSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singleRankRoom/view/SrrCreateQuickSettingsPanel.ts) 一致的势力颜色切换列表**，玩家可自由指定全部势力的 `unitAndTileSkinId` 后点击「开始挑战」。
3. **战中与战后流转**：
   - `RogueLike_Wars_War` 战中隐藏/禁用悔棋按钮，保留保存 `WarSave`（`MsgRlwSaveWar`）与读取 `WarSave` / 读 `WorldSave` 重开本关按钮。
   - 胜利时提交 `MsgRlwSubmitLevelClear` 并显示「服务端验算中…」遮罩，收到 `MsgRlwLevelClearValidated.S` 后弹出 `RlwPostBattleConfirmPanel`（若用户刷新页面，重新进入 `RlwCampaignListPanel` 或模式入口时检测到 `WorldSave.pendingLevelClear != null` 自动恢复弹窗）。
   - 战败时弹窗提示可选择「读取 `WarSave`」、「读 `WorldSave` 重开/换难度」或「放弃 Run」。
4. **地图编辑器（`src/mapEditors/`）**：
   - 新增 `MeRlwMapDataPanel`：编辑 `RogueLikeMapData` 下 1–4 个可选难度的启用状态及其各自对应的 `templateWarRuleId`、`standardTurns`、`standardOperationsCount`、`scoreMultiplierPct`、`guaranteedScore`、可选 `rewardRarityWeightMultiplierOverride` 与 `shopRarityWeightMultiplierOverride`（填写 4 个非负整数或留空）；
   - 在地图编辑器玩家规则面板支持设置 `rlwAiCoId`（留空=人类控制，非空=AI 控制指定 CO）；
   - 编辑器内保存 RLW 地图时调用 `MsgRmSetLevelMapRawData` 直接在线提交服务端。
5. **UI 皮肤注册**：在 `src/gamePanels/Dict.ts` 注册所有新面板，并在 `../TinyWarsExternals/utils/UiSkinGenerator/resource/skins/rogueLike/` 新增 `.exml` 文件后执行 `UiSkinGenerator\publish.bat` 更新 `AllSkins.json`（禁止手改 `AllSkins.json`）。

---

## 7. 实施里程碑（M1–M6）与验证计划

### 7.1 分阶段实施顺序

| 里程碑 | 实施内容 | 完成标志 |
| :--- | :--- | :--- |
| **M1 · 协议与配置管线** | 编辑 `CommonProto.proto`、7 份 `FullConfig*.xlsx`、`SrcClientErrorCode.ts`/`SrcServerErrorCode.ts`、`TextType.ts`/`CommonText.ts`；依次运行 `ProtoGenerator` → `ConfigGenerator` → `ErrorCodeGenerator` → `langTextGenerator` | 客户端 `npm run check`、服务端 `dotnet build` 编译全过；7 份 `.bin` 前后端字节完全一致，且通过外部 .NET 离线校验程序验证 `PhCfgFullConfig.getErrorCode() == NoError`（含防套利与合法性反例拦截） |
| **M2 · 共享战局与核心算法** | 前后端 `WarTypeId`/`ModeId`、`RogueLikeWar`、`ProviderForDualWars` 接入、`RlwScoreHelper`、`RlwAttributeBonusHelper`、`RlwSamplingHelper` | 新增前后端单元测试通过：得分公式边界（正数向下取整、0/负数钳位保底、分币 1:1）、属性合成（含 DoR 与 Trilogy 均支持附加 COP/SCOP 技能与覆写能量）、N 选 1（全传说 `[0,0,0,100]` 与回填兜底）、商店（独立难度倍率/override、重随软排重、差价与出售价防套利）、双战局禁悔棋 |
| **M3 · 在线剧本管理与编辑器** | `StoreForRlwCampaignInfo`、`GrainRlwCampaignManager/Campaign`、`MsgRm*`、地图编辑器 `MeRlwMapDataPanel`、客户端 `managements/` 面板 | `isRogueLikeManager` 可在线建剧本、加设计师、编辑器配置 1–4 难度 `RogueLikeMapData` 与 `rlwAiCoId` 并保存/启用；客户端 IndexedDB 同步与缓存生效 |
| **M4 · Run 状态机、队列验算与榜单** | `StoreForRlwUserSave`、`StoreForLeaderboardRlw`、`StoreForRlwValidation`、`GrainRlwLeaderboard`、`GrainUser` RLW 方法、`RlwValidator`、`MsgRlw*` | 完成开局锁定 CO、固定种子重开换难度与换颜色、云端 `WarSave`、队列串行同步重演验算与推送、两阶段 `PendingLevelClear` 确认/放弃、N 选 1、商店操作、改图降级与入榜全链路验证 |
| **M5 · 客户端完整玩法 UI 与皮肤** | `SpmMainMenuPanel` 入口、全部 7 个 `rogueLike/views/` 面板 + `.exml` 皮肤生成 | `UiSkinGenerator\publish.bat` 输出 `fail: 0`，`npm run build` 成功，端到端完整玩通一局 |
| **M6 · 边界回归与反作弊验证** | 断线恢复 `PendingLevelClear`、篡改 `PlayerAttributeBonus` / `warSignature` / 商店越权拦截、改图降级、长局重演性能测试 | 所有自动化单测 + 手动回归清单 100% 通过，清理仓库外临时脚本并按需同步更新 `AGENTS.md` |

### 7.2 自动化验证命令清单

1. **生成器发布**（各自目录下执行，PowerShell）：
   ```powershell
   & $env:ComSpec /c publish.bat
   ```
   - 严格检验 `ProtoGenerator` → `ConfigGenerator` 完整终端日志（`publish.bat` 中间步骤失败可能仍返回退出码 0，必须人工核对输出与 diff）；
   - `UiSkinGenerator` 必须确认 `fail: 0`。
2. **客户端校验与测试**（`d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   npm run build
   node --experimental-vm-modules --test tests/single-player-dual-wars.test.mjs
   node --experimental-vm-modules --test tests/outer-war-executors.test.mjs
   node --experimental-vm-modules --test tests/roguelike-score-and-bonus.test.mjs
   node --experimental-vm-modules --test tests/roguelike-dual-war.test.mjs
   ```
3. **服务端构建与校验**（`d:\Project\TinyWars\TinyWarsGameServerCs`）：
   ```powershell
   dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet
   ```
   - 离线验证 7 份 `FullConfig*.bin` 的外部 .NET 临时控制台程序须放在仓库目录之外，验证完毕后删除临时目录。

### 7.3 手动端到端验收场景
1. **管理与编辑流**：管理员授权 `isRogueLikeManager` → 建剧本、加设计师 → 地图编辑器制作 3 关（每关配置 1–4 套不重复的难度规则、`rlwAiCoId` 与独立计分参数，其中 Boss 关配置全传说 `rewardRarityWeightMultiplierOverride = [0, 0, 0, 100]`）在线保存 → 启用关卡与剧本。
2. **开局与开战流**：验证唯一存档槽覆盖提示 → 白名单自由选 DoR/Trilogy CO → 营地切换预览下一关已配置的可选难度参数并自由调整所有势力颜色 → 开战验证禁用悔棋、云端保存 `WarSave`、刷新续玩 → 战败后验证读 `WarSave` 恢复以及读 `WorldSave` 换难度/换颜色重开（核对种子不变、新 `warSignature` 使旧 `WarSave` 失效）。
3. **队列验算与两阶段确认**：通关后进入验算队列并收到 `MsgRlwLevelClearValidated.S` 弹出确认窗 → 故意刷新页面验证重进仍恢复确认窗 → 点击暂不推进并读档继续刷高分 → 再次通关确认推进，核对金币增量 = 关卡得分、免费 N 选 1（含 Boss 关全传说与池不足回填、跳过不给金币）→ 营地商店验证难度权重覆盖、同系差价购买、已拥有栏直接升级、出售与递增重随软排重。
4. **改图与榜单降级**：通关末关核对 `Completed` 回顾与排行榜 Build/关序明细；中途修改当前关或已过关 `revision`，分别验证「当前关旧 `WarSave` 拒绝入队/验算并引导重开」与「已过关版本过期允许打完但不入最新榜」。

---

## 8. 局内天赋 n 抽 1 扩展（WarEvent + WoContainer + RLW 持久化）

本节定义全模式通用的「战斗中通过战局事件发放天赋抽奖机会、玩家自主择机完成 n 抽 1」扩展规范：

### 8.1 WarEvent 动作：`WeaAddPlayerTalentDrawSimple`
- **协议位置**：`WarEvent.WeaAddPlayerTalentDrawSimple` 挂入 `WarEvent.WarEventAction`（Tag `61`）。
- **配置字段**：
  - `Structure.PlayerFilter conPlayerFilter = 1;`（目标玩家筛选；留空则匹配所有势力，包含中立与已战败势力，与 `WeaSetPlayerStateSimple` 一致）
  - `int32 actChoiceCount = 10;`（必填，`1..10`，编辑器默认 `3`）
  - `int32 actDrawCount = 11;`（必填，`1..10`，编辑器默认 `1`）
  - `repeated int32 actRarityWeightMultipliers = 12;`（必填，长度固定为 `5`，全非负且总和 `> 0`；编辑器默认填入 Normal 权重 `[80, 70, 50, 25, 10]`，并提供 4 个难度快捷按钮一键填入 Easy/Normal/Hard/Nightmare 默认值）
- **命中规则**：
  - 不再自动跳过中立玩家（`playerIndex == 0`）或已战败玩家（`AliveStateId.Dead`），完全由 `conPlayerFilter` 决定目标玩家（中立或战败状态下仍无法直接打开/领取抽奖；战败玩家若后续被事件复活，仍可使用队列中保留的抽奖券）；
  - **AI 玩家与无 CO（`coId == 0`）玩家均正常发放**；AI 不自动触发抽奖（仅在人类接管如自由模式时可操作）；
  - 按 FIFO 队列入队 `actDrawCount` 张 `TalentDrawTicket` 到 `SerialPlayer.pendingTalentDrawTicketArray`（单玩家待抽队列上限 `50` 张，超限时静默丢弃多余券）。

### 8.2 两步 `WoContainer` 抽奖协议（防刷卡、防冲突、跨回合保留）
- **状态字段（`WarSerialization.SerialPlayer`）**：
  - `repeated RogueLike.OwnedTalentData ownedTalentArray = 20;`（局内已拥有天赋；RLW 开局由 `WorldSave.ownedTalentArray` 初始化，非 RLW 初始为空）
  - `repeated TalentDrawTicket pendingTalentDrawTicketArray = 21;`（FIFO 待抽奖券队列）
  - `int32 skippedTalentDrawScore = 24;`（已跳过的天赋抽奖累计提供的未抽奖得分）
  - `ActiveTalentDraw activeTalentDraw = 25;`（当前已展开但未选定的天赋抽奖状态，包含 `offerArray` 与 `unusedScore`；`22, 23` 字段号已 `reserved`）
- **操作 1：`WoPlayerOpenTalentDraw`（Tag `26`）**
  - **合法性**：仅己方回合 `PhaseCode.Main`、真人操作（`userId == requesterUserId`）、`Alive`、非中立、当前无 `activeTalentDraw`、`pendingTalentDrawTicketArray` 非空、且队首券在当前合法池下至少存在 1 个可抽天赋（空池不消耗抽奖券）。
  - **执行**：出队队首券，固定步进 1 次主 RNG，抽出至多 `choiceCount` 个不重复且互不互斥的天赋，与队首券的 `unusedScore` 一并写入 `activeTalentDraw`。
- **操作 2：`WoPlayerClaimTalentDraw`（Tag `27`）**
  - **合法性**：仅己方回合 `PhaseCode.Main`、真人操作、`Alive`、非中立、`activeTalentDraw` 非空；`talentId == 0` 表示跳过，`talentId > 0` 须存在于 `activeTalentDraw.offerArray` 且满足 `isEnabled`、无互斥冲突、未达 `maxStackCount` 且未超 `AdditionalCoSkillIdList.MaxCount`。
  - **执行**：清空 `activeTalentDraw`；若 `talentId > 0`，向玩家叠加该天赋层数并**增量更新** `PlayerAttributeBonus`（保留战局事件此前修改的偏移量；若能量上限降低则保持当前能量不截断；变更后同步刷新迷雾视野与单位/CO 视图）；若 `talentId == 0`，将本次 `activeTalentDraw.unusedScore` 累加至 `skippedTalentDrawScore`。
- **跨回合与结束处理**：未使用的抽奖券和已展开未选定的候选可跨回合保留；战局结束时未消费的券/候选直接作废。两个动作均计入 `executedOperationsCount` 与 `checkIsPlayerManualOperation`。

### 8.3 跨端确定性与同版本配置演化回放免疫
1. **跨端确定性采样**：
   - `filterEligibleTalents` 对过滤结果严格按 `talentId` 升序排序；`checkWouldExceedAdditionalCoSkillLimit` 按玩家当前实际拥有的 `additionalPassive/Cop/ScopSkillIdList` 长度校验。
   - `WoPlayerOpenTalentDraw` 每次**固定只调用 1 次** `RandomNumberManager.getAndTickNextNumber()`，按 $\lfloor r \times 2^{32} \rfloor$ 转为十进制整数字符串构造局部 `SeedRandom` 完成加权无放回抽样（主 RNG 永远严格步进 1 次，不会因天赋池数量变化导致后续战斗幸运值偏移）。
2. **回放免疫**：
   - `WoPlayerOpenTalentDraw.recordedOfferedTalentIdArray` 仅由多人战局权威服务端执行后写入待存档操作日志（`Reviser` 始终忽略/剥离客户端传入值，不影响单人验算防作弊）。
   - 完整录像回放（`RwWar`）执行 `WoPlayerOpenTalentDraw` 时仍步进主 RNG 1 次，若 `recordedOfferedTalentIdArray` 非空则直接采用它；`WoPlayerClaimTalentDraw` 在回放中允许读取已配置但后来置 `isEnabled = false` 的旧天赋。

### 8.4 RLW 模式同队同步与通关持久化
- **局内同步**：RLW 地图允许同队存在多个人类控制势力；当某个人类玩家 `WoPlayerClaimTalentDraw` 选定天赋时，同步应用到本局所有相同 `userId` 的人类势力。
- **通关落盘（仅通关写入）**：关卡失败、重开或放弃均不回写 `WorldSave`。仅当 `RlwValidator` 验算通过后，由服务端计算本关人类玩家最终 `ownedTalentArray` 相对开局 `WorldSave.ownedTalentArray` 的正增量写入 `PendingLevelClear.gainedTalentArray`；玩家 `MsgRlwConfirmLevelClear` 确认过关时，在进入末关结算与抽样战后奖励/商店**之前**合入 `WorldSave.ownedTalentArray`。
