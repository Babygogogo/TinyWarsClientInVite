import { ChevronDown, ChevronUp, Coins, Users, Zap } from "lucide-react";
import {
    Cos_Constants,
    CoSkills_Constants,
    Lang_TextType,
    VisualAssets_ColorTokens,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { OnlineIndicator } from "../../primitives/Badge.tsx";
import { Popover } from "../../primitives/Popover.tsx";
import { cn } from "../../utils/cn.ts";
import { CoEyeThumbnail } from "./WarLiveSprites.tsx";
import type { WarPlayerRowData } from "./useWarPlayersData.ts";
import {
    getHudSurfaceEventHandlers,
    openCoListPanel,
    openWarUserProfile,
    type SupportedActiveWarEntry,
} from "./warHudActions.ts";

export interface WarPlayersPopoverProps {
    readonly entry: SupportedActiveWarEntry;
    readonly players: readonly WarPlayerRowData[];
    readonly turnIndex: number;
    readonly actionCount: number;
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
    readonly compact?: boolean;
    readonly side?: "bottom" | "top" | "left" | "right";
    readonly align?: "start" | "center" | "end";
}

function _formatEnergyCurrent(row: WarPlayerRowData): string {
    if (row.coUsingSkillType === CoSkills_Constants.SkillTypeId.Power) {
        return `${row.coEnergy}(P)`;
    }
    if (row.coUsingSkillType === CoSkills_Constants.SkillTypeId.SuperPower) {
        return `${row.coEnergy}(SP)`;
    }
    return `${row.coEnergy}`;
}

function _teamLetter(teamIndex: number): string {
    return String.fromCharCode("A".charCodeAt(0) + Math.max(0, teamIndex - 1));
}

export function WarPlayersPopover({
    entry,
    players,
    turnIndex,
    actionCount,
    open,
    onOpenChange,
    compact = false,
    side = "bottom",
    align = "end",
}: WarPlayersPopoverProps) {
    const { t } = useLang();
    const isReplay = (entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar");
    const gameConfig = entry.war.getGcData();
    const handlers = getHudSurfaceEventHandlers();
    const toggleLabel = open
        ? t(Lang_TextType.TextType.WarHudPlayersCollapse)
        : t(Lang_TextType.TextType.WarHudPlayersExpand);

    return (
        <Popover
            open={open}
            onOpenChange={onOpenChange}
            blocking
            side={side}
            align={align}
            panelId="WarHudPlayersPopover"
            className="tw-hud-surface w-[min(92vw,24rem)] max-w-none p-2"
            title={(
                <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-text-primary">
                        <Users className="size-3.5 text-text-secondary" aria-hidden="true" />
                        <span>{t(Lang_TextType.TextType.B0232)}</span>
                        <span className="tw-tabular font-mono text-xs text-text-muted">({players.length})</span>
                    </span>
                    <span
                        data-war-hud-players-turn-action="true"
                        aria-label={`${t(Lang_TextType.TextType.B0191)} ${turnIndex}, ${t(Lang_TextType.TextType.B0090)} ${actionCount}`}
                        title={`${t(Lang_TextType.TextType.B0191)} ${turnIndex} · ${t(Lang_TextType.TextType.B0090)} ${actionCount}`}
                        className="tw-tabular inline-flex shrink-0 items-center gap-1.5 rounded-control border border-border-subtle bg-surface-0/70 px-1.5 py-0.5 font-mono text-xs font-medium text-text-secondary"
                    >
                        <span data-war-hud-players-turn="true" className="text-text-primary">
                            {`T${turnIndex}`}
                        </span>
                        <span aria-hidden="true" className="text-text-muted">·</span>
                        <span data-war-hud-players-actions="true">
                            {`#${actionCount}`}
                        </span>
                    </span>
                </div>
            )}
            trigger={(
                <button
                    type="button"
                    data-war-hud-players-trigger="true"
                    aria-label={toggleLabel}
                    aria-expanded={open}
                    title={toggleLabel}
                    className={cn(
                        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-control border border-border-default bg-surface-2/90 px-2 text-xs font-medium text-text-primary",
                        "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        compact ? "h-7 px-1.5" : "h-8",
                    )}
                >
                    <Users className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                    <span className="tw-tabular font-mono">{players.length}</span>
                    {open
                        ? <ChevronUp className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                        : <ChevronDown className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />}
                </button>
            )}
        >
            <div
                data-war-hud-players-list="true"
                {...handlers}
                className="flex max-h-[60dvh] flex-col gap-1.5 overflow-y-auto pr-0.5"
            >
                {players.map(row => {
                    const skinVars = VisualAssets_ColorTokens.getForceSkinCssVars(row.skinId);
                    const isCopReady = (row.coPowerEnergy != null) && (row.coEnergy >= row.coPowerEnergy);
                    const isScopReady = (row.coSuperPowerEnergy != null) && (row.coEnergy >= row.coSuperPowerEnergy);
                    const displayName = row.userId != null
                        ? row.nickname
                        : t(Lang_TextType.TextType.B0607);

                    return (
                        <div
                            key={row.playerIndex}
                            data-war-player-row={row.playerIndex}
                            data-in-turn={row.isInTurn ? "true" : "false"}
                            style={{
                                ...skinVars,
                                borderLeftColor: "var(--tw-skin-primary)",
                                backgroundColor: row.isInTurn ? "var(--tw-skin-surface)" : undefined,
                                borderTopColor: row.isInTurn ? "var(--tw-skin-border)" : undefined,
                                borderRightColor: row.isInTurn ? "var(--tw-skin-border)" : undefined,
                                borderBottomColor: row.isInTurn ? "var(--tw-skin-border)" : undefined,
                            }}
                            className={cn(
                                "flex flex-col gap-1 rounded-control border border-border-subtle border-l-4 px-2 py-1.5",
                                !row.isInTurn && "bg-surface-1/90",
                                !row.isAlive && "opacity-60",
                            )}
                        >
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    data-war-player-co-btn={row.playerIndex}
                                    aria-label={t(Lang_TextType.TextType.B0140)}
                                    onClick={() => {
                                        onOpenChange(false);
                                        openCoListPanel(entry, row.playerIndex);
                                    }}
                                    className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                >
                                    <CoEyeThumbnail
                                        gameConfig={gameConfig}
                                        coId={row.coId}
                                        skinId={row.skinId}
                                        isAlive={row.isAlive}
                                        eyeHeight={compact ? 24 : 30}
                                    />
                                </button>
                                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                    <span className="tw-tabular shrink-0 rounded border border-border-default bg-surface-0/70 px-1 py-0.5 font-mono text-[11px] leading-none text-text-secondary">
                                        {`P${row.playerIndex}·${_teamLetter(row.teamIndex)}`}
                                    </span>
                                    {row.onlineStateId != null && (
                                        <OnlineIndicator stateId={row.onlineStateId} size="sm" />
                                    )}
                                    {row.userId != null ? (
                                        <button
                                            type="button"
                                            data-war-player-user-btn={row.userId}
                                            onClick={() => {
                                                onOpenChange(false);
                                                openWarUserProfile(row.userId!);
                                            }}
                                            className="min-w-0 cursor-pointer truncate text-left text-xs font-semibold text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                        >
                                            {displayName}
                                        </button>
                                    ) : (
                                        <span className="min-w-0 truncate text-xs font-semibold text-text-secondary">
                                            {displayName}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                                <span
                                    data-war-player-fund={row.playerIndex}
                                    title={t(Lang_TextType.TextType.Fund)}
                                    className="tw-tabular inline-flex items-center gap-1 font-mono text-accent-gold"
                                >
                                    <Coins
                                        data-war-player-fund-icon="true"
                                        className="size-3.5 shrink-0 text-accent-gold"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {row.isFundHiddenByFog
                                            ? "???? (+??)"
                                            : `${row.fund} (+${row.income})`}
                                    </span>
                                    {isReplay && !row.isFundHiddenByFog && (
                                        <span className="text-text-muted">{`· ${row.tileCount}`}</span>
                                    )}
                                </span>
                                <span
                                    data-war-player-energy={row.playerIndex}
                                    title={t(Lang_TextType.TextType.B0033)}
                                    className="tw-tabular inline-flex items-center gap-1 font-mono text-text-secondary"
                                >
                                    <Zap
                                        data-war-player-energy-icon="true"
                                        className={cn(
                                            "size-3.5 shrink-0",
                                            (isCopReady || isScopReady) ? "text-status-success" : "text-accent-gold",
                                        )}
                                        aria-hidden="true"
                                    />
                                    <span>{_formatEnergyCurrent(row)}</span>
                                    {row.coEnergyType !== Cos_Constants.EnergyTypeId.Trilogy && isReplay && (
                                        <span className="text-text-muted">{`Z:${row.coZoneRadius}`}</span>
                                    )}
                                    <span className="text-text-muted">/</span>
                                    <span className={cn(isCopReady && "font-semibold text-status-success")}>
                                        {row.coPowerEnergy ?? "--"}
                                    </span>
                                    <span className="text-text-muted">/</span>
                                    <span className={cn(isScopReady && "font-semibold text-status-success")}>
                                        {row.coSuperPowerEnergy ?? "--"}
                                    </span>
                                </span>
                                {isReplay && (
                                    <span className="tw-tabular font-mono text-text-secondary">
                                        {`${row.unitCount}u (${row.unitValue})`}
                                    </span>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </Popover>
    );
}
