import {
    AuxiliaryTypes_ExternalStore,
    type GameConfigs_Provider,
    Lang_Constants,
} from "../internal.ts";

export type NetworkStatus =
    | "idle"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "disconnected";

export type DisconnectReason =
    | "none"
    | "serverMaintenance";

export type HealthProbeStatus =
    | "idle"
    | "probing"
    | "pausedHidden"
    | "ready";

export type ClientCompatibilityStatus =
    | "ok"
    | "updateRecommended";

export type ClientCompatibilityReason =
    | "none"
    | "minClientVersion"
    | "protocolVersionMismatch";

export type NetworkSnapshot = Readonly<{
    status                    : NetworkStatus;
    isConnected               : boolean;
    canAutoReconnect          : boolean;
    reconnectAttemptCount     : number;
    nextRetryDelayMs          : number | null;
    hasEverConnected          : boolean;
    disconnectReason          : DisconnectReason;
    healthProbeStatus         : HealthProbeStatus;
    nextHealthProbeDelayMs    : number | null;
    clientCompatibilityStatus : ClientCompatibilityStatus;
    clientCompatibilityReason : ClientCompatibilityReason;
    requiredMinClientVersion  : string | null;
    serverProtocolVersion     : number | null;
    disabledReactSlices       : readonly string[];
    maintenanceNotice         : GameConfigs_Provider.HttpBootstrapMaintenanceNotice | null;
    revision                  : number;
}>;

export type NetworkStatePatch = Partial<Omit<NetworkSnapshot, "revision">>;

export type NetworkListener = AuxiliaryTypes_ExternalStore.StoreListener<NetworkSnapshot>;

const _EMPTY_DISABLED_REACT_SLICES: readonly string[] = Object.freeze([]);

const _INITIAL_SNAPSHOT: NetworkSnapshot = Object.freeze({
    status                    : "idle",
    isConnected               : false,
    canAutoReconnect          : true,
    reconnectAttemptCount     : 0,
    nextRetryDelayMs          : null,
    hasEverConnected          : false,
    disconnectReason          : "none",
    healthProbeStatus         : "idle",
    nextHealthProbeDelayMs    : null,
    clientCompatibilityStatus : "ok",
    clientCompatibilityReason : "none",
    requiredMinClientVersion  : null,
    serverProtocolVersion     : null,
    disabledReactSlices       : _EMPTY_DISABLED_REACT_SLICES,
    maintenanceNotice         : null,
    revision                  : 0,
});

function _areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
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

function _areMaintenanceNoticesEqual(
    a : GameConfigs_Provider.HttpBootstrapMaintenanceNotice | null,
    b : GameConfigs_Provider.HttpBootstrapMaintenanceNotice | null,
): boolean {
    if (Object.is(a, b)) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return Object.is(a.messageZh, b.messageZh)
        && Object.is(a.messageEn, b.messageEn)
        && Object.is(a.messageEs, b.messageEs)
        && Object.is(a.estimatedEndTimestamp, b.estimatedEndTimestamp);
}

function _pickFirstNonEmptyText(candidates: readonly string[]): string | null {
    for (const candidate of candidates) {
        if (typeof candidate === "string") {
            const trimmed = candidate.trim();
            if (trimmed.length > 0) {
                return trimmed;
            }
        }
    }
    return null;
}

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<NetworkSnapshot>(_INITIAL_SNAPSHOT);

export function getSnapshot(): NetworkSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: NetworkListener): () => void {
    return _store.subscribe(listener);
}

export function updateState(patch: NetworkStatePatch): NetworkSnapshot {
    return _store.update((prev) => {
        const status                    = patch.status !== undefined ? patch.status : prev.status;
        const isConnected               = patch.isConnected !== undefined ? patch.isConnected : prev.isConnected;
        const canAutoReconnect          = patch.canAutoReconnect !== undefined ? patch.canAutoReconnect : prev.canAutoReconnect;
        const reconnectAttemptCount     = patch.reconnectAttemptCount !== undefined ? patch.reconnectAttemptCount : prev.reconnectAttemptCount;
        const nextRetryDelayMs          = patch.nextRetryDelayMs !== undefined ? patch.nextRetryDelayMs : prev.nextRetryDelayMs;
        const hasEverConnected          = patch.hasEverConnected !== undefined ? patch.hasEverConnected : prev.hasEverConnected;
        const disconnectReason          = patch.disconnectReason !== undefined ? patch.disconnectReason : prev.disconnectReason;
        const healthProbeStatus         = patch.healthProbeStatus !== undefined ? patch.healthProbeStatus : prev.healthProbeStatus;
        const nextHealthProbeDelayMs    = patch.nextHealthProbeDelayMs !== undefined ? patch.nextHealthProbeDelayMs : prev.nextHealthProbeDelayMs;
        const clientCompatibilityStatus = patch.clientCompatibilityStatus !== undefined ? patch.clientCompatibilityStatus : prev.clientCompatibilityStatus;
        const clientCompatibilityReason = patch.clientCompatibilityReason !== undefined ? patch.clientCompatibilityReason : prev.clientCompatibilityReason;
        const requiredMinClientVersion  = patch.requiredMinClientVersion !== undefined ? patch.requiredMinClientVersion : prev.requiredMinClientVersion;
        const serverProtocolVersion     = patch.serverProtocolVersion !== undefined ? patch.serverProtocolVersion : prev.serverProtocolVersion;
        const disabledReactSlices       = patch.disabledReactSlices === undefined
            ? prev.disabledReactSlices
            : (_areStringArraysEqual(prev.disabledReactSlices, patch.disabledReactSlices)
                ? prev.disabledReactSlices
                : (patch.disabledReactSlices.length === 0
                    ? _EMPTY_DISABLED_REACT_SLICES
                    : Object.freeze([...patch.disabledReactSlices])));
        const maintenanceNotice         = patch.maintenanceNotice === undefined
            ? prev.maintenanceNotice
            : (_areMaintenanceNoticesEqual(prev.maintenanceNotice, patch.maintenanceNotice)
                ? prev.maintenanceNotice
                : (patch.maintenanceNotice === null
                    ? null
                    : Object.freeze({
                        messageZh             : patch.maintenanceNotice.messageZh,
                        messageEn             : patch.maintenanceNotice.messageEn,
                        messageEs             : patch.maintenanceNotice.messageEs,
                        estimatedEndTimestamp : patch.maintenanceNotice.estimatedEndTimestamp,
                    })));

        if (
            Object.is(status, prev.status)
            && Object.is(isConnected, prev.isConnected)
            && Object.is(canAutoReconnect, prev.canAutoReconnect)
            && Object.is(reconnectAttemptCount, prev.reconnectAttemptCount)
            && Object.is(nextRetryDelayMs, prev.nextRetryDelayMs)
            && Object.is(hasEverConnected, prev.hasEverConnected)
            && Object.is(disconnectReason, prev.disconnectReason)
            && Object.is(healthProbeStatus, prev.healthProbeStatus)
            && Object.is(nextHealthProbeDelayMs, prev.nextHealthProbeDelayMs)
            && Object.is(clientCompatibilityStatus, prev.clientCompatibilityStatus)
            && Object.is(clientCompatibilityReason, prev.clientCompatibilityReason)
            && Object.is(requiredMinClientVersion, prev.requiredMinClientVersion)
            && Object.is(serverProtocolVersion, prev.serverProtocolVersion)
            && Object.is(disabledReactSlices, prev.disabledReactSlices)
            && Object.is(maintenanceNotice, prev.maintenanceNotice)
        ) {
            return prev;
        }

        return Object.freeze({
            status                    : status,
            isConnected               : isConnected,
            canAutoReconnect          : canAutoReconnect,
            reconnectAttemptCount     : reconnectAttemptCount,
            nextRetryDelayMs          : nextRetryDelayMs,
            hasEverConnected          : hasEverConnected,
            disconnectReason          : disconnectReason,
            healthProbeStatus         : healthProbeStatus,
            nextHealthProbeDelayMs    : nextHealthProbeDelayMs,
            clientCompatibilityStatus : clientCompatibilityStatus,
            clientCompatibilityReason : clientCompatibilityReason,
            requiredMinClientVersion  : requiredMinClientVersion,
            serverProtocolVersion     : serverProtocolVersion,
            disabledReactSlices       : disabledReactSlices,
            maintenanceNotice         : maintenanceNotice,
            revision                  : prev.revision + 1,
        });
    });
}

export function selectMaintenanceNoticeText(
    snapshot     : NetworkSnapshot,
    languageType : Lang_Constants.LanguageType,
): string | null {
    const notice = snapshot?.maintenanceNotice;
    if (notice == null) {
        return null;
    }

    if (languageType === Lang_Constants.LanguageType.Chinese) {
        return _pickFirstNonEmptyText([notice.messageZh, notice.messageEn, notice.messageEs]);
    }
    if (languageType === Lang_Constants.LanguageType.Spanish) {
        return _pickFirstNonEmptyText([notice.messageEs, notice.messageEn, notice.messageZh]);
    }
    return _pickFirstNonEmptyText([notice.messageEn, notice.messageZh, notice.messageEs]);
}

export function reset(): NetworkSnapshot {
    return _store.reset(true);
}
