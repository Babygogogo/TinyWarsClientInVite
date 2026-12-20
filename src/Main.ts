import loadingIcon from './assets/resource/assets/texture/index/loadingIcon.png';
import {
    AppSessions_AppCore,
    Egret_Egret,
    LocalData_Storage,
    Stages_EgretHost,
    UiBridges_LegacyUiShell,
} from "./internal.ts";

class Main extends Egret_Egret.DisplayObjectContainer {
    public constructor() {
        super();

        this.once(Egret_Egret.Event.ADDED_TO_STAGE, this._onAddedToStage, this);
    }

    private _onAddedToStage(): void {
        // lifecycle.addLifecycleListener((context) => {
        //     // custom lifecycle plugin
        //     context.onUpdate = () => {
        //         // nothing to do
        //     };
        // });
        // lifecycle.onPause = () => {
        //     // egret.ticker.pause();
        // };
        // lifecycle.onResume = () => {
        //     // egret.ticker.resume();
        // };

        void this._startGame(this.stage!);
    }

    private async _startGame(stage: Egret_Egret.Stage): Promise<void> {
        UiBridges_LegacyUiShell.install();

        let didLangTextFail = false;
        const stageInitPromise = Stages_EgretHost.initStage(stage);
        try {
            await AppSessions_AppCore.bootstrap({
                requireUiReadyForLobby : true,
                onLangTextError        : error => {
                    didLangTextFail = true;
                    this._handleLangTextError(error);
                },
                onStorageReady : async () => {
                    await stageInitPromise;
                    Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale());
                },
                onBeforeFirstLoginScene : () => {
                    this._removeLoadingDom();
                },
            });
        } catch (error) {
            stageInitPromise.catch(() => undefined);
            throw error;
        }
        if (didLangTextFail) {
            stageInitPromise.catch(() => undefined);
            return;
        }

        await Stages_EgretHost.loadMainResources();
        AppSessions_AppCore.setUiReady(true);
    }

    private _handleLangTextError(error: unknown): void {
        console.error("Failed to load CommonText.", error);
        const loadingText = document.getElementById("loadingTxt");
        if (!loadingText) {
            throw error;
        }

        const retryButton = document.createElement("button");
        retryButton.textContent = "Retry";
        retryButton.onclick = () => window.location.reload();
        loadingText.replaceChildren("Failed to load language resources. Please retry. ", retryButton);
    }

    private _removeLoadingDom(): void {
        const doc = window.document;
        if (doc) {
            const outLoadingLayer = doc.getElementById("outLoadingLayer");
            if (outLoadingLayer) {
                doc.body.removeChild(outLoadingLayer);
            }
        }
    }
}

document.getElementById("logoCon")!.style.backgroundImage = "url(" + loadingIcon + ")";

Stages_EgretHost.installFrameDriver();

Egret_Egret.runEgret({
    renderMode                 : "webgl",
    audioType                  : 0,
    entryClass                 : Main,
    calculateCanvasScaleFactor : (context: any) => {
        const backingStore =
            context.backingStorePixelRatio ||
            context.webkitBackingStorePixelRatio ||
            context.mozBackingStorePixelRatio ||
            context.msBackingStorePixelRatio ||
            context.oBackingStorePixelRatio ||
            context.backingStorePixelRatio || 1;

        return (window.devicePixelRatio || 1) / backingStore;
    },
});
