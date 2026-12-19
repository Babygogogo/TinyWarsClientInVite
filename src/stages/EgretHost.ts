import {
    Egret_Egret,
    type Egret_Web,
    Helpers_FrameScheduler,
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
    // Drive shared frame loops inside Egret's pre-render tick so layout (UiSizerHelpers) and tweens settle before WebGL draws each frame.
    Helpers_FrameScheduler.setExternalFrameDriver(onFrame => {
        const tick = (timestamp: number): boolean => {
            onFrame(timestamp);
            return false;
        };
        Egret_Egret.startTick(tick, undefined);
        return () => {
            Egret_Egret.stopTick(tick, undefined);
        };
    });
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
