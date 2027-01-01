import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import {
    AuxiliaryTypes_ExternalStore,
    Helpers_InputGate,
    Keyboard_KbManager,
} from "../../src/internal.ts";
import { useElementSafeArea } from "../../src/react/hooks/useElementSafeArea.ts";
import { useExternalStoreSelector } from "../../src/react/hooks/useExternalStoreSelector.ts";
import { useKeyboardBlocker, useModalBlocker } from "../../src/react/hooks/useModalBlocker.ts";
import { classifyViewportMode, useViewportMode } from "../../src/react/hooks/useViewportMode.ts";
import { useVisualViewportInset } from "../../src/react/hooks/useVisualViewportInset.ts";

describe("useExternalStoreSelector", () => {
    it("only re-renders when selected slice changes and keeps shallowEqual objects stable", () => {
        const store = AuxiliaryTypes_ExternalStore.createExternalStore({ a: 1, b: 2, c: 3 });
        let renderCount = 0;

        const { result } = renderHook(() => {
            ++renderCount;
            return useExternalStoreSelector(
                store,
                s => ({ a: s.a, b: s.b }),
                AuxiliaryTypes_ExternalStore.shallowEqual,
            );
        });

        expect(result.current).toEqual({ a: 1, b: 2 });
        const firstRef = result.current;
        expect(renderCount).toBe(1);

        act(() => {
            store.setState({ a: 1, b: 2, c: 99 });
        });
        expect(result.current).toBe(firstRef);
        expect(renderCount).toBe(1);

        act(() => {
            store.setState({ a: 10, b: 2, c: 99 });
        });
        expect(result.current).toEqual({ a: 10, b: 2 });
        expect(renderCount).toBe(2);
    });
});

describe("useModalBlocker & useKeyboardBlocker", () => {
    it("handles nested blockers and releases cleanly on toggle and unmount", () => {
        const hookA = renderHook(({ active }) => useModalBlocker(active), { initialProps: { active: true } });
        const hookB = renderHook(({ active }) => useKeyboardBlocker(active), { initialProps: { active: true } });

        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);

        hookA.rerender({ active: false });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);

        hookB.unmount();
        expect(Keyboard_KbManager.isBlocked()).toBe(false);
        hookA.unmount();
    });
});

describe("classifyViewportMode & useViewportMode", () => {
    it("classifies desktop, tablet, mobilePortrait, and mobileLandscapeShort accurately", () => {
        expect(classifyViewportMode(1440, 900)).toBe("desktop");
        expect(classifyViewportMode(1024, 768)).toBe("desktop");
        expect(classifyViewportMode(768, 1024)).toBe("tablet");
        expect(classifyViewportMode(640, 900)).toBe("tablet");
        expect(classifyViewportMode(375, 812)).toBe("mobilePortrait");
        expect(classifyViewportMode(844, 390)).toBe("mobileLandscapeShort");
        expect(classifyViewportMode(667, 375)).toBe("mobileLandscapeShort");
    });

    it("reacts to window resize events", () => {
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        try {
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const { result } = renderHook(() => useViewportMode());
            expect(result.current.mode).toBe("desktop");

            act(() => {
                Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
                Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
                window.dispatchEvent(new Event("resize"));
            });
            expect(result.current.mode).toBe("mobilePortrait");

            act(() => {
                Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
                Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
                window.dispatchEvent(new Event("resize"));
            });
            expect(result.current.mode).toBe("mobileLandscapeShort");
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });
});

describe("useVisualViewportInset", () => {
    it("computes keyboardInsetBottom from window.visualViewport", () => {
        const listeners = new Map<string, Set<EventListener>>();
        const mockVv = {
            height: 812,
            offsetTop: 0,
            addEventListener: (type: string, fn: EventListener) => {
                let set = listeners.get(type);
                if (!set) {
                    set = new Set();
                    listeners.set(type, set);
                }
                set.add(fn);
            },
            removeEventListener: (type: string, fn: EventListener) => {
                listeners.get(type)?.delete(fn);
            },
        };

        const origInnerHeight = window.innerHeight;
        const origVv = window.visualViewport;
        try {
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
            Object.defineProperty(window, "visualViewport", { value: mockVv, configurable: true });

            const { result } = renderHook(() => useVisualViewportInset());
            expect(result.current.keyboardInsetBottom).toBe(0);

            act(() => {
                mockVv.height = 512;
                mockVv.offsetTop = 20;
                for (const fn of listeners.get("resize") ?? []) {
                    fn(new Event("resize"));
                }
            });
            expect(result.current.keyboardInsetBottom).toBe(280);
            expect(result.current.viewportHeight).toBe(512);
            expect(result.current.viewportOffsetTop).toBe(20);
        } finally {
            Object.defineProperty(window, "innerHeight", { value: origInnerHeight, configurable: true });
            Object.defineProperty(window, "visualViewport", { value: origVv, configurable: true });
        }
    });
});

describe("useElementSafeArea", () => {
    it("measures top and bottom element extents and calls onChange", () => {
        const topEl = document.createElement("div");
        const bottomEl = document.createElement("div");
        vi.spyOn(topEl, "getBoundingClientRect").mockReturnValue({
            width: 375,
            height: 44,
            top: 0,
            left: 0,
            right: 375,
            bottom: 44,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });
        vi.spyOn(bottomEl, "getBoundingClientRect").mockReturnValue({
            width: 375,
            height: 88,
            top: 724,
            left: 0,
            right: 375,
            bottom: 812,
            x: 0,
            y: 724,
            toJSON: () => ({}),
        });

        const onChange = vi.fn();
        const { result } = renderHook(() => {
            const topRef = useRef<HTMLElement | null>(topEl);
            const bottomRef = useRef<HTMLElement | null>(bottomEl);
            return useElementSafeArea({ topRef, bottomRef }, onChange);
        });

        expect(result.current).toEqual({ top: 44, right: 0, bottom: 88, left: 0 });
        expect(onChange).toHaveBeenCalledWith({ top: 44, right: 0, bottom: 88, left: 0 });
    });
});
