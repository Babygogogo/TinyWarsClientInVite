import { useState, type RefObject } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
    type AppSessions_WarHudStore,
    AuxiliaryTypes_GridIndex,
    BaseWar_Model_BwHudHelpers,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    type Units_Unit,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { cn } from "../../utils/cn.ts";
import {
    DefenseAttrIcon,
    FuelAttrIcon,
    HpAttrIcon,
    TileStateAttrIcon,
    UnitSecondaryAttrIcon,
} from "./WarHudAttrIcons.tsx";
import { LiveTileSprite, LiveUnitSprite } from "./WarLiveSprites.tsx";
import {
    getHudSurfaceEventHandlers,
    openTileDetailPanel,
    openUnitDetailPanel,
    type SupportedActiveWarEntry,
} from "./warHudActions.ts";

export interface WarHudBriefCardProps {
    readonly bottomRef: RefObject<HTMLElement | null>;
    readonly entry: SupportedActiveWarEntry;
    readonly cursorBrief: AppSessions_WarHudStore.WarHudCursorBriefSlice | null;
    readonly spriteSyncRevision: number;
    readonly mini?: boolean;
    readonly unitsExpanded?: boolean;
    readonly onToggleUnitsExpanded?: () => void;
}

export interface WarHudPortraitBriefStackProps {
    readonly entry: SupportedActiveWarEntry;
    readonly cursorBrief: AppSessions_WarHudStore.WarHudCursorBriefSlice | null;
    readonly spriteSyncRevision: number;
    readonly unitsExpanded?: boolean;
    readonly onToggleUnitsExpanded?: () => void;
}

interface WarHudBriefStackInnerProps {
    readonly entry: SupportedActiveWarEntry;
    readonly cursorBrief: AppSessions_WarHudStore.WarHudCursorBriefSlice;
    readonly gridIndexData: Readonly<{ x: number; y: number }>;
    readonly tileBrief: AppSessions_WarHudStore.WarHudCursorTileBrief;
    readonly resolvedExpanded: boolean;
    readonly onToggleExpanded: () => void;
}

function _isMaterialKind(kind: AppSessions_WarHudStore.WarHudCursorUnitBrief["secondaryKind"]): boolean {
    return (kind === "buildMaterial") || (kind === "produceMaterial");
}

function useBriefUnitsExpanded(
    unitsExpanded?: boolean,
    onToggleUnitsExpanded?: () => void,
): readonly [boolean, () => void] {
    const [internalExpanded, setInternalExpanded] = useState(true);
    const resolvedExpanded = unitsExpanded ?? internalExpanded;
    const handleToggleExpanded = (): void => {
        if (onToggleUnitsExpanded != null) {
            onToggleUnitsExpanded();
        } else {
            setInternalExpanded(prev => !prev);
        }
    };
    return [resolvedExpanded, handleToggleExpanded] as const;
}

function WarHudBriefStackInner({
    entry,
    cursorBrief,
    gridIndexData,
    tileBrief,
    resolvedExpanded,
    onToggleExpanded,
}: WarHudBriefStackInnerProps) {
    const { t } = useLang();
    const war = entry.war;
    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(gridIndexData.x, gridIndexData.y);
    const tile = war.getTileMap().getTile(gridIndex);
    const tileName = tileBrief.customName
        ?? Lang_Utils.getTileName(tileBrief.tileTypeId, war.getGcData())
        ?? Lang_Constants.UndefinedError;
    const visibleUnits: Units_Unit.Unit[] = war.getIsRunning()
        ? BaseWar_Model_BwHudHelpers.getVisibleUnitsOnGrid(war, gridIndex)
        : [];
    const hasUnits = visibleUnits.length > 0;
    const shouldScrollUnits = visibleUnits.length > 4;

    return (
        <>
            {/* Bottom item: Tile horizontal card + right-edge toggle */}
            <div className="flex shrink-0 items-stretch">
                <button
                    type="button"
                    data-war-hud-tile-brief="true"
                    aria-label={`${t(Lang_TextType.TextType.WarHudTileBrief)}: ${tileName}`}
                    onClick={() => openTileDetailPanel(war)}
                    className={cn(
                        "tw-hud-surface pointer-events-auto relative inline-flex min-h-[2rem] cursor-pointer items-center gap-1.5 px-1.5 py-0.5 text-left transition-colors duration-[var(--tw-duration-fast)] hover:z-10 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        !hasUnits
                            ? "rounded-control"
                            : resolvedExpanded
                                ? "rounded-bl-control rounded-tl-none rounded-r-none"
                                : "rounded-l-control rounded-r-none",
                    )}
                >
                    <LiveTileSprite tile={tile} war={war} size={20} />
                    <div className="flex min-w-0 flex-col gap-0.5 leading-none">
                        <span className="tw-tabular font-mono text-[9px] leading-none tracking-tight text-text-muted">
                            {`x${gridIndexData.x}y${gridIndexData.y}`}
                        </span>
                        <div className="tw-tabular flex items-center gap-1.5 font-mono text-[10px] leading-none">
                            <span className="inline-flex items-center gap-0.5 text-text-primary">
                                <DefenseAttrIcon className="size-[10px] shrink-0 text-accent-gold" />
                                <span>{Math.floor(tileBrief.defenseAmount / 10)}</span>
                            </span>
                            {tileBrief.stateValue != null && (
                                <span className="inline-flex items-center gap-0.5 text-text-primary">
                                    <TileStateAttrIcon stateKind={tileBrief.stateKind} className="size-[10px] shrink-0" />
                                    <span>{tileBrief.stateValue}</span>
                                </span>
                            )}
                        </div>
                    </div>
                </button>

                {hasUnits && (
                    <button
                        type="button"
                        data-war-hud-unit-brief-toggle="true"
                        aria-label={t(Lang_TextType.TextType.WarHudUnitBrief)}
                        aria-expanded={resolvedExpanded}
                        onClick={onToggleExpanded}
                        className={cn(
                            "tw-hud-surface pointer-events-auto relative -ml-px inline-flex w-5 shrink-0 cursor-pointer items-center justify-center text-text-secondary transition-colors duration-[var(--tw-duration-fast)] hover:z-10 hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                            resolvedExpanded
                                ? "rounded-br-control rounded-tr-none rounded-l-none"
                                : "rounded-r-control rounded-l-none",
                        )}
                    >
                        {resolvedExpanded
                            ? <ChevronDown className="size-3.5" aria-hidden="true" />
                            : <ChevronUp className="size-3.5" aria-hidden="true" />}
                    </button>
                )}
            </div>

            {/* Upper items: Unit horizontal cards stacked upward */}
            {hasUnits && resolvedExpanded && (
                <div
                    data-war-hud-unit-brief-stack="true"
                    className={cn(
                        "pointer-events-none relative z-10 -mb-px flex min-h-0 flex-col-reverse items-start",
                        shouldScrollUnits ? "max-h-[38dvh] overflow-y-auto pt-2" : "overflow-visible",
                    )}
                >
                    {visibleUnits.map((unit, idx) => {
                        const brief = cursorBrief.units[idx];
                        if (brief == null) {
                            return null;
                        }
                        const unitName = brief.customName
                            ?? Lang_Utils.getUnitName(brief.unitTypeId, war.getGcData())
                            ?? Lang_Constants.UndefinedError;
                        return (
                            <button
                                key={brief.unitId}
                                type="button"
                                data-war-hud-unit-brief={brief.unitId}
                                aria-label={`${t(Lang_TextType.TextType.WarHudUnitBrief)}: ${unitName}`}
                                onClick={() => openUnitDetailPanel(war, unit)}
                                className={cn(
                                    "tw-hud-surface pointer-events-auto relative inline-flex min-h-[2rem] shrink-0 cursor-pointer items-center gap-1.5 px-1.5 py-0.5 text-left transition-colors duration-[var(--tw-duration-fast)] hover:z-10 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                    idx > 0 && "-mb-px",
                                    idx === visibleUnits.length - 1 ? "rounded-t-control" : "rounded-none",
                                    idx === 0 && "rounded-br-control rounded-bl-none",
                                )}
                            >
                                <LiveUnitSprite unit={unit} war={war} size={20} />
                                <div className="flex min-w-0 flex-col gap-0.5 leading-none">
                                    <div className="tw-tabular flex items-center gap-1.5 font-mono text-[10px] leading-none">
                                        <span className="inline-flex items-center gap-0.5 text-text-primary">
                                            <HpAttrIcon className="size-[10px] shrink-0 text-status-error" />
                                            <span>{brief.hp}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-0.5 text-text-secondary">
                                            <FuelAttrIcon className="size-[10px] shrink-0 text-text-secondary" />
                                            <span>{brief.fuel}</span>
                                        </span>
                                        {brief.secondaryValue != null && (
                                            <span
                                                className={cn(
                                                    "inline-flex items-center gap-0.5",
                                                    _isMaterialKind(brief.secondaryKind) ? "text-text-secondary" : "text-accent-gold",
                                                )}
                                            >
                                                <UnitSecondaryAttrIcon kind={brief.secondaryKind} className="size-[10px] shrink-0" />
                                                <span>{brief.secondaryValue}</span>
                                            </span>
                                        )}
                                    </div>
                                    <span className="tw-tabular font-mono text-[9px] leading-none tracking-tight text-text-secondary">
                                        {`A${Helpers_Text.getSignedNumText(brief.totalAttackBonus)}% · D${Helpers_Text.getSignedNumText(brief.totalDefenseBonus)}%`}
                                    </span>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}
        </>
    );
}

export function WarHudBriefCard({
    bottomRef,
    entry,
    cursorBrief,
    spriteSyncRevision,
    mini = false,
    unitsExpanded,
    onToggleUnitsExpanded,
}: WarHudBriefCardProps) {
    const [resolvedExpanded, handleToggleExpanded] = useBriefUnitsExpanded(unitsExpanded, onToggleUnitsExpanded);
    const handlers = getHudSurfaceEventHandlers();
    void spriteSyncRevision;

    if ((cursorBrief == null) || (cursorBrief.gridIndex == null) || (cursorBrief.tile == null)) {
        return null;
    }

    return (
        <section
            ref={bottomRef}
            data-war-hud-brief="true"
            data-war-hud-brief-variant={mini ? "mini" : "desktop"}
            {...handlers}
            className="pointer-events-none mt-auto flex w-fit max-h-full min-h-0 max-w-[calc(100vw-var(--tw-safe-left)-var(--tw-safe-right)-0.25rem)] flex-col-reverse items-start gap-0 pb-[calc(var(--tw-safe-bottom)+0.125rem)] pl-[calc(var(--tw-safe-left)+0.125rem)]"
        >
            <WarHudBriefStackInner
                entry={entry}
                cursorBrief={cursorBrief}
                gridIndexData={cursorBrief.gridIndex}
                tileBrief={cursorBrief.tile}
                resolvedExpanded={resolvedExpanded}
                onToggleExpanded={handleToggleExpanded}
            />
        </section>
    );
}

export function WarHudPortraitBriefStack({
    entry,
    cursorBrief,
    spriteSyncRevision,
    unitsExpanded,
    onToggleUnitsExpanded,
}: WarHudPortraitBriefStackProps) {
    const [resolvedExpanded, handleToggleExpanded] = useBriefUnitsExpanded(unitsExpanded, onToggleUnitsExpanded);
    void spriteSyncRevision;

    if ((cursorBrief == null) || (cursorBrief.gridIndex == null) || (cursorBrief.tile == null)) {
        return null;
    }

    return (
        <div
            data-war-hud-brief="true"
            data-war-hud-brief-variant="mobilePortrait"
            className="pointer-events-none flex w-fit max-w-full flex-col-reverse items-start gap-0"
        >
            <WarHudBriefStackInner
                entry={entry}
                cursorBrief={cursorBrief}
                gridIndexData={cursorBrief.gridIndex}
                tileBrief={cursorBrief.tile}
                resolvedExpanded={resolvedExpanded}
                onToggleExpanded={handleToggleExpanded}
            />
        </div>
    );
}
