import { useState, type RefObject } from "react";
import {
    CheckCircle2,
    ChevronRight,
    ClipboardList,
    Crosshair,
    Factory,
    FastForward,
    FolderOpen,
    Info,
    List,
    Menu,
    MoreHorizontal,
    Save,
    Sparkles,
    X,
    Zap,
} from "lucide-react";
import {
    type AppSessions_WarHudStore,
    BaseWar_Model_BwHudHelpers,
    CoSkills_Constants,
    Lang_TextType,
    Lang_Utils,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import type { ViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import { Popover } from "../../primitives/Popover.tsx";
import { Tooltip } from "../../primitives/Tooltip.tsx";
import { cn } from "../../utils/cn.ts";
import {
    focusNextIdleTile,
    focusNextIdleUnit,
    getHudSurfaceEventHandlers,
    openReplayUnitListPanel,
    openWarInfoPanel,
    openWarMenuPanel,
    toggleSpwAiPaused,
    triggerCancelAction,
    triggerCoSkill,
    triggerEndTurn,
    triggerSpwLoad,
    triggerSpwSave,
    triggerTalentDraw,
    type SupportedActiveWarEntry,
} from "./warHudActions.ts";

export interface WarHudLeftRailProps {
    readonly leftRef: RefObject<HTMLElement | null>;
    readonly entry: SupportedActiveWarEntry;
    readonly sideActions: AppSessions_WarHudStore.WarHudSideActionsSlice;
    readonly mode: ViewportMode;
    readonly waitingMpwTalentDrawRef: { current: boolean };
}

export interface WarHudRightRailProps {
    readonly rightRef: RefObject<HTMLElement | null>;
    readonly entry: SupportedActiveWarEntry;
    readonly sideActions: AppSessions_WarHudStore.WarHudSideActionsSlice;
    readonly header: AppSessions_WarHudStore.WarHudHeaderSlice;
    readonly mode: ViewportMode;
    readonly hasMenuRedDot: boolean;
}

export interface WarHudActionRailsProps {
    readonly leftRef: RefObject<HTMLElement | null>;
    readonly rightRef: RefObject<HTMLElement | null>;
    readonly entry: SupportedActiveWarEntry;
    readonly sideActions: AppSessions_WarHudStore.WarHudSideActionsSlice;
    readonly header: AppSessions_WarHudStore.WarHudHeaderSlice;
    readonly mode: ViewportMode;
    readonly hasMenuRedDot: boolean;
    readonly waitingMpwTalentDrawRef: { current: boolean };
}

export function WarHudLeftRail({
    leftRef,
    entry,
    sideActions,
    mode,
    waitingMpwTalentDrawRef,
}: WarHudLeftRailProps) {
    const { t } = useLang();
    const [objectivesOpen, setObjectivesOpen] = useState(false);

    const isShortLandscape = mode === "mobileLandscapeShort";
    const isReplay = (entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar");
    const handlers = getHudSurfaceEventHandlers();

    const mainObjectives = BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(entry.war, true);
    const subObjectives = BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(entry.war, false);
    const hasObjectives = (mainObjectives.length + subObjectives.length) > 0;

    const playerInTurn = entry.war.getPlayerInTurn();
    const talentDrawCount = (playerInTurn.getActiveTalentDraw() != null ? 1 : 0)
        + playerInTurn.getPendingTalentDrawTicketArray().length;

    const showLeftRail = !isReplay && (
        sideActions.showCop
        || sideActions.showScop
        || sideActions.showTalentDraw
        || hasObjectives
    );

    if (!showLeftRail) {
        return null;
    }

    return (
        <aside
            ref={leftRef}
            data-war-hud-left-rail="true"
            {...handlers}
            className={cn(
                "pointer-events-auto flex max-h-full min-h-0 shrink-0 flex-col gap-1.5",
                isShortLandscape && "pt-1.5",
                "pl-[calc(var(--tw-safe-left)+0.5rem)]",
            )}
        >
            <div className="tw-hud-surface flex min-h-0 flex-col gap-1.5 overflow-y-auto rounded-panel p-1.5">
                {sideActions.showCop && (
                    <button
                        type="button"
                        data-war-hud-action="cop"
                        aria-label={t(Lang_TextType.TextType.B0142)}
                        title={t(Lang_TextType.TextType.B0142)}
                        onClick={() => triggerCoSkill(entry.war, CoSkills_Constants.SkillTypeId.Power)}
                        className={cn(
                            "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-control border px-2 text-xs font-semibold",
                            isShortLandscape ? "size-9 justify-center p-0" : "min-h-8 whitespace-nowrap",
                            sideActions.canUseCop
                                ? "border-accent-gold-border bg-accent-gold-subtle text-accent-gold hover:bg-surface-3"
                                : "border-border-subtle bg-surface-2/70 text-text-muted",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        )}
                    >
                        <Zap className="size-3.5 shrink-0" aria-hidden="true" />
                        {!isShortLandscape && <span>{t(Lang_TextType.TextType.B0142)}</span>}
                    </button>
                )}
                {sideActions.showScop && (
                    <button
                        type="button"
                        data-war-hud-action="scop"
                        aria-label={t(Lang_TextType.TextType.B0144)}
                        title={t(Lang_TextType.TextType.B0144)}
                        onClick={() => triggerCoSkill(entry.war, CoSkills_Constants.SkillTypeId.SuperPower)}
                        className={cn(
                            "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-control border px-2 text-xs font-semibold",
                            isShortLandscape ? "size-9 justify-center p-0" : "min-h-8 whitespace-nowrap",
                            sideActions.canUseScop
                                ? "border-accent-gold-border bg-accent-gold-subtle text-accent-gold hover:bg-surface-3"
                                : "border-border-subtle bg-surface-2/70 text-text-muted",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        )}
                    >
                        <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                        {!isShortLandscape && <span>{t(Lang_TextType.TextType.B0144)}</span>}
                    </button>
                )}
                {sideActions.showTalentDraw && (
                    <button
                        type="button"
                        data-war-hud-action="talentDraw"
                        aria-label={`${t(Lang_TextType.TextType.TalentDraw)}(${talentDrawCount})`}
                        title={`${t(Lang_TextType.TextType.TalentDraw)}(${talentDrawCount})`}
                        onClick={() => triggerTalentDraw(entry, () => {
                            waitingMpwTalentDrawRef.current = true;
                        })}
                        className={cn(
                            "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-control border border-accent-gold-border bg-accent-gold-subtle px-2 text-xs font-semibold text-accent-gold hover:bg-surface-3",
                            isShortLandscape ? "size-9 justify-center p-0" : "min-h-8 whitespace-nowrap",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        )}
                    >
                        <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                        {!isShortLandscape && <span>{`${t(Lang_TextType.TextType.TalentDraw)}(${talentDrawCount})`}</span>}
                    </button>
                )}
                {hasObjectives && (
                    <Popover
                        open={objectivesOpen}
                        onOpenChange={setObjectivesOpen}
                        blocking={false}
                        side="right"
                        align="start"
                        panelId="WarHudObjectivesPopover"
                        className="tw-hud-surface w-[min(85vw,19rem)] p-2.5"
                        title={t(Lang_TextType.TextType.B1480)}
                        trigger={(
                            <button
                                type="button"
                                data-war-hud-action="objectives"
                                aria-label={t(Lang_TextType.TextType.B1480)}
                                aria-expanded={objectivesOpen}
                                className={cn(
                                    "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-control border border-border-default bg-surface-2/95 px-2 text-xs font-medium text-text-primary hover:border-border-strong hover:bg-surface-3",
                                    isShortLandscape ? "size-9 justify-center p-0" : "min-h-8 whitespace-nowrap",
                                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                )}
                            >
                                <ClipboardList className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                                {!isShortLandscape && (
                                    <span className="inline-flex items-center gap-1">
                                        <span>{t(Lang_TextType.TextType.B1480)}</span>
                                        <ChevronRight className="size-3 text-text-muted" aria-hidden="true" />
                                    </span>
                                )}
                            </button>
                        )}
                    >
                        <div {...handlers} className="flex max-h-[50dvh] flex-col gap-2 overflow-y-auto text-xs">
                            {mainObjectives.length > 0 && (
                                <div className="flex flex-col gap-1">
                                    <span className="font-semibold text-accent-gold">
                                        {t(Lang_TextType.TextType.B1217)}
                                    </span>
                                    {mainObjectives.map(item => (
                                        <div
                                            key={item.objectiveId}
                                            className="flex items-start gap-1.5 rounded-control border border-border-subtle bg-surface-1/80 px-2 py-1"
                                        >
                                            {item.maxProgress != null && (
                                                <CheckCircle2
                                                    className={cn(
                                                        "mt-0.5 size-3.5 shrink-0",
                                                        item.isCompleted ? "text-status-success" : "text-text-muted",
                                                    )}
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <span className="min-w-0 flex-1 break-words text-text-primary">
                                                <span className="tw-tabular mr-1 font-mono text-text-secondary">
                                                    {`(${item.currentProgress}${item.maxProgress == null ? "" : ` / ${item.maxProgress}`})`}
                                                </span>
                                                {Lang_Utils.getLanguageText({ textArray: item.taskObjective.getDesc() })}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {subObjectives.length > 0 && (
                                <div className="flex flex-col gap-1">
                                    <span className="font-semibold text-text-secondary">
                                        {t(Lang_TextType.TextType.B1220)}
                                    </span>
                                    {subObjectives.map(item => (
                                        <div
                                            key={item.objectiveId}
                                            className="flex items-start gap-1.5 rounded-control border border-border-subtle bg-surface-1/80 px-2 py-1"
                                        >
                                            {item.maxProgress != null && (
                                                <CheckCircle2
                                                    className={cn(
                                                        "mt-0.5 size-3.5 shrink-0",
                                                        item.isCompleted ? "text-status-success" : "text-text-muted",
                                                    )}
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <span className="min-w-0 flex-1 break-words text-text-primary">
                                                <span className="tw-tabular mr-1 font-mono text-text-secondary">
                                                    {`(${item.currentProgress}${item.maxProgress == null ? "" : ` / ${item.maxProgress}`})`}
                                                </span>
                                                {Lang_Utils.getLanguageText({ textArray: item.taskObjective.getDesc() })}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </Popover>
                )}
            </div>
        </aside>
    );
}

export function WarHudRightRail({
    rightRef,
    entry,
    sideActions,
    header,
    mode,
    hasMenuRedDot,
}: WarHudRightRailProps) {
    const { t } = useLang();
    const [shortMoreOpen, setShortMoreOpen] = useState(false);

    const isShortLandscape = mode === "mobileLandscapeShort";
    const isReplay = (entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar");
    const handlers = getHudSurfaceEventHandlers();

    if (isShortLandscape && isReplay) {
        return null;
    }

    const { ground, air, naval } = sideActions.idleUnitCounts;
    const idleCountsText = `${ground}/${air}/${naval}`;

    const renderLabeledButton = (
        key: string,
        label: string,
        icon: React.ReactNode,
        onClick: () => void,
        options?: {
            readonly shortcut?: string;
            readonly badge?: string;
            readonly variant?: "primary" | "secondary" | "danger";
            readonly disabled?: boolean;
            readonly redDot?: boolean;
            readonly highlightGold?: boolean;
        },
    ) => {
        const variant = options?.variant ?? "secondary";
        const btn = (
            <button
                type="button"
                data-war-hud-action={key}
                aria-label={label}
                disabled={options?.disabled}
                onClick={onClick}
                className={cn(
                    "relative inline-flex shrink-0 cursor-pointer items-center justify-between gap-1.5 rounded-control border px-2.5 text-xs font-medium",
                    "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    "disabled:cursor-not-allowed disabled:opacity-50",
                    isShortLandscape ? "size-9 justify-center p-0" : "min-h-8 w-full whitespace-nowrap",
                    variant === "primary"
                        ? "border-accent-primary-hover bg-accent-primary text-accent-primary-text hover:bg-accent-primary-hover"
                        : options?.highlightGold
                            ? "border-accent-gold-border bg-accent-gold-subtle text-accent-gold hover:bg-surface-3"
                            : "border-border-default bg-surface-2/95 text-text-primary hover:border-border-strong hover:bg-surface-3",
                )}
            >
                <span className="inline-flex items-center gap-1.5">
                    {icon}
                    {!isShortLandscape && <span>{label}</span>}
                </span>
                {!isShortLandscape && options?.badge != null && (
                    <span className="tw-tabular rounded bg-surface-0/70 px-1 py-0.5 font-mono text-[11px] leading-none text-text-secondary">
                        {options.badge}
                    </span>
                )}
                {options?.redDot && (
                    <span
                        data-red-dot={`action-${key}`}
                        aria-hidden="true"
                        className="absolute right-1 top-1 size-2 rounded-full bg-status-error ring-1 ring-surface-1"
                    />
                )}
            </button>
        );

        if (isShortLandscape || (options?.shortcut == null)) {
            return btn;
        }
        return (
            <Tooltip key={key} content={label} shortcutHint={options.shortcut} side="left">
                {btn}
            </Tooltip>
        );
    };

    return (
        <aside
            ref={rightRef}
            data-war-hud-right-rail="true"
            {...handlers}
            className={cn(
                "pointer-events-auto ml-auto flex max-h-full min-h-0 shrink-0 flex-col gap-1.5",
                "pr-[calc(var(--tw-safe-right)+0.5rem)]",
            )}
        >
            <div className="tw-hud-surface flex min-h-0 flex-col gap-1.5 overflow-y-auto rounded-panel p-1.5">
                {isReplay ? (
                    <>
                        {renderLabeledButton(
                            "unitList",
                            t(Lang_TextType.TextType.WarHudUnitList),
                            <List className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />,
                            () => openReplayUnitListPanel(entry.war),
                        )}
                        {renderLabeledButton(
                            "info",
                            t(Lang_TextType.TextType.B0223),
                            <Info className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />,
                            () => openWarInfoPanel(entry.war),
                        )}
                        {renderLabeledButton(
                            "menu",
                            t(Lang_TextType.TextType.B0155),
                            <Menu className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />,
                            () => openWarMenuPanel(entry),
                            { redDot: hasMenuRedDot },
                        )}
                    </>
                ) : (
                    <>
                        {sideActions.showNextUnit && renderLabeledButton(
                            "nextUnit",
                            t(Lang_TextType.TextType.B0685),
                            <Crosshair className={cn("size-3.5 shrink-0", sideActions.hasIdleUnit ? "text-accent-gold" : "text-text-muted")} aria-hidden="true" />,
                            () => focusNextIdleUnit(entry.war),
                            { shortcut: "U", badge: idleCountsText },
                        )}
                        {sideActions.showNextTile && renderLabeledButton(
                            "nextTile",
                            t(Lang_TextType.TextType.B0686),
                            <Factory className={cn("size-3.5 shrink-0", sideActions.hasIdleTile ? "text-accent-gold" : "text-text-muted")} aria-hidden="true" />,
                            () => focusNextIdleTile(entry.war),
                            { shortcut: "I" },
                        )}
                        {sideActions.showCancel && renderLabeledButton(
                            "cancel",
                            t(Lang_TextType.TextType.B0154),
                            <X className="size-3.5 shrink-0" aria-hidden="true" />,
                            () => triggerCancelAction(entry.war),
                            { shortcut: "K / Esc", variant: "secondary" },
                        )}
                        {sideActions.showEndTurn && renderLabeledButton(
                            "endTurn",
                            t(Lang_TextType.TextType.B0036),
                            <FastForward className="size-3.5 shrink-0" aria-hidden="true" />,
                            () => triggerEndTurn(entry.war),
                            { shortcut: "Y", variant: "primary" },
                        )}
                        {isShortLandscape && (entry.kind === "SinglePlayerWar") && (
                            <Popover
                                open={shortMoreOpen}
                                onOpenChange={setShortMoreOpen}
                                blocking={false}
                                side="left"
                                align="center"
                                panelId="WarHudShortLandscapeMorePopover"
                                className="tw-hud-surface w-48 p-2"
                                title={t(Lang_TextType.TextType.WarHudMoreActions)}
                                trigger={(
                                    <button
                                        type="button"
                                        aria-label={t(Lang_TextType.TextType.WarHudMoreActions)}
                                        className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2/95 text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                    >
                                        <MoreHorizontal className="size-4" aria-hidden="true" />
                                    </button>
                                )}
                            >
                                <div {...handlers} className="flex flex-col gap-1">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        leftIcon={<Save className="size-3.5" aria-hidden="true" />}
                                        onClick={() => {
                                            setShortMoreOpen(false);
                                            void triggerSpwSave(entry.war);
                                        }}
                                        className="justify-start"
                                    >
                                        {t(Lang_TextType.TextType.B0260)}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        leftIcon={<FolderOpen className="size-3.5" aria-hidden="true" />}
                                        onClick={() => {
                                            setShortMoreOpen(false);
                                            void triggerSpwLoad(entry.war);
                                        }}
                                        className="justify-start"
                                    >
                                        {t(Lang_TextType.TextType.B0261)}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        leftIcon={<Info className="size-3.5" aria-hidden="true" />}
                                        onClick={() => {
                                            setShortMoreOpen(false);
                                            openWarInfoPanel(entry.war);
                                        }}
                                        className="justify-start"
                                    >
                                        {t(Lang_TextType.TextType.B0223)}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => toggleSpwAiPaused(entry.war)}
                                        className="justify-start"
                                    >
                                        {`${t(Lang_TextType.TextType.B1399)}: ${t(header.isAiPaused ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No)}`}
                                    </Button>
                                </div>
                            </Popover>
                        )}
                        {!isShortLandscape && renderLabeledButton(
                            "info",
                            t(Lang_TextType.TextType.B0223),
                            <Info className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />,
                            () => openWarInfoPanel(entry.war),
                        )}
                        {isShortLandscape && (entry.kind === "MultiPlayerWar") && renderLabeledButton(
                            "info",
                            t(Lang_TextType.TextType.B0223),
                            <Info className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />,
                            () => openWarInfoPanel(entry.war),
                        )}
                        {renderLabeledButton(
                            "menu",
                            t(Lang_TextType.TextType.B0155),
                            <Menu className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />,
                            () => openWarMenuPanel(entry),
                            { redDot: hasMenuRedDot },
                        )}
                    </>
                )}
            </div>
        </aside>
    );
}

export function WarHudActionRails({
    leftRef,
    rightRef,
    entry,
    sideActions,
    header,
    mode,
    hasMenuRedDot,
    waitingMpwTalentDrawRef,
}: WarHudActionRailsProps) {
    return (
        <>
            <WarHudLeftRail
                leftRef={leftRef}
                entry={entry}
                sideActions={sideActions}
                mode={mode}
                waitingMpwTalentDrawRef={waitingMpwTalentDrawRef}
            />
            <WarHudRightRail
                rightRef={rightRef}
                entry={entry}
                sideActions={sideActions}
                header={header}
                mode={mode}
                hasMenuRedDot={hasMenuRedDot}
            />
        </>
    );
}
