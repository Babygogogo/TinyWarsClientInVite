import { useEffect, useState } from "react";

export type ViewportMode =
    | "desktop"
    | "tablet"
    | "mobilePortrait"
    | "mobileLandscapeShort";

export interface ViewportInfo {
    readonly width: number;
    readonly height: number;
    readonly mode: ViewportMode;
    readonly isCoarsePointer: boolean;
    readonly isFineHover: boolean;
}

export function classifyViewportMode(width: number, height: number): ViewportMode {
    if ((height <= 500) && (width > height)) {
        return "mobileLandscapeShort";
    }
    if (width < 640) {
        return "mobilePortrait";
    }
    if (width < 1024) {
        return "tablet";
    }
    return "desktop";
}

function _readMediaQuery(query: string): boolean {
    if ((typeof window === "undefined") || (typeof window.matchMedia !== "function")) {
        return false;
    }
    return window.matchMedia(query).matches;
}

function _readViewportInfo(): ViewportInfo {
    const width = typeof window !== "undefined" ? window.innerWidth : 1440;
    const height = typeof window !== "undefined" ? window.innerHeight : 900;
    return {
        width,
        height,
        mode: classifyViewportMode(width, height),
        isCoarsePointer: _readMediaQuery("(pointer: coarse)"),
        isFineHover: _readMediaQuery("(hover: hover) and (pointer: fine)"),
    };
}

function _isViewportInfoEqual(a: ViewportInfo, b: ViewportInfo): boolean {
    return (a.width === b.width)
        && (a.height === b.height)
        && (a.mode === b.mode)
        && (a.isCoarsePointer === b.isCoarsePointer)
        && (a.isFineHover === b.isFineHover);
}

export function useViewportMode(): ViewportInfo {
    const [info, setInfo] = useState<ViewportInfo>(() => _readViewportInfo());

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }

        const update = (): void => {
            const next = _readViewportInfo();
            setInfo(prev => (_isViewportInfoEqual(prev, next) ? prev : next));
        };

        window.addEventListener("resize", update, false);

        const coarseMql = typeof window.matchMedia === "function"
            ? window.matchMedia("(pointer: coarse)")
            : null;
        const fineHoverMql = typeof window.matchMedia === "function"
            ? window.matchMedia("(hover: hover) and (pointer: fine)")
            : null;

        coarseMql?.addEventListener?.("change", update);
        fineHoverMql?.addEventListener?.("change", update);
        update();

        return () => {
            window.removeEventListener("resize", update, false);
            coarseMql?.removeEventListener?.("change", update);
            fineHoverMql?.removeEventListener?.("change", update);
        };
    }, []);

    return info;
}
