import {
    Egret_Egret,
    type Egret_Web,
    ResManager,
    Stages_StageManager,
} from "../internal.ts";

export type WebPlayer = {
    canvas          : HTMLCanvasElement;
    webTouchHandler : Egret_Web.WebTouchHandler;
};

type EgretPlayerContainer = Element & {
    ["egret-player"]?: WebPlayer;
};

let _webPlayer: WebPlayer | null = null;

export function installFrameDriver(): void {
    // No-op during M1: Helpers_FrameScheduler now owns the native rAF pump.
    // This hook will be removed in M3/M5 when EgretHost attaches to the "render" phase via externalTicker: true and render leases.
}

export async function initStage(stage: Egret_Egret.Stage): Promise<void> {
    initWebPlayer();
    Stages_StageManager.init(stage);
    await ResManager.init();
}

export function applyStageScale(scale: number): void {
    Stages_StageManager.setStageScale(scale);
}

export function loadMainResources(): Promise<void> {
    return ResManager.loadMainRes();
}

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
