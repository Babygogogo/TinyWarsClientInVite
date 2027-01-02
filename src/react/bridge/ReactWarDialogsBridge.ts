import {
    AuxiliaryTypes_ExternalStore,
    type BaseWar_Model_War,
    type HalfwayReplayWar_Model_HrwWar,
    type MultiPlayerWar_Model_MpwWar,
    type ReplayWar_Model_RwWar,
    type ReplayWar_Model_RwWarBase,
    type SinglePlayerWars_War,
    type Tiles_Tile,
    type UiBridges_PanelOpenDataMap,
    type Units_Unit,
} from "../../internal.ts";
import type { Info as UnitStatisticsInfo } from "../../proto/schema/CommonProto/NetMessage/MsgMpwCommonGetUnitStatistics/Info.ts";

export const WAR_DIALOGS_SLICE_ID = "warDialogs";

export const WAR_DIALOGS_OVERRIDE_PANEL_IDS = [
    "MpwWarMenuPanel",
    "MpwWarAdvancedMenuPanel",
    "SpwWarMenuPanel",
    "SpwWarAdvancedMenuPanel",
    "RwWarMenuPanel",
    "HrwWarMenuPanel",
    "RwReplayProgressPanel",
    "RwPauseTimePanel",
    "BwWarInfoPanel",
    "BwWarExtraInfoPanel",
    "BwTileDetailPanel",
    "BwTileBuffListPanel",
    "BwUnitDetailPanel",
    "BwUnitBuffListPanel",
    "BwUnitListPanel",
    "BwTileStatisticsPanel",
    "BwUnitStatisticsPanel",
    "BwTaskObjectivePanel",
    "BwCustomCounterListPanel",
    "BwMapSimpleDialogueListPanel",
    "CommonDamageCalculatorPanel",
    "BwBoardTransformPanel",
    "BwMarkGridPanel",
    "BwTalentDrawPanel",
] as const;

export interface RwReplayProgressOpenData {
    readonly war: ReplayWar_Model_RwWarBase.RwWarBase;
}

export interface RwPauseTimeOpenData {
    readonly war: ReplayWar_Model_RwWarBase.RwWarBase;
}

export interface BwTileBuffListOpenData {
    readonly tile: Tiles_Tile.Tile;
    readonly canModify: boolean;
}

export interface BwUnitBuffListOpenData {
    readonly unit: Units_Unit.Unit;
    readonly canModify: boolean;
}

export interface BwTileStatisticsOpenData {
    readonly war: BaseWar_Model_War.War;
}

export interface BwUnitStatisticsOpenData {
    readonly war: BaseWar_Model_War.War;
    readonly infoArray: UnitStatisticsInfo[];
}

export interface BwCustomCounterListOpenData {
    readonly war: BaseWar_Model_War.War;
}

export interface BwMapSimpleDialogueListOpenData {
    readonly war: BaseWar_Model_War.War;
}

export interface BwTalentDrawOpenData {
    readonly war: BaseWar_Model_War.War;
}

export interface WarDialogEntry<T> {
    readonly revision: number;
    readonly openData: T;
}

export type WarMenuDialogEntry =
    | {
        readonly revision: number;
        readonly kind: "MpwWarMenuPanel";
        readonly war: MultiPlayerWar_Model_MpwWar.MpwWar;
    }
    | {
        readonly revision: number;
        readonly kind: "SpwWarMenuPanel";
        readonly war: SinglePlayerWars_War.War;
    }
    | {
        readonly revision: number;
        readonly kind: "RwWarMenuPanel";
        readonly war: ReplayWar_Model_RwWar.RwWar;
    }
    | {
        readonly revision: number;
        readonly kind: "HrwWarMenuPanel";
        readonly war: HalfwayReplayWar_Model_HrwWar.HrwWar;
    };

export type WarAdvancedMenuDialogEntry =
    | {
        readonly revision: number;
        readonly kind: "MpwWarAdvancedMenuPanel";
        readonly war: MultiPlayerWar_Model_MpwWar.MpwWar;
    }
    | {
        readonly revision: number;
        readonly kind: "SpwWarAdvancedMenuPanel";
        readonly war: SinglePlayerWars_War.War;
    };

export type ReactWarDialogsSnapshot = Readonly<{
    warMenu: WarMenuDialogEntry | null;
    warAdvancedMenu: WarAdvancedMenuDialogEntry | null;
    replayProgress: WarDialogEntry<RwReplayProgressOpenData> | null;
    pauseTime: WarDialogEntry<RwPauseTimeOpenData> | null;
    warInfo: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwWarInfoPanel">> | null;
    warExtraInfo: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwWarExtraInfoPanel">> | null;
    tileDetail: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwTileDetailPanel">> | null;
    tileBuffList: WarDialogEntry<BwTileBuffListOpenData> | null;
    unitDetail: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitDetailPanel">> | null;
    unitBuffList: WarDialogEntry<BwUnitBuffListOpenData> | null;
    unitList: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitListPanel">> | null;
    tileStatistics: WarDialogEntry<BwTileStatisticsOpenData> | null;
    unitStatistics: WarDialogEntry<BwUnitStatisticsOpenData> | null;
    taskObjective: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwTaskObjectivePanel">> | null;
    customCounterList: WarDialogEntry<BwCustomCounterListOpenData> | null;
    mapSimpleDialogueList: WarDialogEntry<BwMapSimpleDialogueListOpenData> | null;
    damageCalculator: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"CommonDamageCalculatorPanel">> | null;
    boardTransform: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwBoardTransformPanel">> | null;
    markGrid: WarDialogEntry<UiBridges_PanelOpenDataMap.PanelOpenData<"BwMarkGridPanel">> | null;
    talentDraw: WarDialogEntry<BwTalentDrawOpenData> | null;
    revision: number;
}>;

export type ReactWarDialogsListener = (snapshot: ReactWarDialogsSnapshot) => void;

type WarDialogSlotKey = Exclude<keyof ReactWarDialogsSnapshot, "revision">;

export function hasActiveWarDialog(snapshot: ReactWarDialogsSnapshot): boolean {
    return (snapshot.warMenu != null)
        || (snapshot.warAdvancedMenu != null)
        || (snapshot.replayProgress != null)
        || (snapshot.pauseTime != null)
        || (snapshot.warInfo != null)
        || (snapshot.warExtraInfo != null)
        || (snapshot.tileDetail != null)
        || (snapshot.tileBuffList != null)
        || (snapshot.unitDetail != null)
        || (snapshot.unitBuffList != null)
        || (snapshot.unitList != null)
        || (snapshot.tileStatistics != null)
        || (snapshot.unitStatistics != null)
        || (snapshot.taskObjective != null)
        || (snapshot.customCounterList != null)
        || (snapshot.mapSimpleDialogueList != null)
        || (snapshot.damageCalculator != null)
        || (snapshot.boardTransform != null)
        || (snapshot.markGrid != null)
        || (snapshot.talentDraw != null);
}

export interface ReactWarDialogsController {
    readonly getSnapshot: () => ReactWarDialogsSnapshot;
    readonly subscribe: (listener: ReactWarDialogsListener) => () => void;

    readonly openMpwWarMenu: (war: MultiPlayerWar_Model_MpwWar.MpwWar, notifyClosed?: () => void) => void;
    readonly openSpwWarMenu: (war: SinglePlayerWars_War.War, notifyClosed?: () => void) => void;
    readonly openRwWarMenu: (war: ReplayWar_Model_RwWar.RwWar, notifyClosed?: () => void) => void;
    readonly openHrwWarMenu: (war: HalfwayReplayWar_Model_HrwWar.HrwWar, notifyClosed?: () => void) => void;
    readonly closeWarMenu: (silently?: boolean, expectedKind?: WarMenuDialogEntry["kind"]) => void;

    readonly openMpwWarAdvancedMenu: (war: MultiPlayerWar_Model_MpwWar.MpwWar, notifyClosed?: () => void) => void;
    readonly openSpwWarAdvancedMenu: (war: SinglePlayerWars_War.War, notifyClosed?: () => void) => void;
    readonly closeWarAdvancedMenu: (silently?: boolean, expectedKind?: WarAdvancedMenuDialogEntry["kind"]) => void;

    readonly openReplayProgress: (openData: RwReplayProgressOpenData, notifyClosed?: () => void) => void;
    readonly closeReplayProgress: (silently?: boolean) => void;

    readonly openPauseTime: (openData: RwPauseTimeOpenData, notifyClosed?: () => void) => void;
    readonly closePauseTime: (silently?: boolean) => void;

    readonly openWarInfo: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwWarInfoPanel">, notifyClosed?: () => void) => void;
    readonly closeWarInfo: (silently?: boolean) => void;

    readonly openWarExtraInfo: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwWarExtraInfoPanel">, notifyClosed?: () => void) => void;
    readonly closeWarExtraInfo: (silently?: boolean) => void;

    readonly openTileDetail: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwTileDetailPanel">, notifyClosed?: () => void) => void;
    readonly closeTileDetail: (silently?: boolean) => void;

    readonly openTileBuffList: (openData: BwTileBuffListOpenData, notifyClosed?: () => void) => void;
    readonly closeTileBuffList: (silently?: boolean) => void;

    readonly openUnitDetail: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitDetailPanel">, notifyClosed?: () => void) => void;
    readonly closeUnitDetail: (silently?: boolean) => void;

    readonly openUnitBuffList: (openData: BwUnitBuffListOpenData, notifyClosed?: () => void) => void;
    readonly closeUnitBuffList: (silently?: boolean) => void;

    readonly openUnitList: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitListPanel">, notifyClosed?: () => void) => void;
    readonly closeUnitList: (silently?: boolean) => void;

    readonly openTileStatistics: (openData: BwTileStatisticsOpenData, notifyClosed?: () => void) => void;
    readonly closeTileStatistics: (silently?: boolean) => void;

    readonly openUnitStatistics: (openData: BwUnitStatisticsOpenData, notifyClosed?: () => void) => void;
    readonly closeUnitStatistics: (silently?: boolean) => void;

    readonly openTaskObjective: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwTaskObjectivePanel">, notifyClosed?: () => void) => void;
    readonly closeTaskObjective: (silently?: boolean) => void;

    readonly openCustomCounterList: (openData: BwCustomCounterListOpenData, notifyClosed?: () => void) => void;
    readonly closeCustomCounterList: (silently?: boolean) => void;

    readonly openMapSimpleDialogueList: (openData: BwMapSimpleDialogueListOpenData, notifyClosed?: () => void) => void;
    readonly closeMapSimpleDialogueList: (silently?: boolean) => void;

    readonly openDamageCalculator: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"CommonDamageCalculatorPanel">, notifyClosed?: () => void) => void;
    readonly closeDamageCalculator: (silently?: boolean) => void;

    readonly openBoardTransform: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwBoardTransformPanel">, notifyClosed?: () => void) => void;
    readonly closeBoardTransform: (silently?: boolean) => void;

    readonly openMarkGrid: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwMarkGridPanel">, notifyClosed?: () => void) => void;
    readonly closeMarkGrid: (silently?: boolean) => void;

    readonly openTalentDraw: (openData: BwTalentDrawOpenData, notifyClosed?: () => void) => void;
    readonly closeTalentDraw: (silently?: boolean) => void;

    readonly closeAllSilently: () => void;
    readonly resetForTest: () => void;
}

const _INITIAL_SNAPSHOT: ReactWarDialogsSnapshot = Object.freeze({
    warMenu: null,
    warAdvancedMenu: null,
    replayProgress: null,
    pauseTime: null,
    warInfo: null,
    warExtraInfo: null,
    tileDetail: null,
    tileBuffList: null,
    unitDetail: null,
    unitBuffList: null,
    unitList: null,
    tileStatistics: null,
    unitStatistics: null,
    taskObjective: null,
    customCounterList: null,
    mapSimpleDialogueList: null,
    damageCalculator: null,
    boardTransform: null,
    markGrid: null,
    talentDraw: null,
    revision: 0,
});

function _freezePatch(
    prev: ReactWarDialogsSnapshot,
    patch: Partial<Omit<ReactWarDialogsSnapshot, "revision">>,
): ReactWarDialogsSnapshot {
    const keys = Object.keys(patch) as WarDialogSlotKey[];
    let changed = false;
    for (const key of keys) {
        if (!Object.is(patch[key], prev[key])) {
            changed = true;
            break;
        }
    }
    if (!changed) {
        return prev;
    }
    return Object.freeze({
        ...prev,
        ...patch,
        revision: prev.revision + 1,
    });
}

function _invokeSafely(callback?: () => void): void {
    if (callback == null) {
        return;
    }
    try {
        callback();
    } catch {
        // Keep dialog settlement consistent even if a listener throws.
    }
}

export function createWarDialogsController(): ReactWarDialogsController {
    const store = AuxiliaryTypes_ExternalStore.createExternalStore<ReactWarDialogsSnapshot>(_INITIAL_SNAPSHOT);
    const notifyCallbacks = new Map<WarDialogSlotKey, () => void>();
    let nextEntryRevision = 0;

    const update = (patch: Partial<Omit<ReactWarDialogsSnapshot, "revision">>): void => {
        store.update(prev => _freezePatch(prev, patch));
    };

    const consumeNotify = (slot: WarDialogSlotKey): void => {
        const callback = notifyCallbacks.get(slot);
        if (callback != null) {
            notifyCallbacks.delete(slot);
            _invokeSafely(callback);
        }
    };

    const replaceNotify = (slot: WarDialogSlotKey, notifyClosed?: () => void): void => {
        consumeNotify(slot);
        if (notifyClosed != null) {
            notifyCallbacks.set(slot, notifyClosed);
        }
    };

    const clearNotify = (slot: WarDialogSlotKey): void => {
        notifyCallbacks.delete(slot);
    };

    const openEntry = <K extends WarDialogSlotKey>(
        slot: K,
        entry: ReactWarDialogsSnapshot[K],
        notifyClosed?: () => void,
    ): void => {
        replaceNotify(slot, notifyClosed);
        update({ [slot]: entry } as Partial<Omit<ReactWarDialogsSnapshot, "revision">>);
    };

    const closeSlot = (slot: WarDialogSlotKey, silently = false): void => {
        update({ [slot]: null } as Partial<Omit<ReactWarDialogsSnapshot, "revision">>);
        if (silently) {
            clearNotify(slot);
            return;
        }
        consumeNotify(slot);
    };

    const createGenericEntry = <T>(openData: T): WarDialogEntry<T> => Object.freeze({
        revision: ++nextEntryRevision,
        openData: Object.freeze({ ...openData }),
    });

    const controller: ReactWarDialogsController = {
        getSnapshot: () => store.getSnapshot(),
        subscribe: listener => store.subscribe(listener),

        openMpwWarMenu: (war, notifyClosed) => {
            openEntry("warMenu", Object.freeze({ revision: ++nextEntryRevision, kind: "MpwWarMenuPanel", war }), notifyClosed);
        },
        openSpwWarMenu: (war, notifyClosed) => {
            openEntry("warMenu", Object.freeze({ revision: ++nextEntryRevision, kind: "SpwWarMenuPanel", war }), notifyClosed);
        },
        openRwWarMenu: (war, notifyClosed) => {
            openEntry("warMenu", Object.freeze({ revision: ++nextEntryRevision, kind: "RwWarMenuPanel", war }), notifyClosed);
        },
        openHrwWarMenu: (war, notifyClosed) => {
            openEntry("warMenu", Object.freeze({ revision: ++nextEntryRevision, kind: "HrwWarMenuPanel", war }), notifyClosed);
        },
        closeWarMenu: (silently = false, expectedKind) => {
            if ((expectedKind != null) && (store.getSnapshot().warMenu?.kind !== expectedKind)) {
                return;
            }
            closeSlot("warMenu", silently);
        },

        openMpwWarAdvancedMenu: (war, notifyClosed) => {
            openEntry("warAdvancedMenu", Object.freeze({ revision: ++nextEntryRevision, kind: "MpwWarAdvancedMenuPanel", war }), notifyClosed);
        },
        openSpwWarAdvancedMenu: (war, notifyClosed) => {
            openEntry("warAdvancedMenu", Object.freeze({ revision: ++nextEntryRevision, kind: "SpwWarAdvancedMenuPanel", war }), notifyClosed);
        },
        closeWarAdvancedMenu: (silently = false, expectedKind) => {
            if ((expectedKind != null) && (store.getSnapshot().warAdvancedMenu?.kind !== expectedKind)) {
                return;
            }
            closeSlot("warAdvancedMenu", silently);
        },

        openReplayProgress: (openData, notifyClosed) => {
            openEntry("replayProgress", createGenericEntry(openData), notifyClosed);
        },
        closeReplayProgress: silently => closeSlot("replayProgress", silently),

        openPauseTime: (openData, notifyClosed) => {
            openEntry("pauseTime", createGenericEntry(openData), notifyClosed);
        },
        closePauseTime: silently => closeSlot("pauseTime", silently),

        openWarInfo: (openData, notifyClosed) => {
            openEntry("warInfo", createGenericEntry(openData), notifyClosed);
        },
        closeWarInfo: silently => closeSlot("warInfo", silently),

        openWarExtraInfo: (openData, notifyClosed) => {
            openEntry("warExtraInfo", createGenericEntry(openData), notifyClosed);
        },
        closeWarExtraInfo: silently => closeSlot("warExtraInfo", silently),

        openTileDetail: (openData, notifyClosed) => {
            openEntry("tileDetail", createGenericEntry(openData), notifyClosed);
        },
        closeTileDetail: silently => closeSlot("tileDetail", silently),

        openTileBuffList: (openData, notifyClosed) => {
            openEntry("tileBuffList", createGenericEntry(openData), notifyClosed);
        },
        closeTileBuffList: silently => closeSlot("tileBuffList", silently),

        openUnitDetail: (openData, notifyClosed) => {
            openEntry("unitDetail", createGenericEntry(openData), notifyClosed);
        },
        closeUnitDetail: silently => closeSlot("unitDetail", silently),

        openUnitBuffList: (openData, notifyClosed) => {
            openEntry("unitBuffList", createGenericEntry(openData), notifyClosed);
        },
        closeUnitBuffList: silently => closeSlot("unitBuffList", silently),

        openUnitList: (openData, notifyClosed) => {
            openEntry("unitList", createGenericEntry(openData), notifyClosed);
        },
        closeUnitList: silently => closeSlot("unitList", silently),

        openTileStatistics: (openData, notifyClosed) => {
            openEntry("tileStatistics", createGenericEntry(openData), notifyClosed);
        },
        closeTileStatistics: silently => closeSlot("tileStatistics", silently),

        openUnitStatistics: (openData, notifyClosed) => {
            openEntry("unitStatistics", createGenericEntry(openData), notifyClosed);
        },
        closeUnitStatistics: silently => closeSlot("unitStatistics", silently),

        openTaskObjective: (openData, notifyClosed) => {
            openEntry("taskObjective", createGenericEntry(openData), notifyClosed);
        },
        closeTaskObjective: silently => closeSlot("taskObjective", silently),

        openCustomCounterList: (openData, notifyClosed) => {
            openEntry("customCounterList", createGenericEntry(openData), notifyClosed);
        },
        closeCustomCounterList: silently => closeSlot("customCounterList", silently),

        openMapSimpleDialogueList: (openData, notifyClosed) => {
            openEntry("mapSimpleDialogueList", createGenericEntry(openData), notifyClosed);
        },
        closeMapSimpleDialogueList: silently => closeSlot("mapSimpleDialogueList", silently),

        openDamageCalculator: (openData, notifyClosed) => {
            openEntry("damageCalculator", createGenericEntry(openData), notifyClosed);
        },
        closeDamageCalculator: silently => closeSlot("damageCalculator", silently),

        openBoardTransform: (openData, notifyClosed) => {
            openEntry("boardTransform", createGenericEntry(openData), notifyClosed);
        },
        closeBoardTransform: silently => closeSlot("boardTransform", silently),

        openMarkGrid: (openData, notifyClosed) => {
            openEntry("markGrid", createGenericEntry(openData), notifyClosed);
        },
        closeMarkGrid: silently => closeSlot("markGrid", silently),

        openTalentDraw: (openData, notifyClosed) => {
            openEntry("talentDraw", createGenericEntry(openData), notifyClosed);
        },
        closeTalentDraw: silently => closeSlot("talentDraw", silently),

        closeAllSilently: () => {
            notifyCallbacks.clear();
            store.update(prev => _freezePatch(prev, {
                warMenu: null,
                warAdvancedMenu: null,
                replayProgress: null,
                pauseTime: null,
                warInfo: null,
                warExtraInfo: null,
                tileDetail: null,
                tileBuffList: null,
                unitDetail: null,
                unitBuffList: null,
                unitList: null,
                tileStatistics: null,
                unitStatistics: null,
                taskObjective: null,
                customCounterList: null,
                mapSimpleDialogueList: null,
                damageCalculator: null,
                boardTransform: null,
                markGrid: null,
                talentDraw: null,
            }));
        },

        resetForTest: () => {
            notifyCallbacks.clear();
            nextEntryRevision = 0;
            store.reset(true);
        },
    };

    return controller;
}

export const reactWarDialogsBridge: ReactWarDialogsController = createWarDialogsController();

export function resetReactWarDialogsBridgeForTest(): void {
    reactWarDialogsBridge.resetForTest();
}
