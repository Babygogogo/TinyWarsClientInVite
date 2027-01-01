import {
    AuxiliaryTypes_ExternalStore,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    UiBridges_PanelOverrideRegistry,
} from "../../internal.ts";
import type { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";
import { showToast } from "../primitives/Toast.tsx";
import { isAppGlobalEnabled } from "./ReactPanelRegistry.ts";

export interface ActiveAlertState {
    readonly id: number;
    readonly options: UiBridges_AppUiBridge.AlertOptions;
    readonly fromBridgeQueue: boolean;
}

export interface ActiveConfirmState {
    readonly id: number;
    readonly options: UiBridges_AppUiBridge.ConfirmOptions;
    readonly fromBridgeQueue: boolean;
}

export interface ActiveErrorState {
    readonly id: number;
    readonly content: string;
    readonly onClose?: () => void;
    readonly fromBridgeQueue: boolean;
}

export interface ActiveHelpState {
    readonly id: number;
    readonly options: UiBridges_AppUiBridge.HelpOptions;
    readonly fromBridgeQueue: boolean;
    readonly onDismissed?: () => void;
}

export type ActiveInputEntry =
    | {
        readonly kind: "text";
        readonly id: number;
        readonly options: UiBridges_AppUiBridge.InputTextOptions;
        readonly fromBridgeQueue: boolean;
        readonly onClosedAfterConfirm?: () => void;
    }
    | {
        readonly kind: "integer";
        readonly id: number;
        readonly options: UiBridges_AppUiBridge.InputIntegerOptions;
        readonly fromBridgeQueue: boolean;
    }
    | {
        readonly kind: "nullableInteger";
        readonly id: number;
        readonly options: UiBridges_AppUiBridge.InputNullableIntegerOptions;
        readonly fromBridgeQueue: boolean;
    }
    | {
        readonly kind: "shortLangText";
        readonly id: number;
        readonly options: UiBridges_AppUiBridge.InputShortLangTextOptions;
        readonly fromBridgeQueue: boolean;
    }
    | {
        readonly kind: "languageText";
        readonly id: number;
        readonly options: UiBridges_AppUiBridge.InputLanguageTextOptions;
        readonly fromBridgeQueue: boolean;
    }
    | {
        readonly kind: "duration";
        readonly id: number;
        readonly options: UiBridges_AppUiBridge.InputDurationOptions;
        readonly fromBridgeQueue: boolean;
    };

export type ReactAppUiBridgeSnapshot = Readonly<{
    activeAlert: ActiveAlertState | null;
    activeConfirm: ActiveConfirmState | null;
    activeError: ActiveErrorState | null;
    activeHelp: ActiveHelpState | null;
    activeInput: ActiveInputEntry | null;
    isBridgeActive: boolean;
    revision: number;
}>;

export type ReactAppUiBridgeListener = (snapshot: ReactAppUiBridgeSnapshot) => void;

export interface ReactAppUiBridgeController {
    readonly getSnapshot: () => ReactAppUiBridgeSnapshot;
    readonly subscribe: (listener: ReactAppUiBridgeListener) => () => void;
    readonly setBridgeActive: (active: boolean) => void;
    readonly openAlert: (options: UiBridges_AppUiBridge.AlertOptions, fromBridgeQueue?: boolean) => number;
    readonly settleAlert: (id: number, outcome: "confirm" | "close") => void;
    readonly dismissAlertSilently: (id: number) => void;
    readonly openConfirm: (options: UiBridges_AppUiBridge.ConfirmOptions, fromBridgeQueue?: boolean) => number;
    readonly settleConfirm: (id: number, outcome: "confirm" | "cancel" | "close") => void;
    readonly dismissConfirmSilently: (id: number) => void;
    readonly openError: (content: string, onClose?: () => void, fromBridgeQueue?: boolean) => number;
    readonly settleError: (id: number) => void;
    readonly dismissErrorSilently: (id: number) => void;
    readonly openHelp: (options: UiBridges_AppUiBridge.HelpOptions, fromBridgeQueue?: boolean, onDismissed?: () => void) => number;
    readonly closeHelp: (id: number) => void;
    readonly dismissHelpSilently: (id: number) => void;
    readonly openInputText: (options: UiBridges_AppUiBridge.InputTextOptions, fromBridgeQueue?: boolean, onClosedAfterConfirm?: () => void) => number;
    readonly openInputInteger: (options: UiBridges_AppUiBridge.InputIntegerOptions, fromBridgeQueue?: boolean) => number;
    readonly openInputNullableInteger: (options: UiBridges_AppUiBridge.InputNullableIntegerOptions, fromBridgeQueue?: boolean) => number;
    readonly openInputShortLangText: (options: UiBridges_AppUiBridge.InputShortLangTextOptions, fromBridgeQueue?: boolean) => number;
    readonly openInputLanguageText: (options: UiBridges_AppUiBridge.InputLanguageTextOptions, fromBridgeQueue?: boolean) => number;
    readonly openInputDuration: (options: UiBridges_AppUiBridge.InputDurationOptions, fromBridgeQueue?: boolean) => number;
    readonly confirmInputText: (id: number, text: string) => void;
    readonly confirmInputInteger: (id: number, value: number) => void;
    readonly confirmInputNullableInteger: (id: number, value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>) => void;
    readonly confirmInputShortLangText: (id: number, textArray: LanguageText[]) => void;
    readonly confirmInputLanguageText: (id: number, textArray: LanguageText[]) => void;
    readonly confirmInputDuration: (id: number, value: number) => void;
    readonly settleInputCancel: (id: number) => void;
    readonly dismissInputSilently: (id: number) => void;
    readonly clearAllSilently: () => ReactAppUiBridgeSnapshot;
    readonly resetForTest: () => void;
}

const _INITIAL_SNAPSHOT: ReactAppUiBridgeSnapshot = Object.freeze({
    activeAlert: null,
    activeConfirm: null,
    activeError: null,
    activeHelp: null,
    activeInput: null,
    isBridgeActive: false,
    revision: 0,
});

function _freezeSnapshot(
    prev: ReactAppUiBridgeSnapshot,
    patch: Partial<Omit<ReactAppUiBridgeSnapshot, "revision">>,
): ReactAppUiBridgeSnapshot {
    const nextAlert = patch.activeAlert !== undefined ? patch.activeAlert : prev.activeAlert;
    const nextConfirm = patch.activeConfirm !== undefined ? patch.activeConfirm : prev.activeConfirm;
    const nextError = patch.activeError !== undefined ? patch.activeError : prev.activeError;
    const nextHelp = patch.activeHelp !== undefined ? patch.activeHelp : prev.activeHelp;
    const nextInput = patch.activeInput !== undefined ? patch.activeInput : prev.activeInput;
    const nextActive = patch.isBridgeActive !== undefined ? patch.isBridgeActive : prev.isBridgeActive;

    if (
        Object.is(nextAlert, prev.activeAlert)
        && Object.is(nextConfirm, prev.activeConfirm)
        && Object.is(nextError, prev.activeError)
        && Object.is(nextHelp, prev.activeHelp)
        && Object.is(nextInput, prev.activeInput)
        && Object.is(nextActive, prev.isBridgeActive)
    ) {
        return prev;
    }

    return Object.freeze({
        activeAlert: nextAlert,
        activeConfirm: nextConfirm,
        activeError: nextError,
        activeHelp: nextHelp,
        activeInput: nextInput,
        isBridgeActive: nextActive,
        revision: prev.revision + 1,
    });
}

function _invokeSafely(callback?: () => unknown): void {
    if (callback == null) {
        return;
    }
    try {
        const result = callback();
        if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
            void Promise.resolve(result).catch(() => {
                // Keep UI settlement clean if an async consumer rejects.
            });
        }
    } catch {
        // Ignore consumer exceptions so overlay state stays consistent.
    }
}

export function createReactAppUiBridgeController(): ReactAppUiBridgeController {
    const store = AuxiliaryTypes_ExternalStore.createExternalStore<ReactAppUiBridgeSnapshot>(_INITIAL_SNAPSHOT);
    let nextId = 0;

    const update = (patch: Partial<Omit<ReactAppUiBridgeSnapshot, "revision">>): void => {
        store.update(prev => _freezeSnapshot(prev, patch));
    };

    const replaceActiveInput = (nextEntry: ActiveInputEntry): number => {
        const prev = store.getSnapshot().activeInput;
        update({ activeInput: nextEntry });
        if (prev != null) {
            _invokeSafely(prev.options.callbackOnCancel);
        }
        return nextEntry.id;
    };

    const controller: ReactAppUiBridgeController = {
        getSnapshot: () => store.getSnapshot(),
        subscribe: (listener) => store.subscribe(listener),

        setBridgeActive: (active) => {
            update({ isBridgeActive: Boolean(active) });
        },

        openAlert: (options, fromBridgeQueue = true) => {
            const prev = store.getSnapshot().activeAlert;
            const id = ++nextId;
            const entry: ActiveAlertState = Object.freeze({
                id,
                options,
                fromBridgeQueue,
            });
            update({ activeAlert: entry });
            if ((prev != null) && (!prev.fromBridgeQueue)) {
                _invokeSafely(prev.options.callbackOnClose);
            }
            return id;
        },

        settleAlert: (id, outcome) => {
            const active = store.getSnapshot().activeAlert;
            if ((active == null) || (active.id !== id)) {
                return;
            }
            update({ activeAlert: null });
            if (outcome === "confirm") {
                _invokeSafely(active.options.callback);
            } else {
                _invokeSafely(active.options.callbackOnClose);
            }
        },

        dismissAlertSilently: (id) => {
            const active = store.getSnapshot().activeAlert;
            if ((active != null) && (active.id === id)) {
                update({ activeAlert: null });
            }
        },

        openConfirm: (options, fromBridgeQueue = true) => {
            const prev = store.getSnapshot().activeConfirm;
            const id = ++nextId;
            const entry: ActiveConfirmState = Object.freeze({
                id,
                options,
                fromBridgeQueue,
            });
            update({ activeConfirm: entry });
            if ((prev != null) && (!prev.fromBridgeQueue)) {
                _invokeSafely(prev.options.callbackOnClose);
            }
            return id;
        },

        settleConfirm: (id, outcome) => {
            const active = store.getSnapshot().activeConfirm;
            if ((active == null) || (active.id !== id)) {
                return;
            }
            update({ activeConfirm: null });
            if (outcome === "confirm") {
                _invokeSafely(active.options.callback);
            } else if (outcome === "cancel") {
                _invokeSafely(active.options.callbackOnCancel);
            } else {
                _invokeSafely(active.options.callbackOnClose);
            }
        },

        dismissConfirmSilently: (id) => {
            const active = store.getSnapshot().activeConfirm;
            if ((active != null) && (active.id === id)) {
                update({ activeConfirm: null });
            }
        },

        openError: (content, onClose, fromBridgeQueue = true) => {
            const prev = store.getSnapshot().activeError;
            const id = ++nextId;
            const entry: ActiveErrorState = Object.freeze({
                id,
                content,
                onClose,
                fromBridgeQueue,
            });
            update({ activeError: entry });
            if ((prev != null) && (!prev.fromBridgeQueue)) {
                _invokeSafely(prev.onClose);
            }
            return id;
        },

        settleError: (id) => {
            const active = store.getSnapshot().activeError;
            if ((active == null) || (active.id !== id)) {
                return;
            }
            update({ activeError: null });
            _invokeSafely(active.onClose);
        },

        dismissErrorSilently: (id) => {
            const active = store.getSnapshot().activeError;
            if ((active != null) && (active.id === id)) {
                update({ activeError: null });
            }
        },

        openHelp: (options, fromBridgeQueue = true, onDismissed) => {
            const prev = store.getSnapshot().activeHelp;
            const id = ++nextId;
            const entry: ActiveHelpState = Object.freeze({
                id,
                options,
                fromBridgeQueue,
                onDismissed,
            });
            update({ activeHelp: entry });
            if (prev != null) {
                _invokeSafely(prev.onDismissed);
            }
            return id;
        },

        closeHelp: (id) => {
            const active = store.getSnapshot().activeHelp;
            if ((active == null) || (active.id !== id)) {
                return;
            }
            update({ activeHelp: null });
            _invokeSafely(active.onDismissed);
        },

        dismissHelpSilently: (id) => {
            const active = store.getSnapshot().activeHelp;
            if ((active != null) && (active.id === id)) {
                update({ activeHelp: null });
            }
        },

        openInputText: (options, fromBridgeQueue = true, onClosedAfterConfirm) => {
            const id = ++nextId;
            return replaceActiveInput(
                Object.freeze({
                    kind: "text",
                    id,
                    options,
                    fromBridgeQueue,
                    onClosedAfterConfirm,
                }),
            );
        },

        openInputInteger: (options, fromBridgeQueue = true) => {
            const id = ++nextId;
            return replaceActiveInput(
                Object.freeze({
                    kind: "integer",
                    id,
                    options,
                    fromBridgeQueue,
                }),
            );
        },

        openInputNullableInteger: (options, fromBridgeQueue = true) => {
            const id = ++nextId;
            return replaceActiveInput(
                Object.freeze({
                    kind: "nullableInteger",
                    id,
                    options,
                    fromBridgeQueue,
                }),
            );
        },

        openInputShortLangText: (options, fromBridgeQueue = true) => {
            const id = ++nextId;
            return replaceActiveInput(
                Object.freeze({
                    kind: "shortLangText",
                    id,
                    options,
                    fromBridgeQueue,
                }),
            );
        },

        openInputLanguageText: (options, fromBridgeQueue = true) => {
            const id = ++nextId;
            return replaceActiveInput(
                Object.freeze({
                    kind: "languageText",
                    id,
                    options,
                    fromBridgeQueue,
                }),
            );
        },

        openInputDuration: (options, fromBridgeQueue = true) => {
            const id = ++nextId;
            return replaceActiveInput(
                Object.freeze({
                    kind: "duration",
                    id,
                    options,
                    fromBridgeQueue,
                }),
            );
        },

        confirmInputText: (id, text) => {
            const active = store.getSnapshot().activeInput;
            if ((active == null) || (active.kind !== "text") || (active.id !== id)) {
                return;
            }
            const closePanel = (): void => {
                const current = store.getSnapshot().activeInput;
                if ((current != null) && (current.kind === "text") && (current.id === id)) {
                    update({ activeInput: null });
                    _invokeSafely(current.onClosedAfterConfirm);
                }
            };
            if (active.options.isAutoClose !== false) {
                closePanel();
                try {
                    const result = active.options.callback(text, closePanel);
                    if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                        void Promise.resolve(result).catch(() => {
                            // Swallow async callback rejection to preserve UI stability.
                        });
                    }
                } catch {
                    // Swallow sync callback throw to preserve UI stability.
                }
            } else {
                try {
                    const result = active.options.callback(text, closePanel);
                    if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                        void Promise.resolve(result).catch(() => {
                            // Swallow async callback rejection to preserve UI stability.
                        });
                    }
                } catch {
                    // Swallow sync callback throw to preserve UI stability.
                }
            }
        },

        confirmInputInteger: (id, value) => {
            const active = store.getSnapshot().activeInput;
            if ((active == null) || (active.kind !== "integer") || (active.id !== id)) {
                return;
            }
            update({ activeInput: null });
            try {
                const result = active.options.callback(value);
                if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                    void Promise.resolve(result).catch(() => {});
                }
            } catch {
                // Ignore callback error.
            }
        },

        confirmInputNullableInteger: (id, value) => {
            const active = store.getSnapshot().activeInput;
            if ((active == null) || (active.kind !== "nullableInteger") || (active.id !== id)) {
                return;
            }
            update({ activeInput: null });
            try {
                const result = active.options.callback(value);
                if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                    void Promise.resolve(result).catch(() => {});
                }
            } catch {
                // Ignore callback error.
            }
        },

        confirmInputShortLangText: (id, textArray) => {
            const active = store.getSnapshot().activeInput;
            if ((active == null) || (active.kind !== "shortLangText") || (active.id !== id)) {
                return;
            }
            update({ activeInput: null });
            try {
                active.options.callback(textArray);
            } catch {
                // Ignore callback error.
            }
        },

        confirmInputLanguageText: (id, textArray) => {
            const active = store.getSnapshot().activeInput;
            if ((active == null) || (active.kind !== "languageText") || (active.id !== id)) {
                return;
            }
            update({ activeInput: null });
            try {
                active.options.callback(textArray);
            } catch {
                // Ignore callback error.
            }
        },

        confirmInputDuration: (id, value) => {
            const active = store.getSnapshot().activeInput;
            if ((active == null) || (active.kind !== "duration") || (active.id !== id)) {
                return;
            }
            update({ activeInput: null });
            try {
                const result = active.options.callback(value);
                if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                    void Promise.resolve(result).catch(() => {});
                }
            } catch {
                // Ignore callback error.
            }
        },

        settleInputCancel: (id) => {
            const active = store.getSnapshot().activeInput;
            if ((active == null) || (active.id !== id)) {
                return;
            }
            update({ activeInput: null });
            _invokeSafely(active.options.callbackOnCancel);
        },

        dismissInputSilently: (id) => {
            const active = store.getSnapshot().activeInput;
            if ((active != null) && (active.id === id)) {
                update({ activeInput: null });
            }
        },

        clearAllSilently: () => {
            const previous = store.getSnapshot();
            update({
                activeAlert: null,
                activeConfirm: null,
                activeError: null,
                activeHelp: null,
                activeInput: null,
            });
            return previous;
        },

        resetForTest: () => {
            nextId = 0;
            store.reset(true);
        },
    };

    return controller;
}

export const reactAppUiBridge: ReactAppUiBridgeController = createReactAppUiBridgeController();

function _buildAppUiBridgePatch(
    controller: ReactAppUiBridgeController,
): Partial<UiBridges_AppUiBridge.AppUiBridgeHandler> {
    return {
        showToast: (text: string) => {
            showToast(text);
        },
        showToastLang: (textType: Lang_TextType.TextType) => {
            let text: string;
            try {
                text = Lang_Utils.getText(textType);
            } catch {
                return;
            }
            if (text.length > 0) {
                showToast(text);
            }
        },
        showAlert: (options) => {
            controller.openAlert(options, true);
        },
        showConfirm: (options) => {
            controller.openConfirm(options, true);
        },
        showError: (content, onClose) => {
            controller.openError(content, onClose, true);
        },
        openBlock: () => {
            // Handled reactively by <BlockOverlay /> subscribing to AppSessions_BlockStore.
        },
        closeBlock: () => {
            // Handled reactively by <BlockOverlay /> subscribing to AppSessions_BlockStore.
        },
        showHelp: (options) => {
            controller.openHelp(options, true);
        },
        inputText: (options) => {
            controller.openInputText(options, true);
        },
        inputInteger: (options) => {
            controller.openInputInteger(options, true);
        },
        inputNullableInteger: (options) => {
            controller.openInputNullableInteger(options, true);
        },
        inputShortLangText: (options) => {
            controller.openInputShortLangText(options, true);
        },
        inputLanguageText: (options) => {
            controller.openInputLanguageText(options, true);
        },
        inputDuration: (options) => {
            controller.openInputDuration(options, true);
        },
    };
}

function _replayRolledBackDialogs(previous: ReactAppUiBridgeSnapshot): void {
    if ((previous.activeAlert != null) && previous.activeAlert.fromBridgeQueue) {
        UiBridges_AppUiBridge.replayActiveModal("alert", previous.activeAlert.options);
    }
    if ((previous.activeConfirm != null) && previous.activeConfirm.fromBridgeQueue) {
        UiBridges_AppUiBridge.replayActiveModal("confirm", previous.activeConfirm.options);
    }
    if ((previous.activeError != null) && previous.activeError.fromBridgeQueue) {
        UiBridges_AppUiBridge.replayActiveError(previous.activeError.onClose);
    }
    if ((previous.activeHelp != null) && previous.activeHelp.fromBridgeQueue) {
        UiBridges_AppUiBridge.showHelp(previous.activeHelp.options);
    }
    if ((previous.activeInput != null) && previous.activeInput.fromBridgeQueue) {
        const input = previous.activeInput;
        switch (input.kind) {
            case "text":
                UiBridges_AppUiBridge.inputText(input.options);
                break;
            case "integer":
                UiBridges_AppUiBridge.inputInteger(input.options);
                break;
            case "nullableInteger":
                UiBridges_AppUiBridge.inputNullableInteger(input.options);
                break;
            case "shortLangText":
                UiBridges_AppUiBridge.inputShortLangText(input.options);
                break;
            case "languageText":
                UiBridges_AppUiBridge.inputLanguageText(input.options);
                break;
            case "duration":
                UiBridges_AppUiBridge.inputDuration(input.options);
                break;
        }
    }
}

let _uninstallDefaultBridge: (() => void) | null = null;

export function installReactAppUiBridge(
    controller: ReactAppUiBridgeController = reactAppUiBridge,
): () => void {
    let revokePatch: (() => void) | null = null;
    let isUninstalled = false;

    const enablePatch = (): void => {
        if (revokePatch != null) {
            return;
        }
        revokePatch = UiBridges_AppUiBridge.patchHandler(_buildAppUiBridgePatch(controller));
        controller.setBridgeActive(true);
    };

    const disablePatchAndRollback = (shouldReplay: boolean): void => {
        const revoke = revokePatch;
        revokePatch = null;
        controller.setBridgeActive(false);
        revoke?.();
        const previous = controller.clearAllSilently();
        if (shouldReplay) {
            _replayRolledBackDialogs(previous);
        }
    };

    const syncEnabledState = (): void => {
        if (isUninstalled) {
            return;
        }
        if (isAppGlobalEnabled()) {
            enablePatch();
        } else {
            disablePatchAndRollback(true);
        }
    };

    syncEnabledState();
    const unsubscribeRegistry = UiBridges_PanelOverrideRegistry.subscribe(() => {
        syncEnabledState();
    });

    const uninstall = (): void => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        unsubscribeRegistry();
        disablePatchAndRollback(false);
        if (_uninstallDefaultBridge === uninstall) {
            _uninstallDefaultBridge = null;
        }
    };

    if (controller === reactAppUiBridge) {
        _uninstallDefaultBridge?.();
        _uninstallDefaultBridge = uninstall;
    }

    return uninstall;
}

export function resetReactAppUiBridgeForTest(): void {
    _uninstallDefaultBridge?.();
    _uninstallDefaultBridge = null;
    reactAppUiBridge.resetForTest();
}
