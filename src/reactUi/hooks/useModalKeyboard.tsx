import { useEffect, useRef } from "react";
import {
    Keyboard_KbManager,
    type Keyboard_KbTypes,
} from "../../internal.ts";

export function useModalKeyboard(
    isActive: boolean,
    handler: (data: Keyboard_KbTypes.EventData) => void,
    priority = 100,
): void {
    const handlerRef = useRef(handler);
    handlerRef.current = handler;

    useEffect(() => {
        if (!isActive) {
            return;
        }
        const listener = (data: Keyboard_KbTypes.EventData): void => {
            if (data.isHandled) {
                return;
            }
            data.isHandled = true;
            handlerRef.current(data);
        };
        const owner = {};
        Keyboard_KbManager.addListener(listener, owner, priority);
        return () => {
            Keyboard_KbManager.deleteListener(listener, owner);
        };
    }, [isActive, priority]);
}
