import {
    AuxiliaryTypes_ExternalStore,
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
    revision                  : number;
}>;

export type NetworkStatePatch = Partial<Omit<NetworkSnapshot, "revision">>;

export type NetworkListener = AuxiliaryTypes_ExternalStore.StoreListener<NetworkSnapshot>;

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
    revision                  : 0,
});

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
            revision                  : prev.revision + 1,
        });
    });
}

export function reset(): NetworkSnapshot {
    return _store.reset(true);
}
