import {
    AppSessions_LocalSettingsStore,
    Common_Model_CommonModel,
    Helpers_AppEnv,
    LocalData_Storage,
    Notifications_Dispatcher,
    Sounds_SoundPlayer,
} from "../internal.ts";

export interface AudioWriteOptions {
    /** Defaults to true; pass false during high-frequency slider drags to skip storage writes. */
    readonly persist?: boolean;
}

export type StageScaleApplier = (scale: number) => void;

export interface LocalSettingsControllerRuntimeAdapter {
    setShowTileAnimationStore        : (show: boolean) => void;
    setShowUnitAnimationStore        : (show: boolean) => void;
    setShowWeatherAnimationStore     : (show: boolean) => void;
    startTileAnimationTick           : () => void;
    stopTileAnimationTick            : () => void;
    startUnitAnimationTick           : () => void;
    stopUnitAnimationTick            : () => void;
    dispatchWeatherAnimationChanged  : () => void;
    setMainMute                      : (isMute: boolean) => void;
    setMainVolume                    : (volume: number) => void;
    setBgmMute                       : (isMute: boolean) => void;
    setBgmVolume                     : (volume: number) => void;
    setEffectMute                    : (isMute: boolean) => void;
    setEffectVolume                  : (volume: number) => void;
    persistMainMute                  : () => void;
    persistMainVolume                : () => void;
    persistBgmMute                   : () => void;
    persistBgmVolume                 : () => void;
    persistEffectMute                : () => void;
    persistEffectVolume              : () => void;
    setReplayPauseTimeStore          : (pauseTime: number) => void;
    setShowReplayTurnStartPopupStore : (isShow: boolean) => void;
    setShowAutoAdjustToggleStore     : (show: boolean) => void;
    dispatchAutoAdjustToggleChanged  : () => void;
    setShowExportMapCachePopupStore  : (show: boolean) => void;
    setScreenOrientationStore        : (orientation: number) => void;
    applyApkScreenOrientation        : (orientation: number) => void;
    setStageScaleStore               : (scale: number) => void;
    getConfirmedStageScale           : () => number;
}

const _defaultRuntimeAdapter: LocalSettingsControllerRuntimeAdapter = {
    setShowTileAnimationStore        : show => LocalData_Storage.setShowTileAnimation(show),
    setShowUnitAnimationStore        : show => LocalData_Storage.setShowUnitAnimation(show),
    setShowWeatherAnimationStore     : show => LocalData_Storage.setShowWeatherAnimation(show),
    startTileAnimationTick           : () => Common_Model_CommonModel.startTileAnimationTick(),
    stopTileAnimationTick            : () => Common_Model_CommonModel.stopTileAnimationTick(),
    startUnitAnimationTick           : () => Common_Model_CommonModel.startUnitAnimationTick(),
    stopUnitAnimationTick            : () => Common_Model_CommonModel.stopUnitAnimationTick(),
    dispatchWeatherAnimationChanged  : () => Notifications_Dispatcher.dispatch("UserSettingsIsShowWeatherAnimationChanged"),
    setMainMute                      : isMute => Sounds_SoundPlayer.setIsMainMute(isMute),
    setMainVolume                    : volume => Sounds_SoundPlayer.setMainVolume(volume),
    setBgmMute                       : isMute => Sounds_SoundPlayer.setIsBgmMute(isMute),
    setBgmVolume                     : volume => Sounds_SoundPlayer.setBgmVolume(volume),
    setEffectMute                    : isMute => Sounds_SoundPlayer.setIsEffectMute(isMute),
    setEffectVolume                  : volume => Sounds_SoundPlayer.setEffectVolume(volume),
    persistMainMute                  : () => Sounds_SoundPlayer.setIsMainMuteToStore(),
    persistMainVolume                : () => Sounds_SoundPlayer.setMainVolumeToStore(),
    persistBgmMute                   : () => Sounds_SoundPlayer.setIsBgmMuteToStore(),
    persistBgmVolume                 : () => Sounds_SoundPlayer.setBgmVolumeToStore(),
    persistEffectMute                : () => Sounds_SoundPlayer.setIsEffectMuteToStore(),
    persistEffectVolume              : () => Sounds_SoundPlayer.setEffectVolumeToStore(),
    setReplayPauseTimeStore          : pauseTime => LocalData_Storage.setReplayPauseTime(pauseTime),
    setShowReplayTurnStartPopupStore : isShow => LocalData_Storage.setIsShowReplayTurnStartPopup(isShow),
    setShowAutoAdjustToggleStore     : show => LocalData_Storage.setShowMapEditorAutoAdjustToggle(show),
    dispatchAutoAdjustToggleChanged  : () => Notifications_Dispatcher.dispatch("MeAutoAdjustToggleVisibilityChanged"),
    setShowExportMapCachePopupStore  : show => LocalData_Storage.setShowExportMapCachePopup(show),
    setScreenOrientationStore        : orientation => LocalData_Storage.setScreenRotation(orientation),
    applyApkScreenOrientation        : orientation => {
        Helpers_AppEnv.getApkBridge()?.setScreenOrientation(orientation);
    },
    setStageScaleStore     : scale => LocalData_Storage.setStageScale(scale),
    getConfirmedStageScale : () => AppSessions_LocalSettingsStore.getSnapshot().display.stageScale,
};

let _runtimeAdapter: LocalSettingsControllerRuntimeAdapter = _defaultRuntimeAdapter;
let _stageScaleApplier: StageScaleApplier | null = null;

export function setStageScaleApplier(applier: StageScaleApplier | null): void {
    _stageScaleApplier = applier;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Graphics
////////////////////////////////////////////////////////////////////////////////////////////////////
export function setShowTileAnimation(show: boolean): void {
    _runtimeAdapter.setShowTileAnimationStore(show);
    if (show) {
        _runtimeAdapter.startTileAnimationTick();
    } else {
        _runtimeAdapter.stopTileAnimationTick();
    }
}

export function setShowUnitAnimation(show: boolean): void {
    _runtimeAdapter.setShowUnitAnimationStore(show);
    if (show) {
        _runtimeAdapter.startUnitAnimationTick();
    } else {
        _runtimeAdapter.stopUnitAnimationTick();
    }
}

export function setShowWeatherAnimation(show: boolean): void {
    _runtimeAdapter.setShowWeatherAnimationStore(show);
    _runtimeAdapter.dispatchWeatherAnimationChanged();
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Audio
////////////////////////////////////////////////////////////////////////////////////////////////////
export function setMainVolume(volume: number, options?: AudioWriteOptions): void {
    _runtimeAdapter.setMainVolume(volume);
    if (options?.persist !== false) {
        _runtimeAdapter.persistMainVolume();
    }
}

export function setIsMainMute(isMute: boolean, options?: AudioWriteOptions): void {
    _runtimeAdapter.setMainMute(isMute);
    if (options?.persist !== false) {
        _runtimeAdapter.persistMainMute();
    }
}

export function setBgmVolume(volume: number, options?: AudioWriteOptions): void {
    _runtimeAdapter.setBgmVolume(volume);
    if (options?.persist !== false) {
        _runtimeAdapter.persistBgmVolume();
    }
}

export function setIsBgmMute(isMute: boolean, options?: AudioWriteOptions): void {
    _runtimeAdapter.setBgmMute(isMute);
    if (options?.persist !== false) {
        _runtimeAdapter.persistBgmMute();
    }
}

export function setEffectVolume(volume: number, options?: AudioWriteOptions): void {
    _runtimeAdapter.setEffectVolume(volume);
    if (options?.persist !== false) {
        _runtimeAdapter.persistEffectVolume();
    }
}

export function setIsEffectMute(isMute: boolean, options?: AudioWriteOptions): void {
    _runtimeAdapter.setEffectMute(isMute);
    if (options?.persist !== false) {
        _runtimeAdapter.persistEffectMute();
    }
}

export function persistAudioSettings(): void {
    _runtimeAdapter.persistMainMute();
    _runtimeAdapter.persistMainVolume();
    _runtimeAdapter.persistBgmMute();
    _runtimeAdapter.persistBgmVolume();
    _runtimeAdapter.persistEffectMute();
    _runtimeAdapter.persistEffectVolume();
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Display
////////////////////////////////////////////////////////////////////////////////////////////////////
export function setScreenOrientation(orientation: number): boolean {
    try {
        _runtimeAdapter.applyApkScreenOrientation(orientation);
    } catch {
        return false;
    }
    _runtimeAdapter.setScreenOrientationStore(orientation);
    return true;
}

/** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
export function previewStageScale(scale: number): void {
    _stageScaleApplier?.(scale);
}

/** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
export function commitStageScale(scale: number): void {
    _runtimeAdapter.setStageScaleStore(scale);
    _stageScaleApplier?.(scale);
}

/** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
export function revertStageScale(): void {
    _stageScaleApplier?.(_runtimeAdapter.getConfirmedStageScale());
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Replay
////////////////////////////////////////////////////////////////////////////////////////////////////
export function setReplayPauseTime(pauseTime: number): void {
    _runtimeAdapter.setReplayPauseTimeStore(pauseTime);
}

export function setIsShowReplayTurnStartPopup(isShow: boolean): void {
    _runtimeAdapter.setShowReplayTurnStartPopupStore(isShow);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Map Editor
////////////////////////////////////////////////////////////////////////////////////////////////////
export function setShowMapEditorAutoAdjustToggle(show: boolean): void {
    _runtimeAdapter.setShowAutoAdjustToggleStore(show);
    _runtimeAdapter.dispatchAutoAdjustToggleChanged();
}

export function setShowExportMapCachePopup(show: boolean): void {
    _runtimeAdapter.setShowExportMapCachePopupStore(show);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Cross-tab remote apply (no storage writes, no APK calls)
////////////////////////////////////////////////////////////////////////////////////////////////////
export function applyRemoteSettings(patch: AppSessions_LocalSettingsStore.LocalSettingsPatchInput): void {
    const prev = AppSessions_LocalSettingsStore.getSnapshot();
    const next = AppSessions_LocalSettingsStore.updateSlices(patch);

    if (patch.audio != null) {
        if ((patch.audio.isMainMute !== undefined) && (next.audio.isMainMute !== prev.audio.isMainMute)) {
            _runtimeAdapter.setMainMute(next.audio.isMainMute);
        }
        if ((patch.audio.mainVolume !== undefined) && (next.audio.mainVolume !== prev.audio.mainVolume)) {
            _runtimeAdapter.setMainVolume(next.audio.mainVolume);
        }
        if ((patch.audio.isBgmMute !== undefined) && (next.audio.isBgmMute !== prev.audio.isBgmMute)) {
            _runtimeAdapter.setBgmMute(next.audio.isBgmMute);
        }
        if ((patch.audio.bgmVolume !== undefined) && (next.audio.bgmVolume !== prev.audio.bgmVolume)) {
            _runtimeAdapter.setBgmVolume(next.audio.bgmVolume);
        }
        if ((patch.audio.isEffectMute !== undefined) && (next.audio.isEffectMute !== prev.audio.isEffectMute)) {
            _runtimeAdapter.setEffectMute(next.audio.isEffectMute);
        }
        if ((patch.audio.effectVolume !== undefined) && (next.audio.effectVolume !== prev.audio.effectVolume)) {
            _runtimeAdapter.setEffectVolume(next.audio.effectVolume);
        }
    }

    if (patch.graphics != null) {
        if ((patch.graphics.showTileAnimation !== undefined) && (next.graphics.showTileAnimation !== prev.graphics.showTileAnimation)) {
            if (next.graphics.showTileAnimation) {
                _runtimeAdapter.startTileAnimationTick();
            } else {
                _runtimeAdapter.stopTileAnimationTick();
            }
        }
        if ((patch.graphics.showUnitAnimation !== undefined) && (next.graphics.showUnitAnimation !== prev.graphics.showUnitAnimation)) {
            if (next.graphics.showUnitAnimation) {
                _runtimeAdapter.startUnitAnimationTick();
            } else {
                _runtimeAdapter.stopUnitAnimationTick();
            }
        }
        if ((patch.graphics.showWeatherAnimation !== undefined) && (next.graphics.showWeatherAnimation !== prev.graphics.showWeatherAnimation)) {
            _runtimeAdapter.dispatchWeatherAnimationChanged();
        }
    }

    if (patch.mapEditor != null) {
        if ((patch.mapEditor.showAutoAdjustToggle !== undefined) && (next.mapEditor.showAutoAdjustToggle !== prev.mapEditor.showAutoAdjustToggle)) {
            _runtimeAdapter.dispatchAutoAdjustToggleChanged();
        }
    }

    if (patch.display != null) {
        if ((patch.display.stageScale !== undefined) && (next.display.stageScale !== prev.display.stageScale)) {
            _stageScaleApplier?.(next.display.stageScale);
        }
    }
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Test helpers
////////////////////////////////////////////////////////////////////////////////////////////////////
export function setRuntimeAdapterForTest(adapter: Partial<LocalSettingsControllerRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    _stageScaleApplier = null;
    _runtimeAdapter = _defaultRuntimeAdapter;
}
