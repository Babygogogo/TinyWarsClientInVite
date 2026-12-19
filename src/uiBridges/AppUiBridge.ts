import type {
    AuxiliaryTypes_AuxiliaryTypes,
    GameConfigs_GameConfig,
    Lang_TextType,
} from "../internal.ts";
import type { WorldSave } from "../proto/schema/CommonProto/RogueLike/WorldSave.ts";

export interface AlertOptions {
    getTitle    : () => string;
    getContent  : () => string;
    callback?   : () => unknown;
}

export interface ConfirmOptions {
    getTitle?           : () => string;
    getContent          : () => string;
    callback            : () => unknown;
    callbackOnCancel?   : () => unknown;
    getTextForConfirm?  : () => string;
    getTextForCancel?   : () => string;
    showButtonClose?    : boolean;
    showRedConfirm?     : boolean;
}

export interface BlockOptions {
    title   : string;
    content : string;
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
}

export interface ChooseCoAndColorOptions {
    gcData                  : GameConfigs_GameConfig.GameConfig;
    availableCoIdArray      : number[];
    availableSkinIdArray    : number[];
    currentCoId             : number;
    currentSkinId           : number;
    callback                : (coId: number, unitAndTileSkinId: number) => void;
}

export interface ChooseSingleMapEditorSlotOptions {
    currentSlotIndex        : number;
    needConfirmOverwrite    : boolean;
    needNonEmptySlot        : boolean;
    allowPlay?              : boolean;
    getTitleText?           : (() => string) | null;
    getHelpText             : (() => string) | null;
    callback                : (slotIndex: number) => void;
}

export interface RlwRunSummaryOptions {
    worldSave?              : WorldSave | null;
    isLeaderboardEligible?  : boolean | null;
}

export interface AppUiBridgeHandler {
    showToast                   : (text: string) => void;
    showToastLang               : (textType: Lang_TextType.TextType) => void;
    showAlert                   : (options: AlertOptions) => void;
    showConfirm                 : (options: ConfirmOptions) => void;
    showError                   : (content: string) => void;
    openBlock                   : (options: BlockOptions) => void;
    closeBlock                  : () => void;
    chooseSingleNumber          : (options: ChooseSingleNumberOptions) => void;
    chooseCoAndColor            : (options: ChooseCoAndColorOptions) => void;
    chooseSingleMapEditorSlot   : (options: ChooseSingleMapEditorSlotOptions) => void;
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
    chooseSingleNumber        : () => {},
    chooseCoAndColor          : () => {},
    chooseSingleMapEditorSlot : () => {},
    isChatPanelOpen           : () => false,
    openRlwPostBattleConfirm  : () => {},
    openRlwTalentReward       : () => {},
    openRlwRunSummary         : () => {},
};

let _handler: AppUiBridgeHandler = { ..._DEFAULT_HANDLER };

export function setHandler(handler: Partial<AppUiBridgeHandler> | null): void {
    _handler = { ..._DEFAULT_HANDLER };
    if (handler == null) {
        return;
    }

    if (handler.showToast !== undefined)                 _handler.showToast                 = handler.showToast;
    if (handler.showToastLang !== undefined)             _handler.showToastLang             = handler.showToastLang;
    if (handler.showAlert !== undefined)                 _handler.showAlert                 = handler.showAlert;
    if (handler.showConfirm !== undefined)               _handler.showConfirm               = handler.showConfirm;
    if (handler.showError !== undefined)                 _handler.showError                 = handler.showError;
    if (handler.openBlock !== undefined)                 _handler.openBlock                 = handler.openBlock;
    if (handler.closeBlock !== undefined)                _handler.closeBlock                = handler.closeBlock;
    if (handler.chooseSingleNumber !== undefined)        _handler.chooseSingleNumber        = handler.chooseSingleNumber;
    if (handler.chooseCoAndColor !== undefined)          _handler.chooseCoAndColor          = handler.chooseCoAndColor;
    if (handler.chooseSingleMapEditorSlot !== undefined) _handler.chooseSingleMapEditorSlot = handler.chooseSingleMapEditorSlot;
    if (handler.isChatPanelOpen !== undefined)           _handler.isChatPanelOpen           = handler.isChatPanelOpen;
    if (handler.openRlwPostBattleConfirm !== undefined)  _handler.openRlwPostBattleConfirm  = handler.openRlwPostBattleConfirm;
    if (handler.openRlwTalentReward !== undefined)       _handler.openRlwTalentReward       = handler.openRlwTalentReward;
    if (handler.openRlwRunSummary !== undefined)         _handler.openRlwRunSummary         = handler.openRlwRunSummary;
}

export function resetHandler(): void {
    _handler = { ..._DEFAULT_HANDLER };
}

export function showToast(text: string): void {
    _handler.showToast(text);
}

export function showToastLang(textType: Lang_TextType.TextType): void {
    _handler.showToastLang(textType);
}

export function showAlert(options: AlertOptions): void {
    _handler.showAlert(options);
}

export function showConfirm(options: ConfirmOptions): void {
    _handler.showConfirm(options);
}

export function showError(content: string): void {
    _handler.showError(content);
}

export function openBlock(options: BlockOptions): void {
    _handler.openBlock(options);
}

export function closeBlock(): void {
    _handler.closeBlock();
}

export function chooseSingleNumber(options: ChooseSingleNumberOptions): void {
    _handler.chooseSingleNumber(options);
}

export function chooseCoAndColor(options: ChooseCoAndColorOptions): void {
    _handler.chooseCoAndColor(options);
}

export function chooseSingleMapEditorSlot(options: ChooseSingleMapEditorSlotOptions): void {
    _handler.chooseSingleMapEditorSlot(options);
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
