import { useEffect } from "react";
import { Helpers_InputGate } from "../../internal.ts";

export function useModalBlocker(active: boolean): void {
    useEffect(() => {
        if (!active) {
            return;
        }
        return Helpers_InputGate.pushModalBlocker();
    }, [active]);
}

export function useKeyboardBlocker(active: boolean): void {
    useEffect(() => {
        if (!active) {
            return;
        }
        return Helpers_InputGate.pushKeyboardBlocker();
    }, [active]);
}

export function usePointerBlocker(active: boolean): void {
    useEffect(() => {
        if (!active) {
            return;
        }
        return Helpers_InputGate.pushPointerBlocker();
    }, [active]);
}
