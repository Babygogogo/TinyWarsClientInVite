import { useEffect, useState } from "react";

export interface VisualViewportInset {
    readonly keyboardInsetBottom: number;
    readonly viewportHeight: number;
    readonly viewportOffsetTop: number;
}

function _readVisualViewportInset(): VisualViewportInset {
    if (typeof window === "undefined") {
        return {
            keyboardInsetBottom: 0,
            viewportHeight: 0,
            viewportOffsetTop: 0,
        };
    }

    const vv = window.visualViewport;
    if (vv == null) {
        return {
            keyboardInsetBottom: 0,
            viewportHeight: window.innerHeight,
            viewportOffsetTop: 0,
        };
    }

    const rawInset = window.innerHeight - vv.height - vv.offsetTop;
    return {
        keyboardInsetBottom: Math.max(0, Math.round(rawInset)),
        viewportHeight: Math.round(vv.height),
        viewportOffsetTop: Math.round(vv.offsetTop),
    };
}

function _isInsetEqual(a: VisualViewportInset, b: VisualViewportInset): boolean {
    return (a.keyboardInsetBottom === b.keyboardInsetBottom)
        && (a.viewportHeight === b.viewportHeight)
        && (a.viewportOffsetTop === b.viewportOffsetTop);
}

export function useVisualViewportInset(): VisualViewportInset {
    const [inset, setInset] = useState<VisualViewportInset>(() => _readVisualViewportInset());

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }

        const update = (): void => {
            const next = _readVisualViewportInset();
            setInset(prev => (_isInsetEqual(prev, next) ? prev : next));
        };

        const vv = window.visualViewport;
        window.addEventListener("resize", update, false);
        vv?.addEventListener("resize", update, false);
        vv?.addEventListener("scroll", update, false);
        update();

        return () => {
            window.removeEventListener("resize", update, false);
            vv?.removeEventListener("resize", update, false);
            vv?.removeEventListener("scroll", update, false);
        };
    }, []);

    return inset;
}
