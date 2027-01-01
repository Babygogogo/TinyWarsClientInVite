import { useEffect, useId, useRef } from "react";
import {
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
} from "../../internal.ts";

export interface UseOverlayRegistrationOptions {
    readonly open: boolean;
    readonly overlayId?: string;
    readonly panelId: string;
    readonly blocking?: boolean;
    readonly dismissibleByEscape?: boolean;
    readonly scope?: AppSessions_NavigationTypes.OverlayScope;
    readonly layer?: number;
    readonly preserveOnLoginReset?: boolean;
    readonly onClose?: (reason: AppSessions_NavigationTypes.OverlayCloseReason) => void;
}

export function useOverlayRegistration(options: UseOverlayRegistrationOptions): string {
    const reactId = useId();
    const resolvedOverlayId = (options.overlayId && (options.overlayId.length > 0))
        ? options.overlayId
        : `react-overlay-${reactId}`;

    const onCloseRef = useRef(options.onClose);
    onCloseRef.current = options.onClose;

    const blocking = options.blocking ?? true;
    const dismissibleByEscape = options.dismissibleByEscape ?? true;
    const scope = options.scope ?? "route";
    const layer = options.layer ?? 0;
    const preserveOnLoginReset = options.preserveOnLoginReset ?? false;
    const panelId = options.panelId;

    const registeredIdRef = useRef<string | null>(null);
    const dismissedByStoreRef = useRef(false);

    useEffect(() => {
        if (!options.open) {
            return;
        }

        dismissedByStoreRef.current = false;
        registeredIdRef.current = resolvedOverlayId;

        AppSessions_NavigationStore.pushOverlay({
            overlayId: resolvedOverlayId,
            panelId,
            source: "react",
            blocking,
            dismissibleByEscape,
            scope,
            layer,
            preserveOnLoginReset,
            onDismiss: reason => {
                dismissedByStoreRef.current = true;
                if (registeredIdRef.current === resolvedOverlayId) {
                    registeredIdRef.current = null;
                }
                if ((reason === "escape") || (reason === "back") || (reason === "routeChanged") || (reason === "loginReset")) {
                    onCloseRef.current?.(reason);
                }
            },
        });

        return () => {
            const wasDismissed = dismissedByStoreRef.current;
            if (registeredIdRef.current === resolvedOverlayId) {
                registeredIdRef.current = null;
            }
            if (!wasDismissed) {
                AppSessions_NavigationStore.closeOverlay(resolvedOverlayId, "close");
            }
        };
    }, [options.open, resolvedOverlayId, panelId]);

    useEffect(() => {
        if ((!options.open) || (registeredIdRef.current !== resolvedOverlayId)) {
            return;
        }
        AppSessions_NavigationStore.updateOverlay(resolvedOverlayId, {
            blocking,
            dismissibleByEscape,
            scope,
            layer,
            preserveOnLoginReset,
        });
    }, [options.open, resolvedOverlayId, blocking, dismissibleByEscape, scope, layer, preserveOnLoginReset]);

    return resolvedOverlayId;
}

export function useNavigationEscapeListener(enabled = true): void {
    useEffect(() => {
        if ((!enabled) || (typeof window === "undefined")) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent): void => {
            AppSessions_NavigationBackController.handleDomEscape(event);
        };

        window.addEventListener("keydown", handleKeyDown, false);
        return () => {
            window.removeEventListener("keydown", handleKeyDown, false);
        };
    }, [enabled]);
}
