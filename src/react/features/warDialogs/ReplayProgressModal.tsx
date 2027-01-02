import { useMemo, useState } from "react";
import { SkipBack, SkipForward } from "lucide-react";
import {
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import type { RwReplayProgressOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { Slider } from "../../primitives/Slider.tsx";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface ReplayProgressModalProps {
    readonly openData: RwReplayProgressOpenData;
    readonly onClose: () => void;
}

export function ReplayProgressModal({ openData, onClose }: ReplayProgressModalProps) {
    const { t } = useLang();
    const war = openData.war;

    const checkpoints = useMemo(() => war.getAllCheckpointInfoArray(), [war]);
    const maxIndex = Math.max(0, checkpoints.length - 1);

    const [selectedCheckpointId, setSelectedCheckpointId] = useState<number>(() => {
        if (checkpoints.length === 0) {
            return 0;
        }
        const nextActionId = war.getNextOperationId();
        const nextCheckpointId = checkpoints.findIndex(v => v.nextOperationId > nextActionId);
        return nextCheckpointId >= 0 ? Math.max(nextCheckpointId - 1, 0) : checkpoints.length - 1;
    });

    const clampedId = Math.min(maxIndex, Math.max(0, selectedCheckpointId));
    const currentCheckpoint = checkpoints[clampedId] ?? null;

    const handleConfirm = async (): Promise<void> => {
        if (checkpoints.length === 0) {
            onClose();
            return;
        }
        await UiBridges_AppUiBridge.withBlock(
            {
                title: Lang_Utils.getText(Lang_TextType.TextType.B0088),
                content: Lang_Utils.getText(Lang_TextType.TextType.A0040),
            },
            async () => {
                await war.loadCheckpoint(clampedId);
            },
        );
        onClose();
    };

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="RwReplayProgressPanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="md"
            title={t(Lang_TextType.TextType.B0712)}
            footer={(
                <div className="flex w-full items-center justify-end gap-2">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        data-replay-progress-confirm="true"
                        disabled={checkpoints.length === 0}
                        onClick={() => {
                            void handleConfirm();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </div>
            )}
        >
            {currentCheckpoint == null ? (
                <EmptyState title={t(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="flex flex-col gap-3">
                    <div
                        data-replay-progress-target="true"
                        className="tw-tabular rounded-control border border-border-default bg-surface-2 px-3 py-2 text-center font-mono text-sm font-medium text-accent-gold"
                    >
                        {`${t(Lang_TextType.TextType.B0191)}${currentCheckpoint.turnIndex}  P${currentCheckpoint.playerIndex}  ${t(Lang_TextType.TextType.B0616)}${currentCheckpoint.nextOperationId}`}
                    </div>

                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            data-replay-progress-first="true"
                            aria-label="First"
                            disabled={clampedId <= 0}
                            onClick={() => setSelectedCheckpointId(0)}
                        >
                            <SkipBack className="size-4" aria-hidden="true" />
                        </Button>
                        <div className="min-w-0 flex-1">
                            <Slider
                                value={clampedId}
                                min={0}
                                max={maxIndex}
                                step={1}
                                disabled={maxIndex <= 0}
                                onValueChange={setSelectedCheckpointId}
                            />
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            data-replay-progress-last="true"
                            aria-label="Last"
                            disabled={clampedId >= maxIndex}
                            onClick={() => setSelectedCheckpointId(maxIndex)}
                        >
                            <SkipForward className="size-4" aria-hidden="true" />
                        </Button>
                    </div>
                </div>
            )}
        </WarDialogOverlay>
    );
}
