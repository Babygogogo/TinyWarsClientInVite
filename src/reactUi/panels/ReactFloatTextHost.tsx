import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { GamePanels_ReactBridge } from "../../internal.ts";
import { TwToastStack } from "../components/primitives.tsx";

const AUTO_DISMISS_MS = 4500;

export function ReactFloatTextHost(): ReactNode {
    const items     = useSyncExternalStore(GamePanels_ReactBridge.subscribeFloatText, GamePanels_ReactBridge.getFloatTextSnapshot);
    const timersRef = useRef<Map<number, number>>(new Map());

    useEffect(() => {
        GamePanels_ReactBridge.setHasFloatTextHost(true);
        return () => {
            GamePanels_ReactBridge.setHasFloatTextHost(false);
            for (const timerId of timersRef.current.values()) {
                window.clearTimeout(timerId);
            }
            timersRef.current.clear();
        };
    }, []);

    useEffect(() => {
        const activeIds = new Set(items.map(i => i.id));
        for (const [id, timerId] of timersRef.current) {
            if (!activeIds.has(id)) {
                window.clearTimeout(timerId);
                timersRef.current.delete(id);
            }
        }

        for (const item of items) {
            if (!timersRef.current.has(item.id)) {
                const timerId = window.setTimeout(() => {
                    timersRef.current.delete(item.id);
                    GamePanels_ReactBridge.dismissFloatText(item.id);
                }, AUTO_DISMISS_MS);
                timersRef.current.set(item.id, timerId);
            }
        }
    }, [items]);

    return (
        <div className="pointer-events-none fixed inset-0 z-[990]">
            <TwToastStack
                toasts={items.map(i => ({ id : i.id, text : i.text, tone : "info" }))}
            />
        </div>
    );
}
