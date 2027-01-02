import { useEffect } from "react";
import {
    reactWarUiBridge,
    type ReactWarUiBridgeController,
} from "../../bridge/ReactWarUiBridge.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { WarBeginTurnBanner } from "./WarBeginTurnBanner.tsx";
import { WarBigDialogueOverlay } from "./WarBigDialogueOverlay.tsx";
import { WarCaptureProgressOverlay } from "./WarCaptureProgressOverlay.tsx";
import { WarSmallDialogueOverlay } from "./WarSmallDialogueOverlay.tsx";

export interface WarPresentationOverlayHostProps {
    readonly controller?: ReactWarUiBridgeController;
}

export function WarPresentationOverlayHost({
    controller = reactWarUiBridge,
}: WarPresentationOverlayHostProps) {
    const snapshot = useExternalStoreSelector(controller, s => s);

    useEffect(() => {
        return controller.registerHostMounted();
    }, [controller]);

    return (
        <>
            {snapshot.activeBeginTurn != null && (
                <WarBeginTurnBanner
                    key={`begin-turn-${snapshot.activeBeginTurn.id}`}
                    entry={snapshot.activeBeginTurn}
                    onFinish={controller.finishBeginTurn}
                />
            )}
            {snapshot.activeCaptureProgress != null && (
                <WarCaptureProgressOverlay
                    key={`capture-progress-${snapshot.activeCaptureProgress.id}`}
                    entry={snapshot.activeCaptureProgress}
                    onFinish={controller.finishCaptureProgress}
                />
            )}
            {snapshot.activeBigDialogue != null && (
                <WarBigDialogueOverlay
                    key={`big-dialogue-${snapshot.activeBigDialogue.id}`}
                    entry={snapshot.activeBigDialogue}
                    onFinish={controller.finishBigDialogue}
                />
            )}
            {snapshot.activeSmallDialogue != null && (
                <WarSmallDialogueOverlay
                    key={`small-dialogue-${snapshot.activeSmallDialogue.id}`}
                    entry={snapshot.activeSmallDialogue}
                    onFinish={controller.finishSmallDialogue}
                />
            )}
        </>
    );
}
