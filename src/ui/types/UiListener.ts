import type {
    Egret_Egret,
} from "../../internal.ts";

export interface UiListener<TData = undefined> {
    ui          : Egret_Egret.DisplayObject;
    callback    : (e: Egret_Egret.Event<TData>) => void;
    eventType?  : string;
    thisObject? : unknown;
}
