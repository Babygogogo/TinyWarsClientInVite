import {
    AuxiliaryTypes_ExternalStore,
    type BaseWar_Model_War,
    type UiBridges_PanelOpenDataMap,
    UiBridges_PanelOverrideRegistry,
    UiBridges_WarUiBridge,
} from "../../internal.ts";
import type { MapSimpleDialogue } from "../../proto/schema/CommonProto/Map/MapSimpleDialogue.ts";
import type { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";

export const WAR_HUD_SLICE_ID = "warHud";

export const WAR_PRESENTATION_OVERRIDE_PANEL_IDS = [
    "BwBeginTurnPanel",
    "BwCaptureProgressPanel",
    "BwBigDialoguePanel",
    "BwSmallDialoguePanel",
    "BwMapSimpleDialoguePanel",
] as const;

export const WAR_SITUATIONAL_OVERRIDE_PANEL_IDS = [
    "BwUnitActionsPanel",
    "BwDamagePreviewPanel",
    "BwProduceUnitPanel",
] as const;

export interface SmallDialogueCoLineLike {
    getSide(): number | null | undefined;
    getCoId(): number | null | undefined;
    getPlayerIndex(): number | null | undefined;
    getNameArray(): LanguageText[];
    getTextArray(): LanguageText[];
}

export interface SmallDialogueAsideLineLike {
    getSide(): number | null | undefined;
    getTextArray(): LanguageText[];
}

export interface SmallDialogueLineLike {
    getDataForCoDialogue(): SmallDialogueCoLineLike | null | undefined;
    getDataForAside(): SmallDialogueAsideLineLike | null | undefined;
}

export interface MapSimpleDialogueOverrideOpenData {
    readonly war: BaseWar_Model_War.War;
    readonly dialogueData: MapSimpleDialogue;
    readonly callbackOnClose: () => void;
}

export interface ActiveBeginTurnEntry {
    readonly id: number;
    readonly options: UiBridges_WarUiBridge.BeginTurnOptions;
}

export interface ActiveCaptureProgressEntry {
    readonly id: number;
    readonly options: UiBridges_WarUiBridge.CaptureProgressOptions;
}

export interface ActiveBigDialogueEntry {
    readonly id: number;
    readonly options: UiBridges_WarUiBridge.BigDialogueOptions;
}

export interface ActiveSmallDialogueEntry {
    readonly id: number;
    readonly kind: "warEvent" | "mapSimple";
    readonly war: BaseWar_Model_War.War;
    readonly dataArray: readonly SmallDialogueLineLike[];
}

export interface ManualWarOverlayEntry<K extends "BwUnitActionsPanel" | "BwDamagePreviewPanel" | "BwProduceUnitPanel"> {
    readonly revision: number;
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<K>;
}

export type ReactWarUiBridgeSnapshot = Readonly<{
    activeBeginTurn: ActiveBeginTurnEntry | null;
    activeCaptureProgress: ActiveCaptureProgressEntry | null;
    activeBigDialogue: ActiveBigDialogueEntry | null;
    activeSmallDialogue: ActiveSmallDialogueEntry | null;
    manualUnitActions: ManualWarOverlayEntry<"BwUnitActionsPanel"> | null;
    manualDamagePreview: ManualWarOverlayEntry<"BwDamagePreviewPanel"> | null;
    manualProduceUnit: ManualWarOverlayEntry<"BwProduceUnitPanel"> | null;
    isBridgeActive: boolean;
    revision: number;
}>;

export type ReactWarUiBridgeListener = (snapshot: ReactWarUiBridgeSnapshot) => void;

type PresentationSlot = "beginTurn" | "captureProgress" | "bigDialogue" | "smallDialogue";

interface ActiveResolver {
    readonly id: number;
    readonly settleOnce: () => void;
}

export interface ReactWarUiBridgeController {
    readonly getSnapshot: () => ReactWarUiBridgeSnapshot;
    readonly subscribe: (listener: ReactWarUiBridgeListener) => () => void;
    readonly setBridgeActive: (active: boolean) => void;
    readonly hasActivePresentation: () => boolean;
    readonly registerHostMounted: () => () => void;
    readonly openBeginTurn: (options: UiBridges_WarUiBridge.BeginTurnOptions, onSettled?: () => void) => Promise<void>;
    readonly finishBeginTurn: (id: number) => void;
    readonly openCaptureProgress: (options: UiBridges_WarUiBridge.CaptureProgressOptions, onSettled?: () => void) => Promise<void>;
    readonly finishCaptureProgress: (id: number) => void;
    readonly openBigDialogue: (options: UiBridges_WarUiBridge.BigDialogueOptions, onSettled?: () => void) => Promise<void>;
    readonly finishBigDialogue: (id: number) => void;
    readonly openSmallDialogue: (options: UiBridges_WarUiBridge.SmallDialogueOptions, onSettled?: () => void) => Promise<void>;
    readonly openMapSimpleDialogue: (options: MapSimpleDialogueOverrideOpenData, onSettled?: () => void) => Promise<void>;
    readonly finishSmallDialogue: (id: number) => void;
    readonly settleAllPresentations: () => void;
    readonly openManualUnitActions: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitActionsPanel">) => void;
    readonly closeManualUnitActions: () => void;
    readonly openManualDamagePreview: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwDamagePreviewPanel">) => void;
    readonly closeManualDamagePreview: () => void;
    readonly openManualProduceUnit: (openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwProduceUnitPanel">) => void;
    readonly closeManualProduceUnit: () => void;
    readonly clearManualOverlaysSilently: () => void;
    readonly resetForTest: () => void;
}

const _INITIAL_SNAPSHOT: ReactWarUiBridgeSnapshot = Object.freeze({
    activeBeginTurn: null,
    activeCaptureProgress: null,
    activeBigDialogue: null,
    activeSmallDialogue: null,
    manualUnitActions: null,
    manualDamagePreview: null,
    manualProduceUnit: null,
    isBridgeActive: false,
    revision: 0,
});

function _freezeSnapshot(
    prev: ReactWarUiBridgeSnapshot,
    patch: Partial<Omit<ReactWarUiBridgeSnapshot, "revision">>,
): ReactWarUiBridgeSnapshot {
    const nextBeginTurn = patch.activeBeginTurn !== undefined ? patch.activeBeginTurn : prev.activeBeginTurn;
    const nextCaptureProgress = patch.activeCaptureProgress !== undefined ? patch.activeCaptureProgress : prev.activeCaptureProgress;
    const nextBigDialogue = patch.activeBigDialogue !== undefined ? patch.activeBigDialogue : prev.activeBigDialogue;
    const nextSmallDialogue = patch.activeSmallDialogue !== undefined ? patch.activeSmallDialogue : prev.activeSmallDialogue;
    const nextManualUnitActions = patch.manualUnitActions !== undefined ? patch.manualUnitActions : prev.manualUnitActions;
    const nextManualDamagePreview = patch.manualDamagePreview !== undefined ? patch.manualDamagePreview : prev.manualDamagePreview;
    const nextManualProduceUnit = patch.manualProduceUnit !== undefined ? patch.manualProduceUnit : prev.manualProduceUnit;
    const nextActive = patch.isBridgeActive !== undefined ? patch.isBridgeActive : prev.isBridgeActive;

    if (
        Object.is(nextBeginTurn, prev.activeBeginTurn)
        && Object.is(nextCaptureProgress, prev.activeCaptureProgress)
        && Object.is(nextBigDialogue, prev.activeBigDialogue)
        && Object.is(nextSmallDialogue, prev.activeSmallDialogue)
        && Object.is(nextManualUnitActions, prev.manualUnitActions)
        && Object.is(nextManualDamagePreview, prev.manualDamagePreview)
        && Object.is(nextManualProduceUnit, prev.manualProduceUnit)
        && Object.is(nextActive, prev.isBridgeActive)
    ) {
        return prev;
    }

    return Object.freeze({
        activeBeginTurn: nextBeginTurn,
        activeCaptureProgress: nextCaptureProgress,
        activeBigDialogue: nextBigDialogue,
        activeSmallDialogue: nextSmallDialogue,
        manualUnitActions: nextManualUnitActions,
        manualDamagePreview: nextManualDamagePreview,
        manualProduceUnit: nextManualProduceUnit,
        isBridgeActive: nextActive,
        revision: prev.revision + 1,
    });
}

function _invokeSafely(callback?: () => void): void {
    if (callback == null) {
        return;
    }
    try {
        callback();
    } catch {
        // Keep presentation settlement consistent even if a consumer callback throws.
    }
}

export function createReactWarUiBridgeController(): ReactWarUiBridgeController {
    const store = AuxiliaryTypes_ExternalStore.createExternalStore<ReactWarUiBridgeSnapshot>(_INITIAL_SNAPSHOT);
    const activeResolvers = new Map<PresentationSlot, ActiveResolver>();
    let nextId = 0;
    let nextManualRevision = 0;
    let mountedHostCount = 0;

    const update = (patch: Partial<Omit<ReactWarUiBridgeSnapshot, "revision">>): void => {
        store.update(prev => _freezeSnapshot(prev, patch));
    };

    const settleSlot = (slot: PresentationSlot, expectedId?: number): void => {
        const resolver = activeResolvers.get(slot);
        if (resolver == null) {
            return;
        }
        if ((expectedId !== undefined) && (resolver.id !== expectedId)) {
            return;
        }
        activeResolvers.delete(slot);
        resolver.settleOnce();
    };

    const createSlotPromise = (
        slot: PresentationSlot,
        id: number,
        onSettled?: () => void,
    ): Promise<void> => {
        settleSlot(slot);
        return new Promise<void>(resolve => {
            let settled = false;
            const settleOnce = (): void => {
                if (settled) {
                    return;
                }
                settled = true;
                _invokeSafely(onSettled);
                resolve();
            };
            activeResolvers.set(slot, { id, settleOnce });
        });
    };

    const finishPresentation = (
        slot: PresentationSlot,
        id: number,
        patch: Partial<Omit<ReactWarUiBridgeSnapshot, "revision">>,
        matches: (snap: ReactWarUiBridgeSnapshot) => boolean,
    ): void => {
        if (matches(store.getSnapshot())) {
            update(patch);
        }
        settleSlot(slot, id);
    };

    const settleAllPresentations = (): void => {
        const pending = Array.from(activeResolvers.values());
        activeResolvers.clear();
        update({
            activeBeginTurn: null,
            activeCaptureProgress: null,
            activeBigDialogue: null,
            activeSmallDialogue: null,
        });
        for (const resolver of pending) {
            resolver.settleOnce();
        }
    };

    const controller: ReactWarUiBridgeController = {
        getSnapshot: () => store.getSnapshot(),
        subscribe: listener => store.subscribe(listener),

        setBridgeActive: active => {
            update({ isBridgeActive: Boolean(active) });
        },

        hasActivePresentation: () => {
            const snap = store.getSnapshot();
            return (snap.activeBeginTurn != null)
                || (snap.activeCaptureProgress != null)
                || (snap.activeBigDialogue != null)
                || (snap.activeSmallDialogue != null);
        },

        registerHostMounted: () => {
            mountedHostCount += 1;
            let cleaned = false;
            return () => {
                if (cleaned) {
                    return;
                }
                cleaned = true;
                mountedHostCount = Math.max(0, mountedHostCount - 1);
                if (mountedHostCount === 0) {
                    queueMicrotask(() => {
                        if (mountedHostCount === 0) {
                            settleAllPresentations();
                        }
                    });
                }
            };
        },

        openBeginTurn: (options, onSettled) => {
            const id = ++nextId;
            const promise = createSlotPromise("beginTurn", id, onSettled);
            update({
                activeBeginTurn: Object.freeze({ id, options }),
            });
            return promise;
        },

        finishBeginTurn: id => {
            finishPresentation(
                "beginTurn",
                id,
                { activeBeginTurn: null },
                snap => snap.activeBeginTurn?.id === id,
            );
        },

        openCaptureProgress: (options, onSettled) => {
            const id = ++nextId;
            const promise = createSlotPromise("captureProgress", id, onSettled);
            update({
                activeCaptureProgress: Object.freeze({ id, options }),
            });
            return promise;
        },

        finishCaptureProgress: id => {
            finishPresentation(
                "captureProgress",
                id,
                { activeCaptureProgress: null },
                snap => snap.activeCaptureProgress?.id === id,
            );
        },

        openBigDialogue: (options, onSettled) => {
            const dataArray = options.actionData?.getDataArray?.() ?? [];
            if (dataArray.length === 0) {
                settleSlot("bigDialogue");
                update({ activeBigDialogue: null });
                _invokeSafely(onSettled);
                return Promise.resolve();
            }
            const id = ++nextId;
            const promise = createSlotPromise("bigDialogue", id, onSettled);
            update({
                activeBigDialogue: Object.freeze({ id, options }),
            });
            return promise;
        },

        finishBigDialogue: id => {
            finishPresentation(
                "bigDialogue",
                id,
                { activeBigDialogue: null },
                snap => snap.activeBigDialogue?.id === id,
            );
        },

        openSmallDialogue: (options, onSettled) => {
            const dataArray = options.actionData?.getDataArray?.() ?? [];
            if (dataArray.length === 0) {
                settleSlot("smallDialogue");
                update({ activeSmallDialogue: null });
                _invokeSafely(onSettled);
                return Promise.resolve();
            }
            const id = ++nextId;
            const promise = createSlotPromise("smallDialogue", id, onSettled);
            update({
                activeSmallDialogue: Object.freeze({
                    id,
                    kind: "warEvent",
                    war: options.war,
                    dataArray: Object.freeze(dataArray.slice()),
                }),
            });
            return promise;
        },

        openMapSimpleDialogue: (options, onSettled) => {
            const dataArray = options.dialogueData?.getDataArray?.() ?? [];
            if (dataArray.length === 0) {
                settleSlot("smallDialogue");
                update({ activeSmallDialogue: null });
                _invokeSafely(onSettled);
                return Promise.resolve();
            }
            const id = ++nextId;
            const promise = createSlotPromise("smallDialogue", id, onSettled);
            update({
                activeSmallDialogue: Object.freeze({
                    id,
                    kind: "mapSimple",
                    war: options.war,
                    dataArray: Object.freeze(dataArray.slice()),
                }),
            });
            return promise;
        },

        finishSmallDialogue: id => {
            finishPresentation(
                "smallDialogue",
                id,
                { activeSmallDialogue: null },
                snap => snap.activeSmallDialogue?.id === id,
            );
        },

        settleAllPresentations,

        openManualUnitActions: openData => {
            update({
                manualUnitActions: Object.freeze({
                    revision: ++nextManualRevision,
                    openData: Object.freeze({ ...openData }),
                }),
            });
        },

        closeManualUnitActions: () => {
            update({ manualUnitActions: null });
        },

        openManualDamagePreview: openData => {
            update({
                manualDamagePreview: Object.freeze({
                    revision: ++nextManualRevision,
                    openData: Object.freeze({ ...openData }),
                }),
            });
        },

        closeManualDamagePreview: () => {
            update({ manualDamagePreview: null });
        },

        openManualProduceUnit: openData => {
            update({
                manualProduceUnit: Object.freeze({
                    revision: ++nextManualRevision,
                    openData: Object.freeze({ ...openData }),
                }),
            });
        },

        closeManualProduceUnit: () => {
            update({ manualProduceUnit: null });
        },

        clearManualOverlaysSilently: () => {
            update({
                manualUnitActions: null,
                manualDamagePreview: null,
                manualProduceUnit: null,
            });
        },

        resetForTest: () => {
            const pending = Array.from(activeResolvers.values());
            activeResolvers.clear();
            nextId = 0;
            nextManualRevision = 0;
            mountedHostCount = 0;
            store.reset(true);
            for (const resolver of pending) {
                resolver.settleOnce();
            }
        },
    };

    return controller;
}

export const reactWarUiBridge: ReactWarUiBridgeController = createReactWarUiBridgeController();

function _isWarHudSliceEnabled(): boolean {
    return !UiBridges_PanelOverrideRegistry.isSliceDisabled(WAR_HUD_SLICE_ID);
}

function _buildWarUiBridgePatch(
    controller: ReactWarUiBridgeController,
): Partial<UiBridges_WarUiBridge.WarUiBridgeHandler> {
    return {
        showBeginTurn: options => controller.openBeginTurn(options),
        showCaptureProgress: options => controller.openCaptureProgress(options),
        showBigDialogue: options => controller.openBigDialogue(options),
        showSmallDialogue: options => controller.openSmallDialogue(options),
    };
}

let _uninstallDefaultWarBridge: (() => void) | null = null;

export function installReactWarUiBridge(
    controller: ReactWarUiBridgeController = reactWarUiBridge,
): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: WAR_HUD_SLICE_ID,
    };

    {
        let activeId: number | null = null;
        unregisters.push(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "BwBeginTurnPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                                openData.callbackOnFinish?.();
                            }
                        };
                        const promise = controller.openBeginTurn(openData, notifyOnce);
                        activeId = controller.getSnapshot().activeBeginTurn?.id ?? null;
                        void promise;
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.finishBeginTurn(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        unregisters.push(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "BwCaptureProgressPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                                openData.callbackOnFinish?.();
                            }
                        };
                        const promise = controller.openCaptureProgress(openData, notifyOnce);
                        activeId = controller.getSnapshot().activeCaptureProgress?.id ?? null;
                        void promise;
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.finishCaptureProgress(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        unregisters.push(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "BwBigDialoguePanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                                openData.callbackOnClose?.();
                            }
                        };
                        const promise = controller.openBigDialogue(openData, notifyOnce);
                        activeId = controller.getSnapshot().activeBigDialogue?.id ?? null;
                        void promise;
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.finishBigDialogue(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeWarEventId: number | null = null;
        unregisters.push(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "BwSmallDialoguePanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                                openData.callbackOnClose?.();
                            }
                        };
                        const promise = controller.openSmallDialogue(openData, notifyOnce);
                        activeWarEventId = controller.getSnapshot().activeSmallDialogue?.id ?? null;
                        void promise;
                    },
                    close: () => {
                        if (activeWarEventId != null) {
                            const id = activeWarEventId;
                            activeWarEventId = null;
                            controller.finishSmallDialogue(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeMapSimpleId: number | null = null;
        unregisters.push(
            UiBridges_PanelOverrideRegistry.registerOverride<MapSimpleDialogueOverrideOpenData, "BwMapSimpleDialoguePanel">(
                "BwMapSimpleDialoguePanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                                openData.callbackOnClose?.();
                            }
                        };
                        const promise = controller.openMapSimpleDialogue(openData, notifyOnce);
                        activeMapSimpleId = controller.getSnapshot().activeSmallDialogue?.id ?? null;
                        void promise;
                    },
                    close: () => {
                        if (activeMapSimpleId != null) {
                            const id = activeMapSimpleId;
                            activeMapSimpleId = null;
                            controller.finishSmallDialogue(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    let revokePatch: (() => void) | null = null;
    let isUninstalled = false;

    const enablePatch = (): void => {
        if (revokePatch != null) {
            return;
        }
        revokePatch = UiBridges_WarUiBridge.patchHandler(_buildWarUiBridgePatch(controller));
        controller.setBridgeActive(true);
    };

    const disablePatchAndSettle = (): void => {
        const revoke = revokePatch;
        revokePatch = null;
        controller.setBridgeActive(false);
        revoke?.();
        controller.settleAllPresentations();
        controller.clearManualOverlaysSilently();
    };

    const syncEnabledState = (): void => {
        if (isUninstalled) {
            return;
        }
        if (_isWarHudSliceEnabled()) {
            enablePatch();
        } else {
            disablePatchAndSettle();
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
        disablePatchAndSettle();
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
        if (_uninstallDefaultWarBridge === uninstall) {
            _uninstallDefaultWarBridge = null;
        }
    };

    if (controller === reactWarUiBridge) {
        _uninstallDefaultWarBridge?.();
        _uninstallDefaultWarBridge = uninstall;
    }

    return uninstall;
}

export function resetReactWarUiBridgeForTest(): void {
    _uninstallDefaultWarBridge?.();
    _uninstallDefaultWarBridge = null;
    reactWarUiBridge.resetForTest();
}
