import { useEffect, useRef, useState } from "react";
import { Calculator, Check, Minus, Plus, SlidersHorizontal } from "lucide-react";
import {
    type AppSessions_WarHudStore,
    BaseWar_Model_BwHudHelpers,
    Common_Model_CommonModel,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    ReplayWar_Model_RwWarBase,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Tiles_Constants_Common,
    UiBridges_AppUiBridge,
    type UiBridges_PanelOpenDataMap,
    Users_Model,
} from "../../../internal.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";
import {
    useBoardAnchoredPosition,
    type SafeAreaViewportInsets,
} from "./boardAnchorPositioning.ts";
import { getHudSurfaceEventHandlers } from "./warHudActions.ts";

const ESTIMATED_PREVIEW_WIDTH = 196;
const ESTIMATED_PREVIEW_HEIGHT_COMPACT = 86;
const ESTIMATED_PREVIEW_HEIGHT_EXPANDED = 128;

export interface WarDamagePreviewOverlayProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwDamagePreviewPanel">;
    readonly actionPlanner: AppSessions_WarHudStore.WarHudActionPlannerSlice | null;
    readonly cursorBrief: AppSessions_WarHudStore.WarHudCursorBriefSlice | null;
    readonly safeArea: SafeAreaViewportInsets;
    readonly spriteSyncRevision: number;
}

function _resolveCommandTowerSpriteKey(
    skinId: number,
    tickCount: number,
): string | null {
    try {
        return Common_Model_CommonModel.getCachedTileObjectImageSource({
            version: Users_Model.getSelfSettingsTextureVersion(),
            themeType: Tiles_Constants_Common.ThemeTypeId.Normal,
            skinId,
            shapeId: 0,
            objectType: Tiles_Constants_Common.ObjectTypeId.CommandTower,
            isDark: false,
            tickCount,
        });
    } catch {
        return null;
    }
}

export function WarDamagePreviewOverlay({
    openData,
    actionPlanner,
    cursorBrief,
    safeArea,
    spriteSyncRevision,
}: WarDamagePreviewOverlayProps) {
    const { t } = useLang();
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [textureVersionTick, setTextureVersionTick] = useState(0);
    const handlers = getHudSurfaceEventHandlers();
    void spriteSyncRevision;
    void cursorBrief;
    void textureVersionTick;

    const war = openData.war;

    useEffect(() => {
        return Notifications_Dispatcher.addEventListener(
            "UnitAndTileTextureVersionChanged",
            () => {
                setTextureVersionTick(prev => prev + 1);
            },
        );
    }, []);

    const isRunning = war.getIsRunning();
    const cursorGridIndex = isRunning ? (war.getCursor()?.getGridIndex() ?? null) : null;
    const preview = actionPlanner?.damagePreview
        ?? ((isRunning && (cursorGridIndex != null))
            ? BaseWar_Model_BwHudHelpers.calculateDamagePreview(war, cursorGridIndex)
            : null);

    const settings = war.getDamagePreviewSettings();
    const isSettingsEnabled = actionPlanner?.damagePreviewSettingsEnabled ?? settings.isEnabled;
    const isReplay = war instanceof ReplayWar_Model_RwWarBase.RwWarBase;

    useEffect(() => {
        if (!isSettingsEnabled) {
            return;
        }
        return Notifications_Dispatcher.addEventListener(
            "TileAnimationTick",
            () => {
                setTextureVersionTick(prev => prev + 1);
            },
        );
    }, [isSettingsEnabled]);

    const anchor = useBoardAnchoredPosition({
        gridIndex: preview != null ? cursorGridIndex : null,
        elementRef: containerRef,
        safeArea,
        preferredSides: ["right", "left", "top", "bottom"],
        fallbackWidth: ESTIMATED_PREVIEW_WIDTH,
        fallbackHeight: isSettingsEnabled ? ESTIMATED_PREVIEW_HEIGHT_EXPANDED : ESTIMATED_PREVIEW_HEIGHT_COMPACT,
    });

    if ((!isRunning) || (cursorGridIndex == null) || (preview == null)) {
        return null;
    }

    const targetUnit = war.getUnitMap().getUnitOnMap(cursorGridIndex);
    const targetPlayerIndex = targetUnit?.getPlayerIndex() ?? null;
    const targetPlayer = targetUnit?.getPlayer() ?? null;
    const targetSetting = targetPlayerIndex != null
        ? settings.settings.find(v => v.playerIndex === targetPlayerIndex)
        : undefined;
    const isForcedInCoZone = actionPlanner?.targetForcedInCoZone ?? !!targetSetting?.isForcedInCoZone;
    const extraCommandTowerCount = actionPlanner?.targetExtraCommandTowerCount ?? (targetSetting?.extraCommandTowerCount ?? 0);
    const commandTowerKey = isSettingsEnabled
        ? _resolveCommandTowerSpriteKey(
            targetPlayer?.getUnitAndTileSkinId() ?? 0,
            Common_Model_CommonModel.getTileAnimationTickCount(),
        )
        : null;

    const handleCalculator = (): void => {
        const data = BaseWar_Model_BwHudHelpers.buildDamageCalculatorData(war, cursorGridIndex);
        if (data == null) {
            if (war.getActionPlanner() != null) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            }
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void openPanelOrLegacy("CommonDamageCalculatorPanel", {
            war,
            needReviseWeaponType: false,
            data,
        });
    };

    const handleToggleSettings = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const nextEnabled = !war.getDamagePreviewSettings().isEnabled;
        if (nextEnabled) {
            UiBridges_AppUiBridge.showHelp({
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0021),
            });
        }
        war.setDamagePreviewEnabled(nextEnabled);
    };

    const handleToggleCoz = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (targetPlayerIndex != null) {
            war.toggleDamagePreviewForcedInCoZone(targetPlayerIndex);
        }
    };

    const handleAdjustTower = (delta: number): void => {
        if (targetPlayerIndex != null) {
            war.adjustDamagePreviewExtraCommandTowerCount(targetPlayerIndex, delta);
        }
    };

    return (
        <div
            ref={containerRef}
            data-war-damage-preview="true"
            data-panel-id="BwDamagePreviewPanel"
            data-anchor-placement={anchor.placement}
            role="status"
            aria-live="polite"
            {...handlers}
            style={{
                left: `${anchor.x}px`,
                top: `${anchor.y}px`,
                maxWidth: `${Math.max(150, anchor.maxWidth)}px`,
                maxHeight: `${Math.max(48, anchor.maxHeight)}px`,
            }}
            className="tw-hud-surface pointer-events-auto fixed z-20 flex min-w-[11.75rem] flex-col overflow-hidden rounded-panel shadow-xl transition-none"
        >
            <div className="flex flex-col gap-1 overflow-y-auto p-2">
                {/* Attack row */}
                <div className="flex items-center justify-between gap-2 text-xs leading-tight">
                    <span className="font-semibold text-status-success">
                        {t(Lang_TextType.TextType.B0077)}
                    </span>
                    <span
                        data-damage-preview-attack="true"
                        className="tw-tabular font-mono text-sm font-semibold text-text-primary"
                    >
                        {`${preview.attackDamage == null ? "---" : preview.attackDamage} / ${preview.targetHp}`}
                    </span>
                </div>

                <div className="h-px bg-border-subtle" />

                {/* Counter row */}
                <div className="flex items-center justify-between gap-2 text-xs leading-tight">
                    <span className="font-semibold text-status-error">
                        {t(Lang_TextType.TextType.B0078)}
                    </span>
                    <span
                        data-damage-preview-counter="true"
                        className="tw-tabular font-mono text-sm font-semibold text-text-primary"
                    >
                        {`${preview.counterDamage == null ? "---" : preview.counterDamage} / ${preview.attackerHp}`}
                    </span>
                </div>

                {/* Action strip: settings toggle + damage calculator */}
                <div className="mt-0.5 flex items-center justify-between gap-1.5 border-t border-border-subtle pt-1.5">
                    {!isReplay ? (
                        <button
                            type="button"
                            data-damage-preview-settings-toggle="true"
                            aria-label={t(Lang_TextType.TextType.B0560)}
                            aria-pressed={isSettingsEnabled}
                            title={t(Lang_TextType.TextType.B0560)}
                            onClick={handleToggleSettings}
                            className={cn(
                                "inline-flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1 rounded-control border px-2 text-xs font-medium",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                isSettingsEnabled
                                    ? "border-accent-gold-border bg-accent-gold-subtle text-accent-gold"
                                    : "border-border-default bg-surface-2 text-text-secondary hover:border-border-strong hover:text-text-primary",
                            )}
                        >
                            <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
                        </button>
                    ) : <span />}

                    <button
                        type="button"
                        data-damage-preview-calculator-btn="true"
                        aria-label={t(Lang_TextType.TextType.B0828)}
                        title={t(Lang_TextType.TextType.B0828)}
                        onClick={handleCalculator}
                        className="inline-flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1 rounded-control border border-border-default bg-surface-2 px-2 text-xs font-medium text-text-secondary hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    >
                        <Calculator className="size-3.5 shrink-0" aria-hidden="true" />
                    </button>
                </div>

                {/* Expanded COZ / Command Tower overrides */}
                {isSettingsEnabled && (
                    <div
                        data-damage-preview-settings-panel="true"
                        className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border-subtle pt-1.5"
                    >
                        <button
                            type="button"
                            data-damage-preview-coz-toggle="true"
                            aria-pressed={isForcedInCoZone}
                            onClick={handleToggleCoz}
                            className={cn(
                                "inline-flex h-8 cursor-pointer items-center gap-1 rounded-control border px-1.5 text-xs font-semibold",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                isForcedInCoZone
                                    ? "border-accent-primary-hover bg-accent-primary/25 text-text-primary"
                                    : "border-border-default bg-surface-2 text-text-secondary hover:border-border-strong",
                            )}
                        >
                            <span
                                aria-hidden="true"
                                className={cn(
                                    "inline-flex size-3.5 items-center justify-center rounded border",
                                    isForcedInCoZone
                                        ? "border-focus-ring bg-accent-primary text-accent-primary-text"
                                        : "border-border-strong bg-surface-0",
                                )}
                            >
                                {isForcedInCoZone && <Check className="size-2.5" />}
                            </span>
                            <span>COZ</span>
                        </button>

                        <div className="inline-flex items-center gap-1">
                            <button
                                type="button"
                                data-damage-preview-tower-sub="true"
                                aria-label="-1"
                                onClick={() => handleAdjustTower(-1)}
                                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2 text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                            >
                                <Minus className="size-3.5" aria-hidden="true" />
                            </button>
                            <span className="inline-flex min-w-10 items-center justify-center gap-0.5 px-0.5">
                                {commandTowerKey != null && (
                                    <SpriteIcon
                                        spriteKey={commandTowerKey}
                                        width={16}
                                        height={20}
                                        pixelated
                                        className="border-0 bg-transparent"
                                    />
                                )}
                                <span
                                    data-damage-preview-tower-count="true"
                                    className="tw-tabular font-mono text-xs font-semibold text-accent-gold"
                                >
                                    {`+${extraCommandTowerCount}`}
                                </span>
                            </span>
                            <button
                                type="button"
                                data-damage-preview-tower-add="true"
                                aria-label="+1"
                                onClick={() => handleAdjustTower(1)}
                                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2 text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                            >
                                <Plus className="size-3.5" aria-hidden="true" />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
