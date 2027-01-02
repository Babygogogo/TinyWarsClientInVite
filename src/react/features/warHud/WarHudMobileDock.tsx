import { useState, type RefObject } from "react";
import {
    CheckCircle2,
    ChevronRight,
    ClipboardList,
    Clock,
    Crosshair,
    Eye,
    Factory,
    FastForward,
    FolderOpen,
    Info,
    List,
    Menu,
    MessageSquare,
    MoreHorizontal,
    Pause,
    Play,
    Rewind,
    Save,
    SkipBack,
    SkipForward,
    Sparkles,
    StepForward,
    Users,
    X,
    Zap,
} from "lucide-react";
import {
    type AppSessions_WarHudStore,
    BaseWar_Model_BwHudHelpers,
    CoSkills_Constants,
    Lang_TextType,
    Lang_Utils,
    SingleCustomWars_War,
    SingleFreeWars_War,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { Popover } from "../../primitives/Popover.tsx";
import { cn } from "../../utils/cn.ts";
import { WarHudPortraitBriefStack } from "./WarHudBriefCard.tsx";
import { WarHudRetractControls } from "./WarHudRetractControls.tsx";
import {
    cycleVisionTeam,
    focusNextIdleTile,
    focusNextIdleUnit,
    getHudSurfaceEventHandlers,
    openReplayPauseTimePanel,
    openReplayProgressPanel,
    openReplayUnitListPanel,
    openScoreHelp,
    openTimerHelp,
    openWarChatPanel,
    openWarInfoPanel,
    openWarMenuPanel,
    replayForwardAction,
    replayForwardEnd,
    replayForwardTurn,
    replayPlaySingleAction,
    replayRewindAction,
    replayRewindBegin,
    replayRewindTurn,
    replayTogglePlayPause,
    toggleIgnoreAlly,
    toggleIgnoreEnemy,
    toggleReplayShowAllUnits,
    toggleSpwAiPaused,
    triggerCancelAction,
    triggerCoSkill,
    triggerEndTurn,
    triggerSpwLoad,
    triggerSpwSave,
    triggerTalentDraw,
    type SupportedActiveWarEntry,
} from "./warHudActions.ts";

export interface WarHudMobileDockProps {
    readonly bottomRef: RefObject<HTMLElement | null>;
    readonly entry: SupportedActiveWarEntry;
    readonly header: AppSessions_WarHudStore.WarHudHeaderSlice;
    readonly sideActions: AppSessions_WarHudStore.WarHudSideActionsSlice;
    readonly cursorBrief: AppSessions_WarHudStore.WarHudCursorBriefSlice | null;
    readonly actionPlanner: AppSessions_WarHudStore.WarHudActionPlannerSlice | null;
    readonly spriteSyncRevision: number;
    readonly hasChatUnread: boolean;
    readonly hasMenuRedDot: boolean;
    readonly waitingMpwTalentDrawRef: { current: boolean };
    readonly unitsExpanded?: boolean;
    readonly onToggleUnitsExpanded?: () => void;
}

export function WarHudMobileDock({
    bottomRef,
    entry,
    header,
    sideActions,
    cursorBrief,
    actionPlanner,
    spriteSyncRevision,
    hasChatUnread,
    hasMenuRedDot,
    waitingMpwTalentDrawRef,
    unitsExpanded,
    onToggleUnitsExpanded,
}: WarHudMobileDockProps) {
    const { t } = useLang();
    const [moreOpen, setMoreOpen] = useState(false);
    const [objectivesOpen, setObjectivesOpen] = useState(false);

    void spriteSyncRevision;
    const handlers = getHudSurfaceEventHandlers();
    const war = entry.war;
    const isReplay = (entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar");
    const isFullReplay = entry.kind === "ReplayWar";
    const replayProgress = header.replayProgress;

    const mainObjectives = BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(war, true);
    const subObjectives = BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(war, false);
    const hasObjectives = (mainObjectives.length + subObjectives.length) > 0;
    const canShowSpwAiPause = (entry.kind === "SinglePlayerWar")
        && ((entry.war instanceof SingleFreeWars_War.War) || (entry.war instanceof SingleCustomWars_War.War));

    const playerInTurn = war.getPlayerInTurn();
    const talentDrawCount = (playerInTurn.getActiveTalentDraw() != null ? 1 : 0)
        + playerInTurn.getPendingTalentDrawTicketArray().length;

    const showRetractButtons = (entry.kind === "SinglePlayerWar") && sideActions.showRetractButtons;
    const hasCursorBrief = (cursorBrief != null) && (cursorBrief.gridIndex != null) && (cursorBrief.tile != null);

    const showContextStrip = !isReplay && (
        sideActions.showCop
        || sideActions.showScop
        || sideActions.showTalentDraw
        || hasObjectives
        || !!actionPlanner?.showIgnoreAlly
        || !!actionPlanner?.showIgnoreEnemy
    );

    const { ground, air, naval } = sideActions.idleUnitCounts;
    const idleCountsText = `${ground}/${air}/${naval}`;

    const dockBtnBase = cn(
        "relative flex h-10 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center rounded-control border px-1 text-[11px] font-medium leading-none",
        "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
    );

    return (
        <section
            ref={bottomRef}
            data-war-hud-mobile-dock="true"
            {...handlers}
            className="pointer-events-none flex w-full shrink-0 flex-col gap-0.5 pb-[calc(var(--tw-safe-bottom)+0.125rem)] pl-[calc(var(--tw-safe-left)+0.125rem)] pr-[calc(var(--tw-safe-right)+0.125rem)]"
        >
            {/* Contextual capsule strip (only mounted when applicable) */}
            {showContextStrip && (
                <div
                    data-war-hud-context-strip="true"
                    className="flex flex-wrap items-center gap-1 px-0.5"
                >
                    {sideActions.showCop && (
                        <button
                            type="button"
                            data-war-hud-action="cop"
                            onClick={() => triggerCoSkill(war, CoSkills_Constants.SkillTypeId.Power)}
                            className={cn(
                                "tw-hud-surface pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-control px-2 text-xs font-semibold",
                                sideActions.canUseCop ? "border-accent-gold-border text-accent-gold" : "text-text-muted",
                            )}
                        >
                            <Zap className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{t(Lang_TextType.TextType.B0142)}</span>
                        </button>
                    )}
                    {sideActions.showScop && (
                        <button
                            type="button"
                            data-war-hud-action="scop"
                            onClick={() => triggerCoSkill(war, CoSkills_Constants.SkillTypeId.SuperPower)}
                            className={cn(
                                "tw-hud-surface pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-control px-2 text-xs font-semibold",
                                sideActions.canUseScop ? "border-accent-gold-border text-accent-gold" : "text-text-muted",
                            )}
                        >
                            <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{t(Lang_TextType.TextType.B0144)}</span>
                        </button>
                    )}
                    {sideActions.showTalentDraw && (
                        <button
                            type="button"
                            data-war-hud-action="talentDraw"
                            onClick={() => triggerTalentDraw(entry, () => {
                                waitingMpwTalentDrawRef.current = true;
                            })}
                            className="tw-hud-surface pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-control border-accent-gold-border px-2 text-xs font-semibold text-accent-gold"
                        >
                            <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{`${t(Lang_TextType.TextType.TalentDraw)}(${talentDrawCount})`}</span>
                        </button>
                    )}
                    {hasObjectives && (
                        <Popover
                            open={objectivesOpen}
                            onOpenChange={setObjectivesOpen}
                            blocking={false}
                            side="top"
                            align="start"
                            panelId="WarHudMobileObjectivesPopover"
                            className="tw-hud-surface w-[min(90vw,20rem)] p-2.5"
                            title={t(Lang_TextType.TextType.B1480)}
                            trigger={(
                                <button
                                    type="button"
                                    data-war-hud-action="objectives"
                                    className="tw-hud-surface pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-control px-2 text-xs text-text-primary"
                                >
                                    <ClipboardList className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.B1480)}</span>
                                </button>
                            )}
                        >
                            <div {...handlers} className="flex max-h-[45dvh] flex-col gap-1.5 overflow-y-auto text-xs">
                                {mainObjectives.map(item => (
                                    <div key={item.objectiveId} className="flex items-start gap-1.5 rounded-control border border-border-subtle bg-surface-1/80 px-2 py-1">
                                        {item.maxProgress != null && (
                                            <CheckCircle2 className={cn("mt-0.5 size-3.5 shrink-0", item.isCompleted ? "text-status-success" : "text-text-muted")} aria-hidden="true" />
                                        )}
                                        <span className="text-text-primary">
                                            {`(${item.currentProgress}${item.maxProgress == null ? "" : `/${item.maxProgress}`}) ${Lang_Utils.getLanguageText({ textArray: item.taskObjective.getDesc() })}`}
                                        </span>
                                    </div>
                                ))}
                                {subObjectives.map(item => (
                                    <div key={item.objectiveId} className="flex items-start gap-1.5 rounded-control border border-border-subtle bg-surface-1/80 px-2 py-1">
                                        {item.maxProgress != null && (
                                            <CheckCircle2 className={cn("mt-0.5 size-3.5 shrink-0", item.isCompleted ? "text-status-success" : "text-text-muted")} aria-hidden="true" />
                                        )}
                                        <span className="text-text-secondary">
                                            {`(${item.currentProgress}${item.maxProgress == null ? "" : `/${item.maxProgress}`}) ${Lang_Utils.getLanguageText({ textArray: item.taskObjective.getDesc() })}`}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </Popover>
                    )}
                    {actionPlanner?.showIgnoreAlly && (
                        <button
                            type="button"
                            data-war-hud-ignore-ally="true"
                            aria-pressed={actionPlanner.isIgnoreAlly}
                            onClick={() => toggleIgnoreAlly(war, actionPlanner.isIgnoreAlly)}
                            className={cn(
                                "tw-hud-surface pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-control px-2 text-xs font-medium",
                                actionPlanner.isIgnoreAlly ? "border-accent-primary-hover text-focus-ring" : "text-text-secondary",
                            )}
                        >
                            <span>{t(Lang_TextType.TextType.B1298)}</span>
                        </button>
                    )}
                    {actionPlanner?.showIgnoreEnemy && (
                        <button
                            type="button"
                            data-war-hud-ignore-enemy="true"
                            aria-pressed={actionPlanner.isIgnoreEnemy}
                            onClick={() => toggleIgnoreEnemy(war, actionPlanner.isIgnoreEnemy)}
                            className={cn(
                                "tw-hud-surface pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-control px-2 text-xs font-medium",
                                actionPlanner.isIgnoreEnemy ? "border-accent-primary-hover text-focus-ring" : "text-text-secondary",
                            )}
                        >
                            <span>{t(Lang_TextType.TextType.B1299)}</span>
                        </button>
                    )}
                </div>
            )}

            {/* Bottom-up horizontal tile + unit brief card stack + bottom-right retract controls */}
            {(hasCursorBrief || showRetractButtons) && (
                <div
                    data-war-hud-portrait-lower-row="true"
                    className="pointer-events-none flex w-full items-end justify-between gap-1.5"
                >
                    <WarHudPortraitBriefStack
                        entry={entry}
                        cursorBrief={cursorBrief}
                        spriteSyncRevision={spriteSyncRevision}
                        unitsExpanded={unitsExpanded}
                        onToggleUnitsExpanded={onToggleUnitsExpanded}
                    />
                    {showRetractButtons && (entry.kind === "SinglePlayerWar") && (
                        <WarHudRetractControls
                            war={entry.war}
                            canUndo={sideActions.canUndo}
                            canRedo={sideActions.canRedo}
                            mode="mobilePortrait"
                            className="ml-auto shrink-0"
                        />
                    )}
                </div>
            )}

            {/* Primary single-hand thumb Dock */}
            <nav
                aria-label={t(Lang_TextType.TextType.WarHudMoreActions)}
                className="tw-hud-surface pointer-events-auto flex items-center gap-1 rounded-panel p-1"
            >
                {isReplay && (replayProgress != null) ? (
                    <>
                        <button
                            type="button"
                            data-replay-btn="prevTurn"
                            aria-label={t(Lang_TextType.TextType.WarHudReplayPrevTurn)}
                            onClick={() => replayRewindTurn(entry.war)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <Rewind className="size-4" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            data-replay-btn="prevAction"
                            aria-label={t(Lang_TextType.TextType.WarHudReplayPrevAction)}
                            onClick={() => replayRewindAction(entry.war)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <ChevronRight className="size-4 rotate-180" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            data-replay-btn="playPause"
                            aria-label={t(replayProgress.isAutoReplay ? Lang_TextType.TextType.WarHudReplayPause : Lang_TextType.TextType.WarHudReplayPlay)}
                            onClick={() => replayTogglePlayPause(entry.war)}
                            className={cn(dockBtnBase, "border-accent-primary-hover bg-accent-primary text-accent-primary-text")}
                        >
                            {replayProgress.isAutoReplay
                                ? <Pause className="size-4" aria-hidden="true" />
                                : <Play className="size-4" aria-hidden="true" />}
                        </button>
                        <button
                            type="button"
                            data-replay-btn="step"
                            aria-label={t(Lang_TextType.TextType.WarHudReplayStepAction)}
                            onClick={() => replayPlaySingleAction(entry.war)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <StepForward className="size-4" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            data-replay-btn="nextAction"
                            aria-label={t(Lang_TextType.TextType.WarHudReplayNextAction)}
                            onClick={() => replayForwardAction(entry.war)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <ChevronRight className="size-4" aria-hidden="true" />
                        </button>
                        <Popover
                            open={moreOpen}
                            onOpenChange={setMoreOpen}
                            blocking={false}
                            side="top"
                            align="end"
                            panelId="WarHudMobileReplayMorePopover"
                            className="tw-hud-surface w-60 p-2"
                            title={t(Lang_TextType.TextType.WarHudMoreActions)}
                            trigger={(
                                <button
                                    type="button"
                                    aria-label={t(Lang_TextType.TextType.WarHudMoreActions)}
                                    className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                                >
                                    <MoreHorizontal className="size-4" aria-hidden="true" />
                                </button>
                            )}
                        >
                            <div {...handlers} className="flex flex-col gap-1">
                                <div className="grid grid-cols-3 gap-1 pb-1">
                                    <Button type="button" variant="secondary" size="sm" aria-label={t(Lang_TextType.TextType.WarHudReplayBeginning)} onClick={() => replayRewindBegin(entry.war)}>
                                        <SkipBack className="size-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button type="button" variant="secondary" size="sm" aria-label={t(Lang_TextType.TextType.WarHudReplayNextTurn)} onClick={() => replayForwardTurn(entry.war)}>
                                        <FastForward className="size-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button type="button" variant="secondary" size="sm" aria-label={t(Lang_TextType.TextType.WarHudReplayEnd)} onClick={() => replayForwardEnd(entry.war)}>
                                        <SkipForward className="size-3.5" aria-hidden="true" />
                                    </Button>
                                </div>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="justify-start"
                                    onClick={() => {
                                        setMoreOpen(false);
                                        openReplayProgressPanel(entry.war);
                                    }}
                                >
                                    {t(Lang_TextType.TextType.WarHudReplayProgress)}
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="justify-start"
                                    leftIcon={<Clock className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        setMoreOpen(false);
                                        openReplayPauseTimePanel(entry.war);
                                    }}
                                >
                                    {`${t(Lang_TextType.TextType.B0846)}: ${replayProgress.pauseTimeMs}${t(Lang_TextType.TextType.B1290)}`}
                                </Button>
                                {isFullReplay && (
                                    <Button type="button" variant="secondary" size="sm" className="justify-start" leftIcon={<Users className="size-3.5" aria-hidden="true" />} onClick={() => toggleReplayShowAllUnits(entry.war)}>
                                        {`${t(Lang_TextType.TextType.B1175)}: ${t(replayProgress.isShowAllUnits ? Lang_TextType.TextType.B0120 : Lang_TextType.TextType.B1174)}`}
                                    </Button>
                                )}
                                {header.canTickVisionTeamIndex && (
                                    <Button type="button" variant="secondary" size="sm" className="justify-start" leftIcon={<Eye className="size-3.5" aria-hidden="true" />} onClick={() => cycleVisionTeam(entry.war)}>
                                        {t(Lang_TextType.TextType.B0891)}
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="justify-start"
                                    leftIcon={<List className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        setMoreOpen(false);
                                        openReplayUnitListPanel(entry.war);
                                    }}
                                >
                                    {t(Lang_TextType.TextType.WarHudUnitList)}
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="justify-start"
                                    leftIcon={<Info className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        setMoreOpen(false);
                                        openWarInfoPanel(entry.war);
                                    }}
                                >
                                    {t(Lang_TextType.TextType.B0223)}
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="justify-start"
                                    leftIcon={<Menu className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        setMoreOpen(false);
                                        openWarMenuPanel(entry);
                                    }}
                                >
                                    {t(Lang_TextType.TextType.B0155)}
                                </Button>
                            </div>
                        </Popover>
                    </>
                ) : sideActions.showCancel ? (
                    <>
                        <button
                            type="button"
                            data-war-hud-action="cancel"
                            aria-label={t(Lang_TextType.TextType.B0154)}
                            onClick={() => triggerCancelAction(war)}
                            className={cn(dockBtnBase, "flex-[2] flex-row gap-1.5 border-border-strong bg-surface-2 text-xs text-text-primary")}
                        >
                            <X className="size-4 shrink-0" aria-hidden="true" />
                            <span>{t(Lang_TextType.TextType.B0154)}</span>
                        </button>
                        <button
                            type="button"
                            data-war-hud-action="menu"
                            aria-label={t(Lang_TextType.TextType.B0155)}
                            onClick={() => openWarMenuPanel(entry)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <Menu className="size-4" aria-hidden="true" />
                            {hasMenuRedDot && (
                                <span data-red-dot="war-menu" aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-status-error ring-1 ring-surface-1" />
                            )}
                        </button>
                    </>
                ) : sideActions.showEndTurn ? (
                    <>
                        <button
                            type="button"
                            data-war-hud-action="nextUnit"
                            aria-label={t(Lang_TextType.TextType.B0685)}
                            onClick={() => focusNextIdleUnit(war)}
                            className={cn(dockBtnBase, "gap-0.5 border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <Crosshair className={cn("size-4", sideActions.hasIdleUnit ? "text-accent-gold" : "text-text-muted")} aria-hidden="true" />
                            <span className="tw-tabular font-mono text-[11px] text-text-secondary">{idleCountsText}</span>
                        </button>
                        <button
                            type="button"
                            data-war-hud-action="nextTile"
                            aria-label={t(Lang_TextType.TextType.B0686)}
                            onClick={() => focusNextIdleTile(war)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <Factory className={cn("size-4", sideActions.hasIdleTile ? "text-accent-gold" : "text-text-muted")} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            data-war-hud-action="endTurn"
                            aria-label={t(Lang_TextType.TextType.B0036)}
                            onClick={() => triggerEndTurn(war)}
                            className={cn(dockBtnBase, "border-accent-primary-hover bg-accent-primary text-accent-primary-text")}
                        >
                            <FastForward className="size-4" aria-hidden="true" />
                        </button>
                        <Popover
                            open={moreOpen}
                            onOpenChange={setMoreOpen}
                            blocking={false}
                            side="top"
                            align="end"
                            panelId="WarHudMobileMorePopover"
                            className="tw-hud-surface w-56 p-2"
                            title={t(Lang_TextType.TextType.WarHudMoreActions)}
                            trigger={(
                                <button
                                    type="button"
                                    data-war-hud-action="more"
                                    aria-label={t(Lang_TextType.TextType.WarHudMoreActions)}
                                    className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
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
                                    className="justify-start"
                                    leftIcon={<Info className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        setMoreOpen(false);
                                        openWarInfoPanel(war);
                                    }}
                                >
                                    {t(Lang_TextType.TextType.B0223)}
                                </Button>
                                {(entry.kind === "MultiPlayerWar") && (header.bootRestTime != null) && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="justify-start"
                                        onClick={() => {
                                            setMoreOpen(false);
                                            openTimerHelp();
                                        }}
                                    >
                                        {t(Lang_TextType.TextType.B0188)}
                                    </Button>
                                )}
                                {(entry.kind === "SinglePlayerWar") && (
                                    <>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            className="justify-start"
                                            leftIcon={<Save className="size-3.5" aria-hidden="true" />}
                                            onClick={() => {
                                                setMoreOpen(false);
                                                void triggerSpwSave(entry.war);
                                            }}
                                        >
                                            {t(Lang_TextType.TextType.B0260)}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            className="justify-start"
                                            leftIcon={<FolderOpen className="size-3.5" aria-hidden="true" />}
                                            onClick={() => {
                                                setMoreOpen(false);
                                                void triggerSpwLoad(entry.war);
                                            }}
                                        >
                                            {t(Lang_TextType.TextType.B0261)}
                                        </Button>
                                        {header.singlePlayerScore != null && (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                className="justify-start"
                                                onClick={() => {
                                                    setMoreOpen(false);
                                                    openScoreHelp();
                                                }}
                                            >
                                                {`${t(Lang_TextType.TextType.B1114)}: ${header.singlePlayerScore}`}
                                            </Button>
                                        )}
                                        {canShowSpwAiPause && (
                                            <Button type="button" variant="secondary" size="sm" className="justify-start" onClick={() => toggleSpwAiPaused(entry.war)}>
                                                {`${t(Lang_TextType.TextType.B1399)}: ${t(header.isAiPaused ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No)}`}
                                            </Button>
                                        )}
                                    </>
                                )}
                            </div>
                        </Popover>
                        <button
                            type="button"
                            data-war-hud-action="menu"
                            aria-label={t(Lang_TextType.TextType.B0155)}
                            onClick={() => openWarMenuPanel(entry)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <Menu className="size-4" aria-hidden="true" />
                            {hasMenuRedDot && (
                                <span data-red-dot="war-menu" aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-status-error ring-1 ring-surface-1" />
                            )}
                        </button>
                    </>
                ) : (
                    <>
                        <button
                            type="button"
                            data-war-hud-action="info"
                            aria-label={t(Lang_TextType.TextType.B0223)}
                            onClick={() => openWarInfoPanel(war)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <Info className="size-4" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            data-war-hud-action="chat"
                            aria-label={t(Lang_TextType.TextType.B0383)}
                            onClick={() => openWarChatPanel(entry)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <MessageSquare className="size-4" aria-hidden="true" />
                            {hasChatUnread && (
                                <span data-red-dot="war-chat-dock" aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-status-error ring-1 ring-surface-1" />
                            )}
                        </button>
                        {entry.kind === "SinglePlayerWar" && (
                            <Popover
                                open={moreOpen}
                                onOpenChange={setMoreOpen}
                                blocking={false}
                                side="top"
                                align="end"
                                panelId="WarHudMobileWatchMorePopover"
                                className="tw-hud-surface w-56 p-2"
                                title={t(Lang_TextType.TextType.WarHudMoreActions)}
                                trigger={(
                                    <button
                                        type="button"
                                        data-war-hud-action="more"
                                        aria-label={t(Lang_TextType.TextType.WarHudMoreActions)}
                                        className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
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
                                        className="justify-start"
                                        leftIcon={<Save className="size-3.5" aria-hidden="true" />}
                                        onClick={() => {
                                            setMoreOpen(false);
                                            void triggerSpwSave(entry.war);
                                        }}
                                    >
                                        {t(Lang_TextType.TextType.B0260)}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="justify-start"
                                        leftIcon={<FolderOpen className="size-3.5" aria-hidden="true" />}
                                        onClick={() => {
                                            setMoreOpen(false);
                                            void triggerSpwLoad(entry.war);
                                        }}
                                    >
                                        {t(Lang_TextType.TextType.B0261)}
                                    </Button>
                                    {canShowSpwAiPause && (
                                        <Button type="button" variant="secondary" size="sm" className="justify-start" onClick={() => toggleSpwAiPaused(entry.war)}>
                                            {`${t(Lang_TextType.TextType.B1399)}: ${t(header.isAiPaused ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No)}`}
                                        </Button>
                                    )}
                                </div>
                            </Popover>
                        )}
                        <button
                            type="button"
                            data-war-hud-action="menu"
                            aria-label={t(Lang_TextType.TextType.B0155)}
                            onClick={() => openWarMenuPanel(entry)}
                            className={cn(dockBtnBase, "border-border-default bg-surface-2/95 text-text-primary")}
                        >
                            <Menu className="size-4" aria-hidden="true" />
                            {hasMenuRedDot && (
                                <span data-red-dot="war-menu" aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-status-error ring-1 ring-surface-1" />
                            )}
                        </button>
                    </>
                )}
            </nav>
        </section>
    );
}
