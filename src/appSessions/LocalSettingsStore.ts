import {
    AuxiliaryTypes_ExternalStore,
} from "../internal.ts";

export type LocalSettingsAudioSlice = Readonly<{
    isMainMute   : boolean;
    mainVolume   : number;
    isBgmMute    : boolean;
    bgmVolume    : number;
    isEffectMute : boolean;
    effectVolume : number;
}>;

export type LocalSettingsGraphicsSlice = Readonly<{
    showTileAnimation    : boolean;
    showUnitAnimation    : boolean;
    showWeatherAnimation : boolean;
}>;

export type LocalSettingsReplaySlice = Readonly<{
    pauseTime            : number;
    isShowTurnStartPopup : boolean;
}>;

export type LocalSettingsMapEditorSlice = Readonly<{
    showAutoAdjustToggle    : boolean;
    showExportMapCachePopup : boolean;
}>;

export type LocalSettingsDisplaySlice = Readonly<{
    screenOrientation : number;
    /** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
    stageScale        : number;
}>;

export type LocalSettingsSnapshot = Readonly<{
    audio     : LocalSettingsAudioSlice;
    graphics  : LocalSettingsGraphicsSlice;
    replay    : LocalSettingsReplaySlice;
    mapEditor : LocalSettingsMapEditorSlice;
    display   : LocalSettingsDisplaySlice;
    revision  : number;
}>;

export interface LocalSettingsPatchInput {
    audio?     : Partial<LocalSettingsAudioSlice>;
    graphics?  : Partial<LocalSettingsGraphicsSlice>;
    replay?    : Partial<LocalSettingsReplaySlice>;
    mapEditor? : Partial<LocalSettingsMapEditorSlice>;
    display?   : Partial<LocalSettingsDisplaySlice>;
}

export type LocalSettingsListener = AuxiliaryTypes_ExternalStore.StoreListener<LocalSettingsSnapshot>;

// Literal defaults match LocalData_Storage getters to avoid TDZ/runtime deps.
const _INITIAL_AUDIO: LocalSettingsAudioSlice = Object.freeze({
    isMainMute   : false,
    mainVolume   : 0.25,
    isBgmMute    : false,
    bgmVolume    : 1,
    isEffectMute : false,
    effectVolume : 1,
});

const _INITIAL_GRAPHICS: LocalSettingsGraphicsSlice = Object.freeze({
    showTileAnimation    : true,
    showUnitAnimation    : true,
    showWeatherAnimation : true,
});

const _INITIAL_REPLAY: LocalSettingsReplaySlice = Object.freeze({
    pauseTime            : 500,
    isShowTurnStartPopup : true,
});

const _INITIAL_MAP_EDITOR: LocalSettingsMapEditorSlice = Object.freeze({
    showAutoAdjustToggle    : true,
    showExportMapCachePopup : true,
});

const _INITIAL_DISPLAY: LocalSettingsDisplaySlice = Object.freeze({
    screenOrientation : 0,
    stageScale        : 100,
});

const _INITIAL_SNAPSHOT: LocalSettingsSnapshot = Object.freeze({
    audio     : _INITIAL_AUDIO,
    graphics  : _INITIAL_GRAPHICS,
    replay    : _INITIAL_REPLAY,
    mapEditor : _INITIAL_MAP_EDITOR,
    display   : _INITIAL_DISPLAY,
    revision  : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<LocalSettingsSnapshot>(_INITIAL_SNAPSHOT);

function _normalizeVolume(value: number | undefined, fallback: number): number {
    if (value === undefined || typeof value !== "number" || !Number.isFinite(value)) {
        return fallback;
    }
    const clamped = Math.min(1, Math.max(0, value));
    return clamped === 0 ? 0 : clamped;
}

function _normalizeFiniteNumber(value: number | undefined, fallback: number): number {
    if (value === undefined || typeof value !== "number" || !Number.isFinite(value)) {
        return fallback;
    }
    return value === 0 ? 0 : value;
}

function _resolveAudioSlice(
    prev  : LocalSettingsAudioSlice,
    patch : Partial<LocalSettingsAudioSlice> | undefined,
): LocalSettingsAudioSlice {
    if (patch === undefined) {
        return prev;
    }
    const next: LocalSettingsAudioSlice = {
        isMainMute   : patch.isMainMute ?? prev.isMainMute,
        mainVolume   : _normalizeVolume(patch.mainVolume, prev.mainVolume),
        isBgmMute    : patch.isBgmMute ?? prev.isBgmMute,
        bgmVolume    : _normalizeVolume(patch.bgmVolume, prev.bgmVolume),
        isEffectMute : patch.isEffectMute ?? prev.isEffectMute,
        effectVolume : _normalizeVolume(patch.effectVolume, prev.effectVolume),
    };
    if (AuxiliaryTypes_ExternalStore.shallowEqual(prev, next)) {
        return prev;
    }
    return Object.freeze(next);
}

function _resolveGraphicsSlice(
    prev  : LocalSettingsGraphicsSlice,
    patch : Partial<LocalSettingsGraphicsSlice> | undefined,
): LocalSettingsGraphicsSlice {
    if (patch === undefined) {
        return prev;
    }
    const next: LocalSettingsGraphicsSlice = {
        showTileAnimation    : patch.showTileAnimation ?? prev.showTileAnimation,
        showUnitAnimation    : patch.showUnitAnimation ?? prev.showUnitAnimation,
        showWeatherAnimation : patch.showWeatherAnimation ?? prev.showWeatherAnimation,
    };
    if (AuxiliaryTypes_ExternalStore.shallowEqual(prev, next)) {
        return prev;
    }
    return Object.freeze(next);
}

function _resolveReplaySlice(
    prev  : LocalSettingsReplaySlice,
    patch : Partial<LocalSettingsReplaySlice> | undefined,
): LocalSettingsReplaySlice {
    if (patch === undefined) {
        return prev;
    }
    const next: LocalSettingsReplaySlice = {
        pauseTime            : _normalizeFiniteNumber(patch.pauseTime, prev.pauseTime),
        isShowTurnStartPopup : patch.isShowTurnStartPopup ?? prev.isShowTurnStartPopup,
    };
    if (AuxiliaryTypes_ExternalStore.shallowEqual(prev, next)) {
        return prev;
    }
    return Object.freeze(next);
}

function _resolveMapEditorSlice(
    prev  : LocalSettingsMapEditorSlice,
    patch : Partial<LocalSettingsMapEditorSlice> | undefined,
): LocalSettingsMapEditorSlice {
    if (patch === undefined) {
        return prev;
    }
    const next: LocalSettingsMapEditorSlice = {
        showAutoAdjustToggle    : patch.showAutoAdjustToggle ?? prev.showAutoAdjustToggle,
        showExportMapCachePopup : patch.showExportMapCachePopup ?? prev.showExportMapCachePopup,
    };
    if (AuxiliaryTypes_ExternalStore.shallowEqual(prev, next)) {
        return prev;
    }
    return Object.freeze(next);
}

function _resolveDisplaySlice(
    prev  : LocalSettingsDisplaySlice,
    patch : Partial<LocalSettingsDisplaySlice> | undefined,
): LocalSettingsDisplaySlice {
    if (patch === undefined) {
        return prev;
    }
    const next: LocalSettingsDisplaySlice = {
        screenOrientation : _normalizeFiniteNumber(patch.screenOrientation, prev.screenOrientation),
        stageScale        : _normalizeFiniteNumber(patch.stageScale, prev.stageScale),
    };
    if (AuxiliaryTypes_ExternalStore.shallowEqual(prev, next)) {
        return prev;
    }
    return Object.freeze(next);
}

export function getSnapshot(): LocalSettingsSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: LocalSettingsListener): () => void {
    return _store.subscribe(listener);
}

export function updateSlices(patch: LocalSettingsPatchInput): LocalSettingsSnapshot {
    return _store.update((prev) => {
        const audio     = _resolveAudioSlice(prev.audio, patch.audio);
        const graphics  = _resolveGraphicsSlice(prev.graphics, patch.graphics);
        const replay    = _resolveReplaySlice(prev.replay, patch.replay);
        const mapEditor = _resolveMapEditorSlice(prev.mapEditor, patch.mapEditor);
        const display   = _resolveDisplaySlice(prev.display, patch.display);

        if (
            Object.is(audio, prev.audio)
            && Object.is(graphics, prev.graphics)
            && Object.is(replay, prev.replay)
            && Object.is(mapEditor, prev.mapEditor)
            && Object.is(display, prev.display)
        ) {
            return prev;
        }

        return Object.freeze({
            audio     : audio,
            graphics  : graphics,
            replay    : replay,
            mapEditor : mapEditor,
            display   : display,
            revision  : prev.revision + 1,
        });
    });
}

export function hydrate(snapshot: Omit<LocalSettingsSnapshot, "revision">): LocalSettingsSnapshot {
    return updateSlices(snapshot);
}

export function reset(): LocalSettingsSnapshot {
    return _store.reset(true);
}
