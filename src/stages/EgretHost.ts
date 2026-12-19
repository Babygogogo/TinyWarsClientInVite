import {
    Egret_Egret,
    type Egret_Web,
} from "../internal.ts";

export type WebPlayer = {
    canvas          : HTMLCanvasElement;
    webTouchHandler : Egret_Web.WebTouchHandler;
};

type EgretPlayerContainer = Element & {
    ["egret-player"]?: WebPlayer;
};

let _webPlayer: WebPlayer | null = null;

export function initWebPlayer(): void {
    const containerList = document.querySelectorAll(".egret-player");
    const container     = containerList[0] as EgretPlayerContainer | undefined;
    _webPlayer          = container?.["egret-player"] ?? null;
}

export function getWebPlayer(): WebPlayer | null {
    return _webPlayer;
}

export function checkIsWebGl(): boolean {
    return Egret_Egret.Capabilities.renderMode === "webgl";
}
