import {
    AppSessions_AuthUserStore,
    AppSessions_UserSettingsController,
    AuxiliaryTypes_ExternalStore,
    type GameConfigs_GameConfig,
    UiBridges_PanelOverrideRegistry,
    Users_Proxy,
} from "../../../internal.ts";

export const SETTINGS_SLICE_ID = "settings";

export const SETTINGS_OVERRIDE_PANEL_IDS = [
    "UserSettingsPanel",
    "SoundsSettingsPanel",
    "UserSetPasswordPanel",
    "UserGraphicSettingsPanel",
    "UserSetOpacityPanel",
    "UserMiscSettingsPanel",
    "UserProfileSettingsPanel",
    "UserSetAvatarPanel",
    "UserMedalPanel",
    "UserSetEmailPanel",
    "UserSetDiscordInfoPanel",
    "UserSceneBgmSettingsPanel",
    "UserSetCoBgmSettingsPanel",
    "SoundsChooseSingleBgmPanel",
    "UserGameManagementPanel",
] as const;

export type SettingsTabId = "misc" | "graphics" | "sound" | "profile" | "tools";

export type SettingsHighlightSection =
    | "gameManagement";

export interface BgmSettingsModalOpenData {
    readonly gameConfig?: GameConfigs_GameConfig.GameConfig | null;
}

export interface ChooseBgmRequest {
    readonly currentBgmCode: number | null | undefined;
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly callbackOnConfirm: (bgmCode: number) => void;
    readonly callbackOnCancel?: () => void;
}

export interface SettingsSliceSnapshot {
    readonly settingsOpen: boolean;
    readonly activeTab: SettingsTabId;
    readonly highlightSection: SettingsHighlightSection | null;
    readonly opacityModalOpen: boolean;
    readonly compactSoundOpen: boolean;
    readonly avatarModalOpen: boolean;
    readonly medalModalOpen: boolean;
    readonly nicknameModalOpen: boolean;
    readonly passwordModalOpen: boolean;
    readonly emailModalOpen: boolean;
    readonly discordModalOpen: boolean;
    readonly sceneBgmModalOpen: boolean;
    readonly sceneBgmGameConfig: GameConfigs_GameConfig.GameConfig | null;
    readonly coBgmModalOpen: boolean;
    readonly coBgmGameConfig: GameConfigs_GameConfig.GameConfig | null;
    readonly chooseBgmRequest: ChooseBgmRequest | null;
    readonly revision: number;
}

export type SettingsSliceListener = AuxiliaryTypes_ExternalStore.StoreListener<SettingsSliceSnapshot>;

const _INITIAL_SNAPSHOT: SettingsSliceSnapshot = Object.freeze({
    settingsOpen: false,
    activeTab: "misc",
    highlightSection: null,
    opacityModalOpen: false,
    compactSoundOpen: false,
    avatarModalOpen: false,
    medalModalOpen: false,
    nicknameModalOpen: false,
    passwordModalOpen: false,
    emailModalOpen: false,
    discordModalOpen: false,
    sceneBgmModalOpen: false,
    sceneBgmGameConfig: null,
    coBgmModalOpen: false,
    coBgmGameConfig: null,
    chooseBgmRequest: null,
    revision: 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<SettingsSliceSnapshot>(_INITIAL_SNAPSHOT);

type NotifyKey =
    | "settings"
    | "opacity"
    | "compactSound"
    | "avatar"
    | "medal"
    | "nickname"
    | "password"
    | "email"
    | "discord"
    | "sceneBgm"
    | "coBgm"
    | "chooseBgm";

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

function _patch(patch: Partial<Omit<SettingsSliceSnapshot, "revision">>): void {
    _store.update(prev => {
        const nextSettingsOpen = patch.settingsOpen ?? prev.settingsOpen;
        const nextActiveTab = patch.activeTab ?? prev.activeTab;
        const nextHighlight = patch.highlightSection !== undefined ? patch.highlightSection : prev.highlightSection;
        const nextOpacityOpen = patch.opacityModalOpen ?? prev.opacityModalOpen;
        const nextCompactSoundOpen = patch.compactSoundOpen ?? prev.compactSoundOpen;
        const nextAvatarOpen = patch.avatarModalOpen ?? prev.avatarModalOpen;
        const nextMedalOpen = patch.medalModalOpen ?? prev.medalModalOpen;
        const nextNicknameOpen = patch.nicknameModalOpen ?? prev.nicknameModalOpen;
        const nextPasswordOpen = patch.passwordModalOpen ?? prev.passwordModalOpen;
        const nextEmailOpen = patch.emailModalOpen ?? prev.emailModalOpen;
        const nextDiscordOpen = patch.discordModalOpen ?? prev.discordModalOpen;
        const nextSceneBgmOpen = patch.sceneBgmModalOpen ?? prev.sceneBgmModalOpen;
        const nextSceneBgmGameConfig = patch.sceneBgmGameConfig !== undefined ? patch.sceneBgmGameConfig : prev.sceneBgmGameConfig;
        const nextCoBgmOpen = patch.coBgmModalOpen ?? prev.coBgmModalOpen;
        const nextCoBgmGameConfig = patch.coBgmGameConfig !== undefined ? patch.coBgmGameConfig : prev.coBgmGameConfig;
        const nextChooseBgmRequest = patch.chooseBgmRequest !== undefined ? patch.chooseBgmRequest : prev.chooseBgmRequest;

        if (
            (prev.settingsOpen === nextSettingsOpen)
            && (prev.activeTab === nextActiveTab)
            && (prev.highlightSection === nextHighlight)
            && (prev.opacityModalOpen === nextOpacityOpen)
            && (prev.compactSoundOpen === nextCompactSoundOpen)
            && (prev.avatarModalOpen === nextAvatarOpen)
            && (prev.medalModalOpen === nextMedalOpen)
            && (prev.nicknameModalOpen === nextNicknameOpen)
            && (prev.passwordModalOpen === nextPasswordOpen)
            && (prev.emailModalOpen === nextEmailOpen)
            && (prev.discordModalOpen === nextDiscordOpen)
            && (prev.sceneBgmModalOpen === nextSceneBgmOpen)
            && (prev.sceneBgmGameConfig === nextSceneBgmGameConfig)
            && (prev.coBgmModalOpen === nextCoBgmOpen)
            && (prev.coBgmGameConfig === nextCoBgmGameConfig)
            && (prev.chooseBgmRequest === nextChooseBgmRequest)
        ) {
            return prev;
        }

        return Object.freeze({
            settingsOpen: nextSettingsOpen,
            activeTab: nextActiveTab,
            highlightSection: nextHighlight,
            opacityModalOpen: nextOpacityOpen,
            compactSoundOpen: nextCompactSoundOpen,
            avatarModalOpen: nextAvatarOpen,
            medalModalOpen: nextMedalOpen,
            nicknameModalOpen: nextNicknameOpen,
            passwordModalOpen: nextPasswordOpen,
            emailModalOpen: nextEmailOpen,
            discordModalOpen: nextDiscordOpen,
            sceneBgmModalOpen: nextSceneBgmOpen,
            sceneBgmGameConfig: nextSceneBgmGameConfig,
            coBgmModalOpen: nextCoBgmOpen,
            coBgmGameConfig: nextCoBgmGameConfig,
            chooseBgmRequest: nextChooseBgmRequest,
            revision: prev.revision + 1,
        });
    });
}

function _normalizeTabForAuth(tab: SettingsTabId): SettingsTabId {
    const isLoggedIn = AppSessions_AuthUserStore.getSnapshot().auth.isLoggedIn;
    if (!isLoggedIn && ((tab === "profile") || (tab === "tools"))) {
        return "misc";
    }
    return tab;
}

export function getSettingsSliceSnapshot(): SettingsSliceSnapshot {
    return _store.getSnapshot();
}

export function subscribeSettingsSlice(listener: SettingsSliceListener): () => void {
    return _store.subscribe(listener);
}

export function openSettingsModal(
    initialTab: SettingsTabId = "misc",
    highlightSection: SettingsHighlightSection | null = null,
    notifyClosed?: () => void,
): void {
    if (_store.getSnapshot().opacityModalOpen) {
        closeOpacitySettingsModal(false);
    }
    _setNotify("settings", notifyClosed);
    _patch({
        settingsOpen: true,
        activeTab: _normalizeTabForAuth(initialTab),
        highlightSection,
    });
}

export function setSettingsTab(tab: SettingsTabId): void {
    const resolvedTab = _normalizeTabForAuth(tab);
    _patch({
        activeTab: resolvedTab,
        highlightSection: null,
    });
}

export function clearSettingsHighlight(): void {
    if (_store.getSnapshot().highlightSection !== null) {
        _patch({ highlightSection: null });
    }
}

export function closeSettingsModal(silently = false): void {
    _patch({
        settingsOpen: false,
        highlightSection: null,
    });
    if (silently) {
        _clearNotify("settings");
        return;
    }
    _consumeNotify("settings");
}

export function openOpacitySettingsModal(notifyClosed?: () => void): void {
    _setNotify("opacity", notifyClosed);
    _patch({ opacityModalOpen: true });
}

export function closeOpacitySettingsModal(
    silently = false,
    options?: { readonly skipRevert?: boolean },
): void {
    if ((!options?.skipRevert) && AppSessions_UserSettingsController.getSnapshot().isOpacityPreviewActive) {
        AppSessions_UserSettingsController.revertOpacityPreview();
    }
    _patch({ opacityModalOpen: false });
    if (silently) {
        _clearNotify("opacity");
        return;
    }
    _consumeNotify("opacity");
}

export function openSoundSettings(notifyClosed?: () => void): void {
    if (!AppSessions_AuthUserStore.getSnapshot().auth.isLoggedIn) {
        _setNotify("compactSound", notifyClosed);
        _patch({ compactSoundOpen: true });
        return;
    }
    openSettingsModal("sound", null, notifyClosed);
}

export function closeCompactSoundModal(silently = false): void {
    _patch({ compactSoundOpen: false });
    if (silently) {
        _clearNotify("compactSound");
        return;
    }
    _consumeNotify("compactSound");
}

export function openAvatarPickerModal(notifyClosed?: () => void): void {
    _setNotify("avatar", notifyClosed);
    _patch({ avatarModalOpen: true });
}

export function closeAvatarPickerModal(silently = false): void {
    _patch({ avatarModalOpen: false });
    if (silently) {
        _clearNotify("avatar");
        return;
    }
    _consumeNotify("avatar");
}

export function openMedalPickerModal(notifyClosed?: () => void): void {
    _setNotify("medal", notifyClosed);
    _patch({ medalModalOpen: true });
}

export function closeMedalPickerModal(silently = false): void {
    _patch({ medalModalOpen: false });
    if (silently) {
        _clearNotify("medal");
        return;
    }
    _consumeNotify("medal");
}

export function openChangeNicknameModal(notifyClosed?: () => void): void {
    _setNotify("nickname", notifyClosed);
    _patch({ nicknameModalOpen: true });
}

export function closeChangeNicknameModal(silently = false): void {
    _patch({ nicknameModalOpen: false });
    if (silently) {
        _clearNotify("nickname");
        return;
    }
    _consumeNotify("nickname");
}

export function openChangePasswordModal(notifyClosed?: () => void): void {
    _setNotify("password", notifyClosed);
    _patch({ passwordModalOpen: true });
}

export function closeChangePasswordModal(silently = false): void {
    _patch({ passwordModalOpen: false });
    if (silently) {
        _clearNotify("password");
        return;
    }
    _consumeNotify("password");
}

export function openEmailSettingsModal(notifyClosed?: () => void): void {
    _setNotify("email", notifyClosed);
    _patch({ emailModalOpen: true });
}

export function closeEmailSettingsModal(silently = false): void {
    _patch({ emailModalOpen: false });
    if (silently) {
        _clearNotify("email");
        return;
    }
    _consumeNotify("email");
}

export function openDiscordSettingsModal(notifyClosed?: () => void): void {
    _setNotify("discord", notifyClosed);
    _patch({ discordModalOpen: true });
}

export function closeDiscordSettingsModal(silently = false): void {
    _patch({ discordModalOpen: false });
    if (silently) {
        _clearNotify("discord");
        return;
    }
    _consumeNotify("discord");
}

export function openSceneBgmSettingsModal(
    openData?: BgmSettingsModalOpenData | null,
    notifyClosed?: () => void,
): void {
    _setNotify("sceneBgm", notifyClosed);
    _patch({
        sceneBgmModalOpen: true,
        sceneBgmGameConfig: openData?.gameConfig ?? null,
    });
}

export function closeSceneBgmSettingsModal(silently = false): void {
    _patch({
        sceneBgmModalOpen: false,
        sceneBgmGameConfig: null,
    });
    if (silently) {
        _clearNotify("sceneBgm");
        return;
    }
    _consumeNotify("sceneBgm");
}

export function openCoBgmSettingsModal(
    openData?: BgmSettingsModalOpenData | null,
    notifyClosed?: () => void,
): void {
    _setNotify("coBgm", notifyClosed);
    _patch({
        coBgmModalOpen: true,
        coBgmGameConfig: openData?.gameConfig ?? null,
    });
}

export function closeCoBgmSettingsModal(silently = false): void {
    _patch({
        coBgmModalOpen: false,
        coBgmGameConfig: null,
    });
    if (silently) {
        _clearNotify("coBgm");
        return;
    }
    _consumeNotify("coBgm");
}

export function openChooseSingleBgmModal(request: ChooseBgmRequest, notifyClosed?: () => void): void {
    _setNotify("chooseBgm", notifyClosed);
    _patch({ chooseBgmRequest: request });
}

export function closeChooseSingleBgmModal(silently = false): void {
    _patch({ chooseBgmRequest: null });
    if (silently) {
        _clearNotify("chooseBgm");
        return;
    }
    _consumeNotify("chooseBgm");
}

export function resetSettingsSliceStoreForTest(): void {
    _notifyCallbacks.clear();
    _store.reset(true);
}

export function installSettingsSlice(): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: SETTINGS_SLICE_ID,
    };

    const requestSelfPublicInfo = (): void => {
        const selfUserId = AppSessions_AuthUserStore.getSnapshot().auth.userId;
        if (selfUserId != null) {
            void Users_Proxy.reqUserGetPublicInfo(selfUserId);
        }
    };

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserSettingsPanel",
            {
                open: (_openData, context) => {
                    requestSelfPublicInfo();
                    openSettingsModal("misc", null, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserMiscSettingsPanel">(
            "UserMiscSettingsPanel",
            {
                open: (_openData, context) => {
                    openSettingsModal("misc", null, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserGraphicSettingsPanel">(
            "UserGraphicSettingsPanel",
            {
                open: (_openData, context) => {
                    openSettingsModal("graphics", null, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserSetOpacityPanel">(
            "UserSetOpacityPanel",
            {
                open: (_openData, context) => {
                    openOpacitySettingsModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeOpacitySettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "SoundsSettingsPanel",
            {
                open: (_openData, context) => {
                    openSoundSettings(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeCompactSoundModal(true);
                    closeSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BgmSettingsModalOpenData | undefined, "UserSceneBgmSettingsPanel">(
            "UserSceneBgmSettingsPanel",
            {
                open: (openData, context) => {
                    openSceneBgmSettingsModal(openData, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeSceneBgmSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BgmSettingsModalOpenData | undefined, "UserSetCoBgmSettingsPanel">(
            "UserSetCoBgmSettingsPanel",
            {
                open: (openData, context) => {
                    openCoBgmSettingsModal(openData, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeCoBgmSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserProfileSettingsPanel">(
            "UserProfileSettingsPanel",
            {
                open: (_openData, context) => {
                    requestSelfPublicInfo();
                    openSettingsModal("profile", null, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserSetEmailPanel">(
            "UserSetEmailPanel",
            {
                open: (_openData, context) => {
                    openEmailSettingsModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeEmailSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserSetDiscordInfoPanel">(
            "UserSetDiscordInfoPanel",
            {
                open: (_openData, context) => {
                    openDiscordSettingsModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeDiscordSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserGameManagementPanel">(
            "UserGameManagementPanel",
            {
                open: (_openData, context) => {
                    openSettingsModal("tools", "gameManagement", () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeSettingsModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserSetAvatarPanel">(
            "UserSetAvatarPanel",
            {
                open: (_openData, context) => {
                    openAvatarPickerModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeAvatarPickerModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<void, "UserMedalPanel">(
            "UserMedalPanel",
            {
                open: (_openData, context) => {
                    openMedalPickerModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeMedalPickerModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserSetPasswordPanel",
            {
                open: (_openData, context) => {
                    openChangePasswordModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeChangePasswordModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<ChooseBgmRequest, "SoundsChooseSingleBgmPanel">(
            "SoundsChooseSingleBgmPanel",
            {
                open: (openData, context) => {
                    if (openData == null) {
                        context.notifyClosed();
                        return;
                    }
                    openChooseSingleBgmModal(openData, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeChooseSingleBgmModal(true);
                },
            },
            registerOptions,
        ),
    );

    let isUninstalled = false;
    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
