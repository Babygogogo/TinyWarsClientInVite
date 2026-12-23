import {
    type Notifications_Mapping,
} from "../internal.ts";

export interface DispatchControl {
    stopImmediatePropagation(): void;
}

export type ListenerCallback<T extends keyof Notifications_Mapping.Mapping> = (
    data: Notifications_Mapping.Mapping[T],
    control: DispatchControl,
) => void;

export type Listener<T extends keyof Notifications_Mapping.Mapping = keyof Notifications_Mapping.Mapping> = {
    [K in T]: {
        type        : K;
        callback    : ListenerCallback<K>;
        thisObject? : unknown;
        priority?   : number;
    };
}[T];
