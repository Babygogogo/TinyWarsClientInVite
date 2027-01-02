import { useEffect, useRef, useState, type RefObject } from "react";
import { UiBridges_BoardCameraBridge } from "../../../internal.ts";
import type { SafeAreaViewportInsets } from "./boardAnchorPositioning.ts";

export interface WarSafeAreaRefs {
    readonly topRef?: RefObject<HTMLElement | null>;
    readonly rightRef?: RefObject<HTMLElement | null>;
    readonly extraRightRef?: RefObject<HTMLElement | null>;
    readonly bottomRef?: RefObject<HTMLElement | null>;
    readonly extraBottomRef?: RefObject<HTMLElement | null>;
    readonly leftRef?: RefObject<HTMLElement | null>;
}

const _ZERO_SAFE_AREA: SafeAreaViewportInsets = Object.freeze({
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
});

function _measureElementExtent(el: HTMLElement | null | undefined, axis: "width" | "height"): number {
    if (el == null) {
        return 0;
    }
    const rect = el.getBoundingClientRect();
    const raw = axis === "width" ? rect.width : rect.height;
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
}

export function useWarSafeAreaInsets(
    refs: WarSafeAreaRefs,
    layoutKey: string,
    breathingPx = 0,
): SafeAreaViewportInsets {
    const [insets, setInsets] = useState<SafeAreaViewportInsets>(_ZERO_SAFE_AREA);
    const lastKeyRef = useRef<string>("");
    const topRef = refs.topRef;
    const rightRef = refs.rightRef;
    const extraRightRef = refs.extraRightRef;
    const bottomRef = refs.bottomRef;
    const extraBottomRef = refs.extraBottomRef;
    const leftRef = refs.leftRef;

    useEffect(() => {
        const update = (): void => {
            const topRaw = _measureElementExtent(topRef?.current, "height");
            const rightRaw = Math.max(
                _measureElementExtent(rightRef?.current, "width"),
                _measureElementExtent(extraRightRef?.current, "width"),
            );
            const bottomRaw = Math.max(
                _measureElementExtent(bottomRef?.current, "height"),
                _measureElementExtent(extraBottomRef?.current, "height"),
            );
            const leftRaw = _measureElementExtent(leftRef?.current, "width");
            const pad = breathingPx > 0 ? Math.round(breathingPx) : 0;

            const top = topRaw > 0 ? topRaw + pad : 0;
            const right = rightRaw > 0 ? rightRaw + pad : 0;
            const bottom = bottomRaw > 0 ? bottomRaw + pad : 0;
            const left = leftRaw > 0 ? leftRaw + pad : 0;

            const nextKey = `${top}:${right}:${bottom}:${left}`;
            if (lastKeyRef.current === nextKey) {
                return;
            }
            lastKeyRef.current = nextKey;
            const nextInsets: SafeAreaViewportInsets = Object.freeze({
                top,
                right,
                bottom,
                left,
            });
            setInsets(nextInsets);
            UiBridges_BoardCameraBridge.setSafeAreaInsets({
                top,
                right,
                bottom,
                left,
                unit: "viewport",
            });
        };

        update();

        const targets = Array.from(new Set([
            topRef?.current,
            rightRef?.current,
            extraRightRef?.current,
            bottomRef?.current,
            extraBottomRef?.current,
            leftRef?.current,
        ].filter((el): el is HTMLElement => el != null)));

        const hasWindow = typeof window !== "undefined";
        if (hasWindow) {
            window.addEventListener("resize", update, false);
        }

        let observer: ResizeObserver | null = null;
        if ((typeof ResizeObserver !== "undefined") && (targets.length > 0)) {
            observer = new ResizeObserver(() => {
                update();
            });
            for (const target of targets) {
                observer.observe(target);
            }
        }

        return () => {
            if (hasWindow) {
                window.removeEventListener("resize", update, false);
            }
            observer?.disconnect();
        };
    }, [topRef, rightRef, extraRightRef, bottomRef, extraBottomRef, leftRef, layoutKey, breathingPx]);

    useEffect(() => {
        return () => {
            lastKeyRef.current = "";
            UiBridges_BoardCameraBridge.setSafeAreaInsets(null);
        };
    }, []);

    return insets;
}

export function useWarBoardCoexistence(): void {
    // Suppress legacy Egret persistentTextLines while React War HUD is mounted.
    useEffect(() => {
        let isDisposed = false;
        let loadedBoardModule: typeof import("../../../internalBoard.ts") | null = null;

        void import("../../../internalBoard.ts")
            .then(boardModule => {
                loadedBoardModule = boardModule;
                if (isDisposed) {
                    boardModule.Stages_BoardHost.setLegacyPersistentTextVisible(true);
                    return;
                }
                boardModule.Stages_BoardHost.setLegacyPersistentTextVisible(false);
            })
            .catch(() => {
                // Ignore if board module is unavailable in isolated unit tests.
            });

        return () => {
            isDisposed = true;
            loadedBoardModule?.Stages_BoardHost.setLegacyPersistentTextVisible(true);
        };
    }, []);
}
