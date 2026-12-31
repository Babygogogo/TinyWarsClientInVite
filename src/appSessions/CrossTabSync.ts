import {
    AppSessions_AuthController,
    AppSessions_LocalSettingsController,
    type AppSessions_LocalSettingsStore,
    Helpers_AppEnv,
    type Lang_Constants,
    Lang_Utils,
    LocalData_IndexedDbAccessor,
    LocalData_Storage,
    LocalData_Utils,
    Logger,
    Notifications_Dispatcher,
} from "../internal.ts";

export const CROSS_TAB_PROTOCOL_VERSION = 1 as const;
export const CROSS_TAB_CHANNEL_PREFIX   = "tw-cross-tab-sync:";

export type CrossTabMessagePayload =
    | { readonly kind : "sessionChanged" }
    | { readonly kind : "languageChanged"; readonly language : Lang_Constants.LanguageType }
    | { readonly kind : "settingsChanged"; readonly patch : AppSessions_LocalSettingsStore.LocalSettingsPatchInput }
    | { readonly kind : "idbMutated"; readonly event : LocalData_IndexedDbAccessor.IndexedDbMutationEvent }
    | { readonly kind : "autoTourneyNotifiedChanged" };

export interface CrossTabEnvelope {
    readonly v        : typeof CROSS_TAB_PROTOCOL_VERSION;
    readonly senderId : string;
    readonly seq      : number;
    readonly payload  : CrossTabMessagePayload;
}

export interface CrossTabChannelLike {
    onmessage : ((event: { readonly data : unknown }) => void) | null;
    postMessage(message: unknown): void;
    close(): void;
}

export interface CrossTabSyncRuntimeAdapter {
    readonly createChannel       : (name: string) => CrossTabChannelLike | null;
    readonly addStorageListener  : (listener: (event: StorageEvent) => void) => () => void;
    readonly getGameVersion      : () => string;
    readonly getStorageKeyPrefix : () => string;
    readonly scheduleMicrotask   : (callback: () => void) => void;
    readonly createTabId         : () => string;
}

type MutableSettingsPatch = {
    audio?     : Partial<Record<keyof AppSessions_LocalSettingsStore.LocalSettingsAudioSlice, boolean | number>>;
    graphics?  : Partial<Record<keyof AppSessions_LocalSettingsStore.LocalSettingsGraphicsSlice, boolean>>;
    replay?    : Partial<Record<keyof AppSessions_LocalSettingsStore.LocalSettingsReplaySlice, boolean | number>>;
    mapEditor? : Partial<Record<keyof AppSessions_LocalSettingsStore.LocalSettingsMapEditorSlice, boolean>>;
    display?   : Partial<Record<keyof AppSessions_LocalSettingsStore.LocalSettingsDisplaySlice, number>>;
};

type BroadcastChannelCtor = new (name: string) => CrossTabChannelLike;

const _defaultRuntimeAdapter: CrossTabSyncRuntimeAdapter = {
    createChannel : (name) => {
        const ctor = _resolveBroadcastChannelCtor();
        if (ctor == null) {
            return null;
        }
        try {
            return new ctor(name);
        } catch (err) {
            _safeWarn("Failed to create BroadcastChannel:", err);
            return null;
        }
    },
    addStorageListener : (listener) => {
        if ((typeof window === "undefined") || (typeof window.addEventListener !== "function")) {
            return () => {};
        }
        window.addEventListener("storage", listener);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            if (typeof window.removeEventListener === "function") {
                window.removeEventListener("storage", listener);
            }
        };
    },
    getGameVersion      : () => Helpers_AppEnv.getGameVersion(),
    getStorageKeyPrefix : () => LocalData_Utils.getKeyPrefix(),
    scheduleMicrotask   : (callback) => {
        if (typeof globalThis.queueMicrotask === "function") {
            globalThis.queueMicrotask(callback);
        } else {
            void Promise.resolve().then(callback);
        }
    },
    createTabId : () => {
        const cryptoObj = globalThis.crypto as (Crypto | undefined);
        if ((cryptoObj != null) && (typeof cryptoObj.randomUUID === "function")) {
            try {
                return cryptoObj.randomUUID();
            } catch {
                // fall through to pseudo-random id
            }
        }
        return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    },
};

const _SESSION_SYNC_KEY_SET = new Set<string>(LocalData_Storage.SESSION_SYNC_KEYS);
const _LOCAL_SETTINGS_KEY_TO_SLICE: ReadonlyMap<string, LocalData_Storage.LocalSettingsSyncSlice> = _buildSettingsKeyToSliceMap();

let _runtimeAdapter: CrossTabSyncRuntimeAdapter                    = _defaultRuntimeAdapter;
let _uninstall: (() => void) | null                                = null;
let _activeChannel: CrossTabChannelLike | null                     = null;
let _tabId                                                         = "";
let _seq                                                           = 0;
let _applyingRemoteDepth                                           = 0;
let _lifecycleGeneration                                           = 0;
let _pendingFlushScheduled                                         = false;
let _pendingSessionChanged                                         = false;
let _pendingLanguage: Lang_Constants.LanguageType | null           = null;
let _pendingSettingsPatch: MutableSettingsPatch | null             = null;
let _pendingAutoTourneyNotifiedChanged                             = false;

function _buildSettingsKeyToSliceMap(): Map<string, LocalData_Storage.LocalSettingsSyncSlice> {
    const map = new Map<string, LocalData_Storage.LocalSettingsSyncSlice>();
    const bySlice = LocalData_Storage.LOCAL_SETTINGS_SYNC_KEYS_BY_SLICE;
    const slices = Object.keys(bySlice) as LocalData_Storage.LocalSettingsSyncSlice[];
    for (const slice of slices) {
        for (const key of bySlice[slice]) {
            map.set(key, slice);
        }
    }
    return map;
}

function _resolveBroadcastChannelCtor(): BroadcastChannelCtor | null {
    const winCtor = (typeof window !== "undefined")
        ? (window as unknown as { BroadcastChannel? : unknown }).BroadcastChannel
        : undefined;
    if (typeof winCtor === "function") {
        return winCtor as BroadcastChannelCtor;
    }
    const globalCtor = (globalThis as unknown as { BroadcastChannel? : unknown }).BroadcastChannel;
    if (typeof globalCtor === "function") {
        return globalCtor as BroadcastChannelCtor;
    }
    return null;
}

function _safeWarn(message: string, err?: unknown): void {
    try {
        if (err !== undefined) {
            Logger.warn(message, err);
        } else {
            Logger.warn(message);
        }
    } catch {
        // ignore logging failures in minimal environments
    }
}

function _isPlainObject(value: unknown): value is Record<string, unknown> {
    return (typeof value === "object") && (value !== null) && (!Array.isArray(value));
}

function _isFiniteNumber(value: unknown): value is number {
    return (typeof value === "number") && Number.isFinite(value);
}

function _clearPendingBroadcasts(): void {
    _pendingFlushScheduled = false;
    _pendingSessionChanged = false;
    _pendingLanguage = null;
    _pendingSettingsPatch = null;
    _pendingAutoTourneyNotifiedChanged = false;
}

function _runWithRemoteGuard(fn: () => void): void {
    ++_applyingRemoteDepth;
    try {
        fn();
    } finally {
        --_applyingRemoteDepth;
    }
}

function _readSettingKeyPatch(logicalKey: string): MutableSettingsPatch | null {
    const keys = LocalData_Storage.LOCAL_SETTINGS_SYNC_KEYS_BY_SLICE;
    switch (logicalKey) {
        case keys.audio[0]:
            return { audio : { isMainMute : LocalData_Storage.getIsSoundMainMute() } };
        case keys.audio[1]:
            return { audio : { mainVolume : LocalData_Storage.getSoundMainVolume() } };
        case keys.audio[2]:
            return { audio : { isBgmMute : LocalData_Storage.getIsSoundBgmMute() } };
        case keys.audio[3]:
            return { audio : { bgmVolume : LocalData_Storage.getSoundBgmVolume() } };
        case keys.audio[4]:
            return { audio : { isEffectMute : LocalData_Storage.getIsSoundEffectMute() } };
        case keys.audio[5]:
            return { audio : { effectVolume : LocalData_Storage.getSoundEffectVolume() } };
        case keys.graphics[0]:
            return { graphics : { showTileAnimation : LocalData_Storage.getShowTileAnimation() } };
        case keys.graphics[1]:
            return { graphics : { showUnitAnimation : LocalData_Storage.getShowUnitAnimation() } };
        case keys.graphics[2]:
            return { graphics : { showWeatherAnimation : LocalData_Storage.getShowWeatherAnimation() } };
        case keys.replay[0]:
            return { replay : { pauseTime : LocalData_Storage.getReplayPauseTime() } };
        case keys.replay[1]:
            return { replay : { isShowTurnStartPopup : LocalData_Storage.getIsShowReplayTurnStartPopup() } };
        case keys.mapEditor[0]:
            return { mapEditor : { showAutoAdjustToggle : LocalData_Storage.getShowMapEditorAutoAdjustToggle() } };
        case keys.mapEditor[1]:
            return { mapEditor : { showExportMapCachePopup : LocalData_Storage.getShowExportMapCachePopup() } };
        case keys.display[0]:
            return { display : { screenOrientation : LocalData_Storage.getScreenOrientation() } };
        case keys.display[1]:
            return { display : { stageScale : LocalData_Storage.getStageScale() } };
        default:
            return null;
    }
}

function _readSettingsSlicePatch(
    slice: LocalData_Storage.LocalSettingsSyncSlice,
): AppSessions_LocalSettingsStore.LocalSettingsPatchInput {
    switch (slice) {
        case "audio":
            return {
                audio : {
                    isMainMute   : LocalData_Storage.getIsSoundMainMute(),
                    mainVolume   : LocalData_Storage.getSoundMainVolume(),
                    isBgmMute    : LocalData_Storage.getIsSoundBgmMute(),
                    bgmVolume    : LocalData_Storage.getSoundBgmVolume(),
                    isEffectMute : LocalData_Storage.getIsSoundEffectMute(),
                    effectVolume : LocalData_Storage.getSoundEffectVolume(),
                },
            };
        case "graphics":
            return {
                graphics : {
                    showTileAnimation    : LocalData_Storage.getShowTileAnimation(),
                    showUnitAnimation    : LocalData_Storage.getShowUnitAnimation(),
                    showWeatherAnimation : LocalData_Storage.getShowWeatherAnimation(),
                },
            };
        case "replay":
            return {
                replay : {
                    pauseTime            : LocalData_Storage.getReplayPauseTime(),
                    isShowTurnStartPopup : LocalData_Storage.getIsShowReplayTurnStartPopup(),
                },
            };
        case "mapEditor":
            return {
                mapEditor : {
                    showAutoAdjustToggle    : LocalData_Storage.getShowMapEditorAutoAdjustToggle(),
                    showExportMapCachePopup : LocalData_Storage.getShowExportMapCachePopup(),
                },
            };
        case "display":
            return {
                display : {
                    screenOrientation : LocalData_Storage.getScreenOrientation(),
                    stageScale        : LocalData_Storage.getStageScale(),
                },
            };
    }
}

function _readAllSettingsFromStorage(): AppSessions_LocalSettingsStore.LocalSettingsPatchInput {
    return {
        audio     : _readSettingsSlicePatch("audio").audio,
        graphics  : _readSettingsSlicePatch("graphics").graphics,
        replay    : _readSettingsSlicePatch("replay").replay,
        mapEditor : _readSettingsSlicePatch("mapEditor").mapEditor,
        display   : _readSettingsSlicePatch("display").display,
    };
}

function _mergeSettingsPatch(target: MutableSettingsPatch, incoming: MutableSettingsPatch): void {
    if (incoming.audio != null) {
        target.audio = { ...(target.audio ?? {}), ...incoming.audio };
    }
    if (incoming.graphics != null) {
        target.graphics = { ...(target.graphics ?? {}), ...incoming.graphics };
    }
    if (incoming.replay != null) {
        target.replay = { ...(target.replay ?? {}), ...incoming.replay };
    }
    if (incoming.mapEditor != null) {
        target.mapEditor = { ...(target.mapEditor ?? {}), ...incoming.mapEditor };
    }
    if (incoming.display != null) {
        target.display = { ...(target.display ?? {}), ...incoming.display };
    }
}

function _parseSliceFields<T extends Record<string, "boolean" | "number">>(
    rawSlice: unknown,
    schema: T,
): { readonly parsed : Record<string, boolean | number>; readonly count : number } | null {
    if (!_isPlainObject(rawSlice)) {
        return null;
    }
    const parsed: Record<string, boolean | number> = {};
    let count = 0;
    for (const key of Object.keys(schema)) {
        if (!(key in rawSlice)) {
            continue;
        }
        const value = rawSlice[key];
        if (value === undefined) {
            continue;
        }
        const expectedType = schema[key];
        if (expectedType === "boolean") {
            if (typeof value !== "boolean") {
                return null;
            }
            parsed[key] = value;
            ++count;
        } else {
            if (!_isFiniteNumber(value)) {
                return null;
            }
            parsed[key] = value;
            ++count;
        }
    }
    return {
        parsed : parsed,
        count  : count,
    };
}

const _AUDIO_PATCH_SCHEMA = {
    isMainMute   : "boolean",
    mainVolume   : "number",
    isBgmMute    : "boolean",
    bgmVolume    : "number",
    isEffectMute : "boolean",
    effectVolume : "number",
} as const;

const _GRAPHICS_PATCH_SCHEMA = {
    showTileAnimation    : "boolean",
    showUnitAnimation    : "boolean",
    showWeatherAnimation : "boolean",
} as const;

const _REPLAY_PATCH_SCHEMA = {
    pauseTime            : "number",
    isShowTurnStartPopup : "boolean",
} as const;

const _MAP_EDITOR_PATCH_SCHEMA = {
    showAutoAdjustToggle    : "boolean",
    showExportMapCachePopup : "boolean",
} as const;

const _DISPLAY_PATCH_SCHEMA = {
    screenOrientation : "number",
    stageScale        : "number",
} as const;

function _parseSettingsPatch(rawPatch: unknown): AppSessions_LocalSettingsStore.LocalSettingsPatchInput | null {
    if (!_isPlainObject(rawPatch)) {
        return null;
    }

    const patch: MutableSettingsPatch = {};
    let totalFields = 0;

    if (("audio" in rawPatch) && (rawPatch.audio !== undefined)) {
        const res = _parseSliceFields(rawPatch.audio, _AUDIO_PATCH_SCHEMA);
        if (res == null) {
            return null;
        }
        if (res.count > 0) {
            patch.audio = res.parsed;
            totalFields += res.count;
        }
    }
    if (("graphics" in rawPatch) && (rawPatch.graphics !== undefined)) {
        const res = _parseSliceFields(rawPatch.graphics, _GRAPHICS_PATCH_SCHEMA);
        if (res == null) {
            return null;
        }
        if (res.count > 0) {
            patch.graphics = res.parsed as MutableSettingsPatch["graphics"];
            totalFields += res.count;
        }
    }
    if (("replay" in rawPatch) && (rawPatch.replay !== undefined)) {
        const res = _parseSliceFields(rawPatch.replay, _REPLAY_PATCH_SCHEMA);
        if (res == null) {
            return null;
        }
        if (res.count > 0) {
            patch.replay = res.parsed;
            totalFields += res.count;
        }
    }
    if (("mapEditor" in rawPatch) && (rawPatch.mapEditor !== undefined)) {
        const res = _parseSliceFields(rawPatch.mapEditor, _MAP_EDITOR_PATCH_SCHEMA);
        if (res == null) {
            return null;
        }
        if (res.count > 0) {
            patch.mapEditor = res.parsed as MutableSettingsPatch["mapEditor"];
            totalFields += res.count;
        }
    }
    if (("display" in rawPatch) && (rawPatch.display !== undefined)) {
        const res = _parseSliceFields(rawPatch.display, _DISPLAY_PATCH_SCHEMA);
        if (res == null) {
            return null;
        }
        if (res.count > 0) {
            patch.display = res.parsed as MutableSettingsPatch["display"];
            totalFields += res.count;
        }
    }

    if (totalFields === 0) {
        return null;
    }
    return patch as AppSessions_LocalSettingsStore.LocalSettingsPatchInput;
}

function _parseIdbMutationEvent(rawEvent: unknown): LocalData_IndexedDbAccessor.IndexedDbMutationEvent | null {
    if (!_isPlainObject(rawEvent)) {
        return null;
    }
    const storeKind = rawEvent.storeKind;
    const storeName = rawEvent.storeName;
    const op = rawEvent.op;
    if ((storeKind !== "store1") && (storeKind !== "store2")) {
        return null;
    }
    if ((typeof storeName !== "string") || (storeName.length === 0)) {
        return null;
    }

    if (op === "all") {
        return {
            storeKind : storeKind,
            storeName : storeName,
            op        : "all",
        };
    }

    if ((storeKind === "store1") && (op === "keys")) {
        const rawKeys = rawEvent.keys;
        if (!Array.isArray(rawKeys)) {
            return null;
        }
        const keys: (string | number)[] = [];
        for (const item of rawKeys) {
            if ((typeof item === "string") || _isFiniteNumber(item)) {
                keys.push(item);
            } else {
                return null;
            }
        }
        return {
            storeKind : "store1",
            storeName : storeName,
            op        : "keys",
            keys      : keys,
        };
    }

    if ((storeKind === "store2") && (op === "keyPairs")) {
        const rawPairs = rawEvent.keyPairs;
        if (!Array.isArray(rawPairs)) {
            return null;
        }
        const keyPairs: (readonly [number, number])[] = [];
        for (const item of rawPairs) {
            if (Array.isArray(item) && (item.length === 2) && _isFiniteNumber(item[0]) && _isFiniteNumber(item[1])) {
                keyPairs.push([item[0], item[1]]);
            } else {
                return null;
            }
        }
        return {
            storeKind : "store2",
            storeName : storeName,
            op        : "keyPairs",
            keyPairs  : keyPairs,
        };
    }

    if ((storeKind === "store2") && (op === "key1")) {
        if (!_isFiniteNumber(rawEvent.key1)) {
            return null;
        }
        return {
            storeKind : "store2",
            storeName : storeName,
            op        : "key1",
            key1      : rawEvent.key1,
        };
    }

    return null;
}

function _parseEnvelope(raw: unknown): CrossTabEnvelope | null {
    if (!_isPlainObject(raw)) {
        return null;
    }
    if (raw.v !== CROSS_TAB_PROTOCOL_VERSION) {
        return null;
    }
    if ((typeof raw.senderId !== "string") || (raw.senderId.length === 0)) {
        return null;
    }
    if (!_isFiniteNumber(raw.seq)) {
        return null;
    }
    if (!_isPlainObject(raw.payload)) {
        return null;
    }

    const kind = raw.payload.kind;
    let payload: CrossTabMessagePayload | null = null;
    if (kind === "sessionChanged") {
        payload = { kind : "sessionChanged" };
    } else if (kind === "languageChanged") {
        const language = raw.payload.language;
        if ((typeof language === "number") && Lang_Utils.checkIsValidLanguageType(language)) {
            payload = {
                kind     : "languageChanged",
                language : language as Lang_Constants.LanguageType,
            };
        }
    } else if (kind === "settingsChanged") {
        const patch = _parseSettingsPatch(raw.payload.patch);
        if (patch != null) {
            payload = {
                kind  : "settingsChanged",
                patch : patch,
            };
        }
    } else if (kind === "idbMutated") {
        const event = _parseIdbMutationEvent(raw.payload.event);
        if (event != null) {
            payload = {
                kind  : "idbMutated",
                event : event,
            };
        }
    } else if (kind === "autoTourneyNotifiedChanged") {
        payload = { kind : "autoTourneyNotifiedChanged" };
    }

    if (payload == null) {
        return null;
    }

    return {
        v        : CROSS_TAB_PROTOCOL_VERSION,
        senderId : raw.senderId,
        seq      : raw.seq,
        payload  : payload,
    };
}

function _postEnvelope(payload: CrossTabMessagePayload): void {
    const channel = _activeChannel;
    if (channel == null) {
        return;
    }
    const envelope: CrossTabEnvelope = {
        v        : CROSS_TAB_PROTOCOL_VERSION,
        senderId : getTabId(),
        seq      : ++_seq,
        payload  : payload,
    };
    try {
        channel.postMessage(envelope);
    } catch (err) {
        _safeWarn(`CrossTabSync failed to post [${payload.kind}] message.`, err);
    }
}

function _flushPendingBroadcasts(): void {
    const sessionChanged = _pendingSessionChanged;
    const language = _pendingLanguage;
    const settingsPatch = _pendingSettingsPatch;
    const autoTourneyNotifiedChanged = _pendingAutoTourneyNotifiedChanged;
    _clearPendingBroadcasts();

    if (sessionChanged) {
        AppSessions_AuthController.syncFromStorage();
        _postEnvelope({ kind : "sessionChanged" });
    }
    if (language !== null) {
        _postEnvelope({
            kind     : "languageChanged",
            language : language,
        });
    }
    if (settingsPatch != null) {
        _postEnvelope({
            kind  : "settingsChanged",
            patch : settingsPatch as AppSessions_LocalSettingsStore.LocalSettingsPatchInput,
        });
    }
    if (autoTourneyNotifiedChanged) {
        _postEnvelope({ kind : "autoTourneyNotifiedChanged" });
    }
}

function _scheduleFlush(): void {
    if (_pendingFlushScheduled) {
        return;
    }
    _pendingFlushScheduled = true;
    const generation = _lifecycleGeneration;
    _runtimeAdapter.scheduleMicrotask(() => {
        if ((generation !== _lifecycleGeneration) || (!isInstalled())) {
            return;
        }
        _flushPendingBroadcasts();
    });
}

function _handleLocalKeyWrite(event: LocalData_Storage.LocalKeyWriteEvent): void {
    if ((!isInstalled()) || (_applyingRemoteDepth > 0)) {
        return;
    }

    if (_SESSION_SYNC_KEY_SET.has(event.key)) {
        _pendingSessionChanged = true;
        _scheduleFlush();
        return;
    }

    if (event.key === LocalData_Storage.LANGUAGE_SYNC_KEY) {
        _pendingLanguage = LocalData_Storage.getLanguageType();
        _scheduleFlush();
        return;
    }

    if (event.key.startsWith(LocalData_Storage.AUTO_TOURNEY_NOTIFICATION_SYNC_KEY_PREFIX)) {
        _pendingAutoTourneyNotifiedChanged = true;
        _scheduleFlush();
        return;
    }

    if (_LOCAL_SETTINGS_KEY_TO_SLICE.has(event.key)) {
        const keyPatch = _readSettingKeyPatch(event.key);
        if (keyPatch != null) {
            if (_pendingSettingsPatch == null) {
                _pendingSettingsPatch = {};
            }
            _mergeSettingsPatch(_pendingSettingsPatch, keyPatch);
            _scheduleFlush();
        }
    }
}

function _handleIdbMutation(event: LocalData_IndexedDbAccessor.IndexedDbMutationEvent): void {
    if ((!isInstalled()) || (_applyingRemoteDepth > 0)) {
        return;
    }
    _postEnvelope({
        kind  : "idbMutated",
        event : event,
    });
}

function _handleChannelMessage(event: { readonly data : unknown }): void {
    if (!isInstalled()) {
        return;
    }
    const envelope = _parseEnvelope(event?.data);
    if (envelope == null) {
        _safeWarn("CrossTabSync ignored malformed BroadcastChannel message.");
        return;
    }
    if (envelope.senderId === getTabId()) {
        return;
    }

    _runWithRemoteGuard(() => {
        switch (envelope.payload.kind) {
            case "sessionChanged":
                AppSessions_AuthController.syncFromStorage();
                break;
            case "languageChanged":
                void Lang_Utils.applyRemoteLanguageType(envelope.payload.language);
                break;
            case "settingsChanged":
                AppSessions_LocalSettingsController.applyRemoteSettings(envelope.payload.patch);
                break;
            case "idbMutated":
                LocalData_Storage.invalidateIdbStoreCache(envelope.payload.event);
                break;
            case "autoTourneyNotifiedChanged":
                Notifications_Dispatcher.dispatch("AutoTourneyRegistrationNotifiedChanged");
                break;
        }
    });
}

function _handleStorageEvent(event: StorageEvent): void {
    if (!isInstalled()) {
        return;
    }

    if (event.key === null) {
        _runWithRemoteGuard(() => {
            AppSessions_AuthController.syncFromStorage();
            void Lang_Utils.applyRemoteLanguageType(LocalData_Storage.getLanguageType());
            AppSessions_LocalSettingsController.applyRemoteSettings(_readAllSettingsFromStorage());
            Notifications_Dispatcher.dispatch("AutoTourneyRegistrationNotifiedChanged");
        });
        return;
    }

    if (typeof event.key !== "string") {
        return;
    }

    const prefix = _runtimeAdapter.getStorageKeyPrefix();
    if (!event.key.startsWith(prefix)) {
        return;
    }

    const logicalKey = event.key.slice(prefix.length);
    _runWithRemoteGuard(() => {
        if (_SESSION_SYNC_KEY_SET.has(logicalKey)) {
            AppSessions_AuthController.syncFromStorage();
            return;
        }
        if (logicalKey === LocalData_Storage.LANGUAGE_SYNC_KEY) {
            void Lang_Utils.applyRemoteLanguageType(LocalData_Storage.getLanguageType());
            return;
        }
        if (logicalKey.startsWith(LocalData_Storage.AUTO_TOURNEY_NOTIFICATION_SYNC_KEY_PREFIX)) {
            Notifications_Dispatcher.dispatch("AutoTourneyRegistrationNotifiedChanged");
            return;
        }
        const slice = _LOCAL_SETTINGS_KEY_TO_SLICE.get(logicalKey);
        if (slice != null) {
            AppSessions_LocalSettingsController.applyRemoteSettings(_readSettingsSlicePatch(slice));
        }
    });
}

export function getTabId(): string {
    if (_tabId.length === 0) {
        _tabId = _runtimeAdapter.createTabId();
    }
    return _tabId;
}

export function isInstalled(): boolean {
    return _uninstall != null;
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    getTabId();
    const channelName = `${CROSS_TAB_CHANNEL_PREFIX}${_runtimeAdapter.getGameVersion()}`;
    const channel = _runtimeAdapter.createChannel(channelName);
    _activeChannel = channel;
    if (channel != null) {
        channel.onmessage = _handleChannelMessage;
    }

    const removeStorageListener = _runtimeAdapter.addStorageListener(_handleStorageEvent);
    const unsubscribeLocalKeyWrite = LocalData_Storage.subscribeLocalKeyWrite(_handleLocalKeyWrite);
    const unsubscribeIdbMutation = LocalData_IndexedDbAccessor.subscribeMutation(_handleIdbMutation);

    const uninstall = (): void => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        ++_lifecycleGeneration;
        _clearPendingBroadcasts();

        unsubscribeIdbMutation();
        unsubscribeLocalKeyWrite();
        removeStorageListener();

        if (_activeChannel === channel) {
            _activeChannel = null;
        }
        if (channel != null) {
            channel.onmessage = null;
            try {
                channel.close();
            } catch (err) {
                _safeWarn("CrossTabSync failed to close BroadcastChannel.", err);
            }
        }
    };

    _uninstall = uninstall;
    return uninstall;
}

export function setRuntimeAdapterForTest(adapter: Partial<CrossTabSyncRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter != null
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    _uninstall?.();
    ++_lifecycleGeneration;
    _clearPendingBroadcasts();
    _applyingRemoteDepth = 0;
    _seq = 0;
    _tabId = "";
    _runtimeAdapter = _defaultRuntimeAdapter;
}
