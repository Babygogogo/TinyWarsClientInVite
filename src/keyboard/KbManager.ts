import {
    Notifications_Dispatcher,
    Keyboard_KbTypes,
    type Notifications_Types,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal.ts";

interface Listener {
    callback    : Keyboard_KbTypes.KeyCallback;
    thisObject  : unknown;
    priority    : number;
    index       : number;
}

const _allKeys          = new Set<Keyboard_KbTypes.KeyCode>();
const _newKeys          = new Set<Keyboard_KbTypes.KeyCode>();
const _listenerArray    : Listener[] = [];
const _blockerTokenSet  = new Set<number>();
let _nextBlockerToken       = 0;
let _isInitialized          = false;
let _removeNotifyListeners  : (() => void) | null = null;

const _NOTIFY_EVENTS    : Notifications_Types.Listener[] = [
    { type : "GameHidden",   callback : _onNotifyGameHidden },
];

export function init(): void {
    if (_isInitialized) {
        return;
    }
    _isInitialized = true;

    if ((typeof window !== "undefined") && (typeof window.addEventListener === "function")) {
        window.addEventListener("keydown", _onKeyDown, false);
        window.addEventListener("keyup",   _onKeyUp,   false);
        window.addEventListener("blur",    clearKeys,  false);
    }

    const removeNotify = Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null);
    _removeNotifyListeners = typeof removeNotify === "function" ? removeNotify : null;
}
export function resetForTest(): void {
    if (_isInitialized && (typeof window !== "undefined") && (typeof window.removeEventListener === "function")) {
        window.removeEventListener("keydown", _onKeyDown, false);
        window.removeEventListener("keyup",   _onKeyUp,   false);
        window.removeEventListener("blur",    clearKeys,  false);
    }

    const removeNotifyListeners = _removeNotifyListeners;
    _removeNotifyListeners = null;
    removeNotifyListeners?.();

    _allKeys.clear();
    _newKeys.clear();
    _listenerArray.length = 0;
    _blockerTokenSet.clear();
    _nextBlockerToken = 0;
    _isInitialized = false;
}
export function clearKeys(): void {
    _allKeys.clear();
    _newKeys.clear();
}
export function pushBlocker(): () => void {
    const token = ++_nextBlockerToken;
    _blockerTokenSet.add(token);

    let isReleased = false;
    return () => {
        if (isReleased) {
            return;
        }
        isReleased = true;
        _blockerTokenSet.delete(token);
    };
}
export function isBlocked(): boolean {
    return _blockerTokenSet.size > 0;
}

const _EDITABLE_ROLES = new Set([
    "textbox",
    "searchbox",
    "combobox",
    "spinbutton",
]);
const _COMPOSITE_INTERACTIVE_ROLES = new Set([
    "slider",
    "tab",
    "radio",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "option",
    "listbox",
    "treeitem",
]);
const _BASIC_INTERACTIVE_ROLES = new Set([
    "button",
    "link",
    "switch",
    "checkbox",
]);
const _ACTIVATION_KEYS = new Set([
    "Enter",
    " ",
    "Spacebar",
]);
const _COMPOSITE_NAVIGATION_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "PageUp",
    "PageDown",
]);
const _EDITABLE_SELECTOR = [
    "input",
    "textarea",
    "select",
    "[contenteditable=\"\"]",
    "[contenteditable=\"true\"]",
    "[contenteditable=\"plaintext-only\"]",
    "[role=\"textbox\"]",
    "[role=\"searchbox\"]",
    "[role=\"combobox\"]",
    "[role=\"spinbutton\"]",
].join(",");
const _COMPOSITE_INTERACTIVE_SELECTOR = [
    "[role=\"slider\"]",
    "[role=\"tab\"]",
    "[role=\"radio\"]",
    "[role=\"menuitem\"]",
    "[role=\"menuitemcheckbox\"]",
    "[role=\"menuitemradio\"]",
    "[role=\"option\"]",
    "[role=\"listbox\"]",
    "[role=\"treeitem\"]",
].join(",");
const _BASIC_INTERACTIVE_SELECTOR = [
    "button",
    "a",
    "summary",
    "[role=\"button\"]",
    "[role=\"link\"]",
    "[role=\"switch\"]",
    "[role=\"checkbox\"]",
].join(",");
const _MAX_TARGET_PARENT_DEPTH = 16;

type TargetControlKind = "editable" | "composite" | "basic";

interface TargetElementLike {
    tagName?           : unknown;
    role?              : unknown;
    isContentEditable? : unknown;
    contentEditable?   : unknown;
    getAttribute?      : unknown;
    closest?           : unknown;
    parentElement?     : TargetElementLike | null;
}

function _readRole(el: TargetElementLike): string | null {
    let rawRole: unknown;
    if (typeof el.getAttribute === "function") {
        rawRole = (el.getAttribute as (name: string) => unknown)("role");
    }
    if ((typeof rawRole !== "string") || (rawRole.trim().length === 0)) {
        rawRole = el.role;
    }
    if (typeof rawRole !== "string") {
        return null;
    }
    const normalized = rawRole.trim().toLowerCase();
    return normalized.length > 0 ? normalized : null;
}

function _classifySingleElement(el: TargetElementLike): TargetControlKind | null {
    const tagName = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
    if ((tagName === "INPUT") || (tagName === "TEXTAREA") || (tagName === "SELECT")) {
        return "editable";
    }
    if ((el.isContentEditable === true) || (el.parentElement?.isContentEditable === true)) {
        return "editable";
    }
    if ((el.contentEditable === "true") || (el.contentEditable === "") || (el.contentEditable === "plaintext-only")) {
        return "editable";
    }
    if (typeof el.getAttribute === "function") {
        const attr = (el.getAttribute as (name: string) => unknown)("contenteditable");
        if ((attr === "") || (attr === "true") || (attr === "plaintext-only")) {
            return "editable";
        }
    }

    const role = _readRole(el);
    if ((role != null) && _EDITABLE_ROLES.has(role)) {
        return "editable";
    }
    if ((role != null) && _COMPOSITE_INTERACTIVE_ROLES.has(role)) {
        return "composite";
    }
    if ((tagName === "BUTTON") || (tagName === "A") || (tagName === "SUMMARY")) {
        return "basic";
    }
    if ((role != null) && _BASIC_INTERACTIVE_ROLES.has(role)) {
        return "basic";
    }

    return null;
}

function _getTargetControlKind(target: EventTarget | null): TargetControlKind | null {
    if ((target == null) || (typeof target !== "object")) {
        return null;
    }

    let current: TargetElementLike | null | undefined = target as TargetElementLike;
    for (let depth = 0; (current != null) && (typeof current === "object") && (depth < _MAX_TARGET_PARENT_DEPTH); ++depth) {
        const kind = _classifySingleElement(current);
        if (kind != null) {
            return kind;
        }
        current = current.parentElement;
    }

    const rootTarget = target as TargetElementLike;
    if (typeof rootTarget.closest === "function") {
        const closestFn = rootTarget.closest as (selector: string) => unknown;
        try {
            if (closestFn.call(rootTarget, _EDITABLE_SELECTOR) != null) {
                return "editable";
            }
            if (closestFn.call(rootTarget, _COMPOSITE_INTERACTIVE_SELECTOR) != null) {
                return "composite";
            }
            if (closestFn.call(rootTarget, _BASIC_INTERACTIVE_SELECTOR) != null) {
                return "basic";
            }
        } catch {
            // Ignore mock closest failures.
        }
    }

    return null;
}

function _checkShouldIgnoreTargetKey(target: EventTarget | null, key: AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>): boolean {
    const controlKind = _getTargetControlKind(target);
    if (controlKind === "editable") {
        return true;
    }
    if (controlKind === "basic") {
        return (key != null) && _ACTIVATION_KEYS.has(key);
    }
    if (controlKind === "composite") {
        return (key != null) && (_ACTIVATION_KEYS.has(key) || _COMPOSITE_NAVIGATION_KEYS.has(key));
    }
    return false;
}

function _checkIsComposing(e: KeyboardEvent): boolean {
    return Boolean(e.isComposing) || (e.key === "Process");
}

function _isTopLevelNonInteractiveTarget(target: EventTarget | null): boolean {
    if (target == null) {
        return true;
    }
    if ((typeof window !== "undefined") && (target === window)) {
        return true;
    }
    if ((typeof document !== "undefined") && (target === document)) {
        return true;
    }
    if (typeof target === "object") {
        const tagName = (target as TargetElementLike).tagName;
        if (typeof tagName === "string") {
            const upper = tagName.toUpperCase();
            return (upper === "HTML") || (upper === "BODY");
        }
    }
    return false;
}

function _resolveEventTarget(e: KeyboardEvent): EventTarget | null {
    const path = typeof e.composedPath === "function" ? e.composedPath() : null;
    const primaryTarget = ((path != null) && (path.length > 0)) ? path[0] : (e.target ?? null);
    if (_getTargetControlKind(primaryTarget) != null) {
        return primaryTarget;
    }
    if (_isTopLevelNonInteractiveTarget(primaryTarget) && (typeof document !== "undefined")) {
        const activeElement = document.activeElement ?? null;
        if (activeElement != null) {
            return activeElement;
        }
    }
    return primaryTarget;
}

const _MODIFIER_SYNC_SPECS = [
    { prop : "ctrlKey",  getKeyCode : () => Keyboard_KbTypes.KeyCode.Control },
    { prop : "altKey",   getKeyCode : () => Keyboard_KbTypes.KeyCode.Alt     },
    { prop : "shiftKey", getKeyCode : () => Keyboard_KbTypes.KeyCode.Shift   },
] as const;

function _buildEffectiveAllKeys(
    e       : KeyboardEvent,
    keyCode : Keyboard_KbTypes.KeyCode,
): Set<Keyboard_KbTypes.KeyCode> {
    for (const spec of _MODIFIER_SYNC_SPECS) {
        const modKeyCode = spec.getKeyCode();
        const state: unknown = e[spec.prop];
        if ((typeof state === "boolean") && (!state) && (keyCode !== modKeyCode)) {
            _allKeys.delete(modKeyCode);
            _newKeys.delete(modKeyCode);
        }
    }

    const effectiveAllKeys = new Set(_allKeys);
    for (const spec of _MODIFIER_SYNC_SPECS) {
        if (e[spec.prop] === true) {
            effectiveAllKeys.add(spec.getKeyCode());
        }
    }
    return effectiveAllKeys;
}

function _onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented) {
        return;
    }
    if (_checkIsComposing(e)) {
        return;
    }
    if (e.metaKey) {
        return;
    }
    if (_checkShouldIgnoreTargetKey(_resolveEventTarget(e), e.key)) {
        return;
    }
    if (isBlocked()) {
        return;
    }

    const key = e.key;
    if (key == null) {
        return;
    }

    const lowerKey = key.toLowerCase();
    const hasCtrl  = Boolean(e.ctrlKey);
    const hasAlt   = Boolean(e.altKey);
    const hasMeta  = Boolean(e.metaKey);
    if (
        ((lowerKey === "s") && hasCtrl && (!hasAlt) && (!hasMeta))
        || ((lowerKey === " ") && hasAlt && (!hasCtrl) && (!hasMeta))
    ) {
        e.preventDefault();
    }

    const keyCode = _getKeyCode(key);
    if (keyCode == null) {
        return;
    }

    if ((e.repeat) && (!_allKeys.has(keyCode))) {
        return;
    }

    if (!_allKeys.has(keyCode)) {
        _newKeys.add(keyCode);
        _allKeys.add(keyCode);
    }

    _invokeListeners(_buildEffectiveAllKeys(e, keyCode));
}
function _onKeyUp(e: KeyboardEvent): void {
    if (_checkIsComposing(e)) {
        return;
    }

    const keyCode = _getKeyCode(e.key);
    if (keyCode == null) {
        return;
    }

    _allKeys.delete(keyCode);
    _newKeys.delete(keyCode);

    if (Boolean(e.metaKey) || _checkShouldIgnoreTargetKey(_resolveEventTarget(e), e.key) || isBlocked()) {
        return;
    }

    const effectiveAllKeys = _buildEffectiveAllKeys(e, keyCode);
    effectiveAllKeys.delete(keyCode);
    _invokeListeners(effectiveAllKeys);
}
function _onNotifyGameHidden(): void {
    clearKeys();
}

export function addListener(callback: Keyboard_KbTypes.KeyCallback, thisObject: unknown, priority = 0): () => void {
    deleteListener(callback, thisObject);

    _listenerArray.push({
        callback   : callback,
        thisObject : thisObject,
        priority   : priority,
        index      : (_listenerArray[_listenerArray.length - 1]?.index ?? 0) + 1,
    });

    return () => {
        deleteListener(callback, thisObject);
    };
}
export function deleteListener(callback: Keyboard_KbTypes.KeyCallback, thisObject: unknown): void {
    for (let i = 0; i < _listenerArray.length; ++i) {
        const listener = _listenerArray[i];
        if ((listener.callback === callback) && (listener.thisObject == thisObject)) {
            _listenerArray.splice(i--, 1);
        }
    }
}

export function checkHasDirectionKeys(keys: Set<Keyboard_KbTypes.KeyCode>): boolean {
    return (keys.has(Keyboard_KbTypes.KeyCode.A)) || (keys.has(Keyboard_KbTypes.KeyCode.S) || (keys.has(Keyboard_KbTypes.KeyCode.D)) || (keys.has(Keyboard_KbTypes.KeyCode.W)));
}

function _invokeListeners(allKeys: Set<Keyboard_KbTypes.KeyCode>): void {
    const eventData: Keyboard_KbTypes.EventData = {
        newKeys   : new Set(_newKeys),
        allKeys   : allKeys,
        isHandled : false,
    };

    const tempListenerArray = _listenerArray.concat().sort((v1, v2) => {
        const priority1 = v1.priority;
        const priority2 = v2.priority;
        if (priority1 !== priority2) {
            return priority2 - priority1;
        } else {
            return v2.index - v1.index;
        }
    });
    for (const listener of tempListenerArray) {
        listener.callback.call(listener.thisObject, eventData);
    }

    _newKeys.clear();
}

// function _checkIsSameListener(listener: KeyListener, callback: KeyCallback, thisObject: unknown): boolean {
//     return (listener.callback === callback) && (listener.thisObject == thisObject);
// }
function _getKeyCode(key: AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>): Keyboard_KbTypes.KeyCode | null {
    switch (key?.toUpperCase?.()) {
        case `A`            : return Keyboard_KbTypes.KeyCode.A;
        case `B`            : return Keyboard_KbTypes.KeyCode.B;
        case `C`            : return Keyboard_KbTypes.KeyCode.C;
        case `D`            : return Keyboard_KbTypes.KeyCode.D;
        case `E`            : return Keyboard_KbTypes.KeyCode.E;
        case `F`            : return Keyboard_KbTypes.KeyCode.F;
        case `G`            : return Keyboard_KbTypes.KeyCode.G;
        case `H`            : return Keyboard_KbTypes.KeyCode.H;
        case `I`            : return Keyboard_KbTypes.KeyCode.I;
        case `J`            : return Keyboard_KbTypes.KeyCode.J;
        case `K`            : return Keyboard_KbTypes.KeyCode.K;
        case `L`            : return Keyboard_KbTypes.KeyCode.L;
        case `M`            : return Keyboard_KbTypes.KeyCode.M;
        case `N`            : return Keyboard_KbTypes.KeyCode.N;
        case `O`            : return Keyboard_KbTypes.KeyCode.O;
        case `P`            : return Keyboard_KbTypes.KeyCode.P;
        case `Q`            : return Keyboard_KbTypes.KeyCode.Q;
        case `R`            : return Keyboard_KbTypes.KeyCode.R;
        case `S`            : return Keyboard_KbTypes.KeyCode.S;
        case `T`            : return Keyboard_KbTypes.KeyCode.T;
        case `U`            : return Keyboard_KbTypes.KeyCode.U;
        case `V`            : return Keyboard_KbTypes.KeyCode.V;
        case `W`            : return Keyboard_KbTypes.KeyCode.W;
        case `X`            : return Keyboard_KbTypes.KeyCode.X;
        case `Y`            : return Keyboard_KbTypes.KeyCode.Y;
        case `Z`            : return Keyboard_KbTypes.KeyCode.Z;

        case `0`            : return Keyboard_KbTypes.KeyCode.Num0;
        case `1`            : return Keyboard_KbTypes.KeyCode.Num1;
        case `2`            : return Keyboard_KbTypes.KeyCode.Num2;
        case `3`            : return Keyboard_KbTypes.KeyCode.Num3;
        case `4`            : return Keyboard_KbTypes.KeyCode.Num4;
        case `5`            : return Keyboard_KbTypes.KeyCode.Num5;
        case `6`            : return Keyboard_KbTypes.KeyCode.Num6;
        case `7`            : return Keyboard_KbTypes.KeyCode.Num7;
        case `8`            : return Keyboard_KbTypes.KeyCode.Num8;
        case `9`            : return Keyboard_KbTypes.KeyCode.Num9;
        case `NUMPAD0`      : return Keyboard_KbTypes.KeyCode.Num0;
        case `NUMPAD1`      : return Keyboard_KbTypes.KeyCode.Num1;
        case `NUMPAD2`      : return Keyboard_KbTypes.KeyCode.Num2;
        case `NUMPAD3`      : return Keyboard_KbTypes.KeyCode.Num3;
        case `NUMPAD4`      : return Keyboard_KbTypes.KeyCode.Num4;
        case `NUMPAD5`      : return Keyboard_KbTypes.KeyCode.Num5;
        case `NUMPAD6`      : return Keyboard_KbTypes.KeyCode.Num6;
        case `NUMPAD7`      : return Keyboard_KbTypes.KeyCode.Num7;
        case `NUMPAD8`      : return Keyboard_KbTypes.KeyCode.Num8;
        case `NUMPAD9`      : return Keyboard_KbTypes.KeyCode.Num9;

        case `+`            : return Keyboard_KbTypes.KeyCode.Add;
        case `-`            : return Keyboard_KbTypes.KeyCode.Sub;

        case `BACKSPACE`    : return Keyboard_KbTypes.KeyCode.Backspace;
        case `SHIFT`        : return Keyboard_KbTypes.KeyCode.Shift;
        case `ALT`          : return Keyboard_KbTypes.KeyCode.Alt;
        case `CONTROL`      : return Keyboard_KbTypes.KeyCode.Control;
        case `ENTER`        : return Keyboard_KbTypes.KeyCode.Enter;
        case `ESCAPE`       : return Keyboard_KbTypes.KeyCode.Escape;
        case ` `            : return Keyboard_KbTypes.KeyCode.Whitespace;

        default             : return null;
    }
}
