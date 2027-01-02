import {
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_CoStatisticsFilter,
    AuxiliaryTypes_ExternalStore,
    type GameConfigs_GameConfig,
    UiBridges_AppUiBridge,
    UiBridges_PanelOverrideRegistry,
} from "../../../internal.ts";

export const PROFILE_SLICE_ID = "profile";

export const PROFILE_SYSTEM_TOOL_PANEL_IDS = [
    "CommonChangeVersionPanel",
    "ChangeLogPanel",
    "CommonTutorialPanel",
    "CommonServerStatusPanel",
] as const;

export const PROFILE_PART2_PANEL_IDS = [
    "UserPanel",
    "UserMpwStatisticsPanel",
    "UserWarHistoryPanel",
    "UserSetRelationPanel",
    "UserOnlineUsersPanel",
    "CommonSearchSingleUserPanel",
    "CommonCoInfoPanel",
    "CommonShowCoIdPanel",
    "CommonChooseSingleCoCategoryIdPanel",
    "CommonGameChartPanel",
    "CommonDamageChartPanel",
    "CommonTileChartPanel",
    "CommonCoStatisticsPanel",
] as const;

export interface UserWarHistoryRequest {
    readonly userId: number;
    readonly historyType: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType;
}

export interface SearchSingleUserOpenData {
    readonly getTitleText: (() => string) | null;
    readonly callbackOnConfirm: (userId: number) => void;
}

export interface ShowCoIdOpenData {
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly currentCoIdArray: number[];
    readonly availableCoIdArray: number[];
    readonly isBan: boolean;
    readonly showCoId?: boolean;
    readonly getTitleText: (() => string) | null;
}

export interface ChooseCoCategoryOpenData {
    readonly currentCoCategoryId: number | null;
    readonly availableCoCategoryIdArray: number[];
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly isBan: boolean;
    readonly callbackOnConfirm: (coCategoryId: number) => void;
}

export interface CoStatisticsOpenData {
    readonly filter: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter>;
    readonly usePreviousFilter: boolean;
}

export interface ProfileSliceSnapshot {
    readonly changeVersionOpen: boolean;
    readonly changeLogOpen: boolean;
    readonly tutorialOpen: boolean;
    readonly serverStatusOpen: boolean;

    readonly userProfileUserId: number | null;
    readonly userMpwStatsUserId: number | null;
    readonly userWarHistoryRequest: UserWarHistoryRequest | null;
    readonly userSetRelationUserId: number | null;
    readonly onlineUsersOpen: boolean;
    readonly searchSingleUserRequest: SearchSingleUserOpenData | null;

    readonly coInfoRequest: UiBridges_AppUiBridge.ShowCoInfoOptions | null;
    readonly showCoIdRequest: ShowCoIdOpenData | null;
    readonly chooseCoCategoryRequest: ChooseCoCategoryOpenData | null;

    readonly gameChartMenuOpen: boolean;
    readonly damageChartGameConfig: GameConfigs_GameConfig.GameConfig | null;
    readonly tileChartGameConfig: GameConfigs_GameConfig.GameConfig | null;
    readonly coStatisticsRequest: CoStatisticsOpenData | null;

    readonly revision: number;
}

export type ProfileSliceListener = AuxiliaryTypes_ExternalStore.StoreListener<ProfileSliceSnapshot>;

const _INITIAL_SNAPSHOT: ProfileSliceSnapshot = Object.freeze({
    changeVersionOpen: false,
    changeLogOpen: false,
    tutorialOpen: false,
    serverStatusOpen: false,

    userProfileUserId: null,
    userMpwStatsUserId: null,
    userWarHistoryRequest: null,
    userSetRelationUserId: null,
    onlineUsersOpen: false,
    searchSingleUserRequest: null,

    coInfoRequest: null,
    showCoIdRequest: null,
    chooseCoCategoryRequest: null,

    gameChartMenuOpen: false,
    damageChartGameConfig: null,
    tileChartGameConfig: null,
    coStatisticsRequest: null,

    revision: 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<ProfileSliceSnapshot>(_INITIAL_SNAPSHOT);

type NotifyKey =
    | "changeVersion"
    | "changeLog"
    | "tutorial"
    | "serverStatus"
    | "userProfile"
    | "userMpwStats"
    | "userWarHistory"
    | "userSetRelation"
    | "onlineUsers"
    | "searchSingleUser"
    | "coInfo"
    | "showCoId"
    | "chooseCoCategory"
    | "gameChartMenu"
    | "damageChart"
    | "tileChart"
    | "coStatistics";

const _notifyCallbacks = new Map<NotifyKey, () => void>();

function _consumeNotify(key: NotifyKey): void {
    const cb = _notifyCallbacks.get(key);
    if (cb != null) {
        _notifyCallbacks.delete(key);
        cb();
    }
}

function _setNotify(key: NotifyKey, cb?: () => void): void {
    _consumeNotify(key);
    if (cb != null) {
        _notifyCallbacks.set(key, cb);
    }
}

function _clearNotify(key: NotifyKey): void {
    _notifyCallbacks.delete(key);
}

function _patch(patch: Partial<Omit<ProfileSliceSnapshot, "revision">>): void {
    _store.update(prev => {
        const next: ProfileSliceSnapshot = Object.freeze({
            changeVersionOpen: patch.changeVersionOpen ?? prev.changeVersionOpen,
            changeLogOpen: patch.changeLogOpen ?? prev.changeLogOpen,
            tutorialOpen: patch.tutorialOpen ?? prev.tutorialOpen,
            serverStatusOpen: patch.serverStatusOpen ?? prev.serverStatusOpen,

            userProfileUserId: patch.userProfileUserId !== undefined ? patch.userProfileUserId : prev.userProfileUserId,
            userMpwStatsUserId: patch.userMpwStatsUserId !== undefined ? patch.userMpwStatsUserId : prev.userMpwStatsUserId,
            userWarHistoryRequest: patch.userWarHistoryRequest !== undefined ? patch.userWarHistoryRequest : prev.userWarHistoryRequest,
            userSetRelationUserId: patch.userSetRelationUserId !== undefined ? patch.userSetRelationUserId : prev.userSetRelationUserId,
            onlineUsersOpen: patch.onlineUsersOpen ?? prev.onlineUsersOpen,
            searchSingleUserRequest: patch.searchSingleUserRequest !== undefined ? patch.searchSingleUserRequest : prev.searchSingleUserRequest,

            coInfoRequest: patch.coInfoRequest !== undefined ? patch.coInfoRequest : prev.coInfoRequest,
            showCoIdRequest: patch.showCoIdRequest !== undefined ? patch.showCoIdRequest : prev.showCoIdRequest,
            chooseCoCategoryRequest: patch.chooseCoCategoryRequest !== undefined ? patch.chooseCoCategoryRequest : prev.chooseCoCategoryRequest,

            gameChartMenuOpen: patch.gameChartMenuOpen ?? prev.gameChartMenuOpen,
            damageChartGameConfig: patch.damageChartGameConfig !== undefined ? patch.damageChartGameConfig : prev.damageChartGameConfig,
            tileChartGameConfig: patch.tileChartGameConfig !== undefined ? patch.tileChartGameConfig : prev.tileChartGameConfig,
            coStatisticsRequest: patch.coStatisticsRequest !== undefined ? patch.coStatisticsRequest : prev.coStatisticsRequest,

            revision: prev.revision + 1,
        });

        if (
            (prev.changeVersionOpen === next.changeVersionOpen)
            && (prev.changeLogOpen === next.changeLogOpen)
            && (prev.tutorialOpen === next.tutorialOpen)
            && (prev.serverStatusOpen === next.serverStatusOpen)
            && (prev.userProfileUserId === next.userProfileUserId)
            && (prev.userMpwStatsUserId === next.userMpwStatsUserId)
            && (prev.userWarHistoryRequest === next.userWarHistoryRequest)
            && (prev.userSetRelationUserId === next.userSetRelationUserId)
            && (prev.onlineUsersOpen === next.onlineUsersOpen)
            && (prev.searchSingleUserRequest === next.searchSingleUserRequest)
            && (prev.coInfoRequest === next.coInfoRequest)
            && (prev.showCoIdRequest === next.showCoIdRequest)
            && (prev.chooseCoCategoryRequest === next.chooseCoCategoryRequest)
            && (prev.gameChartMenuOpen === next.gameChartMenuOpen)
            && (prev.damageChartGameConfig === next.damageChartGameConfig)
            && (prev.tileChartGameConfig === next.tileChartGameConfig)
            && (prev.coStatisticsRequest === next.coStatisticsRequest)
        ) {
            return prev;
        }

        return next;
    });
}

export function getProfileSliceSnapshot(): ProfileSliceSnapshot {
    return _store.getSnapshot();
}

export function subscribeProfileSlice(listener: ProfileSliceListener): () => void {
    return _store.subscribe(listener);
}

// Part 1: System Tools
export function openChangeVersionModal(notifyClosed?: () => void): void {
    _setNotify("changeVersion", notifyClosed);
    _patch({ changeVersionOpen: true });
}
export function closeChangeVersionModal(silently = false): void {
    _patch({ changeVersionOpen: false });
    if (silently) {
        _clearNotify("changeVersion");
        return;
    }
    _consumeNotify("changeVersion");
}

export function openChangeLogModal(notifyClosed?: () => void): void {
    _setNotify("changeLog", notifyClosed);
    _patch({ changeLogOpen: true });
}
export function closeChangeLogModal(silently = false): void {
    _patch({ changeLogOpen: false });
    if (silently) {
        _clearNotify("changeLog");
        return;
    }
    _consumeNotify("changeLog");
}

export function openTutorialModal(notifyClosed?: () => void): void {
    _setNotify("tutorial", notifyClosed);
    _patch({ tutorialOpen: true });
}
export function closeTutorialModal(silently = false): void {
    _patch({ tutorialOpen: false });
    if (silently) {
        _clearNotify("tutorial");
        return;
    }
    _consumeNotify("tutorial");
}

export function openServerStatusModal(notifyClosed?: () => void): void {
    _setNotify("serverStatus", notifyClosed);
    _patch({ serverStatusOpen: true });
}
export function closeServerStatusModal(silently = false): void {
    _patch({ serverStatusOpen: false });
    if (silently) {
        _clearNotify("serverStatus");
        return;
    }
    _consumeNotify("serverStatus");
}

// Part 2: User Profile & Social
export function openUserProfileModal(userId: number, notifyClosed?: () => void): void {
    _setNotify("userProfile", notifyClosed);
    _patch({ userProfileUserId: userId });
}
export function closeUserProfileModal(silently = false): void {
    _patch({ userProfileUserId: null });
    if (silently) {
        _clearNotify("userProfile");
        return;
    }
    _consumeNotify("userProfile");
}

export function openUserMpwStatsModal(userId: number, notifyClosed?: () => void): void {
    _setNotify("userMpwStats", notifyClosed);
    _patch({ userMpwStatsUserId: userId });
}
export function closeUserMpwStatsModal(silently = false): void {
    _patch({ userMpwStatsUserId: null });
    if (silently) {
        _clearNotify("userMpwStats");
        return;
    }
    _consumeNotify("userMpwStats");
}

export function openUserWarHistoryModal(request: UserWarHistoryRequest, notifyClosed?: () => void): void {
    _setNotify("userWarHistory", notifyClosed);
    _patch({ userWarHistoryRequest: Object.freeze({ ...request }) });
}
export function closeUserWarHistoryModal(silently = false): void {
    _patch({ userWarHistoryRequest: null });
    if (silently) {
        _clearNotify("userWarHistory");
        return;
    }
    _consumeNotify("userWarHistory");
}

export function openUserSetRelationModal(userId: number, notifyClosed?: () => void): void {
    _setNotify("userSetRelation", notifyClosed);
    _patch({ userSetRelationUserId: userId });
}
export function closeUserSetRelationModal(silently = false): void {
    _patch({ userSetRelationUserId: null });
    if (silently) {
        _clearNotify("userSetRelation");
        return;
    }
    _consumeNotify("userSetRelation");
}

export function openOnlineUsersModal(notifyClosed?: () => void): void {
    _setNotify("onlineUsers", notifyClosed);
    _patch({ onlineUsersOpen: true });
}
export function closeOnlineUsersModal(silently = false): void {
    _patch({ onlineUsersOpen: false });
    if (silently) {
        _clearNotify("onlineUsers");
        return;
    }
    _consumeNotify("onlineUsers");
}

export function openSearchSingleUserModal(request: SearchSingleUserOpenData, notifyClosed?: () => void): void {
    _setNotify("searchSingleUser", notifyClosed);
    _patch({ searchSingleUserRequest: request });
}
export function closeSearchSingleUserModal(silently = false): void {
    _patch({ searchSingleUserRequest: null });
    if (silently) {
        _clearNotify("searchSingleUser");
        return;
    }
    _consumeNotify("searchSingleUser");
}

// Part 2: CO Info & Browsers
export function openCoInfoModal(options: UiBridges_AppUiBridge.ShowCoInfoOptions, notifyClosed?: () => void): void {
    _setNotify("coInfo", notifyClosed);
    _patch({ coInfoRequest: options });
}
export function closeCoInfoModal(silently = false): void {
    _patch({ coInfoRequest: null });
    if (silently) {
        _clearNotify("coInfo");
        return;
    }
    _consumeNotify("coInfo");
}

export function openShowCoIdModal(data: ShowCoIdOpenData, notifyClosed?: () => void): void {
    _setNotify("showCoId", notifyClosed);
    _patch({ showCoIdRequest: data });
}
export function closeShowCoIdModal(silently = false): void {
    _patch({ showCoIdRequest: null });
    if (silently) {
        _clearNotify("showCoId");
        return;
    }
    _consumeNotify("showCoId");
}

export function openChooseCoCategoryModal(data: ChooseCoCategoryOpenData, notifyClosed?: () => void): void {
    _setNotify("chooseCoCategory", notifyClosed);
    _patch({ chooseCoCategoryRequest: data });
}
export function closeChooseCoCategoryModal(silently = false): void {
    _patch({ chooseCoCategoryRequest: null });
    if (silently) {
        _clearNotify("chooseCoCategory");
        return;
    }
    _consumeNotify("chooseCoCategory");
}

// Part 2: Game Encyclopedia & Data Charts
export function openGameChartMenuModal(notifyClosed?: () => void): void {
    _setNotify("gameChartMenu", notifyClosed);
    _patch({ gameChartMenuOpen: true });
}
export function closeGameChartMenuModal(silently = false): void {
    _patch({ gameChartMenuOpen: false });
    if (silently) {
        _clearNotify("gameChartMenu");
        return;
    }
    _consumeNotify("gameChartMenu");
}

export function openDamageChartModal(gameConfig: GameConfigs_GameConfig.GameConfig, notifyClosed?: () => void): void {
    _setNotify("damageChart", notifyClosed);
    _patch({ damageChartGameConfig: gameConfig });
}
export function closeDamageChartModal(silently = false): void {
    _patch({ damageChartGameConfig: null });
    if (silently) {
        _clearNotify("damageChart");
        return;
    }
    _consumeNotify("damageChart");
}

export function openTileChartModal(gameConfig: GameConfigs_GameConfig.GameConfig, notifyClosed?: () => void): void {
    _setNotify("tileChart", notifyClosed);
    _patch({ tileChartGameConfig: gameConfig });
}
export function closeTileChartModal(silently = false): void {
    _patch({ tileChartGameConfig: null });
    if (silently) {
        _clearNotify("tileChart");
        return;
    }
    _consumeNotify("tileChart");
}

export function openCoStatisticsModal(data: CoStatisticsOpenData, notifyClosed?: () => void): void {
    _setNotify("coStatistics", notifyClosed);
    _patch({ coStatisticsRequest: data });
}
export function closeCoStatisticsModal(silently = false): void {
    _patch({ coStatisticsRequest: null });
    if (silently) {
        _clearNotify("coStatistics");
        return;
    }
    _consumeNotify("coStatistics");
}

export function closeAllProfileModalsSilently(): void {
    _notifyCallbacks.clear();
    _store.update(prev => Object.freeze({
        ..._INITIAL_SNAPSHOT,
        revision: prev.revision + 1,
    }));
}

export function resetProfileSliceStoreForTest(): void {
    _notifyCallbacks.clear();
    _store.reset(true);
}

export function installProfileSlice(): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: PROFILE_SLICE_ID,
    };

    // Part 1: System tools
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonChangeVersionPanel",
            {
                open: (_openData, context) => {
                    openChangeVersionModal(() => context.notifyClosed());
                },
                close: () => {
                    closeChangeVersionModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "ChangeLogPanel",
            {
                open: (_openData, context) => {
                    openChangeLogModal(() => context.notifyClosed());
                },
                close: () => {
                    closeChangeLogModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonTutorialPanel",
            {
                open: (_openData, context) => {
                    openTutorialModal(() => context.notifyClosed());
                },
                close: () => {
                    closeTutorialModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonServerStatusPanel",
            {
                open: (_openData, context) => {
                    openServerStatusModal(() => context.notifyClosed());
                },
                close: () => {
                    closeServerStatusModal(true);
                },
            },
            registerOptions,
        ),
    );

    // Part 2: User profile & social
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserPanel",
            {
                open: (openData, context) => {
                    if (openData?.userId == null) {
                        context.notifyClosed();
                        return;
                    }
                    openUserProfileModal(openData.userId, () => context.notifyClosed());
                },
                close: () => {
                    closeUserProfileModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserMpwStatisticsPanel",
            {
                open: (openData, context) => {
                    if (openData?.userId == null) {
                        context.notifyClosed();
                        return;
                    }
                    openUserMpwStatsModal(openData.userId, () => context.notifyClosed());
                },
                close: () => {
                    closeUserMpwStatsModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserWarHistoryPanel",
            {
                open: (openData, context) => {
                    if (openData?.userId == null) {
                        context.notifyClosed();
                        return;
                    }
                    openUserWarHistoryModal(openData, () => context.notifyClosed());
                },
                close: () => {
                    closeUserWarHistoryModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<{ readonly userId: number }, "UserSetRelationPanel">(
            "UserSetRelationPanel",
            {
                open: (openData, context) => {
                    if (openData?.userId == null) {
                        context.notifyClosed();
                        return;
                    }
                    openUserSetRelationModal(openData.userId, () => context.notifyClosed());
                },
                close: () => {
                    closeUserSetRelationModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserOnlineUsersPanel",
            {
                open: (_openData, context) => {
                    openOnlineUsersModal(() => context.notifyClosed());
                },
                close: () => {
                    closeOnlineUsersModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<SearchSingleUserOpenData, "CommonSearchSingleUserPanel">(
            "CommonSearchSingleUserPanel",
            {
                open: (openData, context) => {
                    if (openData == null) {
                        context.notifyClosed();
                        return;
                    }
                    openSearchSingleUserModal(openData, () => context.notifyClosed());
                },
                close: () => {
                    closeSearchSingleUserModal(true);
                },
            },
            registerOptions,
        ),
    );

    // Part 2: CO info & browsers
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonCoInfoPanel",
            {
                open: (openData, context) => {
                    if (openData == null) {
                        context.notifyClosed();
                        return;
                    }
                    openCoInfoModal(openData, () => context.notifyClosed());
                },
                close: () => {
                    closeCoInfoModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<ShowCoIdOpenData, "CommonShowCoIdPanel">(
            "CommonShowCoIdPanel",
            {
                open: (openData, context) => {
                    if (openData == null) {
                        context.notifyClosed();
                        return;
                    }
                    openShowCoIdModal(openData, () => context.notifyClosed());
                },
                close: () => {
                    closeShowCoIdModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<ChooseCoCategoryOpenData, "CommonChooseSingleCoCategoryIdPanel">(
            "CommonChooseSingleCoCategoryIdPanel",
            {
                open: (openData, context) => {
                    if (openData == null) {
                        context.notifyClosed();
                        return;
                    }
                    openChooseCoCategoryModal(openData, () => context.notifyClosed());
                },
                close: () => {
                    closeChooseCoCategoryModal(true);
                },
            },
            registerOptions,
        ),
    );

    // Part 2: Game encyclopedia & charts
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonGameChartPanel",
            {
                open: (_openData, context) => {
                    openGameChartMenuModal(() => context.notifyClosed());
                },
                close: () => {
                    closeGameChartMenuModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonDamageChartPanel",
            {
                open: (openData, context) => {
                    if (openData?.gameConfig == null) {
                        context.notifyClosed();
                        return;
                    }
                    openDamageChartModal(openData.gameConfig, () => context.notifyClosed());
                },
                close: () => {
                    closeDamageChartModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonTileChartPanel",
            {
                open: (openData, context) => {
                    if (openData?.gameConfig == null) {
                        context.notifyClosed();
                        return;
                    }
                    openTileChartModal(openData.gameConfig, () => context.notifyClosed());
                },
                close: () => {
                    closeTileChartModal(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonCoStatisticsPanel",
            {
                open: (openData, context) => {
                    openCoStatisticsModal(
                        {
                            filter: openData?.filter,
                            usePreviousFilter: openData?.usePreviousFilter ?? false,
                        },
                        () => context.notifyClosed(),
                    );
                },
                close: () => {
                    closeCoStatisticsModal(true);
                },
            },
            registerOptions,
        ),
    );

    let revokeBridgePatch: (() => void) | null = null;
    let isUninstalled = false;

    const syncBridgePatch = (): void => {
        if (isUninstalled) {
            return;
        }
        const disabled = UiBridges_PanelOverrideRegistry.isSliceDisabled(PROFILE_SLICE_ID);
        if (!disabled) {
            if (revokeBridgePatch == null) {
                revokeBridgePatch = UiBridges_AppUiBridge.patchHandler({
                    showUserInfo: userId => {
                        openUserProfileModal(userId);
                    },
                    showCoInfo: options => {
                        openCoInfoModal(options);
                    },
                });
            }
            return;
        }
        if (revokeBridgePatch != null) {
            const revoke = revokeBridgePatch;
            revokeBridgePatch = null;
            revoke();
        }
        closeAllProfileModalsSilently();
    };

    syncBridgePatch();
    const unsubscribeRegistry = UiBridges_PanelOverrideRegistry.subscribe(() => {
        syncBridgePatch();
    });

    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        unsubscribeRegistry();
        if (revokeBridgePatch != null) {
            const revoke = revokeBridgePatch;
            revokeBridgePatch = null;
            revoke();
        }
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
