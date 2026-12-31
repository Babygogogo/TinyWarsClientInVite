import {
    AppSessions_AuthUserStore,
    AuxiliaryTypes_ExternalStore,
    GameVersions_Utils,
    Graphics_Constants,
    Lang_TextType,
    Lang_Utils,
    type Networks_Manager,
    UiBridges_AppUiBridge,
    Users_Model,
    Users_Proxy,
    type Utils_ServerErrorCode,
} from "../internal.ts";
import { UserOpacitySettings } from "../proto/schema/CommonProto/User/UserOpacitySettings.ts";
import type { UserSettingsJson } from "../proto/schema/CommonProto/User/UserSettings.ts";

export const DEFAULT_DEBOUNCE_MS = 250;

export interface UserSettingsScalarPatch {
    unitAndTileTextureVersion?     : Graphics_Constants.TextureVersionId;
    isSetPathMode?                 : boolean;
    isShowGridBorder?              : boolean;
    isAutoScrollMap?               : boolean;
    isUnitFlickeringOnFullEnergy?  : boolean;
    isReplayResultVisible?         : boolean;
    canAcceptNotFollowingMessages? : boolean;
    unitMoveAniSpeedMultiplierPct? : number;
    isScreenVibrationEnabled?      : boolean;
}

export type OpacityValues = Readonly<{
    unitOpacity           : number;
    tileBaseOpacity       : number;
    tileObjectOpacity     : number;
    tileDecorationOpacity : number;
}>;

export type PatchSettingsOptions = Readonly<{
    debounceMs?       : number;
    immediate?        : boolean;
    silentErrorToast? : boolean;
}>;

export type UserSettingsControllerSnapshot = Readonly<{
    pendingPatch           : Readonly<UserSettingsScalarPatch>;
    isFlushing             : boolean;
    isOpacityPreviewActive : boolean;
    lastErrorCode          : Utils_ServerErrorCode.ServerErrorCode | null;
    lastFailureReason      : Networks_Manager.RpcFailureReason | null;
    revision               : number;
}>;

export type UserSettingsControllerListener = AuxiliaryTypes_ExternalStore.StoreListener<UserSettingsControllerSnapshot>;

export interface UserSettingsControllerRuntimeAdapter {
    reqUserSetSettings           : (userSettings: UserSettingsJson, options?: Networks_Manager.RpcRequestOptions) => Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetSettings"]>>;
    getAuthSettingsSnapshot      : () => AppSessions_AuthUserStore.AuthUserSettingsSlice;
    getSelfOpacitySettings       : () => UserOpacitySettings | null;
    setSelfOpacitySettings       : (opacitySettings: UserOpacitySettings) => void;
    getTextureResolutionTypeId   : () => Graphics_Constants.TextureResolutionId;
    showCannotChangeTextureToast : () => void;
    setTimeout                   : (callback: () => void, delayMs: number) => ReturnType<typeof globalThis.setTimeout>;
    clearTimeout                 : (handle: ReturnType<typeof globalThis.setTimeout>) => void;
}

const _EMPTY_PATCH: Readonly<UserSettingsScalarPatch> = Object.freeze({});

const _INITIAL_SNAPSHOT: UserSettingsControllerSnapshot = Object.freeze({
    pendingPatch           : _EMPTY_PATCH,
    isFlushing             : false,
    isOpacityPreviewActive : false,
    lastErrorCode          : null,
    lastFailureReason      : null,
    revision               : 0,
});

const _defaultRuntimeAdapter: UserSettingsControllerRuntimeAdapter = {
    reqUserSetSettings           : (userSettings, options) => Users_Proxy.reqUserSetSettings(userSettings, options),
    getAuthSettingsSnapshot      : () => AppSessions_AuthUserStore.getSnapshot().settings,
    getSelfOpacitySettings       : () => Users_Model.getSelfSettingsOpacitySettings() ?? null,
    setSelfOpacitySettings       : opacitySettings => Users_Model.setSelfSettingsOpacitySettings(opacitySettings),
    getTextureResolutionTypeId   : () => GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId,
    showCannotChangeTextureToast : () => {
        try {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.YouCanNotDoThisRightNow));
        } catch {
            // Ignore when text table or UI bridge is unavailable in headless environments.
        }
    },
    setTimeout   : (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
    clearTimeout : handle => {
        globalThis.clearTimeout(handle);
    },
};

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<UserSettingsControllerSnapshot>(_INITIAL_SNAPSHOT);

let _runtimeAdapter: UserSettingsControllerRuntimeAdapter = _defaultRuntimeAdapter;
let _queuedPatch: UserSettingsScalarPatch = {};
let _inFlightPatch: UserSettingsScalarPatch = {};
let _pendingTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let _isFlushing = false;
let _flushPromise: Promise<boolean> | null = null;
let _pendingSilentErrorToast = false;
let _sessionGeneration = 0;
let _lastErrorCode: Utils_ServerErrorCode.ServerErrorCode | null = null;
let _lastFailureReason: Networks_Manager.RpcFailureReason | null = null;
let _opacityBaseline: OpacityValues | null = null;
let _opacityPreviewCurrent: OpacityValues | null = null;
let _isOpacityPreviewActive = false;
let _cachedEffectiveAuthSettings : AppSessions_AuthUserStore.AuthUserSettingsSlice | null = null;
let _cachedEffectivePendingPatch : Readonly<UserSettingsScalarPatch> | null = null;
let _cachedEffectiveSettings     : AppSessions_AuthUserStore.AuthUserSettingsSlice | null = null;

function _clearEffectiveSettingsCache(): void {
    _cachedEffectiveAuthSettings = null;
    _cachedEffectivePendingPatch = null;
    _cachedEffectiveSettings     = null;
}

function _hasKeys(obj: object): boolean {
    return Object.keys(obj).length > 0;
}

function _clearPendingTimer(): void {
    const timer = _pendingTimer;
    if (timer !== null) {
        _pendingTimer = null;
        _runtimeAdapter.clearTimeout(timer);
    }
}

function _sanitizeScalarPatch(patch: UserSettingsScalarPatch): UserSettingsScalarPatch {
    const sanitized: UserSettingsScalarPatch = {};
    if (patch.unitAndTileTextureVersion !== undefined) {
        sanitized.unitAndTileTextureVersion = patch.unitAndTileTextureVersion;
    }
    if (patch.isSetPathMode !== undefined) {
        sanitized.isSetPathMode = patch.isSetPathMode;
    }
    if (patch.isShowGridBorder !== undefined) {
        sanitized.isShowGridBorder = patch.isShowGridBorder;
    }
    if (patch.isAutoScrollMap !== undefined) {
        sanitized.isAutoScrollMap = patch.isAutoScrollMap;
    }
    if (patch.isUnitFlickeringOnFullEnergy !== undefined) {
        sanitized.isUnitFlickeringOnFullEnergy = patch.isUnitFlickeringOnFullEnergy;
    }
    if (patch.isReplayResultVisible !== undefined) {
        sanitized.isReplayResultVisible = patch.isReplayResultVisible;
    }
    if (patch.canAcceptNotFollowingMessages !== undefined) {
        sanitized.canAcceptNotFollowingMessages = patch.canAcceptNotFollowingMessages;
    }
    if (patch.unitMoveAniSpeedMultiplierPct !== undefined) {
        sanitized.unitMoveAniSpeedMultiplierPct = patch.unitMoveAniSpeedMultiplierPct;
    }
    if (patch.isScreenVibrationEnabled !== undefined) {
        sanitized.isScreenVibrationEnabled = patch.isScreenVibrationEnabled;
    }
    return sanitized;
}

function _buildCombinedPendingPatch(): Readonly<UserSettingsScalarPatch> {
    if ((!_hasKeys(_inFlightPatch)) && (!_hasKeys(_queuedPatch))) {
        return _EMPTY_PATCH;
    }
    return Object.freeze({
        ..._inFlightPatch,
        ..._queuedPatch,
    });
}

function _syncSnapshot(): UserSettingsControllerSnapshot {
    const rawPendingPatch = _buildCombinedPendingPatch();
    return _store.update(prev => {
        const pendingPatch = AuxiliaryTypes_ExternalStore.shallowEqual(prev.pendingPatch, rawPendingPatch)
            ? prev.pendingPatch
            : rawPendingPatch;

        if (
            Object.is(pendingPatch, prev.pendingPatch)
            && Object.is(_isFlushing, prev.isFlushing)
            && Object.is(_isOpacityPreviewActive, prev.isOpacityPreviewActive)
            && Object.is(_lastErrorCode, prev.lastErrorCode)
            && Object.is(_lastFailureReason, prev.lastFailureReason)
        ) {
            return prev;
        }

        return Object.freeze({
            pendingPatch           : pendingPatch,
            isFlushing             : _isFlushing,
            isOpacityPreviewActive : _isOpacityPreviewActive,
            lastErrorCode          : _lastErrorCode,
            lastFailureReason      : _lastFailureReason,
            revision               : prev.revision + 1,
        });
    });
}

async function _safeReqUserSetSettings(
    userSettings : UserSettingsJson,
    options?     : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetSettings"]>> {
    try {
        return await _runtimeAdapter.reqUserSetSettings(userSettings, options);
    } catch {
        return {
            ok     : false,
            reason : "protocolError",
        };
    }
}

function _clampOpacity(value: number | null | undefined, fallback = 100): number {
    if ((typeof value !== "number") || (!Number.isFinite(value))) {
        return fallback;
    }
    return Math.max(0, Math.min(100, Math.round(value)));
}

function _readCurrentOpacityValues(): OpacityValues {
    const current = _runtimeAdapter.getSelfOpacitySettings();
    return Object.freeze({
        unitOpacity           : _clampOpacity(current?.getUnitOpacity(), 100),
        tileBaseOpacity       : _clampOpacity(current?.getTileBaseOpacity(), 100),
        tileObjectOpacity     : _clampOpacity(current?.getTileObjectOpacity(), 100),
        tileDecorationOpacity : _clampOpacity(current?.getTileDecorationOpacity(), 100),
    });
}

function _areOpacityValuesEqual(a: OpacityValues, b: OpacityValues): boolean {
    return (a.unitOpacity === b.unitOpacity)
        && (a.tileBaseOpacity === b.tileBaseOpacity)
        && (a.tileObjectOpacity === b.tileObjectOpacity)
        && (a.tileDecorationOpacity === b.tileDecorationOpacity);
}

function _applyOpacityValuesToModel(values: OpacityValues): void {
    const freshProto = UserOpacitySettings.fromJson({
        unitOpacity           : values.unitOpacity,
        tileBaseOpacity       : values.tileBaseOpacity,
        tileObjectOpacity     : values.tileObjectOpacity,
        tileDecorationOpacity : values.tileDecorationOpacity,
    });
    _runtimeAdapter.setSelfOpacitySettings(freshProto);
}

function _flushLoop(): Promise<boolean> {
    if (_isFlushing && (_flushPromise !== null)) {
        return _flushPromise;
    }
    if (!_hasKeys(_queuedPatch)) {
        return Promise.resolve(true);
    }

    const generation = _sessionGeneration;
    _isFlushing = true;

    const flushPromise = (async (): Promise<boolean> => {
        let allSucceeded = true;
        try {
            while ((generation === _sessionGeneration) && _hasKeys(_queuedPatch)) {
                _clearPendingTimer();
                const batch = _queuedPatch;
                _queuedPatch = {};
                const silentErrorToast = _pendingSilentErrorToast;
                _pendingSilentErrorToast = false;

                _inFlightPatch = batch;
                _syncSnapshot();

                const res = await _safeReqUserSetSettings(
                    {
                        ...batch,
                        coBgmSettings : [],
                    },
                    silentErrorToast ? { silentErrorToast : true } : undefined,
                );

                if (generation !== _sessionGeneration) {
                    return false;
                }

                _inFlightPatch = {};
                if (res.ok) {
                    _lastErrorCode = null;
                    _lastFailureReason = null;
                } else {
                    allSucceeded = false;
                    _lastErrorCode = res.reason === "serverError" ? res.errorCode : null;
                    _lastFailureReason = res.reason;
                }
                _syncSnapshot();
            }
            return allSucceeded;
        } finally {
            if (generation === _sessionGeneration) {
                _isFlushing = false;
                _flushPromise = null;
                _syncSnapshot();
            }
        }
    })();

    _flushPromise = flushPromise;
    return flushPromise;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Store selectors & subscriptions
////////////////////////////////////////////////////////////////////////////////////////////////////
export function getSnapshot(): UserSettingsControllerSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: UserSettingsControllerListener): () => void {
    return _store.subscribe(listener);
}

export function getEffectiveSettings(): AppSessions_AuthUserStore.AuthUserSettingsSlice {
    const authSettings = _runtimeAdapter.getAuthSettingsSnapshot();
    const pending = _store.getSnapshot().pendingPatch;
    if ((pending === _EMPTY_PATCH) || (!_hasKeys(pending))) {
        _clearEffectiveSettingsCache();
        return authSettings;
    }
    if (
        (authSettings === _cachedEffectiveAuthSettings)
        && (pending === _cachedEffectivePendingPatch)
        && (_cachedEffectiveSettings !== null)
    ) {
        return _cachedEffectiveSettings;
    }

    const effective: AppSessions_AuthUserStore.AuthUserSettingsSlice = Object.freeze({
        textureVersion                : pending.unitAndTileTextureVersion !== undefined ? pending.unitAndTileTextureVersion : authSettings.textureVersion,
        isSetPathMode                 : pending.isSetPathMode !== undefined ? pending.isSetPathMode : authSettings.isSetPathMode,
        isShowGridBorder              : pending.isShowGridBorder !== undefined ? pending.isShowGridBorder : authSettings.isShowGridBorder,
        isAutoScrollMap               : pending.isAutoScrollMap !== undefined ? pending.isAutoScrollMap : authSettings.isAutoScrollMap,
        isUnitFlickeringOnFullEnergy  : pending.isUnitFlickeringOnFullEnergy !== undefined ? pending.isUnitFlickeringOnFullEnergy : authSettings.isUnitFlickeringOnFullEnergy,
        isReplayResultVisible         : pending.isReplayResultVisible !== undefined ? pending.isReplayResultVisible : authSettings.isReplayResultVisible,
        canAcceptNotFollowingMessages : pending.canAcceptNotFollowingMessages !== undefined ? pending.canAcceptNotFollowingMessages : authSettings.canAcceptNotFollowingMessages,
        unitMoveAniSpeedMultiplierPct : pending.unitMoveAniSpeedMultiplierPct !== undefined ? pending.unitMoveAniSpeedMultiplierPct : authSettings.unitMoveAniSpeedMultiplierPct,
        isScreenVibrationEnabled      : pending.isScreenVibrationEnabled !== undefined ? pending.isScreenVibrationEnabled : authSettings.isScreenVibrationEnabled,
        lobbyBgmCode                  : authSettings.lobbyBgmCode,
        mapEditorBgmCode              : authSettings.mapEditorBgmCode,
        mapEditorAutoSaveTime         : authSettings.mapEditorAutoSaveTime,
        opacitySettings               : authSettings.opacitySettings,
        coBgmSettings                 : authSettings.coBgmSettings,
    });
    _cachedEffectiveAuthSettings = authSettings;
    _cachedEffectivePendingPatch = pending;
    _cachedEffectiveSettings     = effective;
    return effective;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Coalesced scalar settings patch API
////////////////////////////////////////////////////////////////////////////////////////////////////
export function patchSettings(
    patch    : UserSettingsScalarPatch,
    options? : PatchSettingsOptions,
): Promise<boolean> | void {
    const sanitized = _sanitizeScalarPatch(patch);
    if (!_hasKeys(sanitized)) {
        if (options?.immediate === true) {
            return flushPendingSettings();
        }
        return undefined;
    }

    const wasQueueEmpty = !_hasKeys(_queuedPatch);
    if (wasQueueEmpty) {
        _pendingSilentErrorToast = options?.silentErrorToast === true;
    } else if (options?.silentErrorToast !== true) {
        _pendingSilentErrorToast = false;
    }

    _queuedPatch = {
        ..._queuedPatch,
        ...sanitized,
    };
    _syncSnapshot();

    if (options?.immediate === true) {
        _clearPendingTimer();
        return _flushLoop();
    }

    _clearPendingTimer();
    const delayMs = Math.max(0, options?.debounceMs ?? DEFAULT_DEBOUNCE_MS);
    _pendingTimer = _runtimeAdapter.setTimeout(() => {
        _pendingTimer = null;
        void _flushLoop();
    }, delayMs);
    return undefined;
}

export function flushPendingSettings(): Promise<boolean> {
    _clearPendingTimer();
    return _flushLoop();
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Immutable opacity preview / reset / revert / commit API
////////////////////////////////////////////////////////////////////////////////////////////////////
export function beginOpacityPreview(): OpacityValues {
    const baseline = _readCurrentOpacityValues();
    _opacityBaseline = baseline;
    _opacityPreviewCurrent = baseline;
    _isOpacityPreviewActive = true;
    _syncSnapshot();
    return baseline;
}

export function previewOpacity(partial: Partial<OpacityValues>): OpacityValues {
    if ((!_isOpacityPreviewActive) || (_opacityPreviewCurrent === null)) {
        beginOpacityPreview();
    }
    const base = _opacityPreviewCurrent ?? _readCurrentOpacityValues();
    const next: OpacityValues = Object.freeze({
        unitOpacity           : _clampOpacity(partial.unitOpacity, base.unitOpacity),
        tileBaseOpacity       : _clampOpacity(partial.tileBaseOpacity, base.tileBaseOpacity),
        tileObjectOpacity     : _clampOpacity(partial.tileObjectOpacity, base.tileObjectOpacity),
        tileDecorationOpacity : _clampOpacity(partial.tileDecorationOpacity, base.tileDecorationOpacity),
    });
    _opacityPreviewCurrent = next;
    _applyOpacityValuesToModel(next);
    return next;
}

export function resetOpacityPreviewToDefault(): OpacityValues {
    return previewOpacity({
        unitOpacity           : 100,
        tileBaseOpacity       : 100,
        tileObjectOpacity     : 100,
        tileDecorationOpacity : 100,
    });
}

export function revertOpacityPreview(): void {
    if (_opacityBaseline === null) {
        return;
    }
    const baseline = _opacityBaseline;
    _opacityBaseline = null;
    _opacityPreviewCurrent = null;
    _isOpacityPreviewActive = false;
    _applyOpacityValuesToModel(baseline);
    _syncSnapshot();
}

export async function commitOpacityPreview(options?: Networks_Manager.RpcRequestOptions): Promise<boolean> {
    const generation = _sessionGeneration;
    const baseline = _opacityBaseline ?? _readCurrentOpacityValues();
    const target = _opacityPreviewCurrent ?? _readCurrentOpacityValues();

    if (_areOpacityValuesEqual(baseline, target)) {
        _opacityBaseline = null;
        _opacityPreviewCurrent = null;
        _isOpacityPreviewActive = false;
        _syncSnapshot();
        return true;
    }

    const res = await _safeReqUserSetSettings(
        {
            opacitySettings : {
                unitOpacity           : target.unitOpacity,
                tileBaseOpacity       : target.tileBaseOpacity,
                tileObjectOpacity     : target.tileObjectOpacity,
                tileDecorationOpacity : target.tileDecorationOpacity,
            },
            coBgmSettings : [],
        },
        options,
    );

    if (generation !== _sessionGeneration) {
        return false;
    }

    _opacityBaseline = null;
    _opacityPreviewCurrent = null;
    _isOpacityPreviewActive = false;

    if (res.ok) {
        _lastErrorCode = null;
        _lastFailureReason = null;
        _syncSnapshot();
        return true;
    }

    _lastErrorCode = res.reason === "serverError" ? res.errorCode : null;
    _lastFailureReason = res.reason;
    _applyOpacityValuesToModel(baseline);
    _syncSnapshot();
    return false;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Convenience helpers
////////////////////////////////////////////////////////////////////////////////////////////////////
export function toggleShowGridBorder(options?: PatchSettingsOptions): Promise<boolean> | void {
    return patchSettings({
        isShowGridBorder : !getEffectiveSettings().isShowGridBorder,
    }, options);
}

export function toggleAutoScrollMap(options?: PatchSettingsOptions): Promise<boolean> | void {
    return patchSettings({
        isAutoScrollMap : !getEffectiveSettings().isAutoScrollMap,
    }, options);
}

export function toggleUnitFlickeringOnFullEnergy(options?: PatchSettingsOptions): Promise<boolean> | void {
    return patchSettings({
        isUnitFlickeringOnFullEnergy : !getEffectiveSettings().isUnitFlickeringOnFullEnergy,
    }, options);
}

export function toggleReplayResultVisible(options?: PatchSettingsOptions): Promise<boolean> | void {
    return patchSettings({
        isReplayResultVisible : !getEffectiveSettings().isReplayResultVisible,
    }, options);
}

export function toggleSetPathMode(options?: PatchSettingsOptions): Promise<boolean> | void {
    return patchSettings({
        isSetPathMode : !getEffectiveSettings().isSetPathMode,
    }, options);
}

export function toggleCanAcceptNotFollowingMessages(options?: PatchSettingsOptions): Promise<boolean> | void {
    return patchSettings({
        canAcceptNotFollowingMessages : !getEffectiveSettings().canAcceptNotFollowingMessages,
    }, options);
}

export function toggleScreenVibrationEnabled(options?: PatchSettingsOptions): Promise<boolean> | void {
    return patchSettings({
        isScreenVibrationEnabled : !getEffectiveSettings().isScreenVibrationEnabled,
    }, options);
}

export function toggleUnitMoveFaster(options?: PatchSettingsOptions): Promise<boolean> | void {
    const pct = getEffectiveSettings().unitMoveAniSpeedMultiplierPct;
    return patchSettings({
        unitMoveAniSpeedMultiplierPct : pct === 100 ? 300 : 100,
    }, options);
}

export function toggleTextureVersion(options?: PatchSettingsOptions): boolean {
    if (_runtimeAdapter.getTextureResolutionTypeId() === Graphics_Constants.TextureResolutionId.Trilogy) {
        _runtimeAdapter.showCannotChangeTextureToast();
        return false;
    }

    const currentVersion = getEffectiveSettings().textureVersion;
    const nextVersion = currentVersion === Graphics_Constants.TextureVersionId.V1
        ? Graphics_Constants.TextureVersionId.V0
        : Graphics_Constants.TextureVersionId.V1;
    void patchSettings({
        unitAndTileTextureVersion : nextVersion,
    }, options);
    return true;
}

export async function tickUnitOpacity(options?: Networks_Manager.RpcRequestOptions): Promise<boolean> {
    const generation = _sessionGeneration;
    const unitOpacity = _runtimeAdapter.getSelfOpacitySettings()?.getUnitOpacity();
    let nextOpacity: number;
    if ((unitOpacity === 100) || (unitOpacity == null)) {
        nextOpacity = 75;
    } else if (unitOpacity === 75) {
        nextOpacity = 50;
    } else if (unitOpacity === 50) {
        nextOpacity = 0;
    } else {
        nextOpacity = 100;
    }

    const res = await _safeReqUserSetSettings(
        {
            opacitySettings : { unitOpacity : nextOpacity },
            coBgmSettings   : [],
        },
        options,
    );

    if (generation !== _sessionGeneration) {
        return false;
    }

    if (res.ok) {
        _lastErrorCode = null;
        _lastFailureReason = null;
    } else {
        _lastErrorCode = res.reason === "serverError" ? res.errorCode : null;
        _lastFailureReason = res.reason;
    }
    _syncSnapshot();
    return res.ok;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Lifecycle & test helpers
////////////////////////////////////////////////////////////////////////////////////////////////////
export function handleNetworkDisconnected(): void {
    ++_sessionGeneration;
    _clearPendingTimer();
    _queuedPatch = {};
    _inFlightPatch = {};
    _isFlushing = false;
    _flushPromise = null;
    _pendingSilentErrorToast = false;
    _clearEffectiveSettingsCache();

    const baselineToRestore = _isOpacityPreviewActive ? _opacityBaseline : null;
    _opacityBaseline = null;
    _opacityPreviewCurrent = null;
    _isOpacityPreviewActive = false;
    if (baselineToRestore !== null) {
        _applyOpacityValuesToModel(baselineToRestore);
    }

    _syncSnapshot();
}

export function handleUserLogout(): void {
    ++_sessionGeneration;
    _clearPendingTimer();
    _queuedPatch = {};
    _inFlightPatch = {};
    _isFlushing = false;
    _flushPromise = null;
    _pendingSilentErrorToast = false;
    _lastErrorCode = null;
    _lastFailureReason = null;
    _opacityBaseline = null;
    _opacityPreviewCurrent = null;
    _isOpacityPreviewActive = false;
    _clearEffectiveSettingsCache();
    _syncSnapshot();
}

export function setRuntimeAdapterForTest(adapter: Partial<UserSettingsControllerRuntimeAdapter> | null): void {
    _clearEffectiveSettingsCache();
    _runtimeAdapter = adapter === null
        ? _defaultRuntimeAdapter
        : {
            ..._defaultRuntimeAdapter,
            ...adapter,
        };
}

export function resetForTest(): void {
    ++_sessionGeneration;
    _clearPendingTimer();
    _queuedPatch = {};
    _inFlightPatch = {};
    _isFlushing = false;
    _flushPromise = null;
    _pendingSilentErrorToast = false;
    _lastErrorCode = null;
    _lastFailureReason = null;
    _opacityBaseline = null;
    _opacityPreviewCurrent = null;
    _isOpacityPreviewActive = false;
    _clearEffectiveSettingsCache();
    _runtimeAdapter = _defaultRuntimeAdapter;
    _store.reset(true);
}
