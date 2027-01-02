import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    AppSessions_NavigationStore,
    Dialogues_Constants,
    Graphics_Constants,
    Helpers_ImageSource,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    UiBridges_AppUiBridge,
    type BaseWar_Model_War,
} from "../../../internal.ts";
import type { WeaBigDialogueSimple } from "../../../proto/schema/CommonProto/WarEvent/WeaBigDialogueSimple.ts";
import type { ActiveBigDialogueEntry } from "../../bridge/ReactWarUiBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useModalBlocker } from "../../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../../hooks/useOverlayRegistration.ts";
import { Button } from "../../primitives/Button.tsx";
import { OverlayPortal, stopCanvasMouseEvent, stopCanvasPointerEvent, stopCanvasWheelEvent } from "../../primitives/OverlayPortal.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";

interface BigDialogueFoldState {
    readonly leftPortraitKey: string | null;
    readonly rightPortraitKey: string | null;
    readonly activeSide: Dialogues_Constants.BigDialogueSideId | null;
    readonly speakerName: string | null;
    readonly contentText: string;
}

function _foldBigDialogueState(
    war: BaseWar_Model_War.War,
    actionData: WeaBigDialogueSimple,
    upToIndex: number,
    languageType: number,
): BigDialogueFoldState {
    const dataArray = actionData.getDataArray();
    const gameConfig = war.getGcData();
    const clampedEnd = Math.min(upToIndex, dataArray.length - 1);

    let leftPortraitKey: string | null = null;
    let rightPortraitKey: string | null = null;
    let activeSide: Dialogues_Constants.BigDialogueSideId | null = null;
    let speakerName: string | null = null;
    let contentText = "";

    for (let i = 0; i <= clampedEnd; ++i) {
        const line = dataArray[i];
        if (line == null) {
            continue;
        }
        const coData = line.getDataForCoDialogue();
        const asideData = line.getDataForAside();
        const miscData = line.getDataForMisc();

        if (coData != null) {
            const side = coData.getSide();
            const playerIndex = coData.getPlayerIndex();
            const coId = playerIndex == null ? (coData.getCoId() ?? 0) : war.getPlayer(playerIndex).getCoId();
            const bustKey = Helpers_ImageSource.getCoBust(gameConfig, coId) ?? Lang_Constants.UndefinedError;
            const customName = Lang_Utils.getLanguageText({
                textArray: coData.getNameArray(),
                languageType,
            });
            const resolvedName = customName ?? gameConfig.getCoNameAndTierText(coId) ?? Lang_Constants.UndefinedError;

            if (side === Dialogues_Constants.BigDialogueSideId.Left) {
                leftPortraitKey = bustKey;
                activeSide = Dialogues_Constants.BigDialogueSideId.Left;
            } else if (side === Dialogues_Constants.BigDialogueSideId.Right) {
                rightPortraitKey = bustKey;
                activeSide = Dialogues_Constants.BigDialogueSideId.Right;
            }
            speakerName = resolvedName;

            const rawText = Lang_Utils.getLanguageText({
                textArray: coData.getTextArray(),
                languageType,
            }) ?? "";
            contentText = war.getWarEventManager().handleEscapeText(rawText.replace(/\\n/g, "\n"));
        } else if (asideData != null) {
            leftPortraitKey = null;
            rightPortraitKey = null;
            activeSide = null;
            speakerName = null;
            const rawText = Lang_Utils.getLanguageText({
                textArray: asideData.getTextArray(),
                languageType,
            }) ?? "";
            contentText = war.getWarEventManager().handleEscapeText(rawText.replace(/\\n/g, "\n"));
        } else if (miscData != null) {
            if (miscData.getHideLeftPortrait()) {
                leftPortraitKey = null;
            }
            if (miscData.getHideRightPortrait()) {
                rightPortraitKey = null;
            }
        }
    }

    return {
        leftPortraitKey,
        rightPortraitKey,
        activeSide,
        speakerName,
        contentText,
    };
}

export interface WarBigDialogueOverlayProps {
    readonly entry: ActiveBigDialogueEntry;
    readonly onFinish: (id: number) => void;
}

export function WarBigDialogueOverlay({ entry, onFinish }: WarBigDialogueOverlayProps) {
    const { t, languageType } = useLang();
    const { id, options } = entry;
    const { war, actionData } = options;
    const dataArray = actionData.getDataArray();
    const totalCount = dataArray.length;

    const [dialogueIndex, setDialogueIndex] = useState(0);
    const finishedRef = useRef(false);
    const lastAudioIndexRef = useRef(-1);

    const finishOnce = useCallback((): void => {
        if (finishedRef.current) {
            return;
        }
        finishedRef.current = true;
        onFinish(id);
    }, [id, onFinish]);

    const handleRequestSkip = useCallback((): void => {
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0226),
            callback: () => {
                finishOnce();
            },
        });
    }, [finishOnce]);

    useModalBlocker(true);
    useOverlayRegistration({
        open: true,
        overlayId: `war-big-dialogue-${id}`,
        panelId: "BwBigDialoguePanel",
        blocking: true,
        dismissibleByEscape: true,
        scope: "route",
        layer: Graphics_Constants.DisplayLayerId.Hud1,
        onClose: handleRequestSkip,
    });

    // Empty dialogue guard.
    useEffect(() => {
        if (totalCount === 0) {
            finishOnce();
        }
    }, [totalCount, finishOnce]);

    // Audio side effects for misc steps trigger strictly once per step (never on language switch).
    useEffect(() => {
        if (lastAudioIndexRef.current === dialogueIndex) {
            return;
        }
        lastAudioIndexRef.current = dialogueIndex;
        const miscData = dataArray[dialogueIndex]?.getDataForMisc();
        if (miscData == null) {
            return;
        }
        const bgmData = miscData.getDataForPlayBgm();
        if (bgmData != null) {
            Sounds_SoundPlayer.playBgm(bgmData.getBgmCode() ?? 0);
        }
        const sfxData = miscData.getDataForPlaySfx();
        if (sfxData != null) {
            Sounds_SoundPlayer.playShortSfx(sfxData.getSfxCode() ?? 0);
        }
    }, [dataArray, dialogueIndex]);

    const handleAdvance = useCallback((): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (dialogueIndex + 1 < totalCount) {
            setDialogueIndex(prev => prev + 1);
        } else {
            finishOnce();
        }
    }, [dialogueIndex, totalCount, finishOnce]);

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) {
                return;
            }
            const stack = AppSessions_NavigationStore.getOverlayStack();
            const top = stack.length > 0 ? stack[stack.length - 1] : null;
            if (top?.panelId !== "BwBigDialoguePanel") {
                return;
            }
            if ((event.key === "Enter") || (event.key === " ") || (event.key.toUpperCase() === "J")) {
                event.preventDefault();
                event.stopPropagation();
                handleAdvance();
            }
        };
        window.addEventListener("keydown", onKeyDown, false);
        return () => {
            window.removeEventListener("keydown", onKeyDown, false);
        };
    }, [handleAdvance]);

    const view = useMemo(
        () => _foldBigDialogueState(war, actionData, dialogueIndex, languageType),
        [war, actionData, dialogueIndex, languageType],
    );

    const bgKey = Helpers_ImageSource.getBigDialogueBackgroundImage(actionData.getBackgroundId() ?? 0);

    if (totalCount === 0) {
        return null;
    }

    return (
        <OverlayPortal>
            <div
                role="dialog"
                aria-modal="true"
                data-war-big-dialogue="true"
                data-panel-id="BwBigDialoguePanel"
                data-dialogue-index={dialogueIndex}
                data-active-side={view.activeSide ?? "aside"}
                onPointerDown={stopCanvasPointerEvent}
                onPointerUp={stopCanvasPointerEvent}
                onMouseDown={stopCanvasMouseEvent}
                onMouseUp={stopCanvasMouseEvent}
                onWheel={stopCanvasWheelEvent}
                onClick={event => {
                    stopCanvasMouseEvent(event);
                    handleAdvance();
                }}
                className="tw-react-root pointer-events-auto fixed inset-0 z-[33] flex cursor-pointer items-center justify-center bg-surface-scrim/80 pl-[calc(var(--tw-safe-left)+0.5rem)] pr-[calc(var(--tw-safe-right)+0.5rem)] pt-[calc(var(--tw-safe-top)+0.5rem)] pb-[calc(var(--tw-safe-bottom)+0.5rem)] select-none"
            >
                <div className="relative flex h-[min(32rem,92dvh)] w-full max-w-3xl flex-col overflow-hidden rounded-panel border border-border-strong bg-surface-1 shadow-2xl">
                    {/* Background illustration (smooth scaling per D1.5) */}
                    <SpriteIcon
                        spriteKey={bgKey}
                        fit="cover"
                        pixelated={false}
                        className="pointer-events-none absolute inset-0 h-full w-full border-0 bg-surface-0"
                    />
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface-0/90 via-surface-0/25 to-surface-0/35"
                    />

                    {/* Top controls: step counter + Skip */}
                    <div className="relative z-20 flex shrink-0 items-center justify-between gap-2 px-3 py-2">
                        <span className="tw-tabular rounded-control border border-border-default bg-surface-1/90 px-2 py-0.5 font-mono text-xs text-text-secondary">
                            {`${dialogueIndex + 1} / ${totalCount}`}
                        </span>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-dialogue-skip-btn="true"
                            onClick={event => {
                                event.stopPropagation();
                                handleRequestSkip();
                            }}
                        >
                            {t(Lang_TextType.TextType.B0665)}
                        </Button>
                    </div>

                    {/* Portrait stage */}
                    <div className="relative z-10 flex min-h-0 flex-1 items-end justify-between overflow-hidden px-3 sm:px-8">
                        <div
                            data-dialogue-portrait="left"
                            data-speaking={view.activeSide === Dialogues_Constants.BigDialogueSideId.Left ? "true" : "false"}
                            className={cn(
                                "flex h-full max-h-[20rem] w-[46%] items-end justify-start transition-opacity duration-[var(--tw-duration-fast)]",
                                view.activeSide === Dialogues_Constants.BigDialogueSideId.Left
                                    ? "opacity-100 brightness-100"
                                    : "opacity-70 brightness-50",
                            )}
                        >
                            {view.leftPortraitKey != null && (
                                <SpriteIcon
                                    spriteKey={view.leftPortraitKey}
                                    fit="contain"
                                    pixelated={false}
                                    style={{ transform: "scaleX(-1)" }}
                                    className="max-h-full max-w-full border-0 bg-transparent"
                                />
                            )}
                        </div>
                        <div
                            data-dialogue-portrait="right"
                            data-speaking={view.activeSide === Dialogues_Constants.BigDialogueSideId.Right ? "true" : "false"}
                            className={cn(
                                "flex h-full max-h-[20rem] w-[46%] items-end justify-end transition-opacity duration-[var(--tw-duration-fast)]",
                                view.activeSide === Dialogues_Constants.BigDialogueSideId.Right
                                    ? "opacity-100 brightness-100"
                                    : "opacity-70 brightness-50",
                            )}
                        >
                            {view.rightPortraitKey != null && (
                                <SpriteIcon
                                    spriteKey={view.rightPortraitKey}
                                    fit="contain"
                                    pixelated={false}
                                    className="max-h-full max-w-full border-0 bg-transparent"
                                />
                            )}
                        </div>
                    </div>

                    {/* Speaker nameplate + text box */}
                    <div className="relative z-20 flex shrink-0 flex-col">
                        {view.speakerName != null && (
                            <div
                                className={cn(
                                    "flex px-3",
                                    view.activeSide === Dialogues_Constants.BigDialogueSideId.Right
                                        ? "justify-end"
                                        : "justify-start",
                                )}
                            >
                                <span
                                    data-dialogue-speaker-name="true"
                                    className="rounded-t-control border border-b-0 border-border-strong bg-surface-3 px-3 py-1 text-sm font-semibold text-accent-gold"
                                >
                                    {view.speakerName}
                                </span>
                            </div>
                        )}
                        <div className="tw-hud-surface min-h-[5.5rem] max-h-[9rem] overflow-y-auto border-x-0 border-b-0 px-4 py-2.5">
                            <p
                                data-dialogue-content="true"
                                className="whitespace-pre-line break-words text-sm leading-relaxed text-text-primary sm:text-[15px]"
                            >
                                {view.contentText}
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </OverlayPortal>
    );
}
