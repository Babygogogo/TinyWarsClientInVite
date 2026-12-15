import { useEffect, useRef } from "react";
import {
    Notifications_Dispatcher,
    type Egret_Egret,
    type Notifications_Mapping,
} from "../../internal.ts";

export function useNotify<T extends keyof Notifications_Mapping.Mapping>(
    type: T,
    handler: (e: Egret_Egret.Event<Notifications_Mapping.Mapping[T]>) => void,
): void {
    const handlerRef = useRef(handler);
    handlerRef.current = handler;

    useEffect(() => {
        const listener = (e: Egret_Egret.Event<Notifications_Mapping.Mapping[T]>): void => {
            handlerRef.current(e);
        };
        Notifications_Dispatcher.addEventListener(type, listener);
        return () => {
            Notifications_Dispatcher.removeEventListener(type, listener);
        };
    }, [type]);
}
