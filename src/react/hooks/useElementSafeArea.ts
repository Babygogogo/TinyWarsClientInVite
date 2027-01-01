import { useEffect, useRef, useState, type RefObject } from "react";

export interface ElementSafeAreaInsets {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
}

export interface ElementSafeAreaRefs {
    readonly topRef?: RefObject<HTMLElement | null>;
    readonly rightRef?: RefObject<HTMLElement | null>;
    readonly bottomRef?: RefObject<HTMLElement | null>;
    readonly leftRef?: RefObject<HTMLElement | null>;
}

const _ZERO_INSETS: ElementSafeAreaInsets = Object.freeze({
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
});

function _measureExtent(element: HTMLElement | null | undefined, axis: "width" | "height"): number {
    if (element == null) {
        return 0;
    }
    const rect = element.getBoundingClientRect();
    const raw = axis === "width" ? rect.width : rect.height;
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
}

export function measureElementSafeArea(refs: ElementSafeAreaRefs): ElementSafeAreaInsets {
    return {
        top: _measureExtent(refs.topRef?.current, "height"),
        right: _measureExtent(refs.rightRef?.current, "width"),
        bottom: _measureExtent(refs.bottomRef?.current, "height"),
        left: _measureExtent(refs.leftRef?.current, "width"),
    };
}

function _areInsetsEqual(a: ElementSafeAreaInsets, b: ElementSafeAreaInsets): boolean {
    return (a.top === b.top)
        && (a.right === b.right)
        && (a.bottom === b.bottom)
        && (a.left === b.left);
}

export function useElementSafeArea(
    refs: ElementSafeAreaRefs,
    onChange?: (insets: ElementSafeAreaInsets) => void,
): ElementSafeAreaInsets {
    const [insets, setInsets] = useState<ElementSafeAreaInsets>(_ZERO_INSETS);
    const lastInsetsRef = useRef<ElementSafeAreaInsets>(_ZERO_INSETS);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const topRef = refs.topRef;
    const rightRef = refs.rightRef;
    const bottomRef = refs.bottomRef;
    const leftRef = refs.leftRef;

    useEffect(() => {
        const update = (): void => {
            const next = measureElementSafeArea({
                topRef,
                rightRef,
                bottomRef,
                leftRef,
            });
            if (_areInsetsEqual(lastInsetsRef.current, next)) {
                return;
            }
            const frozen = Object.freeze(next);
            lastInsetsRef.current = frozen;
            setInsets(frozen);
            onChangeRef.current?.(frozen);
        };

        update();

        const targets = [
            topRef?.current,
            rightRef?.current,
            bottomRef?.current,
            leftRef?.current,
        ].filter((el): el is HTMLElement => el != null);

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
            lastInsetsRef.current = _ZERO_INSETS;
        };
    }, [topRef, rightRef, bottomRef, leftRef]);

    return insets;
}
