import {
    AppSessions_ClientErrorReporter,
    type UiBridges_PanelOpenDataMap,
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
}
