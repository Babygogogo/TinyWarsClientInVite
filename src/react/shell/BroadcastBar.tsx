import { useEffect, useRef, useState } from "react";
import { Megaphone } from "lucide-react";
import {
    AppSessions_NetworkStore,
    Broadcasts_Provider,
    Broadcasts_Store,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
} from "../../internal.ts";
import { APP_GLOBAL_SLICE_ID, useIsSliceEnabled } from "../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import { OverlayPortal } from "../primitives/OverlayPortal.tsx";
import { cn } from "../utils/cn.ts";

const _broadcastStoreAdapter = {
    getSnapshot: () => Broadcasts_Store.getSnapshot(),
    subscribe: (listener: Broadcasts_Store.BroadcastStoreListener) => Broadcasts_Store.subscribe(listener),
};

const _networkStoreAdapter = {
    getSnapshot: () => AppSessions_NetworkStore.getSnapshot(),
    subscribe: (listener: AppSessions_NetworkStore.NetworkListener) => AppSessions_NetworkStore.subscribe(listener),
};

export interface BroadcastBarProps {
    readonly overrideMessages?: readonly string[];
}

function _areNumberArraysEqual(a: readonly number[] | null, b: readonly number[]): boolean {
    if ((a == null) || (a.length !== b.length)) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (a[i] !== b[i]) {
            return false;
        }
    }
    return true;
}

export function BroadcastBar({ overrideMessages }: BroadcastBarProps) {
    const isEnabled = useIsSliceEnabled(APP_GLOBAL_SLICE_ID);
    const broadcastRevision = useExternalStoreSelector(_broadcastStoreAdapter, s => s.revision);
    const maintenanceNotice = useExternalStoreSelector(_networkStoreAdapter, s => s.maintenanceNotice);
    const networkSnapshot = useExternalStoreSelector(_networkStoreAdapter, s => s);
    const { languageType, t } = useLang();
    const { mode } = useViewportMode();
    const [broadcastTexts, setBroadcastTexts] = useState<readonly string[]>([]);
    const ongoingIdsRef = useRef<readonly number[] | null>(null);
    const requestSeqRef = useRef(0);
    const languageTypeRef = useRef(languageType);
    languageTypeRef.current = languageType;

    useEffect(() => {
        if (!isEnabled || (overrideMessages !== undefined)) {
            ongoingIdsRef.current = null;
            return;
        }

        let cancelled = false;
        const refreshBroadcasts = async (force: boolean): Promise<void> => {
            try {
                const ongoingIds = await Broadcasts_Provider.getOngoingMessageIdArray();
                if (cancelled) {
                    return;
                }
                if (!force && _areNumberArraysEqual(ongoingIdsRef.current, ongoingIds)) {
                    return;
                }
                const seq = ++requestSeqRef.current;
                ongoingIdsRef.current = ongoingIds.slice();
                const nextTexts: string[] = [];
                for (const messageId of ongoingIds) {
                    const data = await Broadcasts_Provider.getMessageData(messageId);
                    if (cancelled || (seq !== requestSeqRef.current)) {
                        return;
                    }
                    const text = Lang_Utils.getLanguageText({
                        textArray: data?.getTextList(),
                        languageType: languageTypeRef.current,
                    });
                    if ((typeof text === "string") && (text.trim().length > 0)) {
                        nextTexts.push(text.trim());
                    }
                }
                if (!cancelled && (seq === requestSeqRef.current)) {
                    setBroadcastTexts(prev => {
                        if ((prev.length === nextTexts.length) && prev.every((item, i) => item === nextTexts[i])) {
                            return prev;
                        }
                        return nextTexts;
                    });
                }
            } catch {
                // Keep previous broadcasts intact if fetching fails transiently.
            }
        };

        void refreshBroadcasts(true);

        const remove = Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "TimeTick",
                    callback: () => {
                        void refreshBroadcasts(false);
                    },
                },
                {
                    type: "LanguageChanged",
                    callback: () => {
                        void refreshBroadcasts(true);
                    },
                },
                {
                    type: "MsgBroadcastGetAllMessageIdArray",
                    callback: () => {
                        void refreshBroadcasts(true);
                    },
                },
            ],
            null,
        );

        return () => {
            cancelled = true;
            ++requestSeqRef.current;
            ongoingIdsRef.current = null;
            remove();
        };
    }, [isEnabled, overrideMessages, broadcastRevision, languageType]);

    if (!isEnabled) {
        return null;
    }

    const combinedMessages: string[] = [];
    if (overrideMessages !== undefined) {
        for (const msg of overrideMessages) {
            const trimmed = msg.trim();
            if (trimmed.length > 0) {
                combinedMessages.push(trimmed);
            }
        }
    } else {
        if (maintenanceNotice != null) {
            const maintenanceText = AppSessions_NetworkStore.selectMaintenanceNoticeText(networkSnapshot, languageType);
            if ((maintenanceText != null) && (maintenanceText.length > 0)) {
                combinedMessages.push(maintenanceText);
            }
        }
        combinedMessages.push(...broadcastTexts);
    }

    if (combinedMessages.length === 0) {
        return null;
    }

    const joinedText = combinedMessages.join("    •    ");
    const isShortLandscape = mode === "mobileLandscapeShort";

    return (
        <OverlayPortal>
            <div
                data-tw-overlay="broadcast-bar"
                role="region"
                aria-label={t(Lang_TextType.TextType.B0881)}
                className={cn(
                    "tw-react-root pointer-events-none fixed inset-x-0 z-10 flex items-center gap-2",
                    "tw-hud-surface border-x-0 px-3 py-1",
                    "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                    isShortLandscape
                        ? "top-[calc(var(--tw-safe-top)+2.5rem)]"
                        : "top-[calc(var(--tw-safe-top)+2.75rem)] sm:top-[calc(var(--tw-safe-top)+3rem)]",
                )}
            >
                <Megaphone className="size-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                <div className="min-w-0 flex-1 overflow-hidden">
                    <span className="tw-broadcast-marquee text-[13px] font-medium leading-snug text-text-primary">
                        {joinedText}
                    </span>
                </div>
            </div>
        </OverlayPortal>
    );
}
