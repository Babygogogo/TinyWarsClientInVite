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

let _baseHandler: WarUiBridgeHandler = { ..._DEFAULT_HANDLER };
let _handler: WarUiBridgeHandler     = { ..._DEFAULT_HANDLER };
const _patchStack: Array<{ token: number; patch: Partial<WarUiBridgeHandler> }> = [];
let _nextPatchToken = 0;
let _baseHandlerToken = 0;

export function getBaseHandlerToken(): number {
    return _baseHandlerToken;
}

function _applyPartial(target: WarUiBridgeHandler, patch: Partial<WarUiBridgeHandler>): void {
    const dest = target as unknown as Record<string, unknown>;
    for (const key in patch) {
        const k = key as keyof WarUiBridgeHandler;
        const fn = patch[k];
        if (fn !== undefined) {
            dest[k] = fn;
        }
    }
}

function _recomputeHandler(): void {
    const next: WarUiBridgeHandler = { ..._baseHandler };
    for (const entry of _patchStack) {
        _applyPartial(next, entry.patch);
    }
    _handler = next;
}

export function setHandler(handler: Partial<WarUiBridgeHandler> | null): void {
    const nextBase: WarUiBridgeHandler = { ..._DEFAULT_HANDLER };
    if (handler != null) {
        _applyPartial(nextBase, handler);
    }
    _baseHandler = nextBase;
    ++_baseHandlerToken;
    _patchStack.length = 0;
    _recomputeHandler();
}

export function resetHandler(): void {
    setHandler(null);
}

export function setBaseHandler(handler: Partial<WarUiBridgeHandler> | null): void {
    const nextBase: WarUiBridgeHandler = { ..._DEFAULT_HANDLER };
    if (handler != null) {
        _applyPartial(nextBase, handler);
    }
    _baseHandler = nextBase;
    ++_baseHandlerToken;
    _recomputeHandler();
}

export function clearBaseHandler(): void {
    setBaseHandler(null);
}

export function patchHandler(patch: Partial<WarUiBridgeHandler>): () => void {
    const token = ++_nextPatchToken;
    _patchStack.push({ token : token, patch : { ...patch } });
    _recomputeHandler();

    let revoked = false;
    return () => {
        if (revoked) {
            return;
        }
        revoked = true;
        const index = _patchStack.findIndex(entry => entry.token === token);
        if (index >= 0) {
            _patchStack.splice(index, 1);
            _recomputeHandler();
        }
    };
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
