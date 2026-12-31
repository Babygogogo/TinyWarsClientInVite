import {
    AppSessions_BlockStore,
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
    type Lang_TextType,
} from "../internal.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import type { WorldSave } from "../proto/schema/CommonProto/RogueLike/WorldSave.ts";
import type { LanguageText } from "../proto/schema/CommonProto/Structure/LanguageText.ts";
import type { SerialPlayer } from "../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export interface AlertOptions {
    getTitle              : () => string;
    getContent            : () => string;
    callback?             : () => unknown;
    callbackOnClose?      : () => unknown;
    preserveOnLoginReset? : boolean;
}

export interface ConfirmOptions {
    getTitle?             : () => string;
    getContent            : () => string;
    callback              : () => unknown;
    callbackOnCancel?     : () => unknown;
    callbackOnClose?      : () => unknown;
    getTextForConfirm?    : () => string;
    getTextForCancel?     : () => string;
    showButtonClose?      : boolean;
    showRedConfirm?       : boolean;
    preserveOnLoginReset? : boolean;
}

export interface ClearPendingDialogsOptions {
    readonly preserveLoginReset? : boolean;
    readonly clearActive?        : boolean;
    readonly settleDropped?      : boolean;
}

export type DialogQueueSnapshot = Readonly<{
    activeModalKind   : "alert" | "confirm" | null;
    pendingModalCount : number;
    hasActiveError    : boolean;
    pendingErrorCount : number;
}>;

export interface BlockOptions {
    title   : string;
    content : string;
}

export interface HelpOptions {
    getTitle?   : () => string;
    getContent  : () => string;
}

export interface InputTextOptions {
    title               : string;
    currentValue        : string;
    tips                : string | null;
    minLength?          : number;
    maxChars            : number | null;
    charRestrict        : string | null;
    canBeEmpty?         : boolean;
    isMultiLine?        : boolean;
    isAutoClose?        : boolean;
    callback            : (text: string, closePanel: () => void) => unknown;
    callbackOnCancel?   : () => unknown;
}

export interface InputIntegerOptions {
    getTitle          : () => string;
    currentValue      : number;
    maxValue          : number;
    minValue          : number;
    getHelpText?      : () => string;
    callback          : (value: number) => unknown;
    callbackOnCancel? : () => unknown;
}

export interface InputNullableIntegerOptions {
    getTitle          : () => string;
    currentValue      : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    maxValue          : number;
    minValue          : number;
    getHelpText?      : () => string;
    callback          : (value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>) => unknown;
    callbackOnCancel? : () => unknown;
}

export interface InputShortLangTextOptions {
    currentTextArray    : LanguageText[];
    maxTextLength       : number;
    allowEmpty?         : boolean;
    getTitleText?       : () => string;
    getHelpText?        : () => string;
    callback            : (textArray: LanguageText[]) => void;
    callbackOnCancel?   : () => unknown;
}

export interface InputLanguageTextOptions {
    maxLength           : number;
    currentTextArray    : LanguageText[] | null;
    isMultiline?        : boolean;
    getTitle            : () => string;
    callback            : (languageTextArray: LanguageText[]) => void;
    callbackOnCancel?   : () => unknown;
}

export interface InputDurationOptions {
    title             : string;
    currentValue      : number;
    maxValue          : number;
    minValue          : number;
    tips              : string | null;
    getHelpText?      : () => string;
    callback          : (value: number) => unknown;
    callbackOnCancel? : () => unknown;
}

export interface ChooseSingleNumberOptions {
    currentNumber           : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    availableNumberArray    : number[];
    showNumber?             : boolean;
    keepOrder?              : boolean;
    columnsCount?           : number;
    getTitleText            : () => string;
    getNumberMainText       : (num: number) => string | Promise<string>;
    getNumberHelpText?      : (num: number) => string | null;
    checkIsNumberRed?       : (num: number) => boolean | Promise<boolean>;
    callbackForSettings?    : () => void;
    callbackOnConfirm       : (num: number) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ChooseMultiNumberOptions {
    currentNumberArray      : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>;
    availableNumberArray    : number[];
    showNumber?             : boolean;
    minChooseCount?         : number;
    maxChooseCount?         : number;
    columnsCount?           : number;
    getTitleText            : () => string;
    getHelpText?            : () => string;
    getNumberMainText       : (num: number) => string | Promise<string>;
    getNumberMainTextColor? : (num: number) => number;
    callbackOnHelp?         : (num: number) => void;
    callbackOnConfirm       : (numberArray: number[]) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ChooseMultiIntegerOptions {
    currentIntegerArray     : number[];
    availableIntegerArray   : number[];
    getTitleText            : () => string;
    callbackOnConfirm       : (integerArray: number[]) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ChooseCoAndColorOptions {
    gcData                  : GameConfigs_GameConfig.GameConfig;
    availableCoIdArray      : number[];
    availableSkinIdArray    : number[];
    currentCoId             : number;
    currentSkinId           : number;
    callback                : (coId: number, unitAndTileSkinId: number) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ChooseSingleMapEditorSlotOptions {
    currentSlotIndex        : number;
    needConfirmOverwrite    : boolean;
    needNonEmptySlot        : boolean;
    allowPlay?              : boolean;
    getTitleText?           : (() => string) | null;
    getHelpText             : (() => string) | null;
    callback                : (slotIndex: number) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ChooseSingleSkinIdOptions {
    currentSkinId           : number | null;
    availableSkinIdArray    : number[];
    getHelpText?            : () => string;
    callback                : (skinId: number) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ChooseSingleCoIdOptions {
    currentCoId         : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    availableCoIdArray  : number[];
    gameConfig          : GameConfigs_GameConfig.GameConfig;
    isBan               : boolean;
    keepOpenOnConfirm?  : boolean;
    callbackOnConfirm   : (coId: number) => void;
    callbackOnSetNull?  : () => void;
    callbackOnCancel?   : () => unknown;
}

export interface ChooseMultiUnitTypeOptions {
    gameConfig              : GameConfigs_GameConfig.GameConfig;
    currentUnitTypeArray    : number[];
    availableUnitTypeArray  : number[];
    getTitleText?           : () => string;
    getHelpText?            : (() => string) | null;
    callbackOnConfirm       : (unitTypeIdArray: number[]) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ChooseSingleNormalMapIdOptions {
    availableNormalMapIdArray   : number[];
    getTitleText                : () => string;
    isAutoClose?                : boolean;
    callback                    : (normalMapId: number) => void;
    callbackOnCancel?           : () => unknown;
}

export interface ChooseSingleSpmSaveSlotOptions {
    currentSlotIndex        : number;
    needComment             : boolean;
    needConfirmOverwrite    : boolean;
    needNonEmptyData?       : boolean;
    getHelpText?            : () => string;
    callback                : (slotIndex: number, comment: string | null) => void;
    callbackOnCancel?       : () => unknown;
}

export interface ShowMapOptions {
    warInfo?    : {
        warData             : SerialWar;
        showInitialWarData  : boolean;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    };
    mapInfo?    : {
        mapRawData          : MapRawData;
        gameConfig          : GameConfigs_GameConfig.GameConfig;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    };
}

export interface ShowCoInfoOptions {
    gameConfig  : GameConfigs_GameConfig.GameConfig;
    coId        : number;
}

export interface RlwRunSummaryOptions {
    worldSave?              : WorldSave | null;
    isLeaderboardEligible?  : boolean | null;
}

export type ConfirmChoiceResult = "confirm" | "cancel" | "dismiss";

export type InputNullableIntegerResult =
    | { confirmed: true; value: number | null }
    | { confirmed: false };

export interface ChooseCoAndColorResult {
    coId              : number;
    unitAndTileSkinId : number;
}

export type ChooseSingleCoIdResult =
    | { type: "selected"; coId: number }
    | { type: "setNull" }
    | { type: "cancelled" };

export interface ChooseSingleSpmSaveSlotResult {
    slotIndex : number;
    comment   : string | null;
}

export interface AppUiBridgeHandler {
    showToast                   : (text: string) => void;
    showToastLang               : (textType: Lang_TextType.TextType) => void;
    showAlert                   : (options: AlertOptions) => void;
    showConfirm                 : (options: ConfirmOptions) => void;
    showError                   : (content: string, onClose?: () => void) => void;
    openBlock                   : (options: BlockOptions) => void;
    closeBlock                  : () => void;
    showHelp                    : (options: HelpOptions) => void;
    inputText                   : (options: InputTextOptions) => void;
    inputInteger                : (options: InputIntegerOptions) => void;
    inputNullableInteger        : (options: InputNullableIntegerOptions) => void;
    inputShortLangText          : (options: InputShortLangTextOptions) => void;
    inputLanguageText           : (options: InputLanguageTextOptions) => void;
    inputDuration               : (options: InputDurationOptions) => void;
    chooseSingleNumber          : (options: ChooseSingleNumberOptions) => void;
    chooseMultiNumber           : (options: ChooseMultiNumberOptions) => void;
    chooseMultiInteger          : (options: ChooseMultiIntegerOptions) => void;
    chooseCoAndColor            : (options: ChooseCoAndColorOptions) => void;
    chooseSingleMapEditorSlot   : (options: ChooseSingleMapEditorSlotOptions) => void;
    chooseSingleSkinId          : (options: ChooseSingleSkinIdOptions) => void;
    chooseSingleCoId            : (options: ChooseSingleCoIdOptions) => void;
    chooseMultiUnitType         : (options: ChooseMultiUnitTypeOptions) => void;
    chooseSingleNormalMapId     : (options: ChooseSingleNormalMapIdOptions) => void;
    chooseSingleSpmSaveSlot     : (options: ChooseSingleSpmSaveSlotOptions) => void;
    showMap                     : (options: ShowMapOptions) => void;
    showCoInfo                  : (options: ShowCoInfoOptions) => void;
    showUserInfo                : (userId: number) => void;
    isChatPanelOpen             : () => boolean;
    openRlwPostBattleConfirm    : () => void;
    openRlwTalentReward         : () => void;
    openRlwRunSummary           : (options?: RlwRunSummaryOptions) => void;
}

const _DEFAULT_HANDLER: AppUiBridgeHandler = {
    showToast                 : () => {},
    showToastLang             : () => {},
    showAlert                 : () => {},
    showConfirm               : () => {},
    showError                 : () => {},
    openBlock                 : () => {},
    closeBlock                : () => {},
    showHelp                  : () => {},
    inputText                 : () => {},
    inputInteger              : () => {},
    inputNullableInteger      : () => {},
    inputShortLangText        : () => {},
    inputLanguageText         : () => {},
    inputDuration             : () => {},
    chooseSingleNumber        : () => {},
    chooseMultiNumber         : () => {},
    chooseMultiInteger        : () => {},
    chooseCoAndColor          : () => {},
    chooseSingleMapEditorSlot : () => {},
    chooseSingleSkinId        : () => {},
    chooseSingleCoId          : () => {},
    chooseMultiUnitType       : () => {},
    chooseSingleNormalMapId   : () => {},
    chooseSingleSpmSaveSlot   : () => {},
    showMap                   : () => {},
    showCoInfo                : () => {},
    showUserInfo              : () => {},
    isChatPanelOpen           : () => false,
    openRlwPostBattleConfirm  : () => {},
    openRlwTalentReward       : () => {},
    openRlwRunSummary         : () => {},
};

const MAX_PENDING_ERROR_QUEUE_SIZE = 5;

interface QueuedAlertEntry {
    readonly kind       : "alert";
    readonly rawOptions : AlertOptions;
    wrappedOptions      : AlertOptions;
    settled             : boolean;
}

interface QueuedConfirmEntry {
    readonly kind       : "confirm";
    readonly rawOptions : ConfirmOptions;
    wrappedOptions      : ConfirmOptions;
    settled             : boolean;
}

type QueuedModalEntry = QueuedAlertEntry | QueuedConfirmEntry;

interface QueuedErrorEntry {
    readonly content               : string;
    readonly rawOnClose?           : () => void;
    readonly extraOnCloseCallbacks : Array<() => void>;
    wrappedOnClose                 : () => void;
    settled                        : boolean;
}

let _baseHandler: AppUiBridgeHandler = { ..._DEFAULT_HANDLER };
let _handler: AppUiBridgeHandler     = { ..._DEFAULT_HANDLER };
const _patchStack: Array<{ token: number; patch: Partial<AppUiBridgeHandler> }> = [];
let _nextPatchToken = 0;
let _baseHandlerToken = 0;
let _subscribedBlockStoreEpoch = -1;
let _lastSyncedBlockSignature: string | null = null;
let _activeModal: QueuedModalEntry | null = null;
const _modalQueue: QueuedModalEntry[] = [];
let _modalCallbackDepth = 0;
let _isPumpingModalQueue = false;
let _activeError: QueuedErrorEntry | null = null;
const _errorQueue: QueuedErrorEntry[] = [];
let _errorCallbackDepth = 0;
let _isPumpingErrorQueue = false;

function _invokeSafely(
    callback?        : () => unknown,
    onCallbackError? : (error: unknown) => void,
): void {
    if (callback == null) {
        return;
    }
    try {
        const result = callback();
        if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
            void Promise.resolve(result).catch((error: unknown) => {
                onCallbackError?.(error);
            });
        }
    } catch (error) {
        onCallbackError?.(error);
    }
}

function _resetDialogQueuesSilently(): void {
    if (_activeModal != null) {
        _activeModal.settled = true;
        _activeModal = null;
    }
    for (const entry of _modalQueue) {
        entry.settled = true;
    }
    _modalQueue.length = 0;
    _modalCallbackDepth = 0;
    _isPumpingModalQueue = false;

    if (_activeError != null) {
        _activeError.settled = true;
        _activeError = null;
    }
    for (const entry of _errorQueue) {
        entry.settled = true;
    }
    _errorQueue.length = 0;
    _errorCallbackDepth = 0;
    _isPumpingErrorQueue = false;
}

function _getModalDropCallback(entry: QueuedModalEntry): (() => unknown) | undefined {
    return entry.kind === "confirm"
        ? (entry.rawOptions.callbackOnClose ?? entry.rawOptions.callbackOnCancel)
        : entry.rawOptions.callbackOnClose;
}

function _settleErrorEntryCallbacks(
    entry            : QueuedErrorEntry,
    onCallbackError? : (error: unknown) => void,
): void {
    _invokeSafely(entry.rawOnClose, onCallbackError);
    for (const cb of [...entry.extraOnCloseCallbacks]) {
        _invokeSafely(cb, onCallbackError);
    }
}

function _createAlertEntry(rawOptions: AlertOptions): QueuedAlertEntry {
    const entry: QueuedAlertEntry = {
        kind           : "alert",
        rawOptions     : rawOptions,
        wrappedOptions : rawOptions,
        settled        : false,
    };
    const settleAndRun = (fn?: () => unknown): unknown => {
        if (entry.settled) {
            return undefined;
        }
        entry.settled = true;
        if (_activeModal === entry) {
            _activeModal = null;
        }
        ++_modalCallbackDepth;
        try {
            return fn?.();
        } finally {
            --_modalCallbackDepth;
            _pumpModalQueue();
        }
    };
    entry.wrappedOptions = {
        ...rawOptions,
        callback        : () => settleAndRun(rawOptions.callback),
        callbackOnClose : () => settleAndRun(rawOptions.callbackOnClose),
    };
    return entry;
}

function _createConfirmEntry(rawOptions: ConfirmOptions): QueuedConfirmEntry {
    const entry: QueuedConfirmEntry = {
        kind           : "confirm",
        rawOptions     : rawOptions,
        wrappedOptions : rawOptions,
        settled        : false,
    };
    const settleAndRun = (fn?: () => unknown): unknown => {
        if (entry.settled) {
            return undefined;
        }
        entry.settled = true;
        if (_activeModal === entry) {
            _activeModal = null;
        }
        ++_modalCallbackDepth;
        try {
            return fn?.();
        } finally {
            --_modalCallbackDepth;
            _pumpModalQueue();
        }
    };
    entry.wrappedOptions = {
        ...rawOptions,
        callback         : () => settleAndRun(rawOptions.callback),
        callbackOnCancel : () => settleAndRun(rawOptions.callbackOnCancel),
        callbackOnClose  : () => settleAndRun(rawOptions.callbackOnClose),
    };
    return entry;
}

function _createErrorEntry(content: string, rawOnClose?: () => void): QueuedErrorEntry {
    const entry: QueuedErrorEntry = {
        content               : content,
        rawOnClose            : rawOnClose,
        extraOnCloseCallbacks : [],
        wrappedOnClose        : () => {},
        settled               : false,
    };
    entry.wrappedOnClose = (): void => {
        if (entry.settled) {
            return;
        }
        entry.settled = true;
        if (_activeError === entry) {
            _activeError = null;
        }
        ++_errorCallbackDepth;
        try {
            _settleErrorEntryCallbacks(entry);
        } finally {
            --_errorCallbackDepth;
            _pumpErrorQueue();
        }
    };
    return entry;
}

function _dispatchModalEntry(entry: QueuedModalEntry): void {
    const handlerKey = entry.kind === "alert" ? "showAlert" : "showConfirm";
    if (!_hasCustomHandler(handlerKey)) {
        entry.settled = true;
        ++_modalCallbackDepth;
        try {
            _invokeSafely(_getModalDropCallback(entry));
        } finally {
            --_modalCallbackDepth;
        }
        return;
    }

    _activeModal = entry;
    try {
        if (entry.kind === "alert") {
            _handler.showAlert(entry.wrappedOptions);
        } else {
            _handler.showConfirm(entry.wrappedOptions);
        }
    } catch (error) {
        entry.settled = true;
        if (_activeModal === entry) {
            _activeModal = null;
        }
        throw error;
    }
}

function _pumpModalQueue(): void {
    if (_isPumpingModalQueue || (_modalCallbackDepth > 0)) {
        return;
    }
    _isPumpingModalQueue = true;
    try {
        while ((_activeModal == null) && (_modalCallbackDepth === 0) && (_modalQueue.length > 0)) {
            const next = _modalQueue.shift()!;
            if (next.settled) {
                continue;
            }
            _dispatchModalEntry(next);
        }
    } finally {
        _isPumpingModalQueue = false;
    }
}

function _dispatchErrorEntry(entry: QueuedErrorEntry): void {
    if (!_hasCustomHandler("showError")) {
        entry.settled = true;
        ++_errorCallbackDepth;
        try {
            _settleErrorEntryCallbacks(entry);
        } finally {
            --_errorCallbackDepth;
        }
        return;
    }

    _activeError = entry;
    try {
        _handler.showError(entry.content, entry.wrappedOnClose);
    } catch (error) {
        entry.settled = true;
        if (_activeError === entry) {
            _activeError = null;
        }
        throw error;
    }
}

function _pumpErrorQueue(): void {
    if (_isPumpingErrorQueue || (_errorCallbackDepth > 0)) {
        return;
    }
    _isPumpingErrorQueue = true;
    try {
        while ((_activeError == null) && (_errorCallbackDepth === 0) && (_errorQueue.length > 0)) {
            const next = _errorQueue.shift()!;
            if (next.settled) {
                continue;
            }
            _dispatchErrorEntry(next);
        }
    } finally {
        _isPumpingErrorQueue = false;
    }
}

export function getBaseHandlerToken(): number {
    return _baseHandlerToken;
}

function _getBlockStore(): typeof AppSessions_BlockStore | null {
    return ((AppSessions_BlockStore as typeof AppSessions_BlockStore | undefined) != null)
        && (typeof AppSessions_BlockStore.getResetEpoch === "function")
        ? AppSessions_BlockStore
        : null;
}

function _getBlockSignature(entry: AppSessions_BlockStore.BlockEntry | null): string | null {
    if (entry == null) {
        return null;
    }
    return JSON.stringify([entry.title ?? null, entry.content ?? null]);
}

function _syncBlockToHandler(snapshot: AppSessions_BlockStore.BlockStoreSnapshot): void {
    if (snapshot.activeEntry != null) {
        if (!_hasCustomHandler("openBlock")) {
            _lastSyncedBlockSignature = null;
            return;
        }
        const nextSignature = _getBlockSignature(snapshot.activeEntry);
        if (_lastSyncedBlockSignature === nextSignature) {
            return;
        }
        _lastSyncedBlockSignature = nextSignature;
        _handler.openBlock({
            title   : snapshot.activeEntry.title,
            content : snapshot.activeEntry.content,
        });
        return;
    }

    if (_lastSyncedBlockSignature == null) {
        return;
    }
    _lastSyncedBlockSignature = null;
    if (_hasCustomHandler("closeBlock")) {
        _handler.closeBlock();
    }
}

function _ensureBlockStoreSynced(): void {
    const blockStore = _getBlockStore();
    if (blockStore == null) {
        return;
    }
    const currentEpoch = blockStore.getResetEpoch();
    if (_subscribedBlockStoreEpoch === currentEpoch) {
        return;
    }
    _subscribedBlockStoreEpoch = currentEpoch;
    _lastSyncedBlockSignature = null;
    blockStore.subscribe((snapshot) => {
        _syncBlockToHandler(snapshot);
    });
}

function _applyPartial(target: AppUiBridgeHandler, patch: Partial<AppUiBridgeHandler>): void {
    const dest = target as unknown as Record<string, unknown>;
    for (const key in patch) {
        const k = key as keyof AppUiBridgeHandler;
        const fn = patch[k];
        if (fn !== undefined) {
            dest[k] = fn;
        }
    }
}

function _recomputeHandler(resetBlockSync = false): void {
    const prevOpenBlock = _handler.openBlock;
    const prevCloseBlock = _handler.closeBlock;
    const next: AppUiBridgeHandler = { ..._baseHandler };
    for (const entry of _patchStack) {
        _applyPartial(next, entry.patch);
    }
    _handler = next;

    const didBlockHandlerChange = resetBlockSync
        || (prevOpenBlock !== _handler.openBlock)
        || (prevCloseBlock !== _handler.closeBlock);
    if (didBlockHandlerChange) {
        _lastSyncedBlockSignature = null;
    }

    const blockStore = _getBlockStore();
    if (blockStore == null) {
        return;
    }
    _ensureBlockStoreSynced();
    if (didBlockHandlerChange && _hasCustomHandler("openBlock") && (blockStore.getActiveEntry() != null)) {
        _syncBlockToHandler(blockStore.getSnapshot());
    }
}

function _hasCustomHandler<K extends keyof AppUiBridgeHandler>(key: K): boolean {
    return _handler[key] !== _DEFAULT_HANDLER[key];
}

function _createSettledPromise<T>(executor: (settle: (value: T) => void) => void): Promise<T> {
    return new Promise<T>(resolve => {
        let settled = false;
        const settle = (value: T): void => {
            if (settled) {
                return;
            }
            settled = true;
            resolve(value);
        };
        executor(settle);
    });
}

export function setHandler(handler: Partial<AppUiBridgeHandler> | null): void {
    _resetDialogQueuesSilently();
    const nextBase: AppUiBridgeHandler = { ..._DEFAULT_HANDLER };
    if (handler != null) {
        _applyPartial(nextBase, handler);
    }
    _baseHandler = nextBase;
    ++_baseHandlerToken;
    _patchStack.length = 0;
    _recomputeHandler(handler == null);
}

export function resetHandler(): void {
    setHandler(null);
}

export function setBaseHandler(handler: Partial<AppUiBridgeHandler> | null): void {
    const nextBase: AppUiBridgeHandler = { ..._DEFAULT_HANDLER };
    if (handler != null) {
        _applyPartial(nextBase, handler);
    }
    _baseHandler = nextBase;
    ++_baseHandlerToken;
    _recomputeHandler(false);
}

export function clearBaseHandler(): void {
    setBaseHandler(null);
}

export function patchHandler(patch: Partial<AppUiBridgeHandler>): () => void {
    const token = ++_nextPatchToken;
    _patchStack.push({ token : token, patch : { ...patch } });
    _recomputeHandler(false);

    let revoked = false;
    return () => {
        if (revoked) {
            return;
        }
        revoked = true;
        const index = _patchStack.findIndex(entry => entry.token === token);
        if (index >= 0) {
            _patchStack.splice(index, 1);
            _recomputeHandler(false);
        }
    };
}

export function showToast(text: string): void {
    _handler.showToast(text);
}

export function showToastLang(textType: Lang_TextType.TextType): void {
    _handler.showToastLang(textType);
}

export function clearPendingDialogs(options?: ClearPendingDialogsOptions): void {
    const preserveLoginReset = options?.preserveLoginReset ?? true;
    const clearActive        = options?.clearActive ?? false;
    const settleDropped      = options?.settleDropped ?? true;

    const droppedModals: QueuedModalEntry[] = [];
    if (
        clearActive
        && (_activeModal != null)
        && (!(preserveLoginReset && (_activeModal.rawOptions.preserveOnLoginReset === true)))
    ) {
        droppedModals.push(_activeModal);
        _activeModal = null;
    }

    const keptModals: QueuedModalEntry[] = [];
    for (const entry of _modalQueue) {
        if (preserveLoginReset && (entry.rawOptions.preserveOnLoginReset === true)) {
            keptModals.push(entry);
        } else {
            droppedModals.push(entry);
        }
    }
    _modalQueue.length = 0;
    _modalQueue.push(...keptModals);

    const droppedErrors: QueuedErrorEntry[] = [];
    if (clearActive) {
        if (_activeError != null) {
            droppedErrors.push(_activeError);
            _activeError = null;
        }
        if (_errorQueue.length > 0) {
            droppedErrors.push(..._errorQueue);
            _errorQueue.length = 0;
        }
    }

    for (const entry of droppedModals) {
        entry.settled = true;
    }
    for (const entry of droppedErrors) {
        entry.settled = true;
    }

    if (settleDropped) {
        if (droppedModals.length > 0) {
            ++_modalCallbackDepth;
            try {
                for (const entry of droppedModals) {
                    _invokeSafely(_getModalDropCallback(entry));
                }
            } finally {
                --_modalCallbackDepth;
            }
        }
        if (droppedErrors.length > 0) {
            ++_errorCallbackDepth;
            try {
                for (const entry of droppedErrors) {
                    _settleErrorEntryCallbacks(entry);
                }
            } finally {
                --_errorCallbackDepth;
            }
        }
    }

    if ((_activeModal == null) && (_modalCallbackDepth === 0)) {
        _pumpModalQueue();
    }
    if ((_activeError == null) && (_errorCallbackDepth === 0)) {
        _pumpErrorQueue();
    }
}

export function getDialogQueueSnapshot(): DialogQueueSnapshot {
    return Object.freeze({
        activeModalKind   : _activeModal?.kind ?? null,
        pendingModalCount : _modalQueue.length,
        hasActiveError    : _activeError != null,
        pendingErrorCount : _errorQueue.length,
    });
}

export function replayActiveModal(
    kind           : "alert" | "confirm",
    wrappedOptions : AlertOptions | ConfirmOptions,
): boolean {
    const entry = _activeModal;
    if ((entry == null) || entry.settled || (entry.kind !== kind) || (entry.wrappedOptions !== wrappedOptions)) {
        return false;
    }
    const handlerKey = kind === "alert" ? "showAlert" : "showConfirm";
    if (!_hasCustomHandler(handlerKey)) {
        settleActiveModalFallback(kind, wrappedOptions);
        return false;
    }
    try {
        if (entry.kind === "alert") {
            _handler.showAlert(entry.wrappedOptions);
        } else {
            _handler.showConfirm(entry.wrappedOptions);
        }
    } catch (error) {
        entry.settled = true;
        if (_activeModal === entry) {
            _activeModal = null;
        }
        throw error;
    }
    return true;
}

export function replayActiveError(wrappedOnClose?: () => void): boolean {
    const entry = _activeError;
    if ((entry == null) || entry.settled || (entry.wrappedOnClose !== wrappedOnClose)) {
        return false;
    }
    if (!_hasCustomHandler("showError")) {
        settleActiveErrorFallback(wrappedOnClose);
        return false;
    }
    try {
        _handler.showError(entry.content, entry.wrappedOnClose);
    } catch (error) {
        entry.settled = true;
        if (_activeError === entry) {
            _activeError = null;
        }
        throw error;
    }
    return true;
}

export function settleActiveModalFallback(
    kind             : "alert" | "confirm",
    wrappedOptions   : AlertOptions | ConfirmOptions,
    onCallbackError? : (error: unknown) => void,
): void {
    const entry = _activeModal;
    if ((entry == null) || entry.settled || (entry.kind !== kind) || (entry.wrappedOptions !== wrappedOptions)) {
        return;
    }
    entry.settled = true;
    _activeModal = null;
    const fallbackCallback = entry.kind === "alert"
        ? (entry.rawOptions.callbackOnClose ?? entry.rawOptions.callback)
        : (entry.rawOptions.callbackOnClose ?? entry.rawOptions.callbackOnCancel);
    ++_modalCallbackDepth;
    try {
        _invokeSafely(fallbackCallback, onCallbackError);
    } finally {
        --_modalCallbackDepth;
        _pumpModalQueue();
    }
}

export function settleActiveErrorFallback(
    wrappedOnClose?  : () => void,
    onCallbackError? : (error: unknown) => void,
): void {
    const entry = _activeError;
    if ((entry == null) || entry.settled || (entry.wrappedOnClose !== wrappedOnClose)) {
        return;
    }
    entry.settled = true;
    _activeError = null;
    ++_errorCallbackDepth;
    try {
        _settleErrorEntryCallbacks(entry, onCallbackError);
    } finally {
        --_errorCallbackDepth;
        _pumpErrorQueue();
    }
}

export function showAlert(options: AlertOptions): void {
    if (!_hasCustomHandler("showAlert")) {
        return;
    }
    _modalQueue.push(_createAlertEntry(options));
    _pumpModalQueue();
}

export function showConfirm(options: ConfirmOptions): void {
    if (!_hasCustomHandler("showConfirm")) {
        return;
    }
    _modalQueue.push(_createConfirmEntry(options));
    _pumpModalQueue();
}

export function showError(content: string, onClose?: () => void): void {
    if (!_hasCustomHandler("showError")) {
        return;
    }
    if ((_activeError != null) && (!_activeError.settled) && (_activeError.content === content)) {
        if (onClose != null) {
            _activeError.extraOnCloseCallbacks.push(onClose);
        }
        return;
    }
    const existingPending = _errorQueue.find(entry => (!entry.settled) && (entry.content === content));
    if (existingPending != null) {
        if (onClose != null) {
            existingPending.extraOnCloseCallbacks.push(onClose);
        }
        return;
    }
    const isAtCapacity = _activeError != null
        ? (_errorQueue.length >= MAX_PENDING_ERROR_QUEUE_SIZE)
        : (_errorQueue.length > MAX_PENDING_ERROR_QUEUE_SIZE);
    if (isAtCapacity) {
        _invokeSafely(onClose);
        return;
    }
    _errorQueue.push(_createErrorEntry(content, onClose));
    _pumpErrorQueue();
}

export function acquireBlock(options: AppSessions_BlockStore.BlockAcquireOptions): () => void {
    _ensureBlockStoreSynced();
    return AppSessions_BlockStore.acquireBlock(options);
}

export function releaseBlockByKey(key: string): boolean {
    _ensureBlockStoreSynced();
    return AppSessions_BlockStore.releaseBlockByKey(key);
}

export function withBlock<T>(
    options : AppSessions_BlockStore.BlockAcquireOptions,
    task    : () => Promise<T> | T,
): Promise<T> {
    _ensureBlockStoreSynced();
    return AppSessions_BlockStore.withBlock(options, task);
}

export function openBlock(options: BlockOptions): void {
    _ensureBlockStoreSynced();
    AppSessions_BlockStore.acquireBlock({
        title   : options.title,
        content : options.content,
        key     : AppSessions_BlockStore.LEGACY_DEFAULT_BLOCK_KEY,
    });
}

export function closeBlock(): void {
    _ensureBlockStoreSynced();
    AppSessions_BlockStore.releaseBlockByKey(AppSessions_BlockStore.LEGACY_DEFAULT_BLOCK_KEY);
}

export function showHelp(options: HelpOptions): void {
    _handler.showHelp(options);
}

export function inputText(options: InputTextOptions): void {
    _handler.inputText(options);
}

export function inputInteger(options: InputIntegerOptions): void {
    _handler.inputInteger(options);
}

export function inputNullableInteger(options: InputNullableIntegerOptions): void {
    _handler.inputNullableInteger(options);
}

export function inputShortLangText(options: InputShortLangTextOptions): void {
    _handler.inputShortLangText(options);
}

export function inputLanguageText(options: InputLanguageTextOptions): void {
    _handler.inputLanguageText(options);
}

export function inputDuration(options: InputDurationOptions): void {
    _handler.inputDuration(options);
}

export function chooseSingleNumber(options: ChooseSingleNumberOptions): void {
    _handler.chooseSingleNumber(options);
}

export function chooseMultiNumber(options: ChooseMultiNumberOptions): void {
    _handler.chooseMultiNumber(options);
}

export function chooseMultiInteger(options: ChooseMultiIntegerOptions): void {
    _handler.chooseMultiInteger(options);
}

export function chooseCoAndColor(options: ChooseCoAndColorOptions): void {
    _handler.chooseCoAndColor(options);
}

export function chooseSingleMapEditorSlot(options: ChooseSingleMapEditorSlotOptions): void {
    _handler.chooseSingleMapEditorSlot(options);
}

export function chooseSingleSkinId(options: ChooseSingleSkinIdOptions): void {
    _handler.chooseSingleSkinId(options);
}

export function chooseSingleCoId(options: ChooseSingleCoIdOptions): void {
    _handler.chooseSingleCoId(options);
}

export function chooseMultiUnitType(options: ChooseMultiUnitTypeOptions): void {
    _handler.chooseMultiUnitType(options);
}

export function chooseSingleNormalMapId(options: ChooseSingleNormalMapIdOptions): void {
    _handler.chooseSingleNormalMapId(options);
}

export function chooseSingleSpmSaveSlot(options: ChooseSingleSpmSaveSlotOptions): void {
    _handler.chooseSingleSpmSaveSlot(options);
}

export function showMap(options: ShowMapOptions): void {
    _handler.showMap(options);
}

export function showCoInfo(options: ShowCoInfoOptions): void {
    _handler.showCoInfo(options);
}

export function showUserInfo(userId: number): void {
    _handler.showUserInfo(userId);
}

export function isChatPanelOpen(): boolean {
    return _handler.isChatPanelOpen();
}

export function openRlwPostBattleConfirm(): void {
    _handler.openRlwPostBattleConfirm();
}

export function openRlwTalentReward(): void {
    _handler.openRlwTalentReward();
}

export function openRlwRunSummary(options?: RlwRunSummaryOptions): void {
    _handler.openRlwRunSummary(options);
}

export function alertAsync(
    options: Omit<AlertOptions, "callback" | "callbackOnClose">,
): Promise<void> {
    if (!_hasCustomHandler("showAlert")) {
        return Promise.resolve(undefined);
    }
    return _createSettledPromise<void>(settle => {
        showAlert({
            ...options,
            callback        : () => settle(undefined),
            callbackOnClose : () => settle(undefined),
        });
    });
}

export function confirmAsync(
    options: Omit<ConfirmOptions, "callback" | "callbackOnCancel" | "callbackOnClose">,
): Promise<boolean> {
    if (!_hasCustomHandler("showConfirm")) {
        return Promise.resolve(false);
    }
    return _createSettledPromise<boolean>(settle => {
        showConfirm({
            ...options,
            callback         : () => settle(true),
            callbackOnCancel : () => settle(false),
            callbackOnClose  : () => settle(false),
        });
    });
}

export function confirmChoiceAsync(
    options: Omit<ConfirmOptions, "callback" | "callbackOnCancel" | "callbackOnClose">,
): Promise<ConfirmChoiceResult> {
    if (!_hasCustomHandler("showConfirm")) {
        return Promise.resolve("dismiss");
    }
    return _createSettledPromise<ConfirmChoiceResult>(settle => {
        showConfirm({
            ...options,
            callback         : () => settle("confirm"),
            callbackOnCancel : () => settle("cancel"),
            callbackOnClose  : () => settle("dismiss"),
        });
    });
}

export function inputTextAsync(
    options: Omit<InputTextOptions, "callback" | "callbackOnCancel" | "isAutoClose">,
): Promise<string | null> {
    if (!_hasCustomHandler("inputText")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<string | null>(settle => {
        inputText({
            ...options,
            isAutoClose      : true,
            callback         : text => settle(text),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function inputIntegerAsync(
    options: Omit<InputIntegerOptions, "callback" | "callbackOnCancel">,
): Promise<number | null> {
    if (!_hasCustomHandler("inputInteger")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number | null>(settle => {
        inputInteger({
            ...options,
            callback         : value => settle(value),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function inputNullableIntegerAsync(
    options: Omit<InputNullableIntegerOptions, "callback" | "callbackOnCancel">,
): Promise<InputNullableIntegerResult> {
    if (!_hasCustomHandler("inputNullableInteger")) {
        return Promise.resolve({ confirmed : false });
    }
    return _createSettledPromise<InputNullableIntegerResult>(settle => {
        inputNullableInteger({
            ...options,
            callback         : value => settle({ confirmed : true, value : value ?? null }),
            callbackOnCancel : () => settle({ confirmed : false }),
        });
    });
}

export function inputShortLangTextAsync(
    options: Omit<InputShortLangTextOptions, "callback" | "callbackOnCancel">,
): Promise<LanguageText[] | null> {
    if (!_hasCustomHandler("inputShortLangText")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<LanguageText[] | null>(settle => {
        inputShortLangText({
            ...options,
            callback         : textArray => settle(textArray),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function inputLanguageTextAsync(
    options: Omit<InputLanguageTextOptions, "callback" | "callbackOnCancel">,
): Promise<LanguageText[] | null> {
    if (!_hasCustomHandler("inputLanguageText")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<LanguageText[] | null>(settle => {
        inputLanguageText({
            ...options,
            callback         : textArray => settle(textArray),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function inputDurationAsync(
    options: Omit<InputDurationOptions, "callback" | "callbackOnCancel">,
): Promise<number | null> {
    if (!_hasCustomHandler("inputDuration")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number | null>(settle => {
        inputDuration({
            ...options,
            callback         : value => settle(value),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function chooseSingleNumberAsync(
    options: Omit<ChooseSingleNumberOptions, "callbackOnConfirm" | "callbackOnCancel">,
): Promise<number | null> {
    if (!_hasCustomHandler("chooseSingleNumber")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number | null>(settle => {
        chooseSingleNumber({
            ...options,
            callbackOnConfirm : num => settle(num),
            callbackOnCancel  : () => settle(null),
        });
    });
}

export function chooseMultiNumberAsync(
    options: Omit<ChooseMultiNumberOptions, "callbackOnConfirm" | "callbackOnCancel">,
): Promise<number[] | null> {
    if (!_hasCustomHandler("chooseMultiNumber")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number[] | null>(settle => {
        chooseMultiNumber({
            ...options,
            callbackOnConfirm : numberArray => settle(numberArray),
            callbackOnCancel  : () => settle(null),
        });
    });
}

export function chooseMultiIntegerAsync(
    options: Omit<ChooseMultiIntegerOptions, "callbackOnConfirm" | "callbackOnCancel">,
): Promise<number[] | null> {
    if (!_hasCustomHandler("chooseMultiInteger")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number[] | null>(settle => {
        chooseMultiInteger({
            ...options,
            callbackOnConfirm : integerArray => settle(integerArray),
            callbackOnCancel  : () => settle(null),
        });
    });
}

export function chooseCoAndColorAsync(
    options: Omit<ChooseCoAndColorOptions, "callback" | "callbackOnCancel">,
): Promise<ChooseCoAndColorResult | null> {
    if (!_hasCustomHandler("chooseCoAndColor")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<ChooseCoAndColorResult | null>(settle => {
        chooseCoAndColor({
            ...options,
            callback         : (coId, unitAndTileSkinId) => settle({ coId : coId, unitAndTileSkinId : unitAndTileSkinId }),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function chooseSingleMapEditorSlotAsync(
    options: Omit<ChooseSingleMapEditorSlotOptions, "callback" | "callbackOnCancel">,
): Promise<number | null> {
    if (!_hasCustomHandler("chooseSingleMapEditorSlot")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number | null>(settle => {
        chooseSingleMapEditorSlot({
            ...options,
            callback         : slotIndex => settle(slotIndex),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function chooseSingleSkinIdAsync(
    options: Omit<ChooseSingleSkinIdOptions, "callback" | "callbackOnCancel">,
): Promise<number | null> {
    if (!_hasCustomHandler("chooseSingleSkinId")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number | null>(settle => {
        chooseSingleSkinId({
            ...options,
            callback         : skinId => settle(skinId),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function chooseSingleCoIdAsync(
    options: Omit<ChooseSingleCoIdOptions, "callbackOnConfirm" | "callbackOnSetNull" | "callbackOnCancel" | "keepOpenOnConfirm"> & { allowSetNull?: boolean },
): Promise<ChooseSingleCoIdResult> {
    if (!_hasCustomHandler("chooseSingleCoId")) {
        return Promise.resolve({ type : "cancelled" });
    }
    const { allowSetNull, ...rest } = options;
    return _createSettledPromise<ChooseSingleCoIdResult>(settle => {
        const nextOptions: ChooseSingleCoIdOptions = {
            ...rest,
            keepOpenOnConfirm : false,
            callbackOnConfirm : coId => settle({ type : "selected", coId : coId }),
            callbackOnCancel  : () => settle({ type : "cancelled" }),
        };
        if (allowSetNull !== false) {
            nextOptions.callbackOnSetNull = () => settle({ type : "setNull" });
        }
        chooseSingleCoId(nextOptions);
    });
}

export function chooseMultiUnitTypeAsync(
    options: Omit<ChooseMultiUnitTypeOptions, "callbackOnConfirm" | "callbackOnCancel">,
): Promise<number[] | null> {
    if (!_hasCustomHandler("chooseMultiUnitType")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number[] | null>(settle => {
        chooseMultiUnitType({
            ...options,
            callbackOnConfirm : unitTypeIdArray => settle(unitTypeIdArray),
            callbackOnCancel  : () => settle(null),
        });
    });
}

export function chooseSingleNormalMapIdAsync(
    options: Omit<ChooseSingleNormalMapIdOptions, "callback" | "callbackOnCancel" | "isAutoClose">,
): Promise<number | null> {
    if (!_hasCustomHandler("chooseSingleNormalMapId")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<number | null>(settle => {
        chooseSingleNormalMapId({
            ...options,
            isAutoClose      : true,
            callback         : normalMapId => settle(normalMapId),
            callbackOnCancel : () => settle(null),
        });
    });
}

export function chooseSingleSpmSaveSlotAsync(
    options: Omit<ChooseSingleSpmSaveSlotOptions, "callback" | "callbackOnCancel">,
): Promise<ChooseSingleSpmSaveSlotResult | null> {
    if (!_hasCustomHandler("chooseSingleSpmSaveSlot")) {
        return Promise.resolve(null);
    }
    return _createSettledPromise<ChooseSingleSpmSaveSlotResult | null>(settle => {
        chooseSingleSpmSaveSlot({
            ...options,
            callback         : (slotIndex, comment) => settle({ slotIndex : slotIndex, comment : comment }),
            callbackOnCancel : () => settle(null),
        });
    });
}
