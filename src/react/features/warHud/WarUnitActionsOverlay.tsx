import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    AppSessions_NavigationStore,
    Keyboard_KbManager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type UiBridges_PanelOpenDataMap,
    Units_Constants,
    Units_Unit,
    Units_Utils_Serialization,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { cn } from "../../utils/cn.ts";
import { UnitSprite } from "../profile/GameSprites.tsx";
import {
    useBoardAnchoredPosition,
    type SafeAreaViewportInsets,
} from "./boardAnchorPositioning.ts";
import { getHudSurfaceEventHandlers } from "./warHudActions.ts";
import { LiveUnitSprite } from "./WarLiveSprites.tsx";

const UNIT_ACTIONS_KEYBOARD_PRIORITY = 10;
const ESTIMATED_PANEL_WIDTH = 176;
const ESTIMATED_ROW_HEIGHT = 44;
const ESTIMATED_HINT_HEIGHT = 24;

export interface WarUnitActionsOverlayProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitActionsPanel">;
    readonly revision: number;
    readonly safeArea: SafeAreaViewportInsets;
    readonly spriteSyncRevision: number;
}

interface ActionItemViewModel {
    readonly key: string;
    readonly actionType: Units_Constants.ActionTypeId;
    readonly label: string;
    readonly costText: string | null;
    readonly previewUnit: Units_Unit.Unit | null;
    readonly fallbackUnitTypeId: number | null;
    readonly callback: () => void;
}

function _isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    if (target.isContentEditable) {
        return true;
    }
    const tag = target.tagName;
    if ((tag === "INPUT") || (tag === "TEXTAREA") || (tag === "SELECT")) {
        return true;
    }
    return target.closest("[contenteditable='true'], [role='textbox'], [role='combobox'], [role='listbox']") != null;
}

function _hasBlockingOverlay(): boolean {
    return AppSessions_NavigationStore.getOverlayStack().some(entry => entry.blocking);
}

export function WarUnitActionsOverlay({
    openData,
    revision,
    safeArea,
    spriteSyncRevision,
}: WarUnitActionsOverlayProps) {
    const { t, languageType } = useLang();
    const containerRef = useRef<HTMLDivElement | null>(null);
    const listRef = useRef<HTMLDivElement | null>(null);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const handlers = getHudSurfaceEventHandlers();
    void spriteSyncRevision;

    const war = openData.war;

    const items = useMemo<readonly ActionItemViewModel[]>(() => {
        void languageType;
        const gameConfig = war.getGcData();
        const playerIndex = war.getPlayerIndexInTurn();
        return openData.actionList.map((data, index) => {
            const label = Lang_Utils.getUnitActionName(data.actionType) || Lang_Constants.UndefinedError;
            const costText = data.actionType === Units_Constants.ActionTypeId.ProduceUnit
                ? `${t(Lang_TextType.TextType.B0079)}: ${data.costForProduceUnit != null ? data.costForProduceUnit : Lang_Constants.UndefinedError}`
                : null;

            let previewUnit: Units_Unit.Unit | null = data.unitForDrop ?? data.unitForLaunch ?? null;
            let fallbackUnitTypeId: number | null = previewUnit?.getUnitTypeId() ?? data.produceUnitType ?? null;

            if ((previewUnit == null) && (data.produceUnitType != null)) {
                fallbackUnitTypeId = data.produceUnitType;
                try {
                    const unitForProduce = new Units_Unit.Unit(false);
                    unitForProduce.init(
                        Units_Utils_Serialization.createDefault({
                            gridIndex: { x: 0, y: 0 },
                            unitId: -1,
                            unitTypeId: data.produceUnitType,
                            playerIndex,
                            gcData: gameConfig,
                        }),
                        gameConfig,
                    );
                    unitForProduce.startRunning(war);
                    previewUnit = unitForProduce;
                } catch {
                    previewUnit = null;
                }
            }

            return {
                key: `${data.actionType}-${index}-${fallbackUnitTypeId ?? "none"}`,
                actionType: data.actionType,
                label,
                costText,
                previewUnit,
                fallbackUnitTypeId,
                callback: data.callback,
            };
        });
    }, [openData.actionList, war, languageType, t]);

    useEffect(() => {
        setSelectedIndex(0);
    }, [revision]);

    const safeSelectedIndex = items.length > 0 ? Math.min(selectedIndex, items.length - 1) : 0;

    const executeItem = useCallback((item: ActionItemViewModel | undefined): void => {
        if ((item == null) || war.getActionPlanner()?.checkIsStateRequesting()) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorConfirm01);
        item.callback();
    }, [war]);

    const itemsRef = useRef(items);
    itemsRef.current = items;
    const selectedIndexRef = useRef(safeSelectedIndex);
    selectedIndexRef.current = safeSelectedIndex;

    useEffect(() => {
        const onKb = (eventData: Keyboard_KbTypes.EventData): void => {
            if (eventData.isHandled || _hasBlockingOverlay()) {
                return;
            }
            eventData.isHandled = true;
            const newKeys = eventData.newKeys;
            const currentItems = itemsRef.current;
            const len = currentItems.length;

            if (newKeys.has(Keyboard_KbTypes.KeyCode.K) || newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
                war.getActionPlanner()?.cancelCurrentState();
                return;
            }

            if (newKeys.has(Keyboard_KbTypes.KeyCode.J) || newKeys.has(Keyboard_KbTypes.KeyCode.Enter)) {
                executeItem(currentItems[selectedIndexRef.current]);
                return;
            }

            const offset = (newKeys.has(Keyboard_KbTypes.KeyCode.W) ? -1 : 0)
                + (newKeys.has(Keyboard_KbTypes.KeyCode.S) ? 1 : 0);
            if ((offset !== 0) && (len > 0)) {
                const nextIndex = (selectedIndexRef.current + len + offset) % len;
                setSelectedIndex(nextIndex);
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorMove01);
            }
        };

        return Keyboard_KbManager.addListener(onKb, null, UNIT_ACTIONS_KEYBOARD_PRIORITY);
    }, [war, executeItem]);

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (
                event.defaultPrevented
                || event.isComposing
                || event.ctrlKey
                || event.altKey
                || event.metaKey
                || Keyboard_KbManager.isBlocked()
                || _hasBlockingOverlay()
                || _isEditableTarget(event.target)
            ) {
                return;
            }
            if (event.key === "Escape") {
                event.preventDefault();
                war.getActionPlanner()?.cancelCurrentState();
                return;
            }
            if ((event.key !== "ArrowUp") && (event.key !== "ArrowDown")) {
                return;
            }
            const len = itemsRef.current.length;
            if (len <= 0) {
                return;
            }
            event.preventDefault();
            const offset = event.key === "ArrowUp" ? -1 : 1;
            const nextIndex = (selectedIndexRef.current + len + offset) % len;
            setSelectedIndex(nextIndex);
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorMove01);
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
        };
    }, [war]);

    useEffect(() => {
        const activeBtn = listRef.current?.querySelector<HTMLElement>(`[data-unit-action-index="${safeSelectedIndex}"]`);
        activeBtn?.scrollIntoView?.({ block: "nearest" });
    }, [safeSelectedIndex]);

    const fallbackHeight = Math.min(360, Math.max(1, items.length) * ESTIMATED_ROW_HEIGHT + ESTIMATED_HINT_HEIGHT + 8);
    const anchor = useBoardAnchoredPosition({
        gridIndex: openData.destination,
        elementRef: containerRef,
        safeArea,
        preferredSides: ["right", "left", "bottom", "top"],
        fallbackWidth: ESTIMATED_PANEL_WIDTH,
        fallbackHeight,
    });

    if (items.length === 0) {
        return null;
    }

    return (
        <div
            ref={containerRef}
            data-war-unit-actions="true"
            data-panel-id="BwUnitActionsPanel"
            data-anchor-placement={anchor.placement}
            role="menu"
            aria-label={t(Lang_TextType.TextType.B0090)}
            {...handlers}
            style={{
                left: `${anchor.x}px`,
                top: `${anchor.y}px`,
                maxWidth: `${Math.max(120, anchor.maxWidth)}px`,
                maxHeight: `${Math.max(48, anchor.maxHeight)}px`,
            }}
            className="tw-hud-surface pointer-events-auto fixed z-20 flex min-w-[9.5rem] flex-col overflow-hidden rounded-panel shadow-xl transition-none"
        >
            <div
                ref={listRef}
                className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1"
            >
                {items.map((item, index) => {
                    const isSelected = index === safeSelectedIndex;
                    return (
                        <button
                            key={item.key}
                            type="button"
                            role="menuitem"
                            data-unit-action-index={index}
                            data-unit-action-type={item.actionType}
                            data-selected={isSelected ? "true" : "false"}
                            onMouseEnter={() => {
                                if (index !== selectedIndex) {
                                    setSelectedIndex(index);
                                }
                            }}
                            onClick={() => {
                                setSelectedIndex(index);
                                executeItem(item);
                            }}
                            className={cn(
                                "flex w-full shrink-0 cursor-pointer items-center gap-2 rounded-control border px-2 py-1.5 text-left transition-none",
                                "min-h-10 sm:min-h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                isSelected
                                    ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                    : "border-transparent bg-surface-2/85 text-text-primary hover:border-border-default hover:bg-surface-3",
                            )}
                        >
                            {(item.previewUnit != null) ? (
                                <LiveUnitSprite unit={item.previewUnit} war={war} size={24} />
                            ) : (item.fallbackUnitTypeId != null) ? (
                                <UnitSprite
                                    unitTypeId={item.fallbackUnitTypeId}
                                    playerIndex={war.getPlayerIndexInTurn()}
                                    size={24}
                                />
                            ) : null}
                            <span className="flex min-w-0 flex-1 flex-col leading-tight">
                                <span className="whitespace-nowrap text-[13px] font-medium text-text-primary">
                                    {item.label}
                                </span>
                                {item.costText != null && (
                                    <span className="tw-tabular whitespace-nowrap font-mono text-xs text-accent-gold">
                                        {item.costText}
                                    </span>
                                )}
                            </span>
                            {isSelected && (
                                <kbd className="tw-desktop-shortcut tw-tabular shrink-0 items-center rounded border border-border-default bg-surface-0/80 px-1 py-0.5 font-mono text-[11px] leading-none text-text-muted">
                                    J
                                </kbd>
                            )}
                        </button>
                    );
                })}
            </div>
            <div className="tw-desktop-shortcut shrink-0 items-center justify-between gap-2 border-t border-border-subtle bg-surface-1/90 px-2 py-1 font-mono text-[11px] leading-none text-text-muted">
                <span>W/S</span>
                <span>J / Enter</span>
                <span>K / Esc</span>
            </div>
        </div>
    );
}
