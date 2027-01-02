import { useState, type RefObject } from "react";
import {
    ChevronRight,
    Clock,
    CloudSun,
    Coins,
    Eye,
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
    StepForward,
    Timer,
    Trophy,
    Users,
    Zap,
} from "lucide-react";
import {
    type AppSessions_WarHudStore,
    Cos_Constants,
    CoSkills_Constants,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    SingleCustomWars_War,
    SingleFreeWars_War,
    VisualAssets_ColorTokens,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import type { ViewportMode } from "../../hooks/useViewportMode.ts";
import { OnlineIndicator } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Popover } from "../../primitives/Popover.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { Tooltip } from "../../primitives/Tooltip.tsx";
import { cn } from "../../utils/cn.ts";
import { CoEyeThumbnail } from "./WarLiveSprites.tsx";
import { WarPlayersPopover } from "./WarPlayersPopover.tsx";
import type { WarPlayerRowData } from "./useWarPlayersData.ts";
import {
    cycleVisionTeam,
    getHudSurfaceEventHandlers,
    openCoListPanel,
    openReplayPauseTimePanel,
    openReplayProgressPanel,
    openReplayUnitListPanel,
    openScoreHelp,
    openTimerHelp,
    openWarChatPanel,
    openWarInfoPanel,
    openWarMenuPanel,
    openWeatherHelp,
    replayForwardAction,
    replayForwardEnd,
    replayForwardTurn,
    replayRewindAction,
    replayRewindBegin,
    replayRewindTurn,
    replayPlaySingleAction,
    replayTogglePlayPause,
    toggleReplayShowAllUnits,
    toggleSpwAiPaused,
    triggerSpwLoad,
    triggerSpwSave,
    type SupportedActiveWarEntry,
} from "./warHudActions.ts";

export interface WarHudTopBarProps {
    readonly topRef: RefObject<HTMLElement | null>;
    readonly entry: SupportedActiveWarEntry;
    readonly header: AppSessions_WarHudStore.WarHudHeaderSlice;
    readonly players: readonly WarPlayerRowData[];
    readonly mode: ViewportMode;
    readonly hasChatUnread: boolean;
    readonly hasMenuRedDot: boolean;
    readonly playersPopoverOpen: boolean;
    readonly onPlayersPopoverOpenChange: (open: boolean) => void;
}

function _formatEnergyLabel(header: AppSessions_WarHudStore.WarHudHeaderSlice): string {
    const curr = header.coEnergy ?? 0;
    if (header.coUsingSkillType === CoSkills_Constants.SkillTypeId.Power) {
        return `${curr}(P)`;
    }
    if (header.coUsingSkillType === CoSkills_Constants.SkillTypeId.SuperPower) {
        return `${curr}(SP)`;
    }
    return `${curr}`;
}

function _formatTimerColor(bootRestTime: number): string {
    if (bootRestTime >= 30 * 60) {
        return "text-text-primary";
    }
    if (bootRestTime >= 5 * 60) {
        return "text-status-warning";
    }
    return "text-status-error";
}

function _formatVisionLabel(
    visionTeamIndex: number | null,
    t: (type: Lang_TextType.TextType) => string,
): string {
    if (visionTeamIndex == null) {
        return t(Lang_TextType.TextType.B0890);
    }
    return Lang_Utils.getPlayerTeamName(visionTeamIndex) ?? Lang_Constants.UndefinedError;
}

export function WarHudTopBar({
    topRef,
    entry,
    header,
    players,
    mode,
    hasChatUnread,
    hasMenuRedDot,
    playersPopoverOpen,
    onPlayersPopoverOpenChange,
}: WarHudTopBarProps) {
    const { t } = useLang();
    const [replayMoreOpen, setReplayMoreOpen] = useState(false);

    const isShortLandscape = mode === "mobileLandscapeShort";
    const isPortraitMobile = mode === "mobilePortrait";
    const isReplay = (entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar");
    const isFullReplay = entry.kind === "ReplayWar";
    const canShowSpwAiPause = (entry.kind === "SinglePlayerWar")
        && ((entry.war instanceof SingleFreeWars_War.War) || (entry.war instanceof SingleCustomWars_War.War));

    const gameConfig = entry.war.getGcData();
    const activePlayer = players.find(p => p.playerIndex === header.playerIndexInTurn) ?? null;
    const activeSkinVars = VisualAssets_ColorTokens.getForceSkinCssVars(header.playerInTurnSkinId);
    const weatherIconKey = header.weatherTypeId != null
        ? (gameConfig.getWeatherCfg(header.weatherTypeId)?.getIcon() ?? null)
        : null;
    const isCopReady = (header.coEnergy != null) && (header.coPowerEnergy != null) && (header.coEnergy >= header.coPowerEnergy);
    const isScopReady = (header.coEnergy != null) && (header.coSuperPowerEnergy != null) && (header.coEnergy >= header.coSuperPowerEnergy);
    const energyIconClass = (isCopReady || isScopReady) ? "text-status-success" : "text-accent-gold";
    const isTrilogy = entry.war.getPlayerInTurn().getCoEnergyType() === Cos_Constants.EnergyTypeId.Trilogy;
    const handlers = getHudSurfaceEventHandlers();
    const replayProgress = header.replayProgress;

    const iconBtnSize = isShortLandscape ? "size-7" : "size-8";

    const renderReplayIconButtons = (compact: boolean) => {
        if (!isReplay || (replayProgress == null)) {
            return null;
        }
        const rwWar = entry.war;
        const btnClass = cn(
            "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2/90 text-text-primary",
            "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
            compact ? "size-7" : "size-8",
        );

        const wrapBtn = (
            label: string,
            shortcut: string,
            icon: React.ReactNode,
            onClick: () => void,
            variantClass?: string,
            testId?: string,
        ) => {
            const btn = (
                <button
                    type="button"
                    aria-label={label}
                    data-replay-btn={testId}
                    onClick={onClick}
                    className={cn(btnClass, variantClass)}
                >
                    {icon}
                </button>
            );
            if (isShortLandscape || isPortraitMobile) {
                return btn;
            }
            return (
                <Tooltip content={label} shortcutHint={shortcut} side="bottom">
                    {btn}
                </Tooltip>
            );
        };

        return (
            <div data-war-hud-replay-controls="true" className="flex shrink-0 items-center gap-1">
                {wrapBtn(
                    t(Lang_TextType.TextType.WarHudReplayBeginning),
                    "Alt+3",
                    <SkipBack className="size-3.5" aria-hidden="true" />,
                    () => replayRewindBegin(rwWar),
                    undefined,
                    "begin",
                )}
                {wrapBtn(
                    t(Lang_TextType.TextType.WarHudReplayPrevTurn),
                    "Alt+2",
                    <Rewind className="size-3.5" aria-hidden="true" />,
                    () => replayRewindTurn(rwWar),
                    undefined,
                    "prevTurn",
                )}
                {wrapBtn(
                    t(Lang_TextType.TextType.WarHudReplayPrevAction),
                    "Alt+1",
                    <ChevronRight className="size-3.5 rotate-180" aria-hidden="true" />,
                    () => replayRewindAction(rwWar),
                    undefined,
                    "prevAction",
                )}
                {wrapBtn(
                    replayProgress.isAutoReplay
                        ? t(Lang_TextType.TextType.WarHudReplayPause)
                        : t(Lang_TextType.TextType.WarHudReplayPlay),
                    "Space",
                    replayProgress.isAutoReplay
                        ? <Pause className="size-3.5" aria-hidden="true" />
                        : <Play className="size-3.5" aria-hidden="true" />,
                    () => replayTogglePlayPause(rwWar),
                    "border-accent-primary-hover bg-accent-primary text-accent-primary-text hover:bg-accent-primary-hover",
                    "playPause",
                )}
                {wrapBtn(
                    t(Lang_TextType.TextType.WarHudReplayStepAction),
                    "Shift+Space",
                    <StepForward className="size-3.5" aria-hidden="true" />,
                    () => replayPlaySingleAction(rwWar),
                    undefined,
                    "step",
                )}
                {wrapBtn(
                    t(Lang_TextType.TextType.WarHudReplayNextAction),
                    "1",
                    <ChevronRight className="size-3.5" aria-hidden="true" />,
                    () => replayForwardAction(rwWar),
                    undefined,
                    "nextAction",
                )}
                {wrapBtn(
                    t(Lang_TextType.TextType.WarHudReplayNextTurn),
                    "2",
                    <FastForward className="size-3.5" aria-hidden="true" />,
                    () => replayForwardTurn(rwWar),
                    undefined,
                    "nextTurn",
                )}
                {wrapBtn(
                    t(Lang_TextType.TextType.WarHudReplayEnd),
                    "3",
                    <SkipForward className="size-3.5" aria-hidden="true" />,
                    () => replayForwardEnd(rwWar),
                    undefined,
                    "end",
                )}
            </div>
        );
    };

    const renderWeatherButton = (compact: boolean) => (
        <button
            type="button"
            data-war-hud-weather-btn="true"
            aria-label={t(Lang_TextType.TextType.Weather)}
            title={t(Lang_TextType.TextType.Weather)}
            onClick={() => openWeatherHelp(entry.war)}
            className={cn(
                "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2/90 text-text-primary",
                "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                compact ? "size-7" : "size-8",
            )}
        >
            {weatherIconKey ? (
                <SpriteIcon
                    spriteKey={weatherIconKey}
                    width={compact ? 20 : 22}
                    height={compact ? 20 : 22}
                    pixelated
                    className="border-0 bg-transparent"
                />
            ) : (
                <CloudSun className="size-3.5 text-text-secondary" aria-hidden="true" />
            )}
        </button>
    );

    const renderVisionButton = (compact: boolean, showLabel: boolean) => {
        if (entry.kind === "SinglePlayerWar" || !header.canTickVisionTeamIndex) {
            return null;
        }
        const visionWar = entry.war;
        const label = _formatVisionLabel(header.visionTeamIndex, t);
        return (
            <button
                type="button"
                data-war-hud-vision-btn="true"
                aria-label={`${t(Lang_TextType.TextType.B0891)}: ${label}`}
                title={`${t(Lang_TextType.TextType.B0891)}: ${label}`}
                onClick={() => cycleVisionTeam(visionWar)}
                className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-control border border-border-default bg-surface-2/90 text-xs font-medium text-text-primary",
                    "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    compact ? "h-7 px-1.5" : "h-8 px-2",
                )}
            >
                <Eye className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                {showLabel && <span className="whitespace-nowrap">{label}</span>}
            </button>
        );
    };

    const renderChatButton = (compact: boolean) => (
        <button
            type="button"
            data-war-hud-chat-btn="true"
            aria-label={t(Lang_TextType.TextType.B0383)}
            title={t(Lang_TextType.TextType.B0383)}
            onClick={() => openWarChatPanel(entry)}
            className={cn(
                "relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2/90 text-text-primary",
                "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                compact ? "size-7" : "size-8",
            )}
        >
            <MessageSquare className="size-3.5" aria-hidden="true" />
            {hasChatUnread && (
                <span
                    data-red-dot="war-chat"
                    aria-hidden="true"
                    className="absolute right-0.5 top-0.5 size-2 rounded-full bg-status-error ring-1 ring-surface-1"
                />
            )}
        </button>
    );

    const coButton = (
        <button
            type="button"
            data-war-hud-co-btn="true"
            aria-label={t(Lang_TextType.TextType.B0140)}
            title={t(Lang_TextType.TextType.B0140)}
            onClick={() => openCoListPanel(entry, header.playerIndexInTurn)}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
            <CoEyeThumbnail
                gameConfig={gameConfig}
                coId={header.playerInTurnCoId}
                skinId={header.playerInTurnSkinId}
                isAlive={activePlayer?.isAlive ?? true}
                eyeHeight={isShortLandscape ? 24 : (isPortraitMobile ? 20 : 30)}
            />
        </button>
    );

    const modeBadge = (() => {
        if ((entry.kind === "MultiPlayerWar") && (header.bootRestTime != null)) {
            return (
                <button
                    type="button"
                    data-war-hud-timer-btn="true"
                    aria-label={t(Lang_TextType.TextType.B0188)}
                    onClick={openTimerHelp}
                    className={cn(
                        "tw-tabular inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-control border border-border-subtle bg-surface-0/65 px-1.5 font-mono text-xs",
                        isShortLandscape ? "h-6" : "h-7",
                        _formatTimerColor(header.bootRestTime),
                        "hover:border-border-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    )}
                >
                    <Timer className="size-3 shrink-0" aria-hidden="true" />
                    <span>{Lang_Utils.getTimeDurationText2(header.bootRestTime)}</span>
                </button>
            );
        }
        if ((entry.kind === "SinglePlayerWar") && (header.singlePlayerScore != null)) {
            return (
                <button
                    type="button"
                    data-war-hud-score-btn="true"
                    aria-label={t(Lang_TextType.TextType.B1114)}
                    onClick={openScoreHelp}
                    className={cn(
                        "tw-tabular inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-control border border-border-subtle bg-surface-0/65 px-1.5 font-mono text-xs text-accent-gold",
                        isShortLandscape ? "h-6" : "h-7",
                        "hover:border-border-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    )}
                >
                    <Trophy className="size-3 shrink-0" aria-hidden="true" />
                    <span>{header.singlePlayerScore}</span>
                </button>
            );
        }
        if (canShowSpwAiPause && !isPortraitMobile) {
            return (
                <button
                    type="button"
                    data-war-hud-ai-pause-btn="true"
                    aria-pressed={header.isAiPaused}
                    onClick={() => toggleSpwAiPaused(entry.war)}
                    className={cn(
                        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-control border px-1.5 text-xs font-medium",
                        isShortLandscape ? "h-6" : "h-7",
                        header.isAiPaused
                            ? "border-status-warning/60 bg-status-warning-subtle text-status-warning"
                            : "border-border-subtle bg-surface-2/80 text-text-secondary hover:border-border-default",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    )}
                >
                    <span className="whitespace-nowrap">
                        {isShortLandscape
                            ? (header.isAiPaused ? "AIⅡ" : "AI▶")
                            : `${t(Lang_TextType.TextType.B1399)}: ${t(header.isAiPaused ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No)}`}
                    </span>
                </button>
            );
        }
        return null;
    })();

    // =========================================================================
    // Mobile Portrait (375x812): Compact single-row top bar
    // =========================================================================
    if (isPortraitMobile) {
        return (
            <header
                ref={topRef}
                data-war-hud-topbar="true"
                data-war-hud-variant="mobilePortrait"
                {...handlers}
                style={{
                    ...activeSkinVars,
                    borderLeftColor: "var(--tw-skin-primary)",
                }}
                className="tw-hud-surface pointer-events-auto flex w-full shrink-0 items-center justify-between gap-1.5 border-x-0 border-t-0 border-l-4 pt-[calc(var(--tw-safe-top)+0.25rem)] pr-[calc(var(--tw-safe-right)+0.5rem)] pb-1 pl-[calc(var(--tw-safe-left)+0.5rem)]"
            >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    {coButton}
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 leading-tight">
                        <div
                            data-war-hud-portrait-meta="true"
                            className="flex min-w-0 items-center gap-1.5"
                        >
                            <span className="tw-tabular shrink-0 font-mono text-[11px] font-semibold text-text-primary">
                                {`T${header.turnIndex}`}
                            </span>
                            {isReplay && (replayProgress != null) ? (
                                <button
                                    type="button"
                                    data-war-hud-progress-btn="true"
                                    onClick={() => openReplayProgressPanel(entry.war)}
                                    className="tw-tabular shrink-0 cursor-pointer font-mono text-[11px] text-accent-gold"
                                >
                                    {`#${replayProgress.nextOperationId}/${replayProgress.totalOperationsCount}`}
                                </button>
                            ) : (
                                <>
                                    {(entry.kind === "MultiPlayerWar") && (header.bootRestTime != null) && (
                                        <span
                                            data-war-hud-portrait-timer="true"
                                            className={cn("tw-tabular shrink-0 font-mono text-[11px]", _formatTimerColor(header.bootRestTime))}
                                        >
                                            {Lang_Utils.getTimeDurationText2(header.bootRestTime)}
                                        </span>
                                    )}
                                    {(entry.kind === "SinglePlayerWar") && (header.singlePlayerScore != null) && (
                                        <span
                                            data-war-hud-portrait-score="true"
                                            className="tw-tabular shrink-0 font-mono text-[11px] text-accent-gold"
                                        >
                                            {header.singlePlayerScore}
                                        </span>
                                    )}
                                </>
                            )}
                        </div>
                        <div
                            data-war-hud-resources="true"
                            className="flex min-w-0 flex-col justify-center gap-0.5 leading-tight"
                        >
                            {!isReplay && (
                                <span
                                    data-war-hud-fund-row="true"
                                    title={t(Lang_TextType.TextType.Fund)}
                                    className="tw-tabular inline-flex min-w-0 items-center gap-1 font-mono text-[11px] font-medium text-accent-gold"
                                >
                                    <Coins
                                        data-war-hud-fund-icon="true"
                                        className="size-3 shrink-0 text-accent-gold"
                                        aria-hidden="true"
                                    />
                                    <span className="truncate">
                                        {header.isFundHiddenByFog ? "????" : `${header.fund}`}
                                        <span className="ml-0.5 text-text-muted">
                                            {header.isFundHiddenByFog ? "(+??)" : `(+${header.income})`}
                                        </span>
                                    </span>
                                </span>
                            )}
                            <span
                                data-war-hud-energy-row="true"
                                title={t(Lang_TextType.TextType.B0033)}
                                className="tw-tabular inline-flex min-w-0 items-center gap-1 font-mono text-[11px] text-text-secondary"
                            >
                                <Zap
                                    data-war-hud-energy-icon="true"
                                    className={cn("size-3 shrink-0", energyIconClass)}
                                    aria-hidden="true"
                                />
                                <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                                    <span>{_formatEnergyLabel(header)}</span>
                                    <span className="text-text-muted">/</span>
                                    <span className={cn(isCopReady && "font-semibold text-status-success")}>
                                        {header.coPowerEnergy ?? "--"}
                                    </span>
                                    <span className="text-text-muted">/</span>
                                    <span className={cn(isScopReady && "font-semibold text-status-success")}>
                                        {header.coSuperPowerEnergy ?? "--"}
                                    </span>
                                </span>
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                    {renderWeatherButton(true)}
                    {!isReplay && renderVisionButton(true, false)}
                    {renderChatButton(true)}
                    <WarPlayersPopover
                        entry={entry}
                        players={players}
                        turnIndex={header.turnIndex}
                        actionCount={header.executedOperationsCount}
                        open={playersPopoverOpen}
                        onOpenChange={onPlayersPopoverOpenChange}
                        compact
                        side="bottom"
                        align="end"
                    />
                </div>
            </header>
        );
    }

    // =========================================================================
    // Mobile Short Landscape (844x390): Ultra-thin single-row bar (36-40px)
    // =========================================================================
    if (isShortLandscape) {
        return (
            <header
                ref={topRef}
                data-war-hud-topbar="true"
                data-war-hud-variant="mobileLandscapeShort"
                {...handlers}
                style={{
                    ...activeSkinVars,
                    borderLeftColor: "var(--tw-skin-primary)",
                }}
                className="tw-hud-surface pointer-events-auto flex h-[calc(var(--tw-safe-top)+2.5rem)] min-h-10 w-full shrink-0 flex-nowrap items-center justify-between gap-1.5 overflow-hidden border-x-0 border-t-0 border-l-4 pt-[var(--tw-safe-top)] pr-[calc(var(--tw-safe-right)+0.5rem)] pl-[calc(var(--tw-safe-left)+0.5rem)]"
            >
                <div className="flex min-w-0 shrink items-center gap-2">
                    {coButton}
                    <span className="tw-tabular shrink-0 font-mono text-xs font-semibold text-text-primary">
                        {`T${header.turnIndex}`}
                    </span>
                    {!isReplay && (
                        <>
                            <div
                                data-war-hud-resources="true"
                                className="flex min-w-0 flex-col justify-center gap-0.5 leading-tight"
                            >
                                <span
                                    data-war-hud-fund-row="true"
                                    title={t(Lang_TextType.TextType.Fund)}
                                    className="tw-tabular inline-flex items-center gap-1 font-mono text-[11px] font-medium text-accent-gold"
                                >
                                    <Coins
                                        data-war-hud-fund-icon="true"
                                        className="size-3 shrink-0 text-accent-gold"
                                        aria-hidden="true"
                                    />
                                    <span className="whitespace-nowrap">
                                        {header.isFundHiddenByFog
                                            ? "???? (+??)"
                                            : `${header.fund} (+${header.income})`}
                                    </span>
                                </span>
                                <span
                                    data-war-hud-energy-row="true"
                                    title={t(Lang_TextType.TextType.B0033)}
                                    className="tw-tabular inline-flex items-center gap-1 font-mono text-[11px] text-text-secondary"
                                >
                                    <Zap
                                        data-war-hud-energy-icon="true"
                                        className={cn("size-3 shrink-0", energyIconClass)}
                                        aria-hidden="true"
                                    />
                                    <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                                        <span>{_formatEnergyLabel(header)}</span>
                                        <span className="text-text-muted">/</span>
                                        <span className={cn(isCopReady && "font-semibold text-status-success")}>
                                            {header.coPowerEnergy ?? "--"}
                                        </span>
                                        <span className="text-text-muted">/</span>
                                        <span className={cn(isScopReady && "font-semibold text-status-success")}>
                                            {header.coSuperPowerEnergy ?? "--"}
                                        </span>
                                    </span>
                                </span>
                            </div>
                            {modeBadge}
                        </>
                    )}
                    {isReplay && (replayProgress != null) && (
                        <button
                            type="button"
                            data-war-hud-progress-btn="true"
                            onClick={() => openReplayProgressPanel(entry.war)}
                            className="tw-tabular shrink-0 cursor-pointer rounded-control border border-border-subtle bg-surface-0/65 px-1.5 font-mono text-xs text-accent-gold"
                        >
                            {`#${replayProgress.nextOperationId}/${replayProgress.totalOperationsCount}`}
                        </button>
                    )}
                </div>

                {isReplay && renderReplayIconButtons(true)}

                <div className="flex shrink-0 items-center gap-1">
                    {renderWeatherButton(true)}
                    {!isReplay && renderVisionButton(true, false)}
                    {renderChatButton(true)}
                    <WarPlayersPopover
                        entry={entry}
                        players={players}
                        turnIndex={header.turnIndex}
                        actionCount={header.executedOperationsCount}
                        open={playersPopoverOpen}
                        onOpenChange={onPlayersPopoverOpenChange}
                        compact
                        side="bottom"
                        align="end"
                    />
                    {isReplay && (replayProgress != null) && (
                        <Popover
                            open={replayMoreOpen}
                            onOpenChange={setReplayMoreOpen}
                            side="bottom"
                            align="end"
                            blocking={false}
                            panelId="WarHudReplayMorePopover"
                            className="tw-hud-surface w-60 p-2"
                            title={t(Lang_TextType.TextType.WarHudMoreActions)}
                            trigger={(
                                <button
                                    type="button"
                                    aria-label={t(Lang_TextType.TextType.WarHudMoreActions)}
                                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2/90 text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                >
                                    <MoreHorizontal className="size-3.5" aria-hidden="true" />
                                </button>
                            )}
                        >
                            <div {...handlers} className="flex flex-col gap-1">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="justify-start"
                                    leftIcon={<Clock className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        setReplayMoreOpen(false);
                                        openReplayPauseTimePanel(entry.war);
                                    }}
                                >
                                    {`${t(Lang_TextType.TextType.B0846)}: ${replayProgress.pauseTimeMs}${t(Lang_TextType.TextType.B1290)}`}
                                </Button>
                                {isFullReplay && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="justify-start"
                                        leftIcon={<Users className="size-3.5" aria-hidden="true" />}
                                        onClick={() => toggleReplayShowAllUnits(entry.war)}
                                    >
                                        {`${t(Lang_TextType.TextType.B1175)}: ${t(replayProgress.isShowAllUnits ? Lang_TextType.TextType.B0120 : Lang_TextType.TextType.B1174)}`}
                                    </Button>
                                )}
                                {header.canTickVisionTeamIndex && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="justify-start"
                                        leftIcon={<Eye className="size-3.5" aria-hidden="true" />}
                                        onClick={() => cycleVisionTeam(entry.war)}
                                    >
                                        {`${t(Lang_TextType.TextType.B0891)}: ${_formatVisionLabel(header.visionTeamIndex, t)}`}
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="justify-start"
                                    leftIcon={<List className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        setReplayMoreOpen(false);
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
                                        setReplayMoreOpen(false);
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
                                        setReplayMoreOpen(false);
                                        openWarMenuPanel(entry);
                                    }}
                                >
                                    {t(Lang_TextType.TextType.B0155)}
                                </Button>
                            </div>
                        </Popover>
                    )}
                    {isReplay && (
                        <button
                            type="button"
                            aria-label={t(Lang_TextType.TextType.B0155)}
                            onClick={() => openWarMenuPanel(entry)}
                            className={cn(
                                "relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2/90 text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                iconBtnSize,
                            )}
                        >
                            <Menu className="size-3.5" aria-hidden="true" />
                            {hasMenuRedDot && (
                                <span
                                    data-red-dot="war-menu"
                                    aria-hidden="true"
                                    className="absolute right-0.5 top-0.5 size-2 rounded-full bg-status-error ring-1 ring-surface-1"
                                />
                            )}
                        </button>
                    )}
                </div>
            </header>
        );
    }

    // =========================================================================
    // Desktop / Tablet (>= 640px, height > 500px)
    // =========================================================================
    return (
        <header
            ref={topRef}
            data-war-hud-topbar="true"
            data-war-hud-variant={mode}
            {...handlers}
            style={{
                ...activeSkinVars,
                borderLeftColor: "var(--tw-skin-primary)",
                backgroundColor: "var(--tw-surface-hud)",
            }}
            className="tw-hud-surface pointer-events-auto flex min-h-12 w-full shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-x-0 border-t-0 border-l-4 pt-[calc(var(--tw-safe-top)+0.375rem)] pr-[calc(var(--tw-safe-right)+0.75rem)] pb-1.5 pl-[calc(var(--tw-safe-left)+0.75rem)]"
        >
            {/* Active turn player summary */}
            <div
                data-war-hud-player-summary="true"
                style={{ backgroundColor: "var(--tw-skin-surface)" }}
                className="flex min-w-0 items-center gap-2.5 rounded-control border border-border-subtle px-2 py-1"
            >
                {coButton}
                <div className="flex min-w-0 flex-col justify-center gap-0.5 leading-tight">
                    <span className="tw-tabular whitespace-nowrap font-mono text-xs font-semibold text-text-primary">
                        {`${t(Lang_TextType.TextType.B0191)} ${header.turnIndex}`}
                    </span>
                    <div className="flex min-w-0 items-center gap-1.5">
                        {activePlayer?.onlineStateId != null && (
                            <OnlineIndicator stateId={activePlayer.onlineStateId} size="sm" />
                        )}
                        <span className="min-w-0 max-w-32 truncate text-xs font-semibold text-text-primary">
                            {activePlayer?.userId != null
                                ? activePlayer.nickname
                                : t(Lang_TextType.TextType.B0607)}
                        </span>
                    </div>
                </div>
                <div
                    data-war-hud-resources="true"
                    className="flex shrink-0 flex-col justify-center gap-0.5 border-l border-border-subtle/80 pl-2.5 leading-tight"
                >
                    {!isReplay && (
                        <div
                            data-war-hud-fund-row="true"
                            title={t(Lang_TextType.TextType.Fund)}
                            className="tw-tabular inline-flex items-center gap-1 font-mono text-xs font-medium text-accent-gold"
                        >
                            <Coins
                                data-war-hud-fund-icon="true"
                                className="size-3.5 shrink-0 text-accent-gold"
                                aria-hidden="true"
                            />
                            <span className="whitespace-nowrap">
                                {header.isFundHiddenByFog
                                    ? "???? (+??)"
                                    : `${header.fund} (+${header.income})`}
                            </span>
                        </div>
                    )}
                    <button
                        type="button"
                        data-war-hud-energy-row="true"
                        title={t(Lang_TextType.TextType.B0033)}
                        onClick={() => openCoListPanel(entry, header.playerIndexInTurn)}
                        className="tw-tabular inline-flex cursor-pointer items-center gap-1 rounded-sm font-mono text-xs text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    >
                        <Zap
                            data-war-hud-energy-icon="true"
                            className={cn("size-3.5 shrink-0", energyIconClass)}
                            aria-hidden="true"
                        />
                        <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                            <span>{_formatEnergyLabel(header)}</span>
                            <span className="text-text-muted">/</span>
                            <span className={cn(isCopReady && "font-semibold text-status-success")}>
                                {header.coPowerEnergy ?? "--"}
                            </span>
                            <span className="text-text-muted">/</span>
                            <span className={cn(isScopReady && "font-semibold text-status-success")}>
                                {header.coSuperPowerEnergy ?? "--"}
                            </span>
                            {(!isTrilogy || (header.coZoneEnergy != null)) && (
                                <span className="ml-0.5 text-text-muted">
                                    {`Z:${header.coZoneEnergy ?? (activePlayer?.coZoneRadius ?? "--")}`}
                                </span>
                            )}
                        </span>
                    </button>
                </div>
            </div>

            {/* Center: mode status OR replay controls */}
            {isReplay && (replayProgress != null) ? (
                <div className="flex flex-wrap items-center gap-1.5">
                    {renderReplayIconButtons(false)}
                    <button
                        type="button"
                        data-war-hud-progress-btn="true"
                        onClick={() => openReplayProgressPanel(entry.war)}
                        className="tw-tabular inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-control border border-border-default bg-surface-2/90 px-2 font-mono text-xs text-accent-gold hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    >
                        <span>{t(Lang_TextType.TextType.B0090)}</span>
                        <span>{`${replayProgress.nextOperationId}/${replayProgress.totalOperationsCount}`}</span>
                    </button>
                    <button
                        type="button"
                        data-war-hud-pause-time-btn="true"
                        onClick={() => openReplayPauseTimePanel(entry.war)}
                        className="tw-tabular inline-flex h-8 cursor-pointer items-center gap-1 rounded-control border border-border-default bg-surface-2/90 px-2 font-mono text-xs text-text-secondary hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    >
                        <Clock className="size-3.5" aria-hidden="true" />
                        <span>{`${replayProgress.pauseTimeMs}${t(Lang_TextType.TextType.B1290)}`}</span>
                    </button>
                    {isFullReplay && (
                        <button
                            type="button"
                            data-war-hud-show-units-btn="true"
                            onClick={() => toggleReplayShowAllUnits(entry.war)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-control border border-border-default bg-surface-2/90 px-2 text-xs text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                        >
                            <span>{t(replayProgress.isShowAllUnits ? Lang_TextType.TextType.B0120 : Lang_TextType.TextType.B1174)}</span>
                        </button>
                    )}
                </div>
            ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                    {modeBadge}
                    {entry.kind === "SinglePlayerWar" && (
                        <>
                            <button
                                type="button"
                                data-war-hud-save-btn="true"
                                onClick={() => {
                                    void triggerSpwSave(entry.war);
                                }}
                                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-control border border-border-default bg-surface-2/90 px-2 text-xs font-medium text-text-primary hover:border-border-strong hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                            >
                                <Save className="size-3.5 text-text-secondary" aria-hidden="true" />
                                <span>{t(Lang_TextType.TextType.B0260)}</span>
                            </button>
                            <button
                                type="button"
                                data-war-hud-load-btn="true"
                                onClick={() => {
                                    void triggerSpwLoad(entry.war);
                                }}
                                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-control border border-border-default bg-surface-2/90 px-2 text-xs font-medium text-text-primary hover:border-border-strong hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                            >
                                <FolderOpen className="size-3.5 text-text-secondary" aria-hidden="true" />
                                <span>{t(Lang_TextType.TextType.B0261)}</span>
                            </button>
                        </>
                    )}
                </div>
            )}

            {/* Right: utility tools & players list popover */}
            <div className="flex shrink-0 items-center gap-1.5">
                {renderWeatherButton(false)}
                {renderVisionButton(false, true)}
                {renderChatButton(false)}
                <WarPlayersPopover
                    entry={entry}
                    players={players}
                    turnIndex={header.turnIndex}
                    actionCount={header.executedOperationsCount}
                    open={playersPopoverOpen}
                    onOpenChange={onPlayersPopoverOpenChange}
                    side="bottom"
                    align="end"
                />
            </div>
        </header>
    );
}
