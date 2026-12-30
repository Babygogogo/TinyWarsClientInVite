import {
    AppSessions_LocalSettingsStore,
    AuxiliaryTypes_ExternalStore,
    Notifications_Dispatcher,
    Sounds_Constants,
    Utils_ClientErrorCode,
    Logger,
    Sounds_Utils,
    Helpers_AssetLoader,
    Helpers_Misc,
    LocalData_Storage,
    Lang_Utils,
    UiBridges_AppUiBridge,
    CoSkills_Constants,
    Lang_TextType,
    type BaseWar_Model_War,
    type Sounds_Types,
    type Notifications_Types,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal.ts";

export const DEFAULT_MUTE   = false;
export const DEFAULT_VOLUME = 1;

export type AudioPlaybackSnapshot = Readonly<{
    isInitialized  : boolean;
    isUnlocked     : boolean;
    playingBgmCode : number;
    desiredBgmCode : number;
    revision       : number;
}>;

type ShortSfxParams = {
    name    : string;
};
type OngoingLongSfxData = {
    gainNode            : GainNode;
    sourceNode          : AudioBufferSourceNode | null;
    concurrentCount     : number;
    buffer              : AudioBuffer;
    timeoutId           : ReturnType<typeof setTimeout> | null;
    isStarted           : boolean;
};

const _SOUND_PATH       = "resource/assets/sound/";
const _SHORT_SFX_PARAM  = new Map<Sounds_Constants.ShortSfxCode, ShortSfxParams>([   // 必须和config保持一致
    [ Sounds_Constants.ShortSfxCode.FootMove01,          { name : "footMove.mp3"          } ],
    [ Sounds_Constants.ShortSfxCode.TireMove01,          { name : "tireMove.mp3"          } ],
    [ Sounds_Constants.ShortSfxCode.TankMove01,          { name : "tankMove.mp3"          } ],
    [ Sounds_Constants.ShortSfxCode.CopterMove01,        { name : "copterMove.mp3"        } ],
    [ Sounds_Constants.ShortSfxCode.JetMove01,           { name : "jetMove.mp3"           } ],
    [ Sounds_Constants.ShortSfxCode.NavalMove01,         { name : "navalMove.mp3"         } ],
    [ Sounds_Constants.ShortSfxCode.ButtonNeutral01,     { name : "buttonNeutral01.mp3"   } ],
    [ Sounds_Constants.ShortSfxCode.ButtonConfirm01,     { name : "buttonConfirm01.mp3"   } ],
    [ Sounds_Constants.ShortSfxCode.ButtonCancel01,      { name : "buttonCancel01.mp3"    } ],
    [ Sounds_Constants.ShortSfxCode.ButtonForbidden01,   { name : `buttonForbidden01.mp3` } ],
    [ Sounds_Constants.ShortSfxCode.CursorConfirm01,     { name : "cursorConfirm01.mp3"   } ],
    [ Sounds_Constants.ShortSfxCode.CursorMove01,        { name : "cursorMove01.mp3"      } ],
    [ Sounds_Constants.ShortSfxCode.Explode,             { name : "explode.mp3"           } ],
    [ Sounds_Constants.ShortSfxCode.Attack,              { name : "attack.m4a"            } ],
    [ Sounds_Constants.ShortSfxCode.Block,               { name : "block.m4a"             } ],
    [ Sounds_Constants.ShortSfxCode.Capture,             { name : "capture.m4a"           } ],
    [ Sounds_Constants.ShortSfxCode.SpendMoney,          { name : "spendMoney.m4a"        } ],
    [ Sounds_Constants.ShortSfxCode.UnitProduction,      { name : "unitProduction.m4a"    } ],
]);
const _UNIT_MOVE_FADEOUT_TIME   = 0.6;
const _NOTIFY_EVENTS    : Notifications_Types.Listener[] = [
    { type : "GameShown",    callback : _onNotifyGameShown },
    { type : "GameHidden",   callback : _onNotifyGameHidden },
];

const _INITIAL_PLAYBACK_SNAPSHOT: AudioPlaybackSnapshot = Object.freeze({
    isInitialized  : false,
    isUnlocked     : false,
    playingBgmCode : Sounds_Constants.BgmSfxCode.None,
    desiredBgmCode : Sounds_Constants.BgmSfxCode.None,
    revision       : 0,
});
const _playbackStore            = AuxiliaryTypes_ExternalStore.createExternalStore<AudioPlaybackSnapshot>(_INITIAL_PLAYBACK_SNAPSHOT);

let _isInitialized              = false;
let _isAudioSupported           = true;
let _hasShownUnsupportedToast   = false;
let _audioContext               : AudioContext | null = null;
let _removeNotifyListeners      : (() => void) | null = null;

let _mainGain                   : GainNode | null = null;
let _mainMute                   = DEFAULT_MUTE;
let _mainVolume                 = DEFAULT_VOLUME;

let _bgmMute                    = DEFAULT_MUTE;
let _bgmVolume                  = DEFAULT_VOLUME;    // 音量范围是0～1，1为最大音量
let _playingBgmCode             = Sounds_Constants.BgmSfxCode.None;
let _desiredBgmCode             = Sounds_Constants.BgmSfxCode.None;
let _desiredBgmForceRestart     = false;

const _bgmBufferCache           = new Map<number, AudioBuffer>();
let _bgmGain                    : GainNode | null = null;
let _bgmSourceNode              : AudioBufferSourceNode | null = null;

let _effectMute                 = DEFAULT_MUTE;
let _effectVolume               = DEFAULT_VOLUME;
const _ongoingLongSfxDataDict   = new Map<Sounds_Types.BgmSfxCfg, OngoingLongSfxData>();
const _queueDictForLongSfx      = new Map<Sounds_Types.BgmSfxCfg, (() => Promise<void>)[]>();

const _longSfxBufferCache       = new Map<number, AudioBuffer>();
const _shortSfxBufferCache      = new Map<Sounds_Constants.ShortSfxCode, AudioBuffer>();
let _shortSfxGain               : GainNode | null = null;
let _longSfxMainGain            : GainNode | null = null;

// const _shortSfxDict         : { [shortSfxCode: number]: egret.SoundChannel | null } = {};

// const audio = new Audio(getResourcePath("war01.mp3", SoundType.Bgm));
// audio.play();
// audio.addEventListener(
//     'timeupdate',
//     () => {
//         if (audio.currentTime > audio.duration - 0.77) {
//             audio.currentTime = 1.75;
//             audio.play();
//         }
//     },
//     false
// );

export function getPlaybackSnapshot(): AudioPlaybackSnapshot {
    return _playbackStore.getSnapshot();
}
export function subscribePlayback(listener: AuxiliaryTypes_ExternalStore.StoreListener<AudioPlaybackSnapshot>): () => void {
    return _playbackStore.subscribe(listener);
}
export function isAudioSupported(): boolean {
    return _isAudioSupported;
}

function _isAudioRunning(): boolean {
    return (_audioContext != null) && (_audioContext.state === "running");
}
function _stopAndClearOngoingLongSfx(): void {
    for (const data of _ongoingLongSfxDataDict.values()) {
        if (data.timeoutId != null) {
            globalThis.clearTimeout(data.timeoutId);
            data.timeoutId = null;
        }
        _safeStopAndDisconnectSourceNode(data.sourceNode);
        data.sourceNode = null;
    }
    _ongoingLongSfxDataDict.clear();
}
function _ensureDesiredBgmPlaying(): void {
    if ((!_isAudioRunning()) || (_desiredBgmCode === Sounds_Constants.BgmSfxCode.None)) {
        return;
    }
    if ((_playingBgmCode !== _desiredBgmCode) || (_bgmSourceNode == null) || _desiredBgmForceRestart) {
        const targetCode        = _desiredBgmCode;
        _desiredBgmForceRestart = false;
        _setPlayingBgmCode(targetCode);
        void _playBgmForNormal(targetCode);
    }
}
function _syncPlaybackStore(): void {
    const isUnlocked = _isAudioRunning();
    _playbackStore.update((prev) => {
        if (
            (prev.isInitialized === _isInitialized)
            && (prev.isUnlocked === isUnlocked)
            && (prev.playingBgmCode === _playingBgmCode)
            && (prev.desiredBgmCode === _desiredBgmCode)
        ) {
            return prev;
        }
        return Object.freeze({
            isInitialized  : _isInitialized,
            isUnlocked     : isUnlocked,
            playingBgmCode : _playingBgmCode,
            desiredBgmCode : _desiredBgmCode,
            revision       : prev.revision + 1,
        });
    });
}

function _safeStopAndDisconnectSourceNode(sourceNode: AudioBufferSourceNode | null): void {
    if (sourceNode == null) {
        return;
    }
    try {
        sourceNode.stop();
    } catch {
        // Ignore already-stopped or never-started source nodes.
    }
    try {
        sourceNode.disconnect();
    } catch {
        // Ignore already-disconnected source nodes.
    }
}

function _initSync(): void {
    if (_isInitialized) {
        return;
    }
    _isInitialized = true;

    try {
        const audioContext  = new AudioContext();
        const mainGain      = audioContext.createGain();
        const bgmGain       = audioContext.createGain();
        const shortSfxGain  = audioContext.createGain();
        const longSfxGain   = audioContext.createGain();

        mainGain.connect(audioContext.destination);
        bgmGain.connect(mainGain);
        shortSfxGain.connect(mainGain);
        longSfxGain.connect(mainGain);

        _audioContext       = audioContext;
        _mainGain           = mainGain;
        _bgmGain            = bgmGain;
        _shortSfxGain       = shortSfxGain;
        _longSfxMainGain    = longSfxGain;
        _isAudioSupported   = true;
    } catch {
        _audioContext       = null;
        _mainGain           = null;
        _bgmGain            = null;
        _shortSfxGain       = null;
        _longSfxMainGain    = null;
        _isAudioSupported   = false;
        if (!_hasShownUnsupportedToast) {
            _hasShownUnsupportedToast = true;
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0196));
        }
    }

    _initMainMute();
    _initMainVolume();
    _initBgmMute();
    _initBgmVolume();
    _initEffectMute();
    _initEffectVolume();
    AppSessions_LocalSettingsStore.updateSlices({
        audio : {
            isMainMute   : getIsMainMute(),
            mainVolume   : getMainVolume(),
            isBgmMute    : getIsBgmMute(),
            bgmVolume    : getBgmVolume(),
            isEffectMute : getIsEffectMute(),
            effectVolume : getEffectVolume(),
        },
    });

    _removeNotifyListeners?.();
    _removeNotifyListeners = Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null);
    _syncPlaybackStore();
}

export async function init(): Promise<void> {
    _initSync();
}

export async function unlockFromUserGesture(): Promise<boolean> {
    if (!_isInitialized) {
        _initSync();
    }

    const ctx = _audioContext;
    if (ctx == null) {
        _syncPlaybackStore();
        return false;
    }

    if (ctx.state === "suspended") {
        try {
            await ctx.resume();
        } catch {
            // Ignore autoplay restriction errors; retry on next gesture.
        }
    }

    const isUnlocked = _isAudioRunning();
    _syncPlaybackStore();
    _ensureDesiredBgmPlaying();

    return isUnlocked;
}

export function resume(): void {
    const ctx = _audioContext;
    if (ctx == null) {
        _syncPlaybackStore();
        return;
    }

    const onResumeSettled = (): void => {
        if (_audioContext !== ctx) {
            return;
        }
        _syncPlaybackStore();
        _ensureDesiredBgmPlaying();
    };

    try {
        const result: unknown = ctx.resume();
        if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
            void (result as PromiseLike<unknown>).then(
                onResumeSettled,
                () => {
                    if (_audioContext === ctx) {
                        _syncPlaybackStore();
                    }
                },
            );
            return;
        }
    } catch {
        _syncPlaybackStore();
        return;
    }
    onResumeSettled();
}
export function pause(): void {
    const ctx = _audioContext;
    if (ctx != null) {
        try {
            const result: unknown = ctx.suspend();
            if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                void (result as PromiseLike<unknown>).then(
                    () => {
                        if (_audioContext === ctx) {
                            _syncPlaybackStore();
                        }
                    },
                    () => {
                        if (_audioContext === ctx) {
                            _syncPlaybackStore();
                        }
                    },
                );
            } else {
                _syncPlaybackStore();
            }
        } catch {
            _syncPlaybackStore();
        }
    } else {
        _syncPlaybackStore();
    }
    _stopAllShortSfx();
    _stopAndClearOngoingLongSfx();
}

export function playCoBgmWithWar({ war, force, coBgmCodeArrayFromUserSettings }: {
    war                             : BaseWar_Model_War.War;
    force                           : boolean;
    coBgmCodeArrayFromUserSettings  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>;
}): void {
    {
        const opaBgmCode = war.getWarEventManager().getOpaBgmCode();
        if (opaBgmCode != null) {
            playBgm(opaBgmCode);
            return;
        }
    }

    const player = war.getPlayerInTurn();
    if ((player.checkIsNeutral()) && (!force)) {
        return;
    }

    {
        const code = war.getOverridingBgmCode();
        if (code != null) {
            playBgm(code);
            return;
        }
    }

    const gameConfig    = war.getGcData();
    const coCategoryId  = gameConfig.getCoBasicCfg(player.getCoId())?.getCoCategoryId();
    const bgmCodeArray  = (coCategoryId == null
        ? null
        : coBgmCodeArrayFromUserSettings ?? gameConfig.getCoCategoryCfg(coCategoryId)?.getBgmCodeArray()) ?? [];
    switch (player.getCoUsingSkillType()) {
        case CoSkills_Constants.SkillTypeId.Power:
            playBgm(bgmCodeArray[1] ?? Sounds_Constants.BgmSfxCode.CoPower);
            return;
        case CoSkills_Constants.SkillTypeId.SuperPower:
            playBgm(bgmCodeArray[2] ?? Sounds_Constants.BgmSfxCode.CoPower);
            return;
        default:
            playBgm(bgmCodeArray[0] ?? Sounds_Constants.BgmSfxCode.CoEmpty);
            return;
    }
}

function _onNotifyGameShown(): void {
    resume();
}
function _onNotifyGameHidden(): void {
    pause();
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// 主音量控制
////////////////////////////////////////////////////////////////////////////////////////////////////
function _initMainMute(): void {
    setIsMainMute(LocalData_Storage.getIsSoundMainMute(), true);
}
export function setIsMainMute(isMute: boolean, isForce = false): void {
    if ((!isForce) && (isMute === getIsMainMute())) {
        return;
    }

    _mainMute = isMute;
    _updateMainVolume();
    AppSessions_LocalSettingsStore.updateSlices({ audio : { isMainMute : _mainMute } });
}
export function setIsMainMuteToStore(): void {
    LocalData_Storage.setIsSoundMainMute(getIsMainMute());
}
export function getIsMainMute(): boolean {
    return _mainMute;
}

function _initMainVolume(): void {
    setMainVolume(LocalData_Storage.getSoundMainVolume(), true);
}
export function setMainVolume(volume: number, isForce = false): void {
    volume = Math.min(1, Math.max(0, volume || 0));
    if ((!isForce) && (volume === getMainVolume())) {
        return;
    }

    _mainVolume = volume;
    _updateMainVolume();
    AppSessions_LocalSettingsStore.updateSlices({ audio : { mainVolume : _mainVolume } });
}
export function setMainVolumeToStore(): void {
    LocalData_Storage.setSoundMainVolume(getMainVolume());
}
export function getMainVolume(): number {
    return _mainVolume;
}
function _getRevisedMainVolume(): number {
    return (getIsMainMute() ? 0 : getMainVolume()) * (Helpers_Misc.checkIsMobile() ? 0.5 : 1);
}

function _updateMainVolume(): void {
    if ((_mainGain != null) && (_audioContext != null)) {
        _mainGain.gain.setValueAtTime(_getRevisedMainVolume(), _audioContext.currentTime);
    }
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// bgm(背景音乐)
////////////////////////////////////////////////////////////////////////////////////////////////////
function _initBgmMute(): void {
    setIsBgmMute(LocalData_Storage.getIsSoundBgmMute());
}
export function setIsBgmMute(isMute: boolean): void {
    if (isMute == getIsBgmMute()) {
        return;
    }

    _bgmMute = isMute;
    _updateBgmVolumeForNormal();
    AppSessions_LocalSettingsStore.updateSlices({ audio : { isBgmMute : _bgmMute } });
}
export function setIsBgmMuteToStore(): void {
    LocalData_Storage.setIsSoundBgmMute(getIsBgmMute());
}
export function getIsBgmMute(): boolean {
    return _bgmMute;
}

function _initBgmVolume(): void {
    setBgmVolume(LocalData_Storage.getSoundBgmVolume());
}
export function setBgmVolume(volume: number): void {
    volume = Math.min(1, Math.max(0, volume || 0));
    if (volume === getBgmVolume()) {
        return;
    }

    _bgmVolume = volume;
    _updateBgmVolumeForNormal();
    AppSessions_LocalSettingsStore.updateSlices({ audio : { bgmVolume : _bgmVolume } });
}
export function setBgmVolumeToStore(): void {
    LocalData_Storage.setSoundBgmVolume(getBgmVolume());
}
export function getBgmVolume(): number {
    return _bgmVolume;
}
function _getRevisedBgmVolume(): number {
    return getIsBgmMute() ? 0 : getBgmVolume();
}
function _updateBgmVolumeForNormal(): void {
    const gain = _bgmGain;
    if ((gain != null) && (_audioContext != null)) {
        gain.gain.setValueAtTime(_getRevisedBgmVolume(), _audioContext.currentTime);
    }
}

function _setPlayingBgmCode(bgmCode: number): void {
    _playingBgmCode = bgmCode;
    _syncPlaybackStore();
    Notifications_Dispatcher.dispatch("SoundManagerPlayingBgmCodeChanged");
}
export function getPlayingBgmCode(): number {
    return _playingBgmCode;
}
/** 播放背景音乐，同时只能有一个在播放 */
export function playBgm(bgmCode: number, forcePlayFromBeginning = false): void {
    const normalizedCode = bgmCode || Sounds_Constants.BgmSfxCode.None;
    _desiredBgmCode      = normalizedCode;

    if (!normalizedCode) {
        _desiredBgmForceRestart = false;
        if (_isInitialized || (_playingBgmCode !== Sounds_Constants.BgmSfxCode.None)) {
            _setPlayingBgmCode(Sounds_Constants.BgmSfxCode.None);
            _stopBgm();
        } else {
            _syncPlaybackStore();
        }
        return;
    }

    _desiredBgmForceRestart = _desiredBgmForceRestart || forcePlayFromBeginning;
    if ((!_isInitialized) || (!_isAudioRunning())) {
        _syncPlaybackStore();
        return;
    }

    if ((getPlayingBgmCode() !== normalizedCode) || forcePlayFromBeginning || (_bgmSourceNode == null)) {
        _desiredBgmForceRestart = false;
        _setPlayingBgmCode(normalizedCode);
        void _playBgmForNormal(normalizedCode);
    } else {
        _syncPlaybackStore();
    }
}
async function _playBgmForNormal(bgmCode: number): Promise<void> {
    const bgmCfg        = Helpers_Misc.getExisted(Sounds_Utils.getBgmSfxCfg(bgmCode), Utils_ClientErrorCode.ClientErrorCode.SoundManager_PlayBgmForNormal_00);
    const cacheDict     = _bgmBufferCache;
    const cachedBuffer  = cacheDict.get(bgmCode);
    if (cachedBuffer) {
        if (_isAudioRunning() && (bgmCode === getPlayingBgmCode())) {
            _doPlayBgmForNormal(cachedBuffer, bgmCfg);
        }
    } else {
        const ctx       = _audioContext;
        const filename  = bgmCfg.filename;
        let audioBuffer : AudioBuffer;
        try {
            audioBuffer = Helpers_Misc.getExisted(await loadAudioBuffer(getResourcePath(filename, Sounds_Constants.SoundTypeId.Bgm)));
        } catch {
            Logger.error(`Failed to load audio buffer, bgmCode: ${bgmCode}, filename: ${filename}.`);
            return;
        }

        if (_audioContext === ctx) {
            cacheDict.set(bgmCode, audioBuffer);
        }
        if (_isAudioRunning() && (bgmCode === getPlayingBgmCode())) {
            _doPlayBgmForNormal(audioBuffer, bgmCfg);
        }
    }
}
function _doPlayBgmForNormal(buffer: AudioBuffer, params: Sounds_Types.BgmSfxCfg): void {
    if ((!buffer) || (_audioContext == null) || (!_isAudioRunning()) || (_bgmGain == null)) {
        return;
    }

    _stopBgm();

    const sourceNode            = _audioContext.createBufferSource();
    sourceNode.buffer           = buffer;
    sourceNode.loopStart        = Helpers_Misc.getExisted(params.loopStart) / 10000;
    sourceNode.loopEnd          = Helpers_Misc.getExisted(params.loopEnd) / 10000;
    sourceNode.loop             = true;
    sourceNode.connect(_bgmGain);
    sourceNode.start();
    _bgmSourceNode              = sourceNode;
}

function _stopBgm(): void {
    _stopBgmForNormal();
}
function _stopBgmForNormal(): void {
    const sourceNode = _bgmSourceNode;
    if (sourceNode != null) {
        _bgmSourceNode = null;
        _safeStopAndDisconnectSourceNode(sourceNode);
    }
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// 音效音量控制
////////////////////////////////////////////////////////////////////////////////////////////////////
function _initEffectMute(): void {
    setIsEffectMute(LocalData_Storage.getIsSoundEffectMute());
}
export function setIsEffectMute(isMute: boolean): void {
    if (isMute === getIsEffectMute()) {
        return;
    }

    _effectMute = isMute;
    _updateShortEffectVolume();
    _updateLongEffectVolume();
    AppSessions_LocalSettingsStore.updateSlices({ audio : { isEffectMute : _effectMute } });
}
export function setIsEffectMuteToStore(): void {
    LocalData_Storage.setIsSoundEffectMute(getIsEffectMute());
}
export function getIsEffectMute(): boolean {
    return _effectMute;
}

function _initEffectVolume(): void {
    setEffectVolume(LocalData_Storage.getSoundEffectVolume());
}
export function setEffectVolume(volume: number): void {
    volume = Math.min(1, Math.max(0, volume || 0));
    if (volume === getEffectVolume()) {
        return;
    }

    _effectVolume = volume;
    _updateShortEffectVolume();
    _updateLongEffectVolume();
    AppSessions_LocalSettingsStore.updateSlices({ audio : { effectVolume : _effectVolume } });
}
export function setEffectVolumeToStore(): void {
    LocalData_Storage.setSoundEffectVolume(getEffectVolume());
}
export function getEffectVolume(): number {
    return _effectVolume;
}
function _getRevisedEffectVolume(): number {
    return getIsEffectMute() ? 0 : getEffectVolume();
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// 短音效，可以同时播放多个
////////////////////////////////////////////////////////////////////////////////////////////////////
function _updateShortEffectVolume(): void {
    const volume        = _getRevisedEffectVolume();
    const shortSfxGain  = _shortSfxGain;
    if ((shortSfxGain != null) && (_audioContext != null)) {
        shortSfxGain.gain.setValueAtTime(volume, _audioContext.currentTime);
    }
}

/** 技能或按钮的点击音效，可以同时播放多个 */
export async function playShortSfx(shortSfxCode: Sounds_Constants.ShortSfxCode): Promise<void> {
    if ((!_isInitialized) || (!_isAudioRunning())) {
        return;
    }

    if ((shortSfxCode == null) || (shortSfxCode === Sounds_Constants.ShortSfxCode.None)) {
        return;
    }

    const params        = Helpers_Misc.getExisted(_SHORT_SFX_PARAM.get(shortSfxCode), Utils_ClientErrorCode.ClientErrorCode.SoundManager_PlayShortSfx_00);
    const cacheDict     = _shortSfxBufferCache;
    const cachedBuffer  = cacheDict.get(shortSfxCode);
    if (cachedBuffer) {
        _doPlayShortSfx(cachedBuffer);
    } else {
        const ctx           = _audioContext;
        const path          = getResourcePath(params.name, Sounds_Constants.SoundTypeId.Sfx);
        const currentTime   = Date.now();
        let audioBuffer     : AudioBuffer;
        try {
            audioBuffer = Helpers_Misc.getExisted(await loadAudioBuffer(path));
        } catch {
            Logger.error(`Failed to load audio buffer, shortSfxCode: ${shortSfxCode}, path: ${path}.`);
            return;
        }

        if (_audioContext === ctx) {
            cacheDict.set(shortSfxCode, audioBuffer);
        }
        if (!_isAudioRunning()) {
            return;
        }
        if (Date.now() - currentTime > 200) {
            Logger.log(`SoundManager.playShortSfx() spent too much time on loading.`);
            return;
        }

        _doPlayShortSfx(audioBuffer);
    }
}
function _doPlayShortSfx(buffer: AudioBuffer): void {
    if ((!buffer) || (_audioContext == null) || (!_isAudioRunning()) || (_shortSfxGain == null)) {
        return;
    }

    // _stopShortSfx(buffer);

    const sourceNode    = _audioContext.createBufferSource();
    sourceNode.buffer   = buffer;
    sourceNode.connect(_shortSfxGain);
    sourceNode.start();
}

// function _stopShortSfx(shortSfxCode: ShortSfxCode): void {
//     const effectDict    = _shortSfxDict;
//     const eff           = effectDict[shortSfxCode];
//     if (eff) {
//         try {
//             eff.stop();
//         } catch (e) {
//             throw newError(`SoundManager._stopShortSfx() error.`);
//         }
//         effectDict[shortSfxCode] = null;
//     }
// }

function _stopAllShortSfx(): void {
    // const dict = _shortSfxDict;
    // for (const name in dict) {
    //     const eff = dict[name];
    //     if (eff) {
    //         try {
    //             eff.stop();
    //         } catch (e) {
    //             throw newError(`SoundManager._stopAllShortSfx() error.`);
    //         }
    //     }
    // }
    // _shortSfxDict = {};
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// 长音效
////////////////////////////////////////////////////////////////////////////////////////////////////
export async function playLongSfxForMoveUnit(cfg: Sounds_Types.BgmSfxCfg): Promise<void> {
    try {
        await addToQueueForLongSfx(cfg, () => doPlayLongSfxForMoveUnit(cfg));
    } catch (error) {
        Logger.warn(`SoundManager.playLongSfxForMoveUnit() failed:`, error);
    }
}
async function doPlayLongSfxForMoveUnit(cfg: Sounds_Types.BgmSfxCfg): Promise<void> {
    if ((_longSfxMainGain == null) || (_audioContext == null) || (!_isAudioRunning())) {
        return;
    }

    const ongoingData = _ongoingLongSfxDataDict.get(cfg);
    if (ongoingData == null) {
        const currentTime   = Date.now();
        const buffer        = await getLongSfxBuffer(cfg);
        if ((buffer == null) || (_audioContext == null) || (_longSfxMainGain == null) || (!_isAudioRunning())) {
            return;
        }

        const gainNode = _audioContext.createGain();
        gainNode.connect(_longSfxMainGain);

        const isStarted = Date.now() - currentTime < 200;
        _ongoingLongSfxDataDict.set(cfg, {
            gainNode        : gainNode,
            sourceNode      : createLongSfxSourceNode(buffer, gainNode, cfg, isStarted),
            concurrentCount : 1,
            buffer          : buffer,
            timeoutId       : null,
            isStarted       : isStarted,
        });

    } else {
        const gainNode      = ongoingData.gainNode;
        const gain          = gainNode.gain;
        const currentTime   = _audioContext.currentTime;
        gain.cancelScheduledValues(currentTime);
        gain.setValueAtTime(1, currentTime);

        const timeoutId = ongoingData.timeoutId;
        if (timeoutId != null) {
            globalThis.clearTimeout(timeoutId);
            ongoingData.timeoutId = null;
        }

        ++ongoingData.concurrentCount;
        if (ongoingData.sourceNode == null) {
            ongoingData.sourceNode  = createLongSfxSourceNode(ongoingData.buffer, gainNode, cfg, true);
            ongoingData.isStarted   = true;
        }
    }
}
function createLongSfxSourceNode(buffer: AudioBuffer, gainNode: GainNode, params: Sounds_Types.BgmSfxCfg, needStart: boolean): AudioBufferSourceNode {
    const audioContext      = Helpers_Misc.getExisted(_audioContext);
    const sourceNode        = audioContext.createBufferSource();
    sourceNode.buffer       = buffer;
    sourceNode.loopStart    = Helpers_Misc.getExisted(params.loopStart) / 10000;
    sourceNode.loopEnd      = Helpers_Misc.getExisted(params.loopEnd) / 10000;
    sourceNode.loop         = true;
    sourceNode.connect(gainNode);

    if (needStart && _isAudioRunning()) {
        sourceNode.start();
    }

    return sourceNode;
}
async function getLongSfxBuffer(cfg: Sounds_Types.BgmSfxCfg): Promise<AudioBuffer | null> {
    const cache             = _longSfxBufferCache;
    const longSfxCode       = cfg.code;
    const existingBuffer    = cache.get(longSfxCode);
    if (existingBuffer) {
        return existingBuffer;
    }

    const ctx       = _audioContext;
    const path      = getResourcePath(cfg.filename, Sounds_Constants.SoundTypeId.Sfx);
    let audioBuffer : AudioBuffer;
    try {
        audioBuffer = Helpers_Misc.getExisted(await loadAudioBuffer(path));
    } catch {
        Logger.error(`Failed to load audio buffer, longSfxCode: ${longSfxCode}, path: ${path}`);
        return null;
    }

    if (_audioContext === ctx) {
        cache.set(longSfxCode, audioBuffer);
    }
    return audioBuffer;
}

export function fadeoutLongSfxForMoveUnit(cfg: Sounds_Types.BgmSfxCfg): void {
    void addToQueueForLongSfx(cfg, () => doFadeoutLongSfxForMoveUnit(cfg)).catch((error) => {
        Logger.warn(`SoundManager.fadeoutLongSfxForMoveUnit() failed:`, error);
    });
}
async function doFadeoutLongSfxForMoveUnit(cfg: Sounds_Types.BgmSfxCfg): Promise<void> {
    const data = _ongoingLongSfxDataDict.get(cfg);
    if ((data == null) || (data.concurrentCount <= 0) || (_audioContext == null)) {
        return;
    }

    if (--data.concurrentCount === 0) {
        const gain          = data.gainNode.gain;
        const currentTime   = _audioContext.currentTime;
        gain.cancelScheduledValues(currentTime);    // 看上去没用，但实际上如果删掉，复用时音量会突然变小
        gain.setValueAtTime(1, currentTime);        // 看上去没用，但实际上如果删掉，复用时音量会突然变小
        gain.exponentialRampToValueAtTime(0.01, currentTime + _UNIT_MOVE_FADEOUT_TIME);

        const timeoutId = data.timeoutId;
        if (timeoutId != null) {
            globalThis.clearTimeout(timeoutId);
        }

        data.timeoutId = globalThis.setTimeout(
            () => {
                _safeStopAndDisconnectSourceNode(data.sourceNode);

                data.timeoutId  = null;
                data.sourceNode = null;
            },
            _UNIT_MOVE_FADEOUT_TIME * 1000,
        );
    }
}

function _updateLongEffectVolume(): void {
    const volume        = _getRevisedEffectVolume();
    const longSfxGain   = _longSfxMainGain;
    if ((longSfxGain != null) && (_audioContext != null)) {
        longSfxGain.gain.setValueAtTime(volume, _audioContext.currentTime);
    }
}

function addToQueueForLongSfx<T>(cfg: Sounds_Types.BgmSfxCfg, rawFunc: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const func = async (): Promise<void> => {
            const funcList = _queueDictForLongSfx.get(cfg);
            if ((!funcList) || (funcList[0] !== func)) {
                reject(Helpers_Misc.newError(`SoundManager.addToQueueForLongSfx() invalid queue state.`));
                return;
            }
            try {
                resolve(await rawFunc());
            } catch (error) {
                reject(error);
            } finally {
                const activeQueue = _queueDictForLongSfx.get(cfg);
                if ((activeQueue != null) && (activeQueue[0] === func)) {
                    activeQueue.shift();
                    if (activeQueue.length > 0) {
                        void activeQueue[0]();
                    } else {
                        _queueDictForLongSfx.delete(cfg);
                    }
                }
            }
        };

        const currQueue = _queueDictForLongSfx.get(cfg);
        if (currQueue) {
            currQueue.push(func);
            if (currQueue.length === 1) {
                void func();
            }
        } else {
            _queueDictForLongSfx.set(cfg, [func]);
            void func();
        }
    });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// 资源回收
////////////////////////////////////////////////////////////////////////////////////////////////////
export function dispose(): void {
    _disposeAllBgm();
    _disposeAllSfx();
}
export function resetForTest(): void {
    const oldCtx = _audioContext;

    _stopBgm();
    _bgmBufferCache.clear();
    _shortSfxBufferCache.clear();
    _longSfxBufferCache.clear();
    _stopAndClearOngoingLongSfx();
    _queueDictForLongSfx.clear();

    _removeNotifyListeners?.();
    _removeNotifyListeners = null;

    _isInitialized            = false;
    _isAudioSupported         = true;
    _hasShownUnsupportedToast = false;
    _audioContext             = null;
    _mainGain                 = null;
    _bgmGain                  = null;
    _shortSfxGain             = null;
    _longSfxMainGain          = null;
    _mainMute                 = DEFAULT_MUTE;
    _mainVolume               = DEFAULT_VOLUME;
    _bgmMute                  = DEFAULT_MUTE;
    _bgmVolume                = DEFAULT_VOLUME;
    _playingBgmCode           = Sounds_Constants.BgmSfxCode.None;
    _desiredBgmCode           = Sounds_Constants.BgmSfxCode.None;
    _desiredBgmForceRestart   = false;
    _effectMute               = DEFAULT_MUTE;
    _effectVolume             = DEFAULT_VOLUME;
    _playbackStore.reset(true);

    if ((oldCtx != null) && (typeof (oldCtx as { close?: unknown }).close === "function")) {
        try {
            const closeResult: unknown = (oldCtx as { close: () => unknown }).close();
            if ((closeResult != null) && (typeof (closeResult as PromiseLike<unknown>).then === "function")) {
                void (closeResult as PromiseLike<unknown>).then(
                    undefined,
                    () => undefined,
                );
            }
        } catch {
            // Ignore close errors in test mocks or already-closed contexts.
        }
    }
}
function _disposeAllBgm(): void {
    _bgmBufferCache.clear();

    _stopBgm();
}
function _disposeAllSfx(): void {
    _shortSfxBufferCache.clear();
    _longSfxBufferCache.clear();

    _stopAllShortSfx();
    _stopAndClearOngoingLongSfx();
    _queueDictForLongSfx.clear();
}

function getResourcePath(musicName: string, soundType: Sounds_Constants.SoundTypeId): string {
    switch (soundType) {
        case Sounds_Constants.SoundTypeId.Bgm  : return _SOUND_PATH + "bgm/" + musicName;
        case Sounds_Constants.SoundTypeId.Sfx  : return _SOUND_PATH + "effect/" + musicName;
        default             : throw Helpers_Misc.newError(`Invalid soundType: ${soundType}`, Utils_ClientErrorCode.ClientErrorCode.SoundManager_GetResourcePath_00);
    }
}

async function loadAudioBuffer(fullName: string): Promise<AudioBuffer | null> {
    if (!_audioContext) {
        return null;
    }

    const arrayBuffer = await Helpers_AssetLoader.fetchBinary(fullName);
    if (!arrayBuffer) {
        return null;
    }

    try {
        return await _audioContext.decodeAudioData(arrayBuffer);
    } catch {
        // Compatibility.showError(err); throw err;
        Logger.error(`Failed to decode audio data: ${fullName}`);
        return null;
    }
}
