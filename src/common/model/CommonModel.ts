import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ExternalStore,
    AuxiliaryTypes_ReadResource,
    Common_Model_CommonProxy,
    Helpers_Compatibility,
    Helpers_FrameScheduler,
    Helpers_ImageSource,
    Helpers_Misc,
    Helpers_Text,
    LocalData_Storage,
    Notifications_Dispatcher,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Graphics_Constants,
    type Units_Constants,
} from "../../internal.ts";
import type { S as CommonGetCoStatisticsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCommonGetCoStatistics/S.ts";
import type { DataForMrwPlayerRank } from "../../proto/schema/CommonProto/Structure/DataForMrwPlayerRank.ts";

type FrameCfg       = {
    source  : string | null;
    tick    : number | null;
};

export type IconAnimationClockSnapshot = Readonly<{
    tileAnimationTick  : number;
    unitAnimationTick  : number;
    isUnitFlashVisible : boolean;
    stateIndicatorTick : number;
    isTileTicking      : boolean;
    isUnitTicking      : boolean;
    isPaused           : boolean;
    revision           : number;
}>;

export type IconAnimationClockListener = AuxiliaryTypes_ExternalStore.StoreListener<IconAnimationClockSnapshot>;

const _INITIAL_ICON_ANIMATION_SNAPSHOT: IconAnimationClockSnapshot = Object.freeze({
    tileAnimationTick  : 0,
    unitAnimationTick  : 0,
    isUnitFlashVisible : false,
    stateIndicatorTick : 0,
    isTileTicking      : false,
    isUnitTicking      : false,
    isPaused           : false,
    revision           : 0,
});

const _iconAnimationStore = AuxiliaryTypes_ExternalStore.createExternalStore<IconAnimationClockSnapshot>(_INITIAL_ICON_ANIMATION_SNAPSHOT);

const TILE_ANIMATION_INTERVAL_MS        = 200;
const UNIT_ANIMATION_INTERVAL_MS        = 120;
const STATE_INDICATOR_INTERVAL_MS       = 720;
const UNIT_FLASH_DIVIDER                = UNIT_ANIMATION_INTERVAL_MS * 4 * 3;   // 暂且写死待机状态4动画帧*3tick每帧，闪光只在第一帧短暂显示
const GRID_ANIMATION_INTERVAL_MS        = 100;

let _isInitialized                      = false;
let _isGameHidden                       = false;
let _isTileAnimationEnabled             = false;
let _isUnitAnimationEnabled             = false;
let _intervalIdForTileAnimation         : ReturnType<typeof setInterval> | null = null;
let _intervalIdForGridAnimation         : ReturnType<typeof setInterval> | null = null;
let _intervalIdForStateIndicator        : ReturnType<typeof setInterval> | null = null;
let _unitAnimationFrameHandle           : Helpers_FrameScheduler.FrameLoopHandle | null = null;
let _removeNotifyListeners              : (() => void) | null = null;
let _tileAnimationTickCount             = 0;
let _isUnitAnimationTicking             = false;
let _isUnitFlashVisible                 = false;
let _unitAnimationTickCount             = 0;
let _stateIndicatorTickCount            = 0;
let _gridAnimationTickCount             = 0;
let _isTransparentTouchLayerTouched     = false;

const _unitAndTileTexturePrefixDict     = new Map<Graphics_Constants.TextureVersionId, string>();
const _unitAndTileTextureLongPrefixDict = new Map<Graphics_Constants.TextureVersionId, string>();
const _unitImageSourceDict              = new Map<Graphics_Constants.TextureVersionId, Map<boolean, Map<Units_Constants.AnimationTypeId, Map<number, Map<number, FrameCfg>>>>>();
const _unitFlashImageSourceDict         = new Map<Graphics_Constants.TextureVersionId, Map<number, Map<number, string>>>();
const _tileBaseImageSourceDict          = new Map<Graphics_Constants.TextureVersionId, Map<number, Map<number, Map<number, Map<boolean, Map<number, Map<number, FrameCfg>>>>>>>();
const _tileDecorationImageSourceDict    = new Map<Graphics_Constants.TextureVersionId, Map<number, Map<number, Map<number, Map<boolean, Map<number, Map<number, FrameCfg>>>>>>>();
const _tileObjectImageSourceDict        = new Map<Graphics_Constants.TextureVersionId, Map<number, Map<number, Map<number, Map<boolean, Map<number, Map<number, FrameCfg>>>>>>>();
const _tileBuffImageSourceDict          = new Map<Graphics_Constants.TextureVersionId, Map<number, Map<boolean, string>>>();

let _mrwRankArray           : DataForMrwPlayerRank[] | null = null;
const _coStatisticsController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, CommonGetCoStatisticsResponse>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, CommonGetCoStatisticsResponse>({
        fetchData : () => Common_Model_CommonProxy.reqCommonGetCoStatistics(),
    }),
});

export const CoStatisticsResource: AuxiliaryTypes_ReadResource.ReadResource<null, CommonGetCoStatisticsResponse> = _coStatisticsController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "Common_Model_CommonModel.CoStatisticsResource",
    "public",
    _coStatisticsController,
);

export function getIconAnimationSnapshot(): IconAnimationClockSnapshot {
    return _iconAnimationStore.getSnapshot();
}

export function subscribeIconAnimation(listener: IconAnimationClockListener): () => void {
    return _iconAnimationStore.subscribe(listener);
}

function _syncIconAnimationSnapshot(): void {
    const tileAnimationTick  = _tileAnimationTickCount;
    const unitAnimationTick  = _unitAnimationTickCount;
    const isUnitFlashVisible = _isUnitFlashVisible;
    const stateIndicatorTick = _stateIndicatorTickCount;
    const isTileTicking      = _intervalIdForTileAnimation != null;
    const isUnitTicking      = _isUnitAnimationTicking;
    const isPaused           = _isGameHidden;

    _iconAnimationStore.update((prev) => {
        if (
            (prev.tileAnimationTick === tileAnimationTick)
            && (prev.unitAnimationTick === unitAnimationTick)
            && (prev.isUnitFlashVisible === isUnitFlashVisible)
            && (prev.stateIndicatorTick === stateIndicatorTick)
            && (prev.isTileTicking === isTileTicking)
            && (prev.isUnitTicking === isUnitTicking)
            && (prev.isPaused === isPaused)
        ) {
            return prev;
        }
        return Object.freeze({
            tileAnimationTick  : tileAnimationTick,
            unitAnimationTick  : unitAnimationTick,
            isUnitFlashVisible : isUnitFlashVisible,
            stateIndicatorTick : stateIndicatorTick,
            isTileTicking      : isTileTicking,
            isUnitTicking      : isUnitTicking,
            isPaused           : isPaused,
            revision           : prev.revision + 1,
        });
    });
}

function _startTileAnimationLoop(): void {
    _stopTileAnimationLoopOnly();

    _intervalIdForTileAnimation = globalThis.setInterval(() => {
        ++_tileAnimationTickCount;
        tickTileImageSources();
        _syncIconAnimationSnapshot();
        Notifications_Dispatcher.dispatch("TileAnimationTick");
    }, TILE_ANIMATION_INTERVAL_MS);
}

function _stopTileAnimationLoopOnly(): void {
    if (_intervalIdForTileAnimation != null) {
        globalThis.clearInterval(_intervalIdForTileAnimation);
        _intervalIdForTileAnimation = null;
    }
}

function _startUnitAnimationLoop(): void {
    if (_unitAnimationFrameHandle != null) {
        _unitAnimationFrameHandle.cancel();
        _unitAnimationFrameHandle = null;
    }

    _isUnitAnimationTicking   = true;
    _unitAnimationFrameHandle = Helpers_FrameScheduler.startFrameLoop(onTickForUnitAnimation);
}

function _stopUnitAnimationLoopOnly(): boolean {
    if (_unitAnimationFrameHandle != null) {
        _unitAnimationFrameHandle.cancel();
        _unitAnimationFrameHandle = null;
    }
    _isUnitAnimationTicking = false;

    const didResetFlash = _isUnitFlashVisible;
    _isUnitFlashVisible = false;
    return didResetFlash;
}

function _startGridAndStateIndicatorTicks(): void {
    _stopGridAndStateIndicatorTicks();

    _intervalIdForGridAnimation = globalThis.setInterval(() => {
        ++_gridAnimationTickCount;
        Notifications_Dispatcher.dispatch("GridAnimationTick");
    }, GRID_ANIMATION_INTERVAL_MS);

    _intervalIdForStateIndicator = globalThis.setInterval(() => {
        ++_stateIndicatorTickCount;
        _syncIconAnimationSnapshot();
        Notifications_Dispatcher.dispatch("StateIndicatorTick");
    }, STATE_INDICATOR_INTERVAL_MS);
}

function _stopGridAndStateIndicatorTicks(): void {
    if (_intervalIdForGridAnimation != null) {
        globalThis.clearInterval(_intervalIdForGridAnimation);
        _intervalIdForGridAnimation = null;
    }
    if (_intervalIdForStateIndicator != null) {
        globalThis.clearInterval(_intervalIdForStateIndicator);
        _intervalIdForStateIndicator = null;
    }
}

function _onNotifyGameHidden(): void {
    if (_isGameHidden) {
        return;
    }
    _isGameHidden = true;

    _stopTileAnimationLoopOnly();
    const didResetFlash = _stopUnitAnimationLoopOnly();
    _stopGridAndStateIndicatorTicks();
    _syncIconAnimationSnapshot();
    if (didResetFlash) {
        Notifications_Dispatcher.dispatch("UnitFlashTick");
    }
}

function _onNotifyGameShown(): void {
    if (!_isGameHidden) {
        return;
    }
    _isGameHidden = false;

    if (_isTileAnimationEnabled) {
        _startTileAnimationLoop();
    }
    if (_isUnitAnimationEnabled) {
        _startUnitAnimationLoop();
    }
    _startGridAndStateIndicatorTicks();
    _syncIconAnimationSnapshot();
}

export function init(): void {
    if (_isInitialized) {
        return;
    }
    _isInitialized          = true;
    _isGameHidden           = Helpers_Compatibility.getIsGameHidden?.() === true;
    _isTileAnimationEnabled = LocalData_Storage.getShowTileAnimation();
    _isUnitAnimationEnabled = LocalData_Storage.getShowUnitAnimation();

    _removeNotifyListeners = Notifications_Dispatcher.addEventListeners([
        { type : "GameHidden", callback : _onNotifyGameHidden },
        { type : "GameShown",  callback : _onNotifyGameShown },
    ], null);

    if (!_isGameHidden) {
        if (_isTileAnimationEnabled) {
            _startTileAnimationLoop();
        }
        if (_isUnitAnimationEnabled) {
            _startUnitAnimationLoop();
        }
        _startGridAndStateIndicatorTicks();
    }

    updateOnUnitAndTileTextureVersionChanged();
    _syncIconAnimationSnapshot();
}

export function resetForTest(): void {
    _removeNotifyListeners?.();
    _removeNotifyListeners = null;

    _stopTileAnimationLoopOnly();
    _stopUnitAnimationLoopOnly();
    _stopGridAndStateIndicatorTicks();

    _isInitialized                  = false;
    _isGameHidden                   = false;
    _isTileAnimationEnabled         = false;
    _isUnitAnimationEnabled         = false;
    _isUnitAnimationTicking         = false;
    _isUnitFlashVisible             = false;
    _tileAnimationTickCount         = 0;
    _unitAnimationTickCount         = 0;
    _stateIndicatorTickCount        = 0;
    _gridAnimationTickCount         = 0;
    _isTransparentTouchLayerTouched = false;

    _unitImageSourceDict.clear();
    _unitFlashImageSourceDict.clear();
    _tileBaseImageSourceDict.clear();
    _tileDecorationImageSourceDict.clear();
    _tileObjectImageSourceDict.clear();
    _tileBuffImageSourceDict.clear();
    _mrwRankArray = null;

    _iconAnimationStore.reset(true);
}

export function startTileAnimationTick(): void {
    _isTileAnimationEnabled = true;
    if (!_isGameHidden) {
        _startTileAnimationLoop();
    }
    _syncIconAnimationSnapshot();
}
export function stopTileAnimationTick(): void {
    _isTileAnimationEnabled = false;
    _stopTileAnimationLoopOnly();
    _syncIconAnimationSnapshot();
}
export function checkIsTileAnimationTicking(): boolean {
    return _intervalIdForTileAnimation != null;
}
export function getTileAnimationTickCount(): number {
    return _tileAnimationTickCount;
}

export function startUnitAnimationTick(): void {
    _isUnitAnimationEnabled = true;
    if (!_isGameHidden) {
        _startUnitAnimationLoop();
    }
    _syncIconAnimationSnapshot();
}
export function stopUnitAnimationTick(): void {
    _isUnitAnimationEnabled = false;
    const didResetFlash = _stopUnitAnimationLoopOnly();
    _syncIconAnimationSnapshot();
    if (didResetFlash) {
        Notifications_Dispatcher.dispatch("UnitFlashTick");
    }
}
function onTickForUnitAnimation(time: number): void {
    const newCount          = Math.floor(time / UNIT_ANIMATION_INTERVAL_MS);
    const didUnitTickChange = _unitAnimationTickCount !== newCount;
    if (didUnitTickChange) {
        _unitAnimationTickCount = newCount;
        tickUnitImageSources();
    }

    const nextFlashVisible = (newCount % 4 === 0) && (time % UNIT_FLASH_DIVIDER <= 100);
    const didFlashChange   = _isUnitFlashVisible !== nextFlashVisible;
    if (didFlashChange) {
        _isUnitFlashVisible = nextFlashVisible;
    }

    if (didUnitTickChange || didFlashChange) {
        _syncIconAnimationSnapshot();
    }

    if (didUnitTickChange && _isUnitAnimationTicking) {
        Notifications_Dispatcher.dispatch("UnitAnimationTick");
    }
    if (didFlashChange && _isUnitAnimationTicking) {
        Notifications_Dispatcher.dispatch("UnitFlashTick");
    }
}
export function getIsUnitAnimationTicking(): boolean {
    return _isUnitAnimationTicking;
}
export function getUnitAnimationTickCount(): number {
    return _unitAnimationTickCount;
}
export function getStateIndicatorTickCount(): number {
    return _stateIndicatorTickCount;
}
export function getIsUnitFlashVisible(): boolean {
    return _isUnitFlashVisible;
}

export function getGridAnimationTickCount(): number {
    return _gridAnimationTickCount;
}

export function updateOnUnitAndTileTextureVersionChanged(): void {
    tickTileImageSources();
    tickUnitImageSources();
}

export function getUnitAndTileTexturePrefix(version: Graphics_Constants.TextureVersionId): string {
    const prefix = _unitAndTileTexturePrefixDict.get(version);
    if (prefix != null) {
        return prefix;
    } else {
        const text = `v${Helpers_Text.getNumText(version)}_`;
        _unitAndTileTexturePrefixDict.set(version, text);
        return text;
    }
}
export function getUnitAndTileTextureLongPrefix(version: Graphics_Constants.TextureVersionId): string {
    const prefix = _unitAndTileTextureLongPrefixDict.get(version);
    if (prefix != null) {
        return prefix;
    } else {
        const text = `ver${Helpers_Text.getNumText(version)}_`;
        _unitAndTileTextureLongPrefixDict.set(version, text);
        return text;
    }
}

export function tickTileImageSources(): void {
    _tileBaseImageSourceDict.clear();
    _tileDecorationImageSourceDict.clear();
    _tileObjectImageSourceDict.clear();
}

export function tickUnitImageSources(): void {
    _unitImageSourceDict.clear();
}

export function getCachedUnitImageSource({ version, skinId, unitType, isDark, animationType, tickCount }: {
    version         : Graphics_Constants.TextureVersionId;
    skinId          : number;
    unitType        : number;
    isDark          : boolean;
    animationType   : Units_Constants.AnimationTypeId;
    tickCount       : number;
}): string {
    if (!_unitImageSourceDict.has(version)) {
        _unitImageSourceDict.set(version, new Map());
    }

    const dict1 = Helpers_Misc.getExisted(_unitImageSourceDict.get(version));
    if (!dict1.has(isDark)) {
        dict1.set(isDark, new Map());
    }

    const dict2 = Helpers_Misc.getExisted(dict1.get(isDark));
    if (!dict2.has(animationType)) {
        dict2.set(animationType, new Map());
    }

    const dict3 = Helpers_Misc.getExisted(dict2.get(animationType));
    if (!dict3.has(skinId)) {
        dict3.set(skinId, new Map());
    }

    const dict4 = Helpers_Misc.getExisted(dict3.get(skinId));
    if (!dict4.has(unitType)) {
        dict4.set(unitType, { source : null, tick : null });
    }

    const cfg = Helpers_Misc.getExisted(dict4.get(unitType));
    if (cfg.tick !== tickCount) {
        cfg.tick    = tickCount;
        cfg.source  = Helpers_ImageSource.getUnit({
            version       : version,
            skinId        : skinId,
            unitTypeId    : unitType,
            isDark        : isDark,
            animationType : animationType,
            tickCount     : tickCount,
        });
    }

    return Helpers_Misc.getExisted(cfg.source);
}
export function getCachedUnitFlashImageSource({ version, skinId, unitType }: {
    version         : Graphics_Constants.TextureVersionId;
    skinId          : number;
    unitType        : number;
}): string {
    if (!_unitFlashImageSourceDict.has(version)) {
        _unitFlashImageSourceDict.set(version, new Map());
    }

    const dict1 = Helpers_Misc.getExisted(_unitFlashImageSourceDict.get(version));
    if (!dict1.has(skinId)) {
        dict1.set(skinId, new Map());
    }

    const dict2 = Helpers_Misc.getExisted(dict1.get(skinId));
    if (!dict2.has(unitType)) {
        dict2.set(unitType, Helpers_ImageSource.getUnitFlash({ version : version, skinId : skinId, unitType : unitType }));
    }

    return Helpers_Misc.getExisted(dict2.get(unitType));
}

export function getCachedTileBaseImageSource({ version, themeType, skinId, baseType, isDark, shapeId, tickCount } : {
    version     : Graphics_Constants.TextureVersionId;
    themeType   : number;
    skinId      : number;
    baseType    : number;
    isDark      : boolean;
    shapeId     : number;
    tickCount   : number;
}): string {
    if (!_tileBaseImageSourceDict.has(version)) {
        _tileBaseImageSourceDict.set(version, new Map());
    }

    const dict1 = Helpers_Misc.getExisted(_tileBaseImageSourceDict.get(version));
    if (!dict1.has(themeType)) {
        dict1.set(themeType, new Map());
    }

    const dict2 = Helpers_Misc.getExisted(dict1.get(themeType));
    if (!dict2.has(skinId)) {
        dict2.set(skinId, new Map());
    }

    const dict3 = Helpers_Misc.getExisted(dict2.get(skinId));
    if (!dict3.has(baseType)) {
        dict3.set(baseType, new Map());
    }

    const dict4 = Helpers_Misc.getExisted(dict3.get(baseType));
    if (!dict4.has(isDark)) {
        dict4.set(isDark, new Map());
    }

    const dict5 = Helpers_Misc.getExisted(dict4.get(isDark));
    if (!dict5.has(shapeId)) {
        dict5.set(shapeId, new Map());
    }

    const dict6 = Helpers_Misc.getExisted(dict5.get(shapeId));
    if (!dict6.has(tickCount)) {
        dict6.set(tickCount, { source : null, tick : null });
    }

    const cfg = Helpers_Misc.getExisted(dict6.get(tickCount));
    if (cfg.tick !== tickCount) {
        cfg.tick    = tickCount;
        cfg.source  = Helpers_ImageSource.getTileBase({
            version   : version,
            themeType : themeType,
            skinId    : skinId,
            baseType  : baseType,
            isDark    : isDark,
            shapeId   : shapeId,
            tickCount : tickCount,
        });
    }

    return Helpers_Misc.getExisted(cfg.source);
}

export function getCachedTileDecorationImageSource({ version, themeType, skinId, tileDecorationType, isDark, shapeId, tickCount }: {
    version             : Graphics_Constants.TextureVersionId;
    themeType           : number;
    skinId              : number;
    tileDecorationType  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    isDark              : boolean;
    shapeId             : number;
    tickCount           : number;
}): string {
    if (tileDecorationType == null) {
        return ``;
    }

    if (!_tileDecorationImageSourceDict.has(version)) {
        _tileDecorationImageSourceDict.set(version, new Map());
    }

    const dict1 = Helpers_Misc.getExisted(_tileDecorationImageSourceDict.get(version));
    if (!dict1.has(themeType)) {
        dict1.set(themeType, new Map());
    }

    const dict2 = Helpers_Misc.getExisted(dict1.get(themeType));
    if (!dict2.has(skinId)) {
        dict2.set(skinId, new Map());
    }

    const dict3 = Helpers_Misc.getExisted(dict2.get(skinId));
    if (!dict3.has(tileDecorationType)) {
        dict3.set(tileDecorationType, new Map());
    }

    const dict4 = Helpers_Misc.getExisted(dict3.get(tileDecorationType));
    if (!dict4.has(isDark)) {
        dict4.set(isDark, new Map());
    }

    const dict5 = Helpers_Misc.getExisted(dict4.get(isDark));
    if (!dict5.has(shapeId)) {
        dict5.set(shapeId, new Map());
    }

    const dict6 = Helpers_Misc.getExisted(dict5.get(shapeId));
    if (!dict6.has(tickCount)) {
        dict6.set(tickCount, { source : null, tick : null });
    }

    const cfg = Helpers_Misc.getExisted(dict6.get(tickCount));
    if (cfg.tick !== tickCount) {
        cfg.tick    = tickCount;
        cfg.source  = Helpers_ImageSource.getTileDecoration({
            version            : version,
            themeType          : themeType,
            skinId             : skinId,
            tileDecorationType : tileDecorationType,
            isDark             : isDark,
            shapeId            : shapeId,
            tickCount          : tickCount,
        });
    }

    return Helpers_Misc.getExisted(cfg.source);
}

export function getCachedTileObjectImageSource({ version, themeType, skinId, objectType, isDark, shapeId, tickCount }: {
    version     : Graphics_Constants.TextureVersionId;
    themeType   : number;
    skinId      : number;
    objectType  : number;
    isDark      : boolean;
    shapeId     : number;
    tickCount   : number;
}): string {
    if (!_tileObjectImageSourceDict.has(version)) {
        _tileObjectImageSourceDict.set(version, new Map());
    }

    const dict1 = Helpers_Misc.getExisted(_tileObjectImageSourceDict.get(version));
    if (!dict1.has(themeType)) {
        dict1.set(themeType, new Map());
    }

    const dict2 = Helpers_Misc.getExisted(dict1.get(themeType));
    if (!dict2.has(skinId)) {
        dict2.set(skinId, new Map());
    }

    const dict3 = Helpers_Misc.getExisted(dict2.get(skinId));
    if (!dict3.has(objectType)) {
        dict3.set(objectType, new Map());
    }

    const dict4 = Helpers_Misc.getExisted(dict3.get(objectType));
    if (!dict4.has(isDark)) {
        dict4.set(isDark, new Map());
    }

    const dict5 = Helpers_Misc.getExisted(dict4.get(isDark));
    if (!dict5.has(shapeId)) {
        dict5.set(shapeId, new Map());
    }

    const dict6 = Helpers_Misc.getExisted(dict5.get(shapeId));
    if (!dict6.has(tickCount)) {
        dict6.set(tickCount, { source : null, tick : null });
    }

    const cfg = Helpers_Misc.getExisted(dict6.get(tickCount));
    if (cfg.tick !== tickCount) {
        cfg.tick    = tickCount;
        cfg.source  = Helpers_ImageSource.getTileObject({
            version    : version,
            themeType  : themeType,
            skinId     : skinId,
            objectType : objectType,
            isDark     : isDark,
            shapeId    : shapeId,
            tickCount  : tickCount,
        });
    }

    return Helpers_Misc.getExisted(cfg.source);
}
export function getCachedTileBuffImageSource({ version, buffType, isDark }: {
    version     : Graphics_Constants.TextureVersionId;
    buffType    : number;
    isDark      : boolean;
}): string {
    if (!_tileBuffImageSourceDict.has(version)) {
        _tileBuffImageSourceDict.set(version, new Map());
    }

    const dict1 = Helpers_Misc.getExisted(_tileBuffImageSourceDict.get(version));
    if (!dict1.has(buffType)) {
        dict1.set(buffType, new Map());
    }

    const dict2 = Helpers_Misc.getExisted(dict1.get(buffType));
    if (!dict2.has(isDark)) {
        dict2.set(isDark, Helpers_ImageSource.getTileBuff({ version : version, buffType : buffType, isDark : isDark }));
    }

    return Helpers_Misc.getExisted(dict2.get(isDark));
}

export function setMrwRankArray(rankList: DataForMrwPlayerRank[]): void {
    _mrwRankArray = rankList;
}
export function getMrwRankList(): DataForMrwPlayerRank[] | null {
    return _mrwRankArray;
}

export function getCoStatistics(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<CommonGetCoStatisticsResponse>> {
    return CoStatisticsResource.load(null);
}
export function setCoStatistics(data: CommonGetCoStatisticsResponse): void {
    _coStatisticsController.setData(null, data);
}

export function getIsTransparentTouchLayerTouched(): boolean {
    return _isTransparentTouchLayerTouched;
}
export function setIsTransparentTouchLayerTouched(isTouched: boolean): void {
    _isTransparentTouchLayerTouched = isTouched;
}
