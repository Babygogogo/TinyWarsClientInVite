import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import {
    type AuxiliaryTypes_GridIndex,
    UiBridges_BoardCameraBridge,
} from "../../../internal.ts";

export type AnchorSide = "right" | "left" | "top" | "bottom";
export type AnchorPlacement = AnchorSide | "center";

export interface SafeAreaViewportInsets {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
}

export interface BoardAnchorInput {
    readonly targetRect: UiBridges_BoardCameraBridge.Rect2D | null;
    readonly overlaySize: { readonly width: number; readonly height: number };
    readonly viewport: { readonly width: number; readonly height: number };
    readonly safeArea: SafeAreaViewportInsets;
    readonly gap?: number;
    readonly edgeMargin?: number;
    readonly preferredSides?: readonly AnchorSide[];
}

export interface BoardAnchorResult {
    readonly x: number;
    readonly y: number;
    readonly maxWidth: number;
    readonly maxHeight: number;
    readonly placement: AnchorPlacement;
    readonly targetRect: UiBridges_BoardCameraBridge.Rect2D | null;
}

export const MIN_BOARD_ANCHOR_GAP_PX = 12;
export const DEFAULT_EDGE_MARGIN_PX = 8;
const DEFAULT_PREFERRED_SIDES: readonly AnchorSide[] = ["right", "left", "bottom", "top"];
const MIN_READABLE_HORIZONTAL_HEIGHT_PX = 96;
const MIN_SCROLLABLE_HEIGHT_PX = 48;

interface CandidateGeometry {
    readonly side: AnchorSide;
    readonly availW: number;
    readonly availH: number;
    readonly x: number;
    readonly y: number;
    readonly maxWidth: number;
    readonly maxHeight: number;
    readonly isHorizontal: boolean;
}

function _clamp(value: number, min: number, max: number): number {
    if (max < min) {
        return min;
    }
    return Math.min(max, Math.max(min, value));
}

function _sanitizeNonNegative(value: number): number {
    return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function _computeCandidate(
    side: AnchorSide,
    targetRect: UiBridges_BoardCameraBridge.Rect2D,
    overlayW: number,
    overlayH: number,
    safeLeft: number,
    safeRight: number,
    safeTop: number,
    safeBottom: number,
    safeW: number,
    safeH: number,
    gap: number,
): CandidateGeometry {
    const targetRight = targetRect.x + targetRect.width;
    const targetBottom = targetRect.y + targetRect.height;
    const targetCenterX = targetRect.x + targetRect.width / 2;

    if (side === "right") {
        const leftEdge = Math.max(safeLeft, targetRight + gap);
        const availW = safeRight - leftEdge;
        const maxHeight = safeH;
        const effH = Math.min(overlayH, maxHeight);
        const y = _clamp(targetRect.y, safeTop, safeBottom - effH);
        return {
            side,
            availW,
            availH: maxHeight,
            x: leftEdge,
            y,
            maxWidth: Math.max(0, availW),
            maxHeight,
            isHorizontal: true,
        };
    }

    if (side === "left") {
        const rightEdge = Math.min(safeRight, targetRect.x - gap);
        const availW = rightEdge - safeLeft;
        const maxWidth = Math.max(0, availW);
        const effW = Math.min(overlayW, maxWidth);
        const maxHeight = safeH;
        const effH = Math.min(overlayH, maxHeight);
        const x = rightEdge - effW;
        const y = _clamp(targetRect.y, safeTop, safeBottom - effH);
        return {
            side,
            availW,
            availH: maxHeight,
            x,
            y,
            maxWidth,
            maxHeight,
            isHorizontal: true,
        };
    }

    if (side === "top") {
        const bottomEdge = Math.min(safeBottom, targetRect.y - gap);
        const availH = bottomEdge - safeTop;
        const maxHeight = Math.max(0, availH);
        const effH = Math.min(overlayH, maxHeight);
        const maxWidth = safeW;
        const effW = Math.min(overlayW, maxWidth);
        const y = bottomEdge - effH;
        const x = _clamp(targetCenterX - effW / 2, safeLeft, safeRight - effW);
        return {
            side,
            availW: maxWidth,
            availH,
            x,
            y,
            maxWidth,
            maxHeight,
            isHorizontal: false,
        };
    }

    const topEdge = Math.max(safeTop, targetBottom + gap);
    const availH = safeBottom - topEdge;
    const maxHeight = Math.max(0, availH);
    const maxWidth = safeW;
    const effW = Math.min(overlayW, maxWidth);
    const y = topEdge;
    const x = _clamp(targetCenterX - effW / 2, safeLeft, safeRight - effW);
    return {
        side,
        availW: maxWidth,
        availH,
        x,
        y,
        maxWidth,
        maxHeight,
        isHorizontal: false,
    };
}

export function computeBoardAnchoredPosition(input: BoardAnchorInput): BoardAnchorResult {
    const gap = Math.max(MIN_BOARD_ANCHOR_GAP_PX, _sanitizeNonNegative(input.gap ?? MIN_BOARD_ANCHOR_GAP_PX));
    const edgeMargin = _sanitizeNonNegative(input.edgeMargin ?? DEFAULT_EDGE_MARGIN_PX);
    const preferredSides = (input.preferredSides != null) && (input.preferredSides.length > 0)
        ? input.preferredSides
        : DEFAULT_PREFERRED_SIDES;

    const viewportW = _sanitizeNonNegative(input.viewport.width);
    const viewportH = _sanitizeNonNegative(input.viewport.height);
    const overlayW = _sanitizeNonNegative(input.overlaySize.width);
    const overlayH = _sanitizeNonNegative(input.overlaySize.height);

    const safeLeft = Math.min(viewportW, Math.max(edgeMargin, _sanitizeNonNegative(input.safeArea.left)));
    const safeRight = Math.max(safeLeft, viewportW - Math.max(edgeMargin, _sanitizeNonNegative(input.safeArea.right)));
    const safeTop = Math.min(viewportH, Math.max(edgeMargin, _sanitizeNonNegative(input.safeArea.top)));
    const safeBottom = Math.max(safeTop, viewportH - Math.max(edgeMargin, _sanitizeNonNegative(input.safeArea.bottom)));
    const safeW = Math.max(0, safeRight - safeLeft);
    const safeH = Math.max(0, safeBottom - safeTop);

    const targetRect = input.targetRect;
    if (targetRect == null) {
        const effW = Math.min(overlayW, safeW);
        const effH = Math.min(overlayH, safeH);
        return {
            x: Math.round(safeLeft + (safeW - effW) / 2),
            y: Math.round(safeTop + (safeH - effH) / 2),
            maxWidth: Math.round(safeW),
            maxHeight: Math.round(safeH),
            placement: "center",
            targetRect: null,
        };
    }

    const candidates = preferredSides.map(side => (
        _computeCandidate(side, targetRect, overlayW, overlayH, safeLeft, safeRight, safeTop, safeBottom, safeW, safeH, gap)
    ));
    const horizontalCandidates = candidates.filter(c => c.isHorizontal);
    const verticalCandidates = candidates.filter(c => !c.isHorizontal);

    const _finalizeCandidate = (
        side: AnchorSide,
        rawX: number,
        rawY: number,
        rawMaxW: number,
        rawMaxH: number,
    ): BoardAnchorResult => {
        if (side === "right") {
            const x = Math.ceil(rawX);
            return {
                x,
                y: Math.round(rawY),
                maxWidth: Math.max(0, Math.floor(safeRight - x)),
                maxHeight: Math.max(0, Math.floor(rawMaxH)),
                placement: side,
                targetRect,
            };
        }
        if (side === "left") {
            const x = Math.max(Math.ceil(safeLeft), Math.floor(rawX));
            return {
                x,
                y: Math.round(rawY),
                maxWidth: Math.max(0, Math.floor(rawMaxW)),
                maxHeight: Math.max(0, Math.floor(rawMaxH)),
                placement: side,
                targetRect,
            };
        }
        if (side === "bottom") {
            const y = Math.ceil(rawY);
            return {
                x: Math.round(rawX),
                y,
                maxWidth: Math.max(0, Math.floor(rawMaxW)),
                maxHeight: Math.max(0, Math.floor(safeBottom - y)),
                placement: side,
                targetRect,
            };
        }
        const y = Math.max(Math.ceil(safeTop), Math.floor(rawY));
        return {
            x: Math.round(rawX),
            y,
            maxWidth: Math.max(0, Math.floor(rawMaxW)),
            maxHeight: Math.max(0, Math.floor(rawMaxH)),
            placement: side,
            targetRect,
        };
    };

    // 1. Prefer left/right when width accommodates the overlay and height is usable.
    const idealHorizontal = horizontalCandidates.find(
        c => (c.availW >= overlayW) && (c.availH >= Math.min(overlayH, MIN_READABLE_HORIZONTAL_HEIGHT_PX)),
    );
    if (idealHorizontal != null) {
        return _finalizeCandidate(
            idealHorizontal.side,
            idealHorizontal.x,
            idealHorizontal.y,
            idealHorizontal.maxWidth,
            idealHorizontal.maxHeight,
        );
    }

    // 2. Flip to top/bottom when horizontal space is insufficient.
    const idealVertical = verticalCandidates.find(
        c => (c.availH >= overlayH) && (safeW >= Math.min(overlayW, safeW)),
    );
    if (idealVertical != null) {
        return _finalizeCandidate(
            idealVertical.side,
            idealVertical.x,
            idealVertical.y,
            idealVertical.maxWidth,
            idealVertical.maxHeight,
        );
    }

    // 3. Tight / scrollable fallback:
    //    If a horizontal side still fits full width with positive height, choose the tallest one.
    const fittingHorizontal = horizontalCandidates
        .filter(c => (c.availW >= overlayW) && (c.availH > 0))
        .sort((a, b) => b.availH - a.availH)[0];
    if (fittingHorizontal != null) {
        const boundedMaxH = Math.max(Math.min(safeH, MIN_SCROLLABLE_HEIGHT_PX), fittingHorizontal.maxHeight);
        const effH = Math.min(overlayH, boundedMaxH);
        return _finalizeCandidate(
            fittingHorizontal.side,
            fittingHorizontal.x,
            _clamp(fittingHorizontal.y, safeTop, safeBottom - effH),
            fittingHorizontal.maxWidth,
            boundedMaxH,
        );
    }

    //    Otherwise choose the top/bottom side with the largest positive height so we NEVER cover the target tile.
    const positiveVertical = verticalCandidates
        .filter(c => c.availH >= MIN_SCROLLABLE_HEIGHT_PX)
        .sort((a, b) => b.availH - a.availH)[0];
    if (positiveVertical != null) {
        const boundedMaxH = positiveVertical.availH;
        const effH = Math.min(overlayH, boundedMaxH);
        const y = positiveVertical.side === "top"
            ? Math.min(safeBottom, targetRect.y - gap) - effH
            : Math.max(safeTop, targetRect.y + targetRect.height + gap);
        return _finalizeCandidate(
            positiveVertical.side,
            positiveVertical.x,
            y,
            positiveVertical.maxWidth,
            boundedMaxH,
        );
    }

    //    Check any remaining vertical side with > 0 clearance.
    const anyPositiveVertical = verticalCandidates
        .filter(c => c.availH > 0)
        .sort((a, b) => b.availH - a.availH)[0];
    if (anyPositiveVertical != null) {
        const boundedMaxH = anyPositiveVertical.availH;
        const effH = Math.min(overlayH, boundedMaxH);
        const y = anyPositiveVertical.side === "top"
            ? Math.min(safeBottom, targetRect.y - gap) - effH
            : Math.max(safeTop, targetRect.y + targetRect.height + gap);
        return _finalizeCandidate(
            anyPositiveVertical.side,
            anyPositiveVertical.x,
            y,
            anyPositiveVertical.maxWidth,
            boundedMaxH,
        );
    }

    //    Extreme fallback (target tile covers nearly the entire safe viewport):
    //    pick the candidate with the largest available area and clamp strictly inside safe area.
    const fallbackBest = candidates
        .slice()
        .sort((a, b) => {
            const scoreA = a.isHorizontal ? a.availW * safeH : safeW * a.availH;
            const scoreB = b.isHorizontal ? b.availW * safeH : safeW * b.availH;
            return scoreB - scoreA;
        })[0]!;
    const finalMaxW = safeW;
    const finalMaxH = safeH;
    const finalEffW = Math.min(overlayW, finalMaxW);
    const finalEffH = Math.min(overlayH, finalMaxH);
    return {
        x: Math.round(_clamp(fallbackBest.x, safeLeft, safeRight - finalEffW)),
        y: Math.round(_clamp(fallbackBest.y, safeTop, safeBottom - finalEffH)),
        maxWidth: Math.round(finalMaxW),
        maxHeight: Math.round(finalMaxH),
        placement: fallbackBest.side,
        targetRect,
    };
}

export interface UseBoardAnchoredPositionOptions {
    readonly gridIndex: AuxiliaryTypes_GridIndex.GridIndex | null;
    readonly elementRef: RefObject<HTMLElement | null>;
    readonly safeArea?: SafeAreaViewportInsets | null;
    readonly preferredSides?: readonly AnchorSide[];
    readonly gap?: number;
    readonly edgeMargin?: number;
    readonly fallbackWidth: number;
    readonly fallbackHeight: number;
}

function _resolveSafeArea(override?: SafeAreaViewportInsets | null): SafeAreaViewportInsets {
    if (override != null) {
        return override;
    }
    const bridgeInsets = UiBridges_BoardCameraBridge.getSafeAreaInsets();
    if ((bridgeInsets != null) && (bridgeInsets.unit === "viewport")) {
        return {
            top: bridgeInsets.top,
            right: bridgeInsets.right,
            bottom: bridgeInsets.bottom,
            left: bridgeInsets.left,
        };
    }
    return { top: 0, right: 0, bottom: 0, left: 0 };
}

function _readViewportSize(): { width: number; height: number } {
    if (typeof window === "undefined") {
        return { width: 1440, height: 900 };
    }
    return { width: window.innerWidth, height: window.innerHeight };
}

function _areResultsEqual(a: BoardAnchorResult, b: BoardAnchorResult): boolean {
    if (
        (a.x !== b.x)
        || (a.y !== b.y)
        || (a.maxWidth !== b.maxWidth)
        || (a.maxHeight !== b.maxHeight)
        || (a.placement !== b.placement)
    ) {
        return false;
    }
    if (a.targetRect === b.targetRect) {
        return true;
    }
    if ((a.targetRect == null) || (b.targetRect == null)) {
        return false;
    }
    return (a.targetRect.x === b.targetRect.x)
        && (a.targetRect.y === b.targetRect.y)
        && (a.targetRect.width === b.targetRect.width)
        && (a.targetRect.height === b.targetRect.height);
}

export function useBoardAnchoredPosition(options: UseBoardAnchoredPositionOptions): BoardAnchorResult {
    const {
        gridIndex,
        elementRef,
        safeArea,
        preferredSides,
        gap = MIN_BOARD_ANCHOR_GAP_PX,
        edgeMargin = DEFAULT_EDGE_MARGIN_PX,
        fallbackWidth,
        fallbackHeight,
    } = options;

    const gridX = gridIndex?.getX() ?? null;
    const gridY = gridIndex?.getY() ?? null;
    const safeTop = safeArea?.top ?? null;
    const safeRight = safeArea?.right ?? null;
    const safeBottom = safeArea?.bottom ?? null;
    const safeLeft = safeArea?.left ?? null;
    const sidesKey = preferredSides != null ? preferredSides.join(",") : "";

    const computeCurrent = useCallback((): BoardAnchorResult => {
        const el = elementRef.current;
        let width = fallbackWidth;
        let height = fallbackHeight;
        if (el != null) {
            const rect = el.getBoundingClientRect();
            const measuredW = rect.width > 0 ? rect.width : el.scrollWidth;
            const measuredH = el.scrollHeight > 0 ? el.scrollHeight : rect.height;
            if (measuredW > 0) {
                width = Math.max(measuredW, 1);
            }
            if (measuredH > 0) {
                height = Math.max(measuredH, 1);
            }
        }
        const targetRect = gridIndex != null ? UiBridges_BoardCameraBridge.gridToViewportRect(gridIndex) : null;
        return computeBoardAnchoredPosition({
            targetRect,
            overlaySize: { width, height },
            viewport: _readViewportSize(),
            safeArea: _resolveSafeArea(safeArea),
            gap,
            edgeMargin,
            preferredSides,
        });
    }, [gridIndex, gridX, gridY, elementRef, safeArea, safeTop, safeRight, safeBottom, safeLeft, gap, edgeMargin, sidesKey, fallbackWidth, fallbackHeight]);

    const [position, setPosition] = useState<BoardAnchorResult>(() => computeCurrent());

    useLayoutEffect(() => {
        const sync = (): void => {
            const next = computeCurrent();
            setPosition(prev => (_areResultsEqual(prev, next) ? prev : next));
        };

        sync();
        const unsubscribeCamera = UiBridges_BoardCameraBridge.subscribeCameraChanged(sync);

        const hasWindow = typeof window !== "undefined";
        if (hasWindow) {
            window.addEventListener("resize", sync, false);
        }

        let observer: ResizeObserver | null = null;
        const el = elementRef.current;
        if ((typeof ResizeObserver !== "undefined") && (el != null)) {
            observer = new ResizeObserver(sync);
            observer.observe(el);
        }

        return () => {
            unsubscribeCamera();
            if (hasWindow) {
                window.removeEventListener("resize", sync, false);
            }
            observer?.disconnect();
        };
    }, [computeCurrent, elementRef]);

    useEffect(() => {
        const next = computeCurrent();
        setPosition(prev => (_areResultsEqual(prev, next) ? prev : next));
    }, [computeCurrent]);

    return position;
}
