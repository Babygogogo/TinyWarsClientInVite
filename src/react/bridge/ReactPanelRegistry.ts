import {
    AppSessions_BlockStore,
    type AppSessions_NavigationTypes,
    UiBridges_PanelOverrideRegistry,
} from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import type { ReactAppUiBridgeController } from "./ReactAppUiBridge.ts";

export const APP_GLOBAL_SLICE_ID = "appGlobal";

export const APP_GLOBAL_OVERRIDE_PANEL_IDS = [
    "BroadcastPanel",
    "CommonAlertPanel",
    "CommonConfirmPanel",
    "CommonErrorPanel",
    "CommonBlockPanel",
    "CommonHelpPanel",
    "CommonInputPanel",
    "CommonInputIntegerPanel",
    "CommonInputNullableIntegerPanel",
    "CommonInputShortLangTextPanel",
    "CommonInputLanguageTextPanel",
    "CommonInputDurationPanel",
] as const;

const _registryStoreAdapter = {
    getSnapshot: () => UiBridges_PanelOverrideRegistry.getSnapshot(),
    subscribe: (listener: (snapshot: UiBridges_PanelOverrideRegistry.PanelOverrideSnapshot) => void) => (
        UiBridges_PanelOverrideRegistry.subscribe(listener)
    ),
};

export function isAppGlobalEnabled(): boolean {
    return !UiBridges_PanelOverrideRegistry.isSliceDisabled(APP_GLOBAL_SLICE_ID);
}

export function usePanelOverrideSnapshot(): UiBridges_PanelOverrideRegistry.PanelOverrideSnapshot {
    return useExternalStoreSelector(_registryStoreAdapter, snapshot => snapshot);
}

export function useIsSliceEnabled(sliceId: string): boolean {
    const disabledSlices = useExternalStoreSelector(
        _registryStoreAdapter,
        snapshot => snapshot.disabledSlices,
    );
    if (disabledSlices.includes("*")) {
        return false;
    }
    const trimmed = sliceId.trim();
    if (trimmed.length === 0) {
        return true;
    }
    return !disabledSlices.includes(trimmed);
}

export function useIsRouteOwnedByReact(route: AppSessions_NavigationTypes.MainRoute): boolean {
    useExternalStoreSelector(_registryStoreAdapter, snapshot => snapshot.revision);
    return UiBridges_PanelOverrideRegistry.isRouteOwnedByReact(route);
}

export function installAppGlobalPanelOverrides(controller: ReactAppUiBridgeController): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: APP_GLOBAL_SLICE_ID,
    };

    const addUnregister = (unregister: () => void): void => {
        unregisters.push(unregister);
    };

    addUnregister(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BroadcastPanel",
            {
                open: () => {},
                close: () => {},
            },
            registerOptions,
        ),
    );

    addUnregister(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonBlockPanel",
            {
                open: (openData) => {
                    AppSessions_BlockStore.acquireBlock({
                        title: openData.title,
                        content: openData.content,
                        key: AppSessions_BlockStore.LEGACY_DEFAULT_BLOCK_KEY,
                    });
                },
                close: () => {
                    AppSessions_BlockStore.releaseBlockByKey(AppSessions_BlockStore.LEGACY_DEFAULT_BLOCK_KEY);
                },
            },
            registerOptions,
        ),
    );

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonAlertPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openAlert(
                            {
                                getTitle: openData.getTitle,
                                getContent: openData.getContent,
                                callback: () => {
                                    notifyOnce();
                                    return openData.callback?.();
                                },
                                callbackOnClose: () => {
                                    notifyOnce();
                                    return openData.callbackOnClose?.();
                                },
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissAlertSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonConfirmPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openConfirm(
                            {
                                getTitle: openData.getTitle,
                                getContent: openData.getContent,
                                getTextForConfirm: openData.getTextForConfirm,
                                getTextForCancel: openData.getTextForCancel,
                                showButtonClose: openData.showButtonClose,
                                showRedConfirm: openData.showRedConfirm,
                                callback: () => {
                                    notifyOnce();
                                    return openData.callback();
                                },
                                callbackOnCancel: openData.callbackOnCancel != null
                                    ? () => {
                                        notifyOnce();
                                        return openData.callbackOnCancel?.();
                                    }
                                    : undefined,
                                callbackOnClose: () => {
                                    notifyOnce();
                                    return openData.callbackOnClose?.();
                                },
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissConfirmSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonErrorPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openError(
                            openData.content,
                            () => {
                                notifyOnce();
                                openData.callback?.();
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissErrorSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonHelpPanel",
                {
                    open: (openData, context) => {
                        activeId = controller.openHelp(openData, false, () => {
                            context.notifyClosed();
                        });
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissHelpSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonInputPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openInputText(
                            {
                                ...openData,
                                callback: (text, closePanel) => openData.callback(text, () => {
                                    notifyOnce();
                                    closePanel();
                                }),
                                callbackOnCancel: () => {
                                    notifyOnce();
                                    return openData.callbackOnCancel?.();
                                },
                            },
                            false,
                            notifyOnce,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissInputSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonInputIntegerPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openInputInteger(
                            {
                                ...openData,
                                callback: (value) => {
                                    notifyOnce();
                                    return openData.callback(value);
                                },
                                callbackOnCancel: () => {
                                    notifyOnce();
                                    return openData.callbackOnCancel?.();
                                },
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissInputSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonInputNullableIntegerPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openInputNullableInteger(
                            {
                                ...openData,
                                callback: (value) => {
                                    notifyOnce();
                                    return openData.callback(value);
                                },
                                callbackOnCancel: () => {
                                    notifyOnce();
                                    return openData.callbackOnCancel?.();
                                },
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissInputSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonInputShortLangTextPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openInputShortLangText(
                            {
                                ...openData,
                                callback: (textArray) => {
                                    notifyOnce();
                                    openData.callback(textArray);
                                },
                                callbackOnCancel: () => {
                                    notifyOnce();
                                    return openData.callbackOnCancel?.();
                                },
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissInputSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonInputLanguageTextPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openInputLanguageText(
                            {
                                ...openData,
                                callback: (textArray) => {
                                    notifyOnce();
                                    openData.callback(textArray);
                                },
                                callbackOnCancel: () => {
                                    notifyOnce();
                                    return openData.callbackOnCancel?.();
                                },
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissInputSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    {
        let activeId: number | null = null;
        addUnregister(
            UiBridges_PanelOverrideRegistry.registerOverride(
                "CommonInputDurationPanel",
                {
                    open: (openData, context) => {
                        let notified = false;
                        const notifyOnce = (): void => {
                            if (!notified) {
                                notified = true;
                                context.notifyClosed();
                            }
                        };
                        activeId = controller.openInputDuration(
                            {
                                ...openData,
                                callback: (value) => {
                                    notifyOnce();
                                    return openData.callback(value);
                                },
                                callbackOnCancel: () => {
                                    notifyOnce();
                                    return openData.callbackOnCancel?.();
                                },
                            },
                            false,
                        );
                    },
                    close: () => {
                        if (activeId != null) {
                            const id = activeId;
                            activeId = null;
                            controller.dismissInputSilently(id);
                        }
                    },
                },
                registerOptions,
            ),
        );
    }

    let isUninstalled = false;
    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
