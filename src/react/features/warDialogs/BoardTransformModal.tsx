import { useEffect, useState } from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import {
    Geometries_Constants,
    Lang_TextType,
    Notifications_Dispatcher,
    UiBridges_AppUiBridge,
    UiBridges_BoardCameraBridge,
    type Notifications_Mapping,
} from "../../../internal.ts";
import type { BwTalentDrawOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface BoardTransformModalProps {
    readonly openData: { readonly war: BwTalentDrawOpenData["war"] };
    readonly onClose: () => void;
}

export function BoardTransformModal({ openData, onClose }: BoardTransformModalProps) {
    const { t } = useLang();
    const war = openData.war;
    const [transformId, setTransformId] = useState<number>(
        () => UiBridges_BoardCameraBridge.getCameraSnapshot().transformId,
    );

    useEffect(() => {
        const unsubCamera = UiBridges_BoardCameraBridge.subscribeCameraChanged(snapshot => {
            setTransformId(snapshot.transformId);
        });
        const unsubNotify = Notifications_Dispatcher.addEventListener(
            "BwBoardViewTransformChanged",
            (data: Notifications_Mapping.Mapping["BwBoardViewTransformChanged"]) => {
                if (data.war === war) {
                    setTransformId(UiBridges_BoardCameraBridge.getCameraSnapshot().transformId);
                }
            },
        );
        return () => {
            unsubCamera();
            unsubNotify();
        };
    }, [war]);

    const guardAndRun = (action: () => void): void => {
        if (war.getIsExecutingAction() || war.getActionPlanner()?.checkIsStateRequesting()) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        action();
        setTransformId(UiBridges_BoardCameraBridge.getCameraSnapshot().transformId);
    };

    const transformLabel = _formatTransformLabel(transformId);

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwBoardTransformPanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="sm"
            title={t(Lang_TextType.TextType.B1482)}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        data-transform-reset="true"
                        onClick={() => guardAndRun(() => UiBridges_BoardCameraBridge.resetBoardViewTransform())}
                    >
                        {t(Lang_TextType.TextType.B0567)}
                    </Button>
                    <Button type="button" variant="primary" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </div>
            )}
        >
            <div className="flex flex-col gap-3">
                <div
                    data-transform-state={transformId}
                    className="tw-tabular flex items-center justify-between rounded-control border border-border-default bg-surface-2 px-3 py-2 font-mono text-xs"
                >
                    <span className="text-text-secondary">{t(Lang_TextType.TextType.B1482)}</span>
                    <span className="font-semibold text-accent-gold">
                        {transformLabel}
                    </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        data-transform-cw="true"
                        leftIcon={<RotateCw className="size-4 shrink-0" aria-hidden="true" />}
                        onClick={() => guardAndRun(() => UiBridges_BoardCameraBridge.rotateClockwise90())}
                    >
                        {`${t(Lang_TextType.TextType.B1485)} 90°`}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        data-transform-ccw="true"
                        leftIcon={<RotateCcw className="size-4 shrink-0" aria-hidden="true" />}
                        onClick={() => guardAndRun(() => UiBridges_BoardCameraBridge.rotateCounterClockwise90())}
                    >
                        {`${t(Lang_TextType.TextType.B1485)} -90°`}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        data-transform-flip-h="true"
                        onClick={() => guardAndRun(() => UiBridges_BoardCameraBridge.flipHorizontal())}
                    >
                        {t(Lang_TextType.TextType.B1483)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        data-transform-flip-v="true"
                        onClick={() => guardAndRun(() => UiBridges_BoardCameraBridge.flipVertical())}
                    >
                        {t(Lang_TextType.TextType.B1484)}
                    </Button>
                </div>
            </div>
        </WarDialogOverlay>
    );
}

function _formatTransformLabel(transformId: number): string {
    switch (transformId) {
        case Geometries_Constants.BoardViewTransformId.Identity:
            return "0°";
        case Geometries_Constants.BoardViewTransformId.Rotate90:
            return "90°";
        case Geometries_Constants.BoardViewTransformId.Rotate180:
            return "180°";
        case Geometries_Constants.BoardViewTransformId.Rotate270:
            return "270°";
        case Geometries_Constants.BoardViewTransformId.FlipH:
            return "FLIP H";
        case Geometries_Constants.BoardViewTransformId.FlipV:
            return "FLIP V";
        case Geometries_Constants.BoardViewTransformId.Transpose:
            return "90° · FLIP H";
        case Geometries_Constants.BoardViewTransformId.AntiTranspose:
            return "270° · FLIP H";
        default:
            return `#${transformId}`;
    }
}
