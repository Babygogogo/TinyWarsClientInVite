import { useRef, useState } from "react";
import {
    AppSessions_ActiveWarStore,
    AppSessions_WarHudStore,
} from "../../../internal.ts";
import { reactWarUiBridge } from "../../bridge/ReactWarUiBridge.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { cn } from "../../utils/cn.ts";
import { WarDamagePreviewOverlay } from "./WarDamagePreviewOverlay.tsx";
import { WarHudLeftRail, WarHudRightRail } from "./WarHudActionRails.tsx";
import { WarHudBriefCard } from "./WarHudBriefCard.tsx";
import { WarHudMobileDock } from "./WarHudMobileDock.tsx";
import { WarHudOverlaysInline } from "./WarHudOverlaysInline.tsx";
import { WarHudRetractControls } from "./WarHudRetractControls.tsx";
import { WarHudTopBar } from "./WarHudTopBar.tsx";
import { WarProduceUnitOverlay } from "./WarProduceUnitOverlay.tsx";
import { WarUnitActionsOverlay } from "./WarUnitActionsOverlay.tsx";
import { useWarBoardCoexistence, useWarSafeAreaInsets } from "./useWarBoardCoexistence.ts";
import {
    useMpwTalentDrawAutoOpen,
    useWarChatUnread,
    useWarMenuRedDot,
    useWarPlayersData,
    useWarSpriteSyncRevision,
} from "./useWarPlayersData.ts";
import type { SupportedActiveWarEntry } from "./warHudActions.ts";

const _activeWarStoreAdapter = {
    getSnapshot: () => AppSessions_ActiveWarStore.getSnapshot(),
    subscribe: (listener: AppSessions_ActiveWarStore.ActiveWarListener) => (
        AppSessions_ActiveWarStore.subscribe(listener)
    ),
};

const _warHudStoreAdapter = {
    getSnapshot: () => AppSessions_WarHudStore.getSnapshot(),
    subscribe: (listener: AppSessions_WarHudStore.WarHudListener) => (
        AppSessions_WarHudStore.subscribe(listener)
    ),
};

function _narrowSupportedEntry(
    entry: ReturnType<typeof AppSessions_ActiveWarStore.getActiveWar>,
): SupportedActiveWarEntry | null {
    if ((entry == null) || (entry.kind === "MapEditorWar")) {
        return null;
    }
    return entry;
}

export function WarHudPage() {
    const rawActiveWar = useExternalStoreSelector(_activeWarStoreAdapter, s => s.activeWar);
    const hudSnapshot = useExternalStoreSelector(_warHudStoreAdapter, s => s);
    const manualUnitActions = useExternalStoreSelector(reactWarUiBridge, s => s.manualUnitActions);
    const manualDamagePreview = useExternalStoreSelector(reactWarUiBridge, s => s.manualDamagePreview);
    const manualProduceUnit = useExternalStoreSelector(reactWarUiBridge, s => s.manualProduceUnit);
    const { mode } = useViewportMode();
    const [playersPopoverOpen, setPlayersPopoverOpen] = useState(false);
    const [unitsExpanded, setUnitsExpanded] = useState(true);
    const handleToggleUnitsExpanded = (): void => {
        setUnitsExpanded(prev => !prev);
    };
    const waitingMpwTalentDrawRef = useRef(false);

    const topRef = useRef<HTMLElement | null>(null);
    const rightRef = useRef<HTMLElement | null>(null);
    const retractRef = useRef<HTMLDivElement | null>(null);
    const bottomRef = useRef<HTMLElement | null>(null);
    const leftRef = useRef<HTMLElement | null>(null);

    const entry = _narrowSupportedEntry(rawActiveWar);
    const hasChatUnread = useWarChatUnread();
    const hasMenuRedDot = useWarMenuRedDot(entry);
    const spriteSyncRevision = useWarSpriteSyncRevision(entry?.war ?? null);
    const players = useWarPlayersData(entry, hudSnapshot.revision, playersPopoverOpen);

    useWarBoardCoexistence();
    useMpwTalentDrawAutoOpen(entry, waitingMpwTalentDrawRef);

    const isPortraitMobile = mode === "mobilePortrait";
    const isShortLandscape = mode === "mobileLandscapeShort";
    const sideActions = hudSnapshot.sideActions;
    const header = hudSnapshot.header;

    const layoutKey = [
        mode,
        entry?.kind ?? "none",
        sideActions?.showCop ? 1 : 0,
        sideActions?.showScop ? 1 : 0,
        sideActions?.showTalentDraw ? 1 : 0,
        (sideActions?.mainTaskObjectives.length ?? 0) + (sideActions?.subTaskObjectives.length ?? 0),
        sideActions?.showRetractButtons ? 1 : 0,
        sideActions?.showCancel ? 1 : 0,
        sideActions?.showEndTurn ? 1 : 0,
        hudSnapshot.actionPlanner?.showIgnoreAlly ? 1 : 0,
        hudSnapshot.actionPlanner?.showIgnoreEnemy ? 1 : 0,
        hudSnapshot.cursorBrief?.gridIndex != null ? 1 : 0,
        hudSnapshot.cursorBrief?.units.length ?? 0,
        unitsExpanded ? 1 : 0,
    ].join("|");

    const safeAreaInsets = useWarSafeAreaInsets(
        {
            topRef,
            rightRef: isPortraitMobile ? undefined : rightRef,
            extraRightRef: isPortraitMobile ? undefined : retractRef,
            bottomRef,
            extraBottomRef: isPortraitMobile ? undefined : retractRef,
            leftRef: isPortraitMobile ? undefined : leftRef,
        },
        layoutKey,
        4,
    );

    const showBottomRightRetract = !isPortraitMobile && (entry?.kind === "SinglePlayerWar") && !!sideActions?.showRetractButtons;

    const unitActionsEntry = hudSnapshot.overlays.unitActions ?? manualUnitActions;
    const damagePreviewEntry = hudSnapshot.overlays.damagePreview ?? manualDamagePreview;
    const produceUnitEntry = hudSnapshot.overlays.produceUnit ?? manualProduceUnit;

    if ((entry == null) || (header == null) || (sideActions == null)) {
        return (
            <div
                data-war-hud-root="true"
                data-war-hud-state="empty"
                className="pointer-events-none h-full w-full overflow-hidden"
            />
        );
    }

    return (
        <div
            data-war-hud-root="true"
            data-war-kind={entry.kind}
            data-viewport-mode={mode}
            className="pointer-events-none relative flex h-full w-full flex-col overflow-hidden select-none"
        >
            {/* Top bar */}
            <WarHudTopBar
                topRef={topRef}
                entry={entry}
                header={header}
                players={players}
                mode={mode}
                hasChatUnread={hasChatUnread}
                hasMenuRedDot={hasMenuRedDot}
                playersPopoverOpen={playersPopoverOpen}
                onPlayersPopoverOpenChange={setPlayersPopoverOpen}
            />

            {isPortraitMobile ? (
                <>
                    {/* Middle free board area with inline banners */}
                    <div className="pointer-events-none relative flex min-h-0 flex-1 flex-col overflow-hidden">
                        <WarHudOverlaysInline
                            entry={entry}
                            persistentTextLines={hudSnapshot.persistentTextLines}
                            actionPlanner={hudSnapshot.actionPlanner}
                            showIgnorePill={false}
                        />
                    </div>

                    {/* Mobile portrait single-hand Dock */}
                    <WarHudMobileDock
                        bottomRef={bottomRef}
                        entry={entry}
                        header={header}
                        sideActions={sideActions}
                        cursorBrief={hudSnapshot.cursorBrief}
                        actionPlanner={hudSnapshot.actionPlanner}
                        spriteSyncRevision={spriteSyncRevision}
                        hasChatUnread={hasChatUnread}
                        hasMenuRedDot={hasMenuRedDot}
                        waitingMpwTalentDrawRef={waitingMpwTalentDrawRef}
                        unitsExpanded={unitsExpanded}
                        onToggleUnitsExpanded={handleToggleUnitsExpanded}
                    />
                </>
            ) : (
                <div
                    data-war-hud-workspace="true"
                    className="pointer-events-none relative min-h-0 flex-1 overflow-hidden"
                >
                    {/* Top-center inline overlay layer (decoupled from side rails) */}
                    <div
                        data-war-hud-inline-layer="true"
                        className={cn(
                            "pointer-events-none absolute inset-x-0 top-0 z-10",
                            isShortLandscape && "pl-[calc(var(--tw-safe-left)+4rem)] pr-[calc(var(--tw-safe-right)+4rem)]",
                        )}
                    >
                        <WarHudOverlaysInline
                            entry={entry}
                            persistentTextLines={hudSnapshot.persistentTextLines}
                            actionPlanner={hudSnapshot.actionPlanner}
                            showIgnorePill
                        />
                    </div>

                    {/* Left column: left contextual rail + bottom-left brief card stack */}
                    <div
                        data-war-hud-left-column="true"
                        className="pointer-events-none absolute inset-y-0 left-0 flex max-w-full flex-col items-start justify-between gap-1.5"
                    >
                        {isShortLandscape ? (
                            <WarHudLeftRail
                                leftRef={leftRef}
                                entry={entry}
                                sideActions={sideActions}
                                mode={mode}
                                waitingMpwTalentDrawRef={waitingMpwTalentDrawRef}
                            />
                        ) : (
                            <div className="pointer-events-none flex min-h-0 flex-1 flex-col items-start justify-center py-1">
                                <WarHudLeftRail
                                    leftRef={leftRef}
                                    entry={entry}
                                    sideActions={sideActions}
                                    mode={mode}
                                    waitingMpwTalentDrawRef={waitingMpwTalentDrawRef}
                                />
                            </div>
                        )}

                        <WarHudBriefCard
                            bottomRef={bottomRef}
                            entry={entry}
                            cursorBrief={hudSnapshot.cursorBrief}
                            spriteSyncRevision={spriteSyncRevision}
                            mini={isShortLandscape}
                            unitsExpanded={unitsExpanded}
                            onToggleUnitsExpanded={handleToggleUnitsExpanded}
                        />
                    </div>

                    {/* Independent right column: quick action rail (+ bottom-right retract controls for SinglePlayerWar) */}
                    <div
                        data-war-hud-right-column="true"
                        className={cn(
                            "pointer-events-none absolute inset-y-0 right-0 flex max-h-full flex-col items-end",
                            showBottomRightRetract
                                ? "justify-between gap-1.5"
                                : "justify-center py-1 pb-[calc(var(--tw-safe-bottom)+0.25rem)]",
                        )}
                    >
                        {showBottomRightRetract && (entry.kind === "SinglePlayerWar") ? (
                            <>
                                <div className="pointer-events-none flex min-h-0 flex-1 flex-col items-end justify-center py-1">
                                    <WarHudRightRail
                                        rightRef={rightRef}
                                        entry={entry}
                                        sideActions={sideActions}
                                        header={header}
                                        mode={mode}
                                        hasMenuRedDot={hasMenuRedDot}
                                    />
                                </div>
                                <WarHudRetractControls
                                    containerRef={retractRef}
                                    war={entry.war}
                                    canUndo={sideActions.canUndo}
                                    canRedo={sideActions.canRedo}
                                    mode={mode}
                                    className="mt-auto shrink-0 pb-[calc(var(--tw-safe-bottom)+0.125rem)] pr-[calc(var(--tw-safe-right)+0.5rem)]"
                                />
                            </>
                        ) : (
                            <WarHudRightRail
                                rightRef={rightRef}
                                entry={entry}
                                sideActions={sideActions}
                                header={header}
                                mode={mode}
                                hasMenuRedDot={hasMenuRedDot}
                            />
                        )}
                    </div>
                </div>
            )}

            {/* High-frequency board-anchored situational overlays (0ms instant show, D1.8 / D2.4) */}
            {unitActionsEntry != null && (
                <WarUnitActionsOverlay
                    openData={unitActionsEntry.openData}
                    revision={unitActionsEntry.revision}
                    safeArea={safeAreaInsets}
                    spriteSyncRevision={spriteSyncRevision}
                />
            )}
            {damagePreviewEntry != null && (
                <WarDamagePreviewOverlay
                    openData={damagePreviewEntry.openData}
                    actionPlanner={hudSnapshot.actionPlanner}
                    cursorBrief={hudSnapshot.cursorBrief}
                    safeArea={safeAreaInsets}
                    spriteSyncRevision={spriteSyncRevision}
                />
            )}

            {/* Unit production adaptive overlay (D2.5) */}
            <WarProduceUnitOverlay
                openData={produceUnitEntry?.openData ?? null}
                revision={produceUnitEntry?.revision ?? 0}
                spriteSyncRevision={spriteSyncRevision}
                onManualClose={() => {
                    if (manualProduceUnit != null) {
                        reactWarUiBridge.closeManualProduceUnit();
                    }
                }}
            />
        </div>
    );
}
