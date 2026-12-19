import type {
    BaseWar_Model_War,
    GameConfigs_GameConfig,
} from "../internal.ts";
import type { WeaBigDialogueSimple } from "../proto/schema/CommonProto/WarEvent/WeaBigDialogueSimple.ts";
import type { WeaSmallDialogueSimple } from "../proto/schema/CommonProto/WarEvent/WeaSmallDialogueSimple.ts";

export interface BeginTurnOptions {
    gameConfig          : GameConfigs_GameConfig.GameConfig;
    playerIndex         : number;
    teamIndex           : number;
    nickname            : string;
    coId                : number;
    unitAndTileSkinId   : number;
}

export interface CaptureProgressOptions {
    maxValue        : number;
    currentValue    : number;
    newValue        : number;
}

export interface BigDialogueOptions {
    war         : BaseWar_Model_War.War;
    actionData  : WeaBigDialogueSimple;
}

export interface SmallDialogueOptions {
    war         : BaseWar_Model_War.War;
    actionData  : WeaSmallDialogueSimple;
}

export interface WarUiBridgeHandler {
    showBeginTurn       : (options: BeginTurnOptions) => Promise<void>;
    showCaptureProgress : (options: CaptureProgressOptions) => Promise<void>;
    showBigDialogue     : (options: BigDialogueOptions) => Promise<void>;
    showSmallDialogue   : (options: SmallDialogueOptions) => Promise<void>;
}

const _DEFAULT_HANDLER: WarUiBridgeHandler = {
    showBeginTurn       : () => Promise.resolve(),
    showCaptureProgress : () => Promise.resolve(),
    showBigDialogue     : () => Promise.resolve(),
    showSmallDialogue   : () => Promise.resolve(),
};

let _handler: WarUiBridgeHandler = { ..._DEFAULT_HANDLER };

export function setHandler(handler: Partial<WarUiBridgeHandler> | null): void {
    _handler = { ..._DEFAULT_HANDLER };
    if (handler == null) {
        return;
    }

    if (handler.showBeginTurn !== undefined)       _handler.showBeginTurn       = handler.showBeginTurn;
    if (handler.showCaptureProgress !== undefined) _handler.showCaptureProgress = handler.showCaptureProgress;
    if (handler.showBigDialogue !== undefined)     _handler.showBigDialogue     = handler.showBigDialogue;
    if (handler.showSmallDialogue !== undefined)   _handler.showSmallDialogue   = handler.showSmallDialogue;
}

export function resetHandler(): void {
    _handler = { ..._DEFAULT_HANDLER };
}

export function showBeginTurn(options: BeginTurnOptions): Promise<void> {
    return _handler.showBeginTurn(options);
}

export function showCaptureProgress(options: CaptureProgressOptions): Promise<void> {
    return _handler.showCaptureProgress(options);
}

export function showBigDialogue(options: BigDialogueOptions): Promise<void> {
    return _handler.showBigDialogue(options);
}

export function showSmallDialogue(options: SmallDialogueOptions): Promise<void> {
    return _handler.showSmallDialogue(options);
}
