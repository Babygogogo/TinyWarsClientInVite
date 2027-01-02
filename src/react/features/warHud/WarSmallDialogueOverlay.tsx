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
import type {
    ActiveSmallDialogueEntry,
    SmallDialogueLineLike,
} from "../../bridge/ReactWarUiBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useModalBlocker } from "../../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../../hooks/useOverlayRegistration.ts";
import { Button } from "../../primitives/Button.tsx";
import { OverlayPortal, stopCanvasMouseEvent, stopCanvasPointerEvent, stopCanvasWheelEvent } from "../../primitives/OverlayPortal.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";

interface SmallDialogueSlotState {
    readonly visible: boolean;
    readonly name: string;
    readonly portraitKey: string | null;
    readonly content: string;
}

interface SmallDialogueFoldState {
    readonly bottom: SmallDialogueSlotState;
    readonly top: SmallDialogueSlotState;
    readonly activeSide: Dialogues_Constants.SmallDialogueSideId | null;
}

const _EMPTY_SLOT: SmallDialogueSlotState = {
    visible: false,
    name: "",
    portraitKey: null,
    content: "",
};

function _foldSmallDialogueState(
    war: BaseWar_Model_War.War,
    dataArray: readonly SmallDialogueLineLike[],
    upToIndex: number,
    languageType: number,
): SmallDialogueFoldState {
    const gameConfig = war.getGcData();
    const clampedEnd = Math.min(upToIndex, dataArray.length - 1);

    let bottom: SmallDialogueSlotState = _EMPTY_SLOT;
    let top: SmallDialogueSlotState = _EMPTY_SLOT;
    let activeSide: Dialogues_Constants.SmallDialogueSideId | null = null;

    for (let i = 0; i <= clampedEnd; ++i) {
        const line = dataArray[i];
        if (line == null) {
            continue;
        }
        const coData = line.getDataForCoDialogue();
        const asideData = line.getDataForAside();

        if (coData != null) {
            const side = coData.getSide();
            const playerIndex = coData.getPlayerIndex();
            const coId = playerIndex == null ? (coData.getCoId() ?? 0) : war.getPlayer(playerIndex).getCoId();
            const portraitKey = Helpers_ImageSource.getCoHead(gameConfig, coId) ?? Lang_Constants.UndefinedError;
            const customName = Lang_Utils.getLanguageText({
                textArray: coData.getNameArray(),
                languageType,
            });
            const resolvedName = customName ?? gameConfig.getCoNameAndTierText(coId) ?? Lang_Constants.UndefinedError;
            const rawText = Lang_Utils.getLanguageText({
                textArray: coData.getTextArray(),
                languageType,
            }) ?? "";
            const content = war.getWarEventManager().handleEscapeText(rawText.replace(/\\n/g, "\n"));

            if (side === Dialogues_Constants.SmallDialogueSideId.Bottom) {
                bottom = { visible: true, name: resolvedName, portraitKey, content };
                activeSide = Dialogues_Constants.SmallDialogueSideId.Bottom;
            } else if (side === Dialogues_Constants.SmallDialogueSideId.Top) {
                top = { visible: true, name: resolvedName, portraitKey, content };
                activeSide = Dialogues_Constants.SmallDialogueSideId.Top;
            }
        } else if (asideData != null) {
            const side = asideData.getSide();
            const rawText = Lang_Utils.getLanguageText({
                textArray: asideData.getTextArray(),
                languageType,
            }) ?? "";
            const content = war.getWarEventManager().handleEscapeText(rawText.replace(/\\n/g, "\n"));

            if (side === Dialogues_Constants.SmallDialogueSideId.Bottom) {
                bottom = { visible: true, name: "", portraitKey: null, content };
                activeSide = Dialogues_Constants.SmallDialogueSideId.Bottom;
            } else if (side === Dialogues_Constants.SmallDialogueSideId.Top) {
                top = { visible: true, name: "", portraitKey: null, content };
                activeSide = Dialogues_Constants.SmallDialogueSideId.Top;
            }
        }
    }

    return { bottom, top, activeSide };
}

export interface WarSmallDialogueOverlayProps {
    readonly entry: ActiveSmallDialogueEntry;
    readonly onFinish: (id: number) => void;
}

export function WarSmallDialogueOverlay({ entry, onFinish }: WarSmallDialogueOverlayProps) {
    const { t, languageType } = useLang();
    const { id, kind, war, dataArray } = entry;
    const totalCount = dataArray.length;
    const panelId = kind === "mapSimple" ? "BwMapSimpleDialoguePanel" : "BwSmallDialoguePanel";

    const [dialogueIndex, setDialogueIndex] = useState(0);
    const finishedRef = useRef(false);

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
        overlayId: `war-small-dialogue-${id}`,
        panelId,
        blocking: true,
        dismissibleByEscape: true,
        scope: "route",
        layer: Graphics_Constants.DisplayLayerId.Hud1,
        onClose: handleRequestSkip,
    });

    useEffect(() => {
        if (totalCount === 0) {
            finishOnce();
        }
    }, [totalCount, finishOnce]);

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
            if (top?.panelId !== panelId) {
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
    }, [panelId, handleAdvance]);

    const view = useMemo(
        () => _foldSmallDialogueState(war, dataArray, dialogueIndex, languageType),
        [war, dataArray, dialogueIndex, languageType],
    );

    if (totalCount === 0) {
        return null;
    }

    const isTopActive = view.activeSide === Dialogues_Constants.SmallDialogueSideId.Top;
    const isBottomActive = view.activeSide === Dialogues_Constants.SmallDialogueSideId.Bottom;

    return (
        <OverlayPortal>
            <div
                role="dialog"
                aria-modal="true"
                data-war-small-dialogue="true"
                data-dialogue-kind={kind}
                data-panel-id={panelId}
                data-dialogue-index={dialogueIndex}
                onPointerDown={stopCanvasPointerEvent}
                onPointerUp={stopCanvasPointerEvent}
                onMouseDown={stopCanvasMouseEvent}
                onMouseUp={stopCanvasMouseEvent}
                onWheel={stopCanvasWheelEvent}
                onClick={event => {
                    stopCanvasMouseEvent(event);
                    handleAdvance();
                }}
                className="tw-react-root pointer-events-auto fixed inset-0 z-[33] flex cursor-pointer flex-col justify-between bg-surface-scrim/55 pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)] pt-[calc(var(--tw-safe-top)+0.75rem)] pb-[calc(var(--tw-safe-bottom)+0.75rem)] select-none"
            >
                {/* Top row: Skip control + Top speaker bubble */}
                <div className="flex w-full items-start justify-between gap-2">
                    <div className="flex shrink-0 flex-col items-start gap-1.5">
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
                        <span className="tw-tabular rounded-control border border-border-default bg-surface-1/90 px-2 py-0.5 font-mono text-xs text-text-secondary">
                            {`${dialogueIndex + 1} / ${totalCount}`}
                        </span>
                    </div>

                    {view.top.visible && (
                        <div
                            data-dialogue-bubble="top"
                            data-speaking={isTopActive ? "true" : "false"}
                            className={cn(
                                "tw-hud-surface ml-auto flex max-w-[min(80vw,36rem)] items-center gap-3 rounded-panel px-3 py-2 shadow-xl",
                                "transition-opacity duration-[var(--tw-duration-fast)]",
                                isTopActive ? "opacity-100 brightness-100 border-accent-gold-border" : "opacity-60 brightness-75",
                            )}
                        >
                            <div className="min-w-0 flex-1 text-right">
                                {view.top.name.length > 0 && (
                                    <div
                                        data-dialogue-speaker-top="true"
                                        className="truncate text-xs font-semibold text-accent-gold"
                                    >
                                        {view.top.name}
                                    </div>
                                )}
                                <p
                                    data-dialogue-content-top="true"
                                    className="max-h-24 overflow-y-auto whitespace-pre-line break-words text-sm leading-snug text-text-primary"
                                >
                                    {view.top.content}
                                </p>
                            </div>
                            {view.top.portraitKey != null && (
                                <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border-default bg-surface-2">
                                    <SpriteIcon
                                        spriteKey={view.top.portraitKey}
                                        width={64}
                                        height={64}
                                        pixelated={false}
                                        className="h-full w-full border-0 bg-transparent"
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Bottom row: Bottom speaker bubble */}
                <div className="flex w-full items-end justify-start">
                    {view.bottom.visible && (
                        <div
                            data-dialogue-bubble="bottom"
                            data-speaking={isBottomActive ? "true" : "false"}
                            className={cn(
                                "tw-hud-surface flex max-w-[min(80vw,36rem)] items-center gap-3 rounded-panel px-3 py-2 shadow-xl",
                                "transition-opacity duration-[var(--tw-duration-fast)]",
                                isBottomActive ? "opacity-100 brightness-100 border-accent-gold-border" : "opacity-60 brightness-75",
                            )}
                        >
                            {view.bottom.portraitKey != null && (
                                <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border-default bg-surface-2">
                                    <SpriteIcon
                                        spriteKey={view.bottom.portraitKey}
                                        width={64}
                                        height={64}
                                        pixelated={false}
                                        style={{ transform: "scaleX(-1)" }}
                                        className="h-full w-full border-0 bg-transparent"
                                    />
                                </div>
                            )}
                            <div className="min-w-0 flex-1 text-left">
                                {view.bottom.name.length > 0 && (
                                    <div
                                        data-dialogue-speaker-bottom="true"
                                        className="truncate text-xs font-semibold text-accent-gold"
                                    >
                                        {view.bottom.name}
                                    </div>
                                )}
                                <p
                                    data-dialogue-content-bottom="true"
                                    className="max-h-24 overflow-y-auto whitespace-pre-line break-words text-sm leading-snug text-text-primary"
                                >
                                    {view.bottom.content}
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </OverlayPortal>
    );
}
