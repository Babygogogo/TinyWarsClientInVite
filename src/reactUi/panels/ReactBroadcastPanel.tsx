import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Radio } from "lucide-react";
import {
    Broadcasts_Provider,
    Lang_Constants,
    Lang_Utils,
} from "../../internal.ts";
import { useNotify } from "../hooks/useNotify.tsx";

export function ReactBroadcastPanel(): ReactNode {
    const [bannerText, setBannerText]   = useState("");
    const ongoingSetRef                 = useRef<Set<number>>(new Set());
    const lastTextRef                   = useRef("");

    const refreshMessages = useCallback(async (force: boolean) => {
        try {
            const messageIdArray    = await Broadcasts_Provider.getOngoingMessageIdArray();
            const ongoingSet        = ongoingSetRef.current;
            const isChanged         = force
                || (messageIdArray.length !== ongoingSet.size)
                || messageIdArray.some(id => !ongoingSet.has(id));

            if (!isChanged) {
                return;
            }

            ongoingSet.clear();
            const textList: string[] = [];
            for (const messageId of messageIdArray) {
                ongoingSet.add(messageId);
                const msgData = await Broadcasts_Provider.getMessageData(messageId);
                textList.push(Lang_Utils.getLanguageText({ textArray : msgData?.getTextList() }) ?? Lang_Constants.UndefinedError);
            }

            const joined = textList.join("    •    ");
            if (joined !== lastTextRef.current) {
                lastTextRef.current = joined;
                setBannerText(joined);
            }
        } catch {
            // ignore transient provider state during startup
        }
    }, []);

    useEffect(() => {
        void refreshMessages(true);
    }, [refreshMessages]);

    useNotify("TimeTick", () => {
        void refreshMessages(false);
    });
    useNotify("LanguageChanged", () => {
        void refreshMessages(true);
    });
    useNotify("MsgBroadcastGetAllMessageIdArray", () => {
        void refreshMessages(true);
    });

    if (!bannerText) {
        return null;
    }

    const durationSec = Math.max(12, Math.min(45, Math.ceil(bannerText.length * 0.16)));

    return (
        <div className="pointer-events-none fixed inset-x-0 top-1.5 flex justify-center px-3">
            <div className="tw-chamfer-shell w-full max-w-3xl">
                <div className="tw-chamfer-control" style={{ background : "var(--tw-metallic-border)" }}>
                    <div
                        className="tw-chamfer-control-inner flex h-7 items-center gap-2 overflow-hidden px-3 text-xs"
                        style={{ background : "var(--tw-bg-surface)" }}
                    >
                        <Radio className="h-3.5 w-3.5 shrink-0" style={{ color : "var(--tw-accent-primary)" }} />
                        <div className="relative flex-1 overflow-hidden whitespace-nowrap">
                            <div
                                key={bannerText}
                                className="tw-animate-marquee inline-block min-w-full font-medium"
                                style={{
                                    color                   : "var(--tw-text-primary)",
                                    "--tw-marquee-duration" : `${durationSec}s`,
                                } as CSSProperties}
                            >
                                {bannerText}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
