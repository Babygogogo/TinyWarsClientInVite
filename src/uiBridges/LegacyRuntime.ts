import {
    AppSessions_ClientErrorReporter,
    Logger,
    UiBridges_AppUiBridge,
    type UiBridges_PanelOpenDataMap,
    UiBridges_WarUiBridge,
} from "../internal.ts";

export type LegacyShellMode = "full" | "hybrid";

export interface LegacyShellInstallOptions {
    readonly mode?                          : LegacyShellMode;
    readonly installDomHost?                : boolean;
    readonly installSceneSync?              : boolean;
    readonly installUiBridgeAdapter?        : boolean;
    readonly installWarHudCoordinator?      : boolean;
    readonly installLegacyModalBackHandler? : boolean;
    readonly installStageScaleApplier?      : boolean;
    readonly manageScreenAdapterMode?       : boolean;
}

export interface LegacyRuntimeHandle {
    readonly startLegacyApp            : () => Promise<void>;
    readonly install                   : (options?: LegacyShellInstallOptions) => void;
    readonly uninstallForTest          : () => void;
    readonly getInstalledMode          : () => LegacyShellMode | null;
    readonly ensureLegacyEmbeddedReady : (options?: Omit<LegacyShellInstallOptions, "mode">) => Promise<void>;
    readonly openPanelById             : (panelId: string, openData: unknown) => Promise<boolean>;
    readonly closePanelById            : (panelId: string) => Promise<boolean>;
    readonly checkIsPanelOpenById      : (panelId: string) => boolean;
}

export type LegacyLoadStatus = "idle" | "loading" | "loaded" | "error";

export interface LegacyRuntimeSnapshot {
    readonly status           : LegacyLoadStatus;
    readonly hasHandle        : boolean;
    readonly lastErrorMessage : string | null;
    readonly revision         : number;
}

export type LegacyRuntimeListener = (snapshot: LegacyRuntimeSnapshot) => void;
export type LegacyLoader = () => Promise<LegacyRuntimeHandle>;

const _INITIAL_SNAPSHOT: LegacyRuntimeSnapshot = Object.freeze({
    status           : "idle",
    hasHandle        : false,
    lastErrorMessage : null,
    revision         : 0,
});

interface LazyFallbackState {
    readonly uninstall  : () => void;
    readonly generation : number;
    appToken            : number;
    warToken            : number;
    readyPromise        : Promise<boolean> | null;
}

let _handle                        : LegacyRuntimeHandle | null = null;
let _handleToken                   = 0;
let _loader                        : LegacyLoader | null = null;
let _loadingPromise                : Promise<LegacyRuntimeHandle> | null = null;
let _resetGeneration               = 0;
let _status                        : LegacyLoadStatus = "idle";
let _lastErrorMessage              : string | null = null;
let _revision                      = 0;
let _snapshot                      : LegacyRuntimeSnapshot = _INITIAL_SNAPSHOT;
let _listeners                     = new Set<LegacyRuntimeListener>();
let _reportedLegacyChunkErrors     = new WeakSet<object>();
let _hasLastReportedPrimitiveError = false;
let _lastReportedPrimitiveError    : unknown = undefined;
let _lazyFallbackActive            : LazyFallbackState | null = null;

function _createSnapshot(
    status           : LegacyLoadStatus,
    hasHandleValue   : boolean,
    lastErrorMessage : string | null,
    revision         : number,
): LegacyRuntimeSnapshot {
    return Object.freeze({
        status           : status,
        hasHandle        : hasHandleValue,
        lastErrorMessage : lastErrorMessage,
        revision         : revision,
    });
}

function _publishState(
    nextStatus       : LegacyLoadStatus,
    nextErrorMessage : string | null,
): void {
    const hasHandleValue = _handle != null;
    if (
        (_status === nextStatus)
        && (_snapshot.hasHandle === hasHandleValue)
        && (_lastErrorMessage === nextErrorMessage)
    ) {
        return;
    }

    _status           = nextStatus;
    _lastErrorMessage = nextErrorMessage;
    _revision        += 1;
    const nextSnapshot = _createSnapshot(nextStatus, hasHandleValue, nextErrorMessage, _revision);
    _snapshot = nextSnapshot;

    const activeListeners = _listeners;
    for (const listener of Array.from(activeListeners)) {
        if ((_listeners === activeListeners) && activeListeners.has(listener)) {
            listener(nextSnapshot);
        }
    }
}

function _extractErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        const message = error.message.trim();
        if (message.length > 0) {
            return message;
        }
        const name = error.name.trim();
        if (name.length > 0) {
            return name;
        }
        return "Unknown error.";
    }
    if (typeof error === "string") {
        const message = error.trim();
        return message.length > 0 ? message : "Unknown error.";
    }
    if ((typeof error === "object") && (error !== null)) {
        const candidate = (error as { readonly message?: unknown }).message;
        if (typeof candidate === "string") {
            const message = candidate.trim();
            if (message.length > 0) {
                return message;
            }
        }
        return String(error);
    }
    const fallback = String(error ?? "").trim();
    return fallback.length > 0 ? fallback : "Unknown error.";
}

function _clearLastReportedPrimitiveError(): void {
    _hasLastReportedPrimitiveError = false;
    _lastReportedPrimitiveError    = undefined;
}

function _markReportedLegacyChunkError(error: unknown): void {
    if (((typeof error === "object") && (error !== null)) || (typeof error === "function")) {
        _reportedLegacyChunkErrors.add(error);
        return;
    }
    _hasLastReportedPrimitiveError = true;
    _lastReportedPrimitiveError    = error;
}

function _reportLegacyLoadError(error: unknown): void {
    _markReportedLegacyChunkError(error);
    try {
        AppSessions_ClientErrorReporter?.reportBootstrapError?.("legacyChunk", error);
    } catch {
        // Ignore telemetry errors so the original chunk failure always propagates.
    }
}

export function isReportedLegacyChunkError(error: unknown): boolean {
    if (((typeof error === "object") && (error !== null)) || (typeof error === "function")) {
        return _reportedLegacyChunkErrors.has(error);
    }
    return _hasLastReportedPrimitiveError && Object.is(_lastReportedPrimitiveError, error);
}

export function registerHandle(handle: LegacyRuntimeHandle): () => void {
    const token = ++_handleToken;
    _handle = handle;
    _clearLastReportedPrimitiveError();
    _publishState("loaded", null);

    let isUnregistered = false;
    return () => {
        if (isUnregistered) {
            return;
        }
        isUnregistered = true;
        if (_handleToken === token) {
            _handle = null;
            _publishState(_loadingPromise != null ? "loading" : "idle", null);
        }
    };
}

export function hasHandle(): boolean {
    return _handle != null;
}

export function getHandle(): LegacyRuntimeHandle | null {
    return _handle;
}

export function requireHandle(): LegacyRuntimeHandle {
    if (_handle == null) {
        throw new Error("[LegacyRuntime] Legacy runtime handle is not registered. Register a legacy loader and await ensureLegacyLoaded() before accessing legacy shell APIs.");
    }
    return _handle;
}

export function registerLegacyLoader(loader: LegacyLoader | null): void {
    _loader = loader;
}

export function ensureLegacyLoaded(): Promise<LegacyRuntimeHandle> {
    if (_handle != null) {
        _publishState("loaded", null);
        return Promise.resolve(_handle);
    }
    if (_loadingPromise != null) {
        return _loadingPromise;
    }
    const loader = _loader;
    if (loader == null) {
        return Promise.reject(new Error("[LegacyRuntime] Legacy loader is not registered. Call registerLegacyLoader() before ensureLegacyLoaded()."));
    }

    const generation = _resetGeneration;
    _clearLastReportedPrimitiveError();
    _publishState("loading", null);

    let rawPromise: Promise<LegacyRuntimeHandle>;
    try {
        rawPromise = Promise.resolve(loader());
    } catch (error) {
        if (_resetGeneration === generation) {
            _publishState("error", _extractErrorMessage(error));
            _reportLegacyLoadError(error);
        }
        return Promise.reject(error);
    }

    const inFlight: Promise<LegacyRuntimeHandle> = rawPromise.then(
        handle => {
            if (handle == null) {
                throw new Error("[LegacyRuntime] Legacy loader resolved without a valid runtime handle.");
            }
            if (_resetGeneration !== generation) {
                return handle;
            }
            if (_loadingPromise === inFlight) {
                _loadingPromise = null;
            }
            if (_handle === handle) {
                _publishState("loaded", null);
            } else {
                registerHandle(handle);
            }
            return handle;
        },
    ).catch(
        (error: unknown) => {
            if ((_resetGeneration === generation) && (_loadingPromise === inFlight)) {
                _loadingPromise = null;
                _publishState("error", _extractErrorMessage(error));
                _reportLegacyLoadError(error);
            }
            throw error;
        },
    );
    _loadingPromise = inFlight;
    return inFlight;
}

type OpenLegacyPanelArgs<K extends UiBridges_PanelOpenDataMap.KnownPanelId> =
    [void] extends [UiBridges_PanelOpenDataMap.PanelOpenData<K>]
        ? [openData?: UiBridges_PanelOpenDataMap.PanelOpenData<K>]
        : [openData: UiBridges_PanelOpenDataMap.PanelOpenData<K>];

export async function openLegacyPanel<K extends UiBridges_PanelOpenDataMap.KnownPanelId>(
    panelId : K,
    ...args : OpenLegacyPanelArgs<K>
): Promise<boolean> {
    return openLegacyPanelUnsafe(panelId, args[0]);
}

export async function openLegacyPanelUnsafe(
    panelId  : string,
    openData?: unknown,
): Promise<boolean> {
    if ((typeof panelId !== "string") || (panelId.length === 0)) {
        return false;
    }
    const handle = await ensureLegacyLoaded();
    if (handle.getInstalledMode() !== "full") {
        await handle.ensureLegacyEmbeddedReady();
    }
    return handle.openPanelById(panelId, openData);
}

export async function closeLegacyPanel(panelId: string): Promise<boolean> {
    if ((typeof panelId !== "string") || (panelId.length === 0)) {
        return false;
    }
    const handle = getHandle();
    if (handle == null) {
        return false;
    }
    return handle.closePanelById(panelId);
}

export function checkIsLegacyPanelOpen(panelId: string): boolean {
    if ((typeof panelId !== "string") || (panelId.length === 0)) {
        return false;
    }
    const handle = getHandle();
    if (handle == null) {
        return false;
    }
    return handle.checkIsPanelOpenById(panelId);
}

function _ensureLegacyBridgeReady(active: LazyFallbackState): Promise<boolean> {
    if ((_lazyFallbackActive !== active) || (_resetGeneration !== active.generation)) {
        return Promise.resolve(false);
    }
    if (active.readyPromise != null) {
        return active.readyPromise;
    }

    const readyPromise = (async (): Promise<boolean> => {
        try {
            const handle = await ensureLegacyLoaded();
            if ((_lazyFallbackActive !== active) || (_resetGeneration !== active.generation)) {
                return false;
            }
            if (handle.getInstalledMode() !== "full") {
                await handle.ensureLegacyEmbeddedReady();
            }
            if ((_lazyFallbackActive !== active) || (_resetGeneration !== active.generation)) {
                return false;
            }
            return true;
        } catch (error) {
            Logger.warn("[LegacyRuntime] lazy bridge fallback failed to load legacy runtime.", error);
            return false;
        }
    })().finally(() => {
        if (active.readyPromise === readyPromise) {
            active.readyPromise = null;
        }
    });

    active.readyPromise = readyPromise;
    return readyPromise;
}

function _safeInvokeFallbackCallback(methodName: string, callback?: () => unknown): void {
    if (callback == null) {
        return;
    }
    try {
        const result = callback();
        if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
            void Promise.resolve(result).catch(error => {
                Logger.warn(`[LegacyRuntime] lazy bridge fallback callback rejected in ${methodName}.`, error);
            });
        }
    } catch (error) {
        Logger.warn(`[LegacyRuntime] lazy bridge fallback callback threw in ${methodName}.`, error);
    }
}

function _runLazyAppReplay(
    active     : LazyFallbackState,
    methodName : string,
    replay     : () => void,
    onFallback?: () => void,
): void {
    void _ensureLegacyBridgeReady(active).then(ok => {
        if (ok && (UiBridges_AppUiBridge.getBaseHandlerToken() !== active.appToken)) {
            try {
                replay();
            } catch (error) {
                Logger.warn(`[LegacyRuntime] lazy bridge replay threw in AppUiBridge.${methodName}.`, error);
            }
            return;
        }
        if (ok) {
            Logger.warn(`[LegacyRuntime] AppUiBridge base handler was not replaced after legacy load in ${methodName}; skipping replay to prevent recursion.`);
        }
        onFallback?.();
    });
}

async function _runLazyWarReplay(
    active     : LazyFallbackState,
    methodName : string,
    replay     : () => Promise<void>,
): Promise<void> {
    const ok = await _ensureLegacyBridgeReady(active);
    if (ok && (UiBridges_WarUiBridge.getBaseHandlerToken() !== active.warToken)) {
        return replay();
    }
    if (ok) {
        Logger.warn(`[LegacyRuntime] WarUiBridge base handler was not replaced after legacy load in ${methodName}; skipping replay to prevent recursion.`);
    }
    return undefined;
}

export function isLazyBridgeFallbackInstalled(): boolean {
    return _lazyFallbackActive != null;
}

export function installLazyBridgeFallback(): () => void {
    if (_lazyFallbackActive != null) {
        return _lazyFallbackActive.uninstall;
    }

    let isUninstalled = false;
    let isInstalling  = true;

    const state: LazyFallbackState = {
        uninstall : () => {
            if (isUninstalled) {
                return;
            }
            isUninstalled = true;
            if (_lazyFallbackActive === state) {
                _lazyFallbackActive = null;
            }
            if (UiBridges_AppUiBridge.getBaseHandlerToken() === state.appToken) {
                UiBridges_AppUiBridge.clearBaseHandler();
            }
            if (UiBridges_WarUiBridge.getBaseHandlerToken() === state.warToken) {
                UiBridges_WarUiBridge.clearBaseHandler();
            }
        },
        generation   : _resetGeneration,
        appToken     : -1,
        warToken     : -1,
        readyPromise : null,
    };

    const triggerOpenBlockFallback = (): void => {
        void _ensureLegacyBridgeReady(state).then(ok => {
            if (ok && (UiBridges_AppUiBridge.getBaseHandlerToken() === state.appToken)) {
                Logger.warn("[LegacyRuntime] AppUiBridge base handler was not replaced after legacy load in openBlock; skipping replay to prevent recursion.");
            }
        });
    };

    const lazyAppHandler: UiBridges_AppUiBridge.AppUiBridgeHandler = {
        showToast     : text => _runLazyAppReplay(state, "showToast", () => UiBridges_AppUiBridge.showToast(text)),
        showToastLang : textType => _runLazyAppReplay(state, "showToastLang", () => UiBridges_AppUiBridge.showToastLang(textType)),
        showAlert     : options => _runLazyAppReplay(state, "showAlert", () => UiBridges_AppUiBridge.showAlert(options), () => _safeInvokeFallbackCallback("showAlert", options.callbackOnClose ?? options.callback)),
        showConfirm   : options => _runLazyAppReplay(state, "showConfirm", () => UiBridges_AppUiBridge.showConfirm(options), () => _safeInvokeFallbackCallback("showConfirm", options.callbackOnClose ?? options.callbackOnCancel)),
        showError     : content => _runLazyAppReplay(state, "showError", () => UiBridges_AppUiBridge.showError(content)),
        openBlock     : () => {
            if (isInstalling) {
                void Promise.resolve().then(() => {
                    if ((_lazyFallbackActive === state) && (UiBridges_AppUiBridge.getBaseHandlerToken() === state.appToken)) {
                        triggerOpenBlockFallback();
                    }
                });
                return;
            }
            triggerOpenBlockFallback();
        },
        closeBlock                : () => {},
        showHelp                  : options => _runLazyAppReplay(state, "showHelp", () => UiBridges_AppUiBridge.showHelp(options)),
        inputText                 : options => _runLazyAppReplay(state, "inputText", () => UiBridges_AppUiBridge.inputText(options), () => _safeInvokeFallbackCallback("inputText", options.callbackOnCancel)),
        inputInteger              : options => _runLazyAppReplay(state, "inputInteger", () => UiBridges_AppUiBridge.inputInteger(options), () => _safeInvokeFallbackCallback("inputInteger", options.callbackOnCancel)),
        inputNullableInteger      : options => _runLazyAppReplay(state, "inputNullableInteger", () => UiBridges_AppUiBridge.inputNullableInteger(options), () => _safeInvokeFallbackCallback("inputNullableInteger", options.callbackOnCancel)),
        inputShortLangText        : options => _runLazyAppReplay(state, "inputShortLangText", () => UiBridges_AppUiBridge.inputShortLangText(options), () => _safeInvokeFallbackCallback("inputShortLangText", options.callbackOnCancel)),
        inputLanguageText         : options => _runLazyAppReplay(state, "inputLanguageText", () => UiBridges_AppUiBridge.inputLanguageText(options), () => _safeInvokeFallbackCallback("inputLanguageText", options.callbackOnCancel)),
        inputDuration             : options => _runLazyAppReplay(state, "inputDuration", () => UiBridges_AppUiBridge.inputDuration(options), () => _safeInvokeFallbackCallback("inputDuration", options.callbackOnCancel)),
        chooseSingleNumber        : options => _runLazyAppReplay(state, "chooseSingleNumber", () => UiBridges_AppUiBridge.chooseSingleNumber(options), () => _safeInvokeFallbackCallback("chooseSingleNumber", options.callbackOnCancel)),
        chooseMultiNumber         : options => _runLazyAppReplay(state, "chooseMultiNumber", () => UiBridges_AppUiBridge.chooseMultiNumber(options), () => _safeInvokeFallbackCallback("chooseMultiNumber", options.callbackOnCancel)),
        chooseMultiInteger        : options => _runLazyAppReplay(state, "chooseMultiInteger", () => UiBridges_AppUiBridge.chooseMultiInteger(options), () => _safeInvokeFallbackCallback("chooseMultiInteger", options.callbackOnCancel)),
        chooseCoAndColor          : options => _runLazyAppReplay(state, "chooseCoAndColor", () => UiBridges_AppUiBridge.chooseCoAndColor(options), () => _safeInvokeFallbackCallback("chooseCoAndColor", options.callbackOnCancel)),
        chooseSingleMapEditorSlot : options => _runLazyAppReplay(state, "chooseSingleMapEditorSlot", () => UiBridges_AppUiBridge.chooseSingleMapEditorSlot(options), () => _safeInvokeFallbackCallback("chooseSingleMapEditorSlot", options.callbackOnCancel)),
        chooseSingleSkinId        : options => _runLazyAppReplay(state, "chooseSingleSkinId", () => UiBridges_AppUiBridge.chooseSingleSkinId(options), () => _safeInvokeFallbackCallback("chooseSingleSkinId", options.callbackOnCancel)),
        chooseSingleCoId          : options => _runLazyAppReplay(state, "chooseSingleCoId", () => UiBridges_AppUiBridge.chooseSingleCoId(options), () => _safeInvokeFallbackCallback("chooseSingleCoId", options.callbackOnCancel)),
        chooseMultiUnitType       : options => _runLazyAppReplay(state, "chooseMultiUnitType", () => UiBridges_AppUiBridge.chooseMultiUnitType(options), () => _safeInvokeFallbackCallback("chooseMultiUnitType", options.callbackOnCancel)),
        chooseSingleNormalMapId   : options => _runLazyAppReplay(state, "chooseSingleNormalMapId", () => UiBridges_AppUiBridge.chooseSingleNormalMapId(options), () => _safeInvokeFallbackCallback("chooseSingleNormalMapId", options.callbackOnCancel)),
        chooseSingleSpmSaveSlot   : options => _runLazyAppReplay(state, "chooseSingleSpmSaveSlot", () => UiBridges_AppUiBridge.chooseSingleSpmSaveSlot(options), () => _safeInvokeFallbackCallback("chooseSingleSpmSaveSlot", options.callbackOnCancel)),
        showMap                   : options => _runLazyAppReplay(state, "showMap", () => UiBridges_AppUiBridge.showMap(options)),
        showCoInfo                : options => _runLazyAppReplay(state, "showCoInfo", () => UiBridges_AppUiBridge.showCoInfo(options)),
        showUserInfo              : userId => _runLazyAppReplay(state, "showUserInfo", () => UiBridges_AppUiBridge.showUserInfo(userId)),
        isChatPanelOpen           : () => hasHandle() && checkIsLegacyPanelOpen("ChatPanel"),
        openRlwPostBattleConfirm  : () => _runLazyAppReplay(state, "openRlwPostBattleConfirm", () => UiBridges_AppUiBridge.openRlwPostBattleConfirm()),
        openRlwTalentReward       : () => _runLazyAppReplay(state, "openRlwTalentReward", () => UiBridges_AppUiBridge.openRlwTalentReward()),
        openRlwRunSummary         : options => _runLazyAppReplay(state, "openRlwRunSummary", () => UiBridges_AppUiBridge.openRlwRunSummary(options)),
    };

    const lazyWarHandler: UiBridges_WarUiBridge.WarUiBridgeHandler = {
        showBeginTurn       : options => _runLazyWarReplay(state, "showBeginTurn", () => UiBridges_WarUiBridge.showBeginTurn(options)),
        showCaptureProgress : options => _runLazyWarReplay(state, "showCaptureProgress", () => UiBridges_WarUiBridge.showCaptureProgress(options)),
        showBigDialogue     : options => _runLazyWarReplay(state, "showBigDialogue", () => UiBridges_WarUiBridge.showBigDialogue(options)),
        showSmallDialogue   : options => _runLazyWarReplay(state, "showSmallDialogue", () => UiBridges_WarUiBridge.showSmallDialogue(options)),
    };

    _lazyFallbackActive = state;
    try {
        UiBridges_AppUiBridge.setBaseHandler(lazyAppHandler);
        state.appToken = UiBridges_AppUiBridge.getBaseHandlerToken();
        UiBridges_WarUiBridge.setBaseHandler(lazyWarHandler);
        state.warToken = UiBridges_WarUiBridge.getBaseHandlerToken();
    } catch (error) {
        state.uninstall();
        throw error;
    } finally {
        isInstalling = false;
    }

    return state.uninstall;
}

export function getSnapshot(): LegacyRuntimeSnapshot {
    return _snapshot;
}

export function subscribe(listener: LegacyRuntimeListener): () => void {
    const activeListeners = _listeners;
    activeListeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        activeListeners.delete(listener);
    };
}

export function resetForTest(): void {
    const activeFallback = _lazyFallbackActive;
    ++_resetGeneration;
    ++_handleToken;
    _handle                    = null;
    _loader                    = null;
    _loadingPromise            = null;
    _status                    = "idle";
    _lastErrorMessage          = null;
    _revision                  = 0;
    _snapshot                  = _INITIAL_SNAPSHOT;
    _listeners.clear();
    _listeners                 = new Set<LegacyRuntimeListener>();
    _reportedLegacyChunkErrors = new WeakSet<object>();
    _clearLastReportedPrimitiveError();
    activeFallback?.uninstall();
}
