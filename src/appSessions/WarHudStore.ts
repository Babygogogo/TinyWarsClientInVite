import {
    ActionPlanners_Constants,
    AppSessions_ActiveWarStore,
    AuxiliaryTypes_ExternalStore,
    BaseWar_Model_BwHudHelpers,
    Campaigns_Wars_War,
    Cos_Constants,
    CoSkills_Constants,
    ForceSkins_Utils,
    LocalData_Storage,
    Notifications_Dispatcher,
    Players_Constants,
    RogueLike_War,
    SingleRankedWars_War,
    Teams_Constants,
    Turns_Constants,
    Units_Constants,
    Users_Model,
    type AppSessions_NavigationTypes,
    type BaseWar_Model_War,
    type Notifications_Mapping,
    type Notifications_Types,
    type Tiles_Constants_Common,
    type UiBridges_PanelOpenDataMap,
    type Units_Unit,
} from "../internal.ts";

export type SupportedWarHudKind =
    | "MultiPlayerWar"
    | "SinglePlayerWar"
    | "ReplayWar"
    | "HalfwayReplayWar";

export interface WarHudReplayProgress {
    readonly nextOperationId      : number;
    readonly totalOperationsCount : number;
    readonly isAutoReplay         : boolean;
    readonly pauseTimeMs          : number;
    readonly isShowAllUnits       : boolean;
    readonly isAtBeginning        : boolean;
    readonly isAtEnd              : boolean;
}

export interface WarHudHeaderSlice {
    readonly turnIndex               : number;
    readonly executedOperationsCount : number;
    readonly turnPhaseCode           : Turns_Constants.PhaseCode;
    readonly playerIndexInTurn      : number;
    readonly playerInTurnUserId     : number | null;
    readonly playerInTurnTeamIndex  : number;
    readonly playerInTurnCoId       : number;
    readonly playerInTurnSkinId     : number;
    readonly playerInTurnAliveState : Players_Constants.AliveStateId;
    readonly fund                   : number | null;
    readonly income                 : number | null;
    readonly isFundHiddenByFog      : boolean;
    readonly coEnergy               : number | null;
    readonly coMaxEnergy            : number | null;
    readonly coPowerEnergy          : number | null;
    readonly coSuperPowerEnergy     : number | null;
    readonly coZoneEnergy           : number | null;
    readonly coUsingSkillType       : CoSkills_Constants.SkillTypeId;
    readonly weatherTypeId          : number | null;
    readonly bootRestTime           : number | null;
    readonly visionTeamIndex        : number | null;
    readonly canTickVisionTeamIndex : boolean;
    readonly isAiPaused             : boolean;
    readonly singlePlayerScore      : number | null;
    readonly replayProgress         : WarHudReplayProgress | null;
}

export interface WarHudTaskObjectiveSummary {
    readonly objectiveId     : number;
    readonly isMain          : boolean;
    readonly currentProgress : number;
    readonly maxProgress     : number | null;
    readonly isCompleted     : boolean;
}

export interface WarHudSideActionsSlice {
    readonly canUseCop            : boolean;
    readonly showCop              : boolean;
    readonly canUseScop           : boolean;
    readonly showScop             : boolean;
    readonly showTalentDraw       : boolean;
    readonly hasPendingTalentDraw : boolean;
    readonly canUndo              : boolean;
    readonly canRedo              : boolean;
    readonly showRetractButtons   : boolean;
    readonly showNextUnit         : boolean;
    readonly hasIdleUnit          : boolean;
    readonly idleUnitCounts       : Readonly<{ ground: number; air: number; naval: number }>;
    readonly showNextTile         : boolean;
    readonly hasIdleTile          : boolean;
    readonly showEndTurn          : boolean;
    readonly showCancel           : boolean;
    readonly mainTaskObjectives   : readonly WarHudTaskObjectiveSummary[];
    readonly subTaskObjectives    : readonly WarHudTaskObjectiveSummary[];
}

export interface WarHudCursorTileBrief {
    readonly tileTypeId    : Tiles_Constants_Common.TileTypeId;
    readonly customName    : string | null;
    readonly defenseAmount : number;
    readonly stateKind     : "hp" | "capture" | "build" | null;
    readonly stateValue    : number | null;
    readonly locationIds   : readonly number[];
}

export interface WarHudCursorUnitBrief {
    readonly unitId            : number;
    readonly unitTypeId        : number;
    readonly playerIndex       : number;
    readonly customName        : string | null;
    readonly hp                : number;
    readonly fuel              : number;
    readonly secondaryKind     : "buildMaterial" | "produceMaterial" | "flareAmmo" | "primaryAmmo" | null;
    readonly secondaryValue    : number | null;
    readonly totalAttackBonus  : number;
    readonly totalDefenseBonus : number;
}

export interface WarHudCursorBriefSlice {
    readonly gridIndex : Readonly<{ x: number; y: number }> | null;
    readonly tile      : WarHudCursorTileBrief | null;
    readonly units     : readonly WarHudCursorUnitBrief[];
}

export interface WarHudActionPlannerSlice {
    readonly stateId                      : ActionPlanners_Constants.StateId | null;
    readonly isRequesting                 : boolean;
    readonly isExecutingAction            : boolean;
    readonly showIgnoreAlly               : boolean;
    readonly isIgnoreAlly                 : boolean;
    readonly showIgnoreEnemy              : boolean;
    readonly isIgnoreEnemy                : boolean;
    readonly damagePreview                : BaseWar_Model_BwHudHelpers.DamagePreviewResult | null;
    readonly damagePreviewSettingsEnabled : boolean;
    readonly targetForcedInCoZone         : boolean;
    readonly targetExtraCommandTowerCount : number;
}

export interface WarHudOverlayEntry<K extends "BwUnitActionsPanel" | "BwDamagePreviewPanel" | "BwProduceUnitPanel"> {
    readonly openData : UiBridges_PanelOpenDataMap.PanelOpenData<K>;
    readonly revision : number;
}

export interface WarHudOverlaysSlice {
    readonly unitActions   : WarHudOverlayEntry<"BwUnitActionsPanel"> | null;
    readonly damagePreview : WarHudOverlayEntry<"BwDamagePreviewPanel"> | null;
    readonly produceUnit   : WarHudOverlayEntry<"BwProduceUnitPanel"> | null;
}

export interface WarHudSnapshot {
    readonly activeWarKind       : SupportedWarHudKind | null;
    readonly header              : WarHudHeaderSlice | null;
    readonly sideActions         : WarHudSideActionsSlice | null;
    readonly cursorBrief         : WarHudCursorBriefSlice | null;
    readonly actionPlanner       : WarHudActionPlannerSlice | null;
    readonly overlays            : WarHudOverlaysSlice;
    readonly persistentTextLines : readonly string[];
    readonly revision            : number;
}

export type WarHudListener = AuxiliaryTypes_ExternalStore.StoreListener<WarHudSnapshot>;
export type WarHudSelectorListener<S> = AuxiliaryTypes_ExternalStore.SelectorListener<S>;

type SupportedActiveWarEntry = Extract<AppSessions_NavigationTypes.ActiveWarEntry, { readonly kind : SupportedWarHudKind }>;

interface DirtySlices {
    header?         : boolean;
    sideActions?    : boolean;
    cursorBrief?    : boolean;
    actionPlanner?  : boolean;
    overlays?       : boolean;
    persistentText? : boolean;
}

const _EMPTY_OVERLAYS: WarHudOverlaysSlice = Object.freeze({
    unitActions   : null,
    damagePreview : null,
    produceUnit   : null,
});

const _EMPTY_TASK_OBJECTIVES: readonly WarHudTaskObjectiveSummary[] = Object.freeze([]);
const _EMPTY_LOCATION_IDS: readonly number[] = Object.freeze([]);
const _EMPTY_STRING_ARRAY: readonly string[] = Object.freeze([]);
const _EMPTY_UNITS: readonly WarHudCursorUnitBrief[] = Object.freeze([]);
const _ZERO_IDLE_UNIT_COUNTS: Readonly<{ ground: number; air: number; naval: number }> = Object.freeze({
    ground : 0,
    air    : 0,
    naval  : 0,
});

const _INITIAL_SNAPSHOT: WarHudSnapshot = Object.freeze({
    activeWarKind       : null,
    header              : null,
    sideActions         : null,
    cursorBrief         : null,
    actionPlanner       : null,
    overlays            : _EMPTY_OVERLAYS,
    persistentTextLines : _EMPTY_STRING_ARRAY,
    revision            : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<WarHudSnapshot>(_INITIAL_SNAPSHOT);

let _uninstall             : (() => void) | null = null;
let _activeEntry           : SupportedActiveWarEntry | null = null;
let _unitActionsRevision   = 0;
let _damagePreviewRevision = 0;
let _produceUnitRevision   = 0;

function _narrowSupportedEntry(
    entry: AppSessions_NavigationTypes.ActiveWarEntry | null,
): SupportedActiveWarEntry | null {
    if ((entry == null) || (entry.kind === "MapEditorWar")) {
        return null;
    }
    return entry;
}

function _isSameNumberArray(a: readonly number[], b: readonly number[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (!Object.is(a[i], b[i])) {
            return false;
        }
    }
    return true;
}

function _isSameStringArray(a: readonly string[], b: readonly string[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (a[i] !== b[i]) {
            return false;
        }
    }
    return true;
}

function _isSameReplayProgress(
    a: WarHudReplayProgress | null,
    b: WarHudReplayProgress | null,
): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return AuxiliaryTypes_ExternalStore.shallowEqual(a, b);
}

function _isSameHeaderSlice(
    a: WarHudHeaderSlice | null,
    b: WarHudHeaderSlice | null,
): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return (a.turnIndex === b.turnIndex)
        && (a.executedOperationsCount === b.executedOperationsCount)
        && (a.turnPhaseCode === b.turnPhaseCode)
        && (a.playerIndexInTurn === b.playerIndexInTurn)
        && (a.playerInTurnUserId === b.playerInTurnUserId)
        && (a.playerInTurnTeamIndex === b.playerInTurnTeamIndex)
        && (a.playerInTurnCoId === b.playerInTurnCoId)
        && (a.playerInTurnSkinId === b.playerInTurnSkinId)
        && (a.playerInTurnAliveState === b.playerInTurnAliveState)
        && Object.is(a.fund, b.fund)
        && Object.is(a.income, b.income)
        && (a.isFundHiddenByFog === b.isFundHiddenByFog)
        && Object.is(a.coEnergy, b.coEnergy)
        && Object.is(a.coMaxEnergy, b.coMaxEnergy)
        && Object.is(a.coPowerEnergy, b.coPowerEnergy)
        && Object.is(a.coSuperPowerEnergy, b.coSuperPowerEnergy)
        && Object.is(a.coZoneEnergy, b.coZoneEnergy)
        && (a.coUsingSkillType === b.coUsingSkillType)
        && Object.is(a.weatherTypeId, b.weatherTypeId)
        && Object.is(a.bootRestTime, b.bootRestTime)
        && Object.is(a.visionTeamIndex, b.visionTeamIndex)
        && (a.canTickVisionTeamIndex === b.canTickVisionTeamIndex)
        && (a.isAiPaused === b.isAiPaused)
        && Object.is(a.singlePlayerScore, b.singlePlayerScore)
        && _isSameReplayProgress(a.replayProgress, b.replayProgress);
}

function _isSameTaskObjectiveList(
    a: readonly WarHudTaskObjectiveSummary[],
    b: readonly WarHudTaskObjectiveSummary[],
): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (!AuxiliaryTypes_ExternalStore.shallowEqual(a[i], b[i])) {
            return false;
        }
    }
    return true;
}

function _isSameSideActionsSlice(
    a: WarHudSideActionsSlice | null,
    b: WarHudSideActionsSlice | null,
): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return (a.canUseCop === b.canUseCop)
        && (a.showCop === b.showCop)
        && (a.canUseScop === b.canUseScop)
        && (a.showScop === b.showScop)
        && (a.showTalentDraw === b.showTalentDraw)
        && (a.hasPendingTalentDraw === b.hasPendingTalentDraw)
        && (a.canUndo === b.canUndo)
        && (a.canRedo === b.canRedo)
        && (a.showRetractButtons === b.showRetractButtons)
        && (a.showNextUnit === b.showNextUnit)
        && (a.hasIdleUnit === b.hasIdleUnit)
        && AuxiliaryTypes_ExternalStore.shallowEqual(a.idleUnitCounts, b.idleUnitCounts)
        && (a.showNextTile === b.showNextTile)
        && (a.hasIdleTile === b.hasIdleTile)
        && (a.showEndTurn === b.showEndTurn)
        && (a.showCancel === b.showCancel)
        && _isSameTaskObjectiveList(a.mainTaskObjectives, b.mainTaskObjectives)
        && _isSameTaskObjectiveList(a.subTaskObjectives, b.subTaskObjectives);
}

function _isSameCursorTile(
    a: WarHudCursorTileBrief | null,
    b: WarHudCursorTileBrief | null,
): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return (a.tileTypeId === b.tileTypeId)
        && (a.customName === b.customName)
        && (a.defenseAmount === b.defenseAmount)
        && (a.stateKind === b.stateKind)
        && Object.is(a.stateValue, b.stateValue)
        && _isSameNumberArray(a.locationIds, b.locationIds);
}

function _isSameCursorUnits(
    a: readonly WarHudCursorUnitBrief[],
    b: readonly WarHudCursorUnitBrief[],
): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (!AuxiliaryTypes_ExternalStore.shallowEqual(a[i], b[i])) {
            return false;
        }
    }
    return true;
}

function _isSameCursorBriefSlice(
    a: WarHudCursorBriefSlice | null,
    b: WarHudCursorBriefSlice | null,
): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    const sameGrid = ((a.gridIndex == null) && (b.gridIndex == null))
        || ((a.gridIndex != null) && (b.gridIndex != null) && AuxiliaryTypes_ExternalStore.shallowEqual(a.gridIndex, b.gridIndex));
    return sameGrid
        && _isSameCursorTile(a.tile, b.tile)
        && _isSameCursorUnits(a.units, b.units);
}

function _isSameDamagePreview(
    a: BaseWar_Model_BwHudHelpers.DamagePreviewResult | null,
    b: BaseWar_Model_BwHudHelpers.DamagePreviewResult | null,
): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return AuxiliaryTypes_ExternalStore.shallowEqual(a, b);
}

function _isSameActionPlannerSlice(
    a: WarHudActionPlannerSlice | null,
    b: WarHudActionPlannerSlice | null,
): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return (a.stateId === b.stateId)
        && (a.isRequesting === b.isRequesting)
        && (a.isExecutingAction === b.isExecutingAction)
        && (a.showIgnoreAlly === b.showIgnoreAlly)
        && (a.isIgnoreAlly === b.isIgnoreAlly)
        && (a.showIgnoreEnemy === b.showIgnoreEnemy)
        && (a.isIgnoreEnemy === b.isIgnoreEnemy)
        && _isSameDamagePreview(a.damagePreview, b.damagePreview)
        && (a.damagePreviewSettingsEnabled === b.damagePreviewSettingsEnabled)
        && (a.targetForcedInCoZone === b.targetForcedInCoZone)
        && (a.targetExtraCommandTowerCount === b.targetExtraCommandTowerCount);
}

function _buildHeaderSlice(entry: SupportedActiveWarEntry): WarHudHeaderSlice {
    const war               = entry.war;
    const turnManager       = war.getTurnManager();
    const playerIndexInTurn = war.getPlayerIndexInTurn();
    const playerInTurn      = war.getPlayerInTurn();
    const playerTeamIndex   = playerInTurn.getTeamIndex();
    const isFundHiddenByFog = (entry.kind !== "ReplayWar")
        && war.getFogMap().checkHasFogCurrently()
        && (!war.getPlayerManager().getWatcherTeamIndexesForSelf().has(playerTeamIndex));
    const zoneEnergyList    = playerInTurn.getCoZoneExpansionEnergyList();
    const coZoneEnergy      = (zoneEnergyList != null) && (zoneEnergyList.length > 0)
        ? zoneEnergyList[0]
        : null;

    let canTickVisionTeamIndex = false;
    if (entry.kind === "MultiPlayerWar") {
        canTickVisionTeamIndex = entry.war.checkCanTickVisionTeamIndex();
    } else if (entry.kind === "ReplayWar") {
        canTickVisionTeamIndex = entry.war.getPlayerManager().getAllPlayers().some(v => v.getTeamIndex() !== Teams_Constants.TeamIndex.Neutral);
    } else if (entry.kind === "HalfwayReplayWar") {
        canTickVisionTeamIndex = [...entry.war.getPlayerManager().getWatcherTeamIndexesForSelf()].some(v => v !== Teams_Constants.TeamIndex.Neutral);
    }

    const singlePlayerScore = (entry.kind === "SinglePlayerWar")
        && (
            (entry.war instanceof SingleRankedWars_War.War)
            || (entry.war instanceof Campaigns_Wars_War.War)
            || (entry.war instanceof RogueLike_War.War)
        )
        ? entry.war.calculateTotalScore()
        : null;

    const replayProgress: WarHudReplayProgress | null = (entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar")
        ? Object.freeze({
            nextOperationId      : entry.war.getNextOperationId(),
            totalOperationsCount : entry.war.getTotalOperationsCount(),
            isAutoReplay         : entry.war.getIsAutoReplay(),
            pauseTimeMs          : LocalData_Storage.getReplayPauseTime(),
            isShowAllUnits       : entry.kind === "ReplayWar" ? entry.war.getIsShowAllUnits() : false,
            isAtBeginning        : entry.war.checkIsInBeginning(),
            isAtEnd              : entry.war.checkIsInEnd(),
        })
        : null;

    const executedOperationsCount = ((entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar"))
        ? entry.war.getNextOperationId()
        : (war.getExecutedOperationManager?.()?.getExecutedOperationsCount?.() ?? 0);

    return Object.freeze({
        turnIndex               : turnManager.getTurnIndex(),
        executedOperationsCount : executedOperationsCount,
        turnPhaseCode           : turnManager.getPhaseCode(),
        playerIndexInTurn       : playerIndexInTurn,
        playerInTurnUserId      : playerInTurn.getUserId() ?? null,
        playerInTurnTeamIndex   : playerTeamIndex,
        playerInTurnCoId        : playerInTurn.getCoId(),
        playerInTurnSkinId      : ForceSkins_Utils.getFinalSkinId(war, playerIndexInTurn),
        playerInTurnAliveState  : playerInTurn.getAliveState(),
        fund                    : isFundHiddenByFog ? null : playerInTurn.getFund(),
        income                  : isFundHiddenByFog ? null : war.getTileMap().getTotalIncomeForPlayer(playerIndexInTurn),
        isFundHiddenByFog       : isFundHiddenByFog,
        coEnergy                : playerInTurn.getCoCurrentEnergy(),
        coMaxEnergy             : playerInTurn.getCoMaxEnergy(),
        coPowerEnergy           : playerInTurn.getCoPowerEnergy(),
        coSuperPowerEnergy      : playerInTurn.getCoSuperPowerEnergy(),
        coZoneEnergy            : coZoneEnergy,
        coUsingSkillType        : playerInTurn.getCoUsingSkillType(),
        weatherTypeId           : war.getWeatherManager().getCurrentWeatherType() ?? null,
        bootRestTime            : entry.kind === "MultiPlayerWar" ? entry.war.getBootRestTime(playerIndexInTurn) : null,
        visionTeamIndex         : entry.kind === "SinglePlayerWar" ? null : entry.war.getVisionTeamIndex(),
        canTickVisionTeamIndex  : canTickVisionTeamIndex,
        isAiPaused              : entry.kind === "SinglePlayerWar" ? entry.war.getIsAiPaused() : false,
        singlePlayerScore       : singlePlayerScore,
        replayProgress          : replayProgress,
    });
}

function _mapTaskObjectives(
    war    : BaseWar_Model_War.War,
    isMain : boolean,
): readonly WarHudTaskObjectiveSummary[] {
    const items = BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(war, isMain);
    if (items.length <= 0) {
        return _EMPTY_TASK_OBJECTIVES;
    }

    return Object.freeze(items.map(item => Object.freeze({
        objectiveId     : item.objectiveId,
        isMain          : item.isMain,
        currentProgress : item.currentProgress,
        maxProgress     : item.maxProgress,
        isCompleted     : item.isCompleted,
    })));
}

function _buildSideActionsSlice(entry: SupportedActiveWarEntry): WarHudSideActionsSlice {
    const war           = entry.war;
    const turnManager   = war.getTurnManager();
    const phaseCode     = turnManager.getPhaseCode();
    const playerIndex   = turnManager.getPlayerIndexInTurn();
    const player        = war.getPlayerInTurn();
    const actionPlanner = war.getActionPlanner();
    const stateId       = actionPlanner?.getStateId() ?? null;
    const isIdle        = stateId === ActionPlanners_Constants.StateId.Idle;

    let isOwnActiveTurn = false;
    if (entry.kind === "MultiPlayerWar") {
        isOwnActiveTurn = (phaseCode === Turns_Constants.PhaseCode.Main)
            && (playerIndex === entry.war.getPlayerIndexLoggedIn());
    } else if (entry.kind === "SinglePlayerWar") {
        isOwnActiveTurn = (phaseCode === Turns_Constants.PhaseCode.Main)
            && entry.war.checkIsHumanInTurn();
    }

    const canUseTrilogyCoSkills = isOwnActiveTurn
        && isIdle
        && (player.getCoEnergyType() === Cos_Constants.EnergyTypeId.Trilogy);
    const showCop  = canUseTrilogyCoSkills
        && (player.getCoSkills(CoSkills_Constants.SkillTypeId.Power).length > 0)
        && (player.getCoPowerEnergy() != null);
    const canUseCop = showCop && player.checkCanUseCoSkill(CoSkills_Constants.SkillTypeId.Power);
    const showScop  = canUseTrilogyCoSkills
        && (player.getCoSkills(CoSkills_Constants.SkillTypeId.SuperPower).length > 0)
        && (player.getCoSuperPowerEnergy() != null);
    const canUseScop = showScop && player.checkCanUseCoSkill(CoSkills_Constants.SkillTypeId.SuperPower);

    const hasPendingTalentDraw = ((player.getActiveTalentDraw() != null ? 1 : 0) + player.getPendingTalentDrawTicketArray().length) > 0;
    const showTalentDraw = isOwnActiveTurn
        && isIdle
        && war.getIsRunning()
        && (!player.checkIsNeutral())
        && (player.getAliveState() === Players_Constants.AliveStateId.Alive)
        && (player.getUserId() === Users_Model.getSelfUserId())
        && hasPendingTalentDraw;

    let showRetractButtons = false;
    let canUndo            = false;
    let canRedo            = false;
    if (entry.kind === "SinglePlayerWar") {
        const retractManager = entry.war.getRetractManager();
        showRetractButtons = !!retractManager.getCanRetract();
        if (showRetractButtons && (!entry.war.getIsExecutingAction()) && entry.war.checkIsHumanInTurn()) {
            const nextRetractId = retractManager.getNextRetractId();
            canUndo = retractManager.getRetractState(nextRetractId - 2) != null;
            canRedo = retractManager.getRetractState(Math.max(1, nextRetractId)) != null;
        }
    }

    const showNextUnit = isOwnActiveTurn && isIdle;
    let hasIdleUnit    = false;
    let idleUnitCounts = _ZERO_IDLE_UNIT_COUNTS;
    if (showNextUnit) {
        hasIdleUnit = war.getIdleUnitGridIndex() != null;

        let ground = 0;
        let air    = 0;
        let naval  = 0;
        for (const unit of war.getUnitMap().getAllUnitsOnMap()) {
            if ((unit.getActionState() !== Units_Constants.ActionStateId.Idle)
                || (unit.getPlayerIndex() !== playerIndex)
            ) {
                continue;
            }

            const layer = unit.getTemplateCfg().getLayer();
            if (layer === Units_Constants.DisplayLayerId.Ground) {
                ++ground;
            } else if (layer === Units_Constants.DisplayLayerId.Air) {
                ++air;
            } else if (layer === Units_Constants.DisplayLayerId.Sea) {
                ++naval;
            }
        }
        if ((ground > 0) || (air > 0) || (naval > 0)) {
            idleUnitCounts = Object.freeze({
                ground : ground,
                air    : air,
                naval  : naval,
            });
        }
    }

    const showNextTile = isOwnActiveTurn && isIdle;
    const hasIdleTile  = showNextTile && (war.getIdleBuildingGridIndex() != null);
    const showEndTurn  = isOwnActiveTurn && isIdle;
    const showCancel   = isOwnActiveTurn
        && (actionPlanner != null)
        && (stateId !== ActionPlanners_Constants.StateId.Idle)
        && (stateId !== ActionPlanners_Constants.StateId.ExecutingAction)
        && (!actionPlanner.checkIsStateRequesting());

    return Object.freeze({
        canUseCop            : canUseCop,
        showCop              : showCop,
        canUseScop           : canUseScop,
        showScop             : showScop,
        showTalentDraw       : showTalentDraw,
        hasPendingTalentDraw : hasPendingTalentDraw,
        canUndo              : canUndo,
        canRedo              : canRedo,
        showRetractButtons   : showRetractButtons,
        showNextUnit         : showNextUnit,
        hasIdleUnit          : hasIdleUnit,
        idleUnitCounts       : idleUnitCounts,
        showNextTile         : showNextTile,
        hasIdleTile          : hasIdleTile,
        showEndTurn          : showEndTurn,
        showCancel           : showCancel,
        mainTaskObjectives   : _mapTaskObjectives(war, true),
        subTaskObjectives    : _mapTaskObjectives(war, false),
    });
}

function _buildCursorUnitBrief(unit: Units_Unit.Unit): WarHudCursorUnitBrief {
    let secondaryKind  : WarHudCursorUnitBrief["secondaryKind"] = null;
    let secondaryValue : number | null = null;
    if (unit.getMaxBuildMaterial() != null) {
        secondaryKind = "buildMaterial";
        secondaryValue = unit.getCurrentBuildMaterial();
    } else if (unit.getMaxProduceMaterial() != null) {
        secondaryKind = "produceMaterial";
        secondaryValue = unit.getCurrentProduceMaterial();
    } else if (unit.getFlareMaxAmmo() != null) {
        secondaryKind = "flareAmmo";
        secondaryValue = unit.getFlareCurrentAmmo();
    } else if (unit.getPrimaryWeaponMaxAmmo() != null) {
        secondaryKind = "primaryAmmo";
        secondaryValue = unit.getPrimaryWeaponCurrentAmmo();
    }

    const bonuses = BaseWar_Model_BwHudHelpers.calculateUnitCombatBonuses(unit);
    return Object.freeze({
        unitId            : unit.getUnitId(),
        unitTypeId        : unit.getUnitTypeId(),
        playerIndex       : unit.getPlayerIndex(),
        customName        : unit.getCustomName() ?? null,
        hp                : unit.getCurrentHp(),
        fuel              : unit.getCurrentFuel(),
        secondaryKind     : secondaryKind,
        secondaryValue    : secondaryValue,
        totalAttackBonus  : bonuses.totalAttackBonus,
        totalDefenseBonus : bonuses.totalDefenseBonus,
    });
}

function _buildCursorBriefSlice(entry: SupportedActiveWarEntry): WarHudCursorBriefSlice {
    const war       = entry.war;
    const gridIndex = war.getIsRunning() ? war.getCursor()?.getGridIndex() ?? null : null;
    const tileMap   = war.getTileMap();
    if ((gridIndex == null) || (!gridIndex.checkIsInsideMap(tileMap.getMapSize()))) {
        return Object.freeze({
            gridIndex : null,
            tile      : null,
            units     : _EMPTY_UNITS,
        });
    }

    const tile = tileMap.getTile(gridIndex);
    let stateKind  : WarHudCursorTileBrief["stateKind"] = null;
    let stateValue : number | null = null;
    if ((tile.getCurrentHp() !== 0) || (tile.getMaxHp() != null)) {
        stateKind = "hp";
        stateValue = tile.getCurrentHp();
    } else if ((tile.getCurrentCapturePoint() !== 0) || (tile.getMaxCapturePoint() != null)) {
        stateKind = "capture";
        stateValue = tile.getCurrentCapturePoint();
    } else if ((tile.getCurrentBuildPoint() !== 0) || (tile.getMaxBuildPoint() != null)) {
        stateKind = "build";
        stateValue = tile.getCurrentBuildPoint();
    }

    const rawLocationIds = tile.getLocationIdList(true);
    const locationIds    = rawLocationIds.length > 0
        ? Object.freeze(rawLocationIds.slice())
        : _EMPTY_LOCATION_IDS;
    const visibleUnits   = BaseWar_Model_BwHudHelpers.getVisibleUnitsOnGrid(war, gridIndex);
    const units          = visibleUnits.length > 0
        ? Object.freeze(visibleUnits.map(_buildCursorUnitBrief))
        : _EMPTY_UNITS;

    return Object.freeze({
        gridIndex : Object.freeze({
            x : gridIndex.getX(),
            y : gridIndex.getY(),
        }),
        tile : Object.freeze({
            tileTypeId    : tile.getTileTypeId() as Tiles_Constants_Common.TileTypeId,
            customName    : tile.getCustomName() ?? null,
            defenseAmount : tile.getDefenseAmount(),
            stateKind     : stateKind,
            stateValue    : stateValue,
            locationIds   : locationIds,
        }),
        units : units,
    });
}

function _buildActionPlannerSlice(entry: SupportedActiveWarEntry): WarHudActionPlannerSlice {
    const war           = entry.war;
    const actionPlanner = war.getActionPlanner();
    const stateId       = actionPlanner?.getStateId() ?? null;
    const showIgnoreAlly  = stateId === ActionPlanners_Constants.StateId.PreviewingUnitAttackableArea;
    const showIgnoreEnemy = (stateId === ActionPlanners_Constants.StateId.PreviewingUnitAttackableArea)
        || (stateId === ActionPlanners_Constants.StateId.PreviewingUnitMovableArea);
    const isIgnoreAlly  = showIgnoreAlly && (actionPlanner?.getIsIgnoreAllyForPreviewingAttackableArea() ?? false);
    let isIgnoreEnemy   = false;
    if (stateId === ActionPlanners_Constants.StateId.PreviewingUnitAttackableArea) {
        isIgnoreEnemy = actionPlanner?.getIsIgnoreEnemyForPreviewingAttackableArea() ?? false;
    } else if (stateId === ActionPlanners_Constants.StateId.PreviewingUnitMovableArea) {
        isIgnoreEnemy = actionPlanner?.getIsIgnoreEnemyForPreviewingMovableArea() ?? false;
    }

    const isRunning         = war.getIsRunning();
    const cursorGridIndex   = isRunning ? (war.getCursor()?.getGridIndex() ?? null) : null;
    const isCursorInsideMap = (cursorGridIndex != null)
        && cursorGridIndex.checkIsInsideMap(war.getTileMap().getMapSize());
    const damagePreview     = isCursorInsideMap
        ? BaseWar_Model_BwHudHelpers.calculateDamagePreview(war, cursorGridIndex)
        : null;
    const settings          = war.getDamagePreviewSettings();
    const targetPlayerIndex = isCursorInsideMap
        ? war.getUnitMap().getUnitOnMap(cursorGridIndex)?.getPlayerIndex()
        : undefined;
    const targetSetting     = targetPlayerIndex != null
        ? settings.settings.find(v => v.playerIndex === targetPlayerIndex)
        : undefined;

    return Object.freeze({
        stateId                      : stateId,
        isRequesting                 : actionPlanner?.checkIsStateRequesting() ?? false,
        isExecutingAction            : war.getIsExecutingAction(),
        showIgnoreAlly               : showIgnoreAlly,
        isIgnoreAlly                 : isIgnoreAlly,
        showIgnoreEnemy              : showIgnoreEnemy,
        isIgnoreEnemy                : isIgnoreEnemy,
        damagePreview                : damagePreview,
        damagePreviewSettingsEnabled : settings.isEnabled,
        targetForcedInCoZone         : !!targetSetting?.isForcedInCoZone,
        targetExtraCommandTowerCount : targetSetting?.extraCommandTowerCount ?? 0,
    });
}

function _buildOverlaysSlice(
    entry   : SupportedActiveWarEntry,
    stateId : ActionPlanners_Constants.StateId | null,
    prev    : WarHudOverlaysSlice,
): WarHudOverlaysSlice {
    const war           = entry.war;
    const actionPlanner = war.getActionPlanner();

    const unitActions: WarHudOverlayEntry<"BwUnitActionsPanel"> | null =
        (stateId === ActionPlanners_Constants.StateId.ChoosingUnitAction) && (actionPlanner != null)
            ? Object.freeze({
                openData : Object.freeze({ ...actionPlanner.getDataForUnitActionsPanel() }),
                revision : ++_unitActionsRevision,
            })
            : null;

    const damagePreview: WarHudOverlayEntry<"BwDamagePreviewPanel"> | null =
        (stateId === ActionPlanners_Constants.StateId.ChoosingUnitMovePath)
        || (stateId === ActionPlanners_Constants.StateId.ChoosingUnitAttackTarget)
            ? Object.freeze({
                openData : Object.freeze({ war : war }),
                revision : ++_damagePreviewRevision,
            })
            : null;

    let produceUnit: WarHudOverlayEntry<"BwProduceUnitPanel"> | null = null;
    if (stateId === ActionPlanners_Constants.StateId.ChoosingTileProductionTarget) {
        const gridIndex = actionPlanner?.getTileProductionGridIndex();
        if (gridIndex != null) {
            produceUnit = Object.freeze({
                openData : Object.freeze({
                    gridIndex : gridIndex,
                    war       : war,
                }),
                revision : ++_produceUnitRevision,
            });
        }
    }

    if (
        Object.is(unitActions, prev.unitActions)
        && Object.is(damagePreview, prev.damagePreview)
        && Object.is(produceUnit, prev.produceUnit)
    ) {
        return prev;
    }

    return Object.freeze({
        unitActions   : unitActions,
        damagePreview : damagePreview,
        produceUnit   : produceUnit,
    });
}

function _applyDirtySlices(dirty: DirtySlices, overrideStateId?: ActionPlanners_Constants.StateId): void {
    const entry = _activeEntry;
    if (entry == null) {
        return;
    }

    _store.update(prev => {
        let nextHeader              = prev.header;
        let nextSideActions         = prev.sideActions;
        let nextCursorBrief         = prev.cursorBrief;
        let nextActionPlanner       = prev.actionPlanner;
        let nextOverlays            = prev.overlays;
        let nextPersistentTextLines = prev.persistentTextLines;

        if (dirty.header) {
            const candidate = _buildHeaderSlice(entry);
            nextHeader = _isSameHeaderSlice(prev.header, candidate) ? prev.header : candidate;
        }
        if (dirty.sideActions) {
            const candidate = _buildSideActionsSlice(entry);
            nextSideActions = _isSameSideActionsSlice(prev.sideActions, candidate) ? prev.sideActions : candidate;
        }
        if (dirty.cursorBrief) {
            const candidate = _buildCursorBriefSlice(entry);
            nextCursorBrief = _isSameCursorBriefSlice(prev.cursorBrief, candidate) ? prev.cursorBrief : candidate;
        }
        if (dirty.actionPlanner) {
            const candidate = _buildActionPlannerSlice(entry);
            nextActionPlanner = _isSameActionPlannerSlice(prev.actionPlanner, candidate) ? prev.actionPlanner : candidate;
        }
        if (dirty.overlays) {
            const stateId = overrideStateId !== undefined
                ? overrideStateId
                : (entry.war.getActionPlanner()?.getStateId() ?? null);
            nextOverlays = _buildOverlaysSlice(entry, stateId, prev.overlays);
        }
        if (dirty.persistentText) {
            const candidate = BaseWar_Model_BwHudHelpers.extractPersistentTextLines(entry.war);
            nextPersistentTextLines = _isSameStringArray(prev.persistentTextLines, candidate) ? prev.persistentTextLines : candidate;
        }

        if (
            (prev.activeWarKind === entry.kind)
            && (nextHeader === prev.header)
            && (nextSideActions === prev.sideActions)
            && (nextCursorBrief === prev.cursorBrief)
            && (nextActionPlanner === prev.actionPlanner)
            && (nextOverlays === prev.overlays)
            && (nextPersistentTextLines === prev.persistentTextLines)
        ) {
            return prev;
        }

        return Object.freeze({
            activeWarKind       : entry.kind,
            header              : nextHeader,
            sideActions         : nextSideActions,
            cursorBrief         : nextCursorBrief,
            actionPlanner       : nextActionPlanner,
            overlays            : nextOverlays,
            persistentTextLines : nextPersistentTextLines,
            revision            : prev.revision + 1,
        });
    });
}

function _isForeignWarEvent(data: { war : BaseWar_Model_War.War } | undefined): boolean {
    return (_activeEntry == null) || (data == null) || (data.war !== _activeEntry.war);
}

function _onNotifyTimeTick(): void {
    const entry = _activeEntry;
    if ((entry == null) || (entry.kind !== "MultiPlayerWar")) {
        return;
    }

    const prevHeader = _store.getSnapshot().header;
    const nextBoot   = entry.war.getBootRestTime(entry.war.getPlayerIndexInTurn());
    if ((prevHeader != null) && Object.is(prevHeader.bootRestTime, nextBoot)) {
        return;
    }

    _applyDirtySlices({ header : true });
}

function _onNotifyBwTurnIndexChanged(): void {
    _applyDirtySlices({ header : true });
}

function _onNotifyBwTurnPhaseCodeChanged(): void {
    _applyDirtySlices({
        header      : true,
        sideActions : true,
    });
}

function _onNotifyBwPlayerIndexInTurnChanged(): void {
    _applyDirtySlices({
        header      : true,
        sideActions : true,
        cursorBrief : true,
    });
}

function _onNotifyBwPlayerFundChanged(): void {
    _applyDirtySlices({ header : true });
}

function _onNotifyBwCoEnergyChanged(): void {
    _applyDirtySlices({
        header      : true,
        sideActions : true,
    });
}

function _onNotifyBwCoUsingSkillTypeChanged(): void {
    _applyDirtySlices({
        header      : true,
        sideActions : true,
    });
}

function _onNotifyBwCoIdChanged(): void {
    _applyDirtySlices({ header : true });
}

function _onNotifyBwOverridingSkinIdChanged(data: Notifications_Mapping.Mapping["BwOverridingSkinIdChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({ header : true });
}

function _onNotifyBwForceWeatherTypeChanged(): void {
    _applyDirtySlices({ header : true });
}

function _onNotifySpwAiPausedChanged(data: Notifications_Mapping.Mapping["SpwAiPausedChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({ header : true });
}

function _onNotifyBwVisionTeamIndexChanged(data: Notifications_Mapping.Mapping["BwVisionTeamIndexChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({
        header      : true,
        cursorBrief : true,
    });
}

function _onNotifyRwShowAllUnitsChanged(data: Notifications_Mapping.Mapping["RwShowAllUnitsChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({
        header      : true,
        cursorBrief : true,
    });
}

function _onNotifyReplayAutoReplayChanged(): void {
    _applyDirtySlices({ header : true });
}

function _onNotifyRwPauseTimeChanged(): void {
    _applyDirtySlices({ header : true });
}

function _onNotifyReplayTick(): void {
    _applyDirtySlices({
        header      : true,
        cursorBrief : true,
    });
}

function _onNotifyRwNextOperationIdChanged(): void {
    _applyDirtySlices({ header : true });
}

function _onNotifyBwPlayerTalentDrawChanged(): void {
    _applyDirtySlices({
        header      : true,
        sideActions : true,
    });
}

function _onNotifySpwRetractStateLoaded(): void {
    _applyDirtySlices({
        header        : true,
        sideActions   : true,
        cursorBrief   : true,
        actionPlanner : true,
    });
}

function _onNotifySpwRetractStateAdded(data: Notifications_Mapping.Mapping["SpwRetractStateAdded"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({ sideActions : true });
}

function _onNotifyWarOperationNormalExecuted(): void {
    _applyDirtySlices({
        header      : true,
        sideActions : true,
        cursorBrief : true,
    });
}

function _onNotifyBwCursorGridIndexChanged(data: Notifications_Mapping.Mapping["BwCursorGridIndexChanged"]): void {
    if ((_activeEntry == null) || ((data != null) && (data.cursor !== _activeEntry.war.getCursor()))) {
        return;
    }
    _applyDirtySlices({
        cursorBrief   : true,
        actionPlanner : true,
    });
}

function _onNotifyActionPlannerMovePathChanged(data: Notifications_Mapping.Mapping["ActionPlannerMovePathChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({ actionPlanner : true });
}

function _onNotifyActionPlannerPreviewFilterChanged(data: Notifications_Mapping.Mapping["ActionPlannerPreviewFilterChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({ actionPlanner : true });
}

function _onNotifyBwDamagePreviewSettingsChanged(data: Notifications_Mapping.Mapping["BwDamagePreviewSettingsChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({ actionPlanner : true });
}

function _onNotifyBwPersistentTextChanged(data: Notifications_Mapping.Mapping["BwPersistentTextChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({ persistentText : true });
}

function _onNotifyLanguageChanged(): void {
    if (_activeEntry == null) {
        return;
    }
    _applyDirtySlices({ persistentText : true });
}

function _onNotifyTileChanged(): void {
    _applyDirtySlices({
        cursorBrief   : true,
        actionPlanner : true,
    });
}

function _onNotifyTileBriefChanged(): void {
    _applyDirtySlices({ cursorBrief : true });
}

function _onNotifyBwUnitChanged(): void {
    _applyDirtySlices({
        sideActions   : true,
        cursorBrief   : true,
        actionPlanner : true,
    });
}

function _onNotifyUnitBriefChanged(): void {
    _applyDirtySlices({ cursorBrief : true });
}

function _onNotifyActionPlannerStateSet(data: Notifications_Mapping.Mapping["ActionPlannerStateSet"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _applyDirtySlices({
        sideActions   : true,
        actionPlanner : true,
        overlays      : true,
    }, data.stateId);
}

const _NOTIFY_EVENTS: Notifications_Types.Listener[] = [
    { type : "TimeTick",                          callback : _onNotifyTimeTick },
    { type : "BwTurnIndexChanged",                callback : _onNotifyBwTurnIndexChanged },
    { type : "BwTurnPhaseCodeChanged",            callback : _onNotifyBwTurnPhaseCodeChanged },
    { type : "BwPlayerIndexInTurnChanged",        callback : _onNotifyBwPlayerIndexInTurnChanged },
    { type : "BwPlayerFundChanged",               callback : _onNotifyBwPlayerFundChanged },
    { type : "BwCoEnergyChanged",                 callback : _onNotifyBwCoEnergyChanged },
    { type : "BwCoUsingSkillTypeChanged",         callback : _onNotifyBwCoUsingSkillTypeChanged },
    { type : "BwCoIdChanged",                     callback : _onNotifyBwCoIdChanged },
    { type : "BwOverridingSkinIdChanged",         callback : _onNotifyBwOverridingSkinIdChanged },
    { type : "BwForceWeatherTypeChanged",         callback : _onNotifyBwForceWeatherTypeChanged },
    { type : "SpwAiPausedChanged",                callback : _onNotifySpwAiPausedChanged },
    { type : "BwVisionTeamIndexChanged",          callback : _onNotifyBwVisionTeamIndexChanged },
    { type : "RwShowAllUnitsChanged",             callback : _onNotifyRwShowAllUnitsChanged },
    { type : "ReplayAutoReplayChanged",           callback : _onNotifyReplayAutoReplayChanged },
    { type : "RwPauseTimeChanged",                callback : _onNotifyRwPauseTimeChanged },
    { type : "ReplayTick",                        callback : _onNotifyReplayTick },
    { type : "RwNextOperationIdChanged",          callback : _onNotifyRwNextOperationIdChanged },
    { type : "BwPlayerTalentDrawChanged",         callback : _onNotifyBwPlayerTalentDrawChanged },
    { type : "SpwRetractStateLoaded",             callback : _onNotifySpwRetractStateLoaded },
    { type : "SpwRetractStateAdded",              callback : _onNotifySpwRetractStateAdded },
    { type : "WarOperationNormalExecuted",        callback : _onNotifyWarOperationNormalExecuted },
    { type : "BwCursorGridIndexChanged",          callback : _onNotifyBwCursorGridIndexChanged },
    { type : "ActionPlannerMovePathChanged",      callback : _onNotifyActionPlannerMovePathChanged },
    { type : "ActionPlannerPreviewFilterChanged", callback : _onNotifyActionPlannerPreviewFilterChanged },
    { type : "BwDamagePreviewSettingsChanged",    callback : _onNotifyBwDamagePreviewSettingsChanged },
    { type : "BwPersistentTextChanged",           callback : _onNotifyBwPersistentTextChanged },
    { type : "LanguageChanged",                   callback : _onNotifyLanguageChanged },
    { type : "BwTileChanged",                     callback : _onNotifyTileChanged },
    { type : "BwTileBuffChanged",                 callback : _onNotifyTileBriefChanged },
    { type : "BwTileHasLocationIdSet",            callback : _onNotifyTileBriefChanged },
    { type : "BwTileIsHighlightedChanged",        callback : _onNotifyTileBriefChanged },
    { type : "BwTileCustomNameArrayChanged",      callback : _onNotifyTileBriefChanged },
    { type : "BwTileCustomNameIdChanged",         callback : _onNotifyTileBriefChanged },
    { type : "BwUnitChanged",                     callback : _onNotifyBwUnitChanged },
    { type : "BwUnitBuffChanged",                 callback : _onNotifyUnitBriefChanged },
    { type : "BwUnitCustomNameArrayChanged",      callback : _onNotifyUnitBriefChanged },
    { type : "BwUnitCustomNameIdChanged",         callback : _onNotifyUnitBriefChanged },
    { type : "ActionPlannerStateSet",             callback : _onNotifyActionPlannerStateSet },
];

function _syncActiveWar(rawEntry: AppSessions_NavigationTypes.ActiveWarEntry | null): void {
    const nextEntry = _narrowSupportedEntry(rawEntry);
    if ((nextEntry?.kind === _activeEntry?.kind) && (nextEntry?.war === _activeEntry?.war)) {
        return;
    }

    _activeEntry = nextEntry;
    if (nextEntry == null) {
        _store.update(prev => {
            if (prev.activeWarKind === null) {
                return prev;
            }
            return Object.freeze({
                activeWarKind       : null,
                header              : null,
                sideActions         : null,
                cursorBrief         : null,
                actionPlanner       : null,
                overlays            : _EMPTY_OVERLAYS,
                persistentTextLines : _EMPTY_STRING_ARRAY,
                revision            : prev.revision + 1,
            });
        });
        return;
    }

    _applyDirtySlices({
        header         : true,
        sideActions    : true,
        cursorBrief    : true,
        actionPlanner  : true,
        overlays       : true,
        persistentText : true,
    });
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const removeActiveWarListener = AppSessions_ActiveWarStore.subscribe(snapshot => {
        _syncActiveWar(snapshot.activeWar);
    });
    const removeNotifyListeners = Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null);
    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        removeActiveWarListener();
        removeNotifyListeners();
        _activeEntry = null;
    };
    _uninstall = uninstall;

    _syncActiveWar(AppSessions_ActiveWarStore.getActiveWar());
    return uninstall;
}

export function isInstalled(): boolean {
    return _uninstall != null;
}

export function getSnapshot(): WarHudSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: WarHudListener): () => void {
    return _store.subscribe(listener);
}

export function subscribeSelector<S>(
    selector : (snapshot: WarHudSnapshot) => S,
    listener : WarHudSelectorListener<S>,
    equals?  : AuxiliaryTypes_ExternalStore.EqualityFn<S>,
): () => void {
    return AuxiliaryTypes_ExternalStore.subscribeSelector(_store, selector, listener, equals);
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();
    _activeEntry = null;
    _unitActionsRevision = 0;
    _damagePreviewRevision = 0;
    _produceUnitRevision = 0;
    _store.reset(true);
}
