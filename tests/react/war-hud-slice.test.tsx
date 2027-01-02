import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    ActionPlanners_Constants,
    AppSessions_ActiveWarStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AppSessions_WarHudStore,
    AuxiliaryTypes_GridIndex,
    Chat_Store,
    CoSkills_Constants,
    Cos_Constants,
    Helpers_InputGate,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_TextType,
    Notifications_Dispatcher,
    Players_Constants,
    Stages_DomHost,
    Turns_Constants,
    UiBridges_BoardCameraBridge,
    UiBridges_BoardViewFactory,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Units_Constants,
    Users_Model,
    WarTypes_Constants,
    type BaseWar_Model_War,
} from "../../src/internal.ts";
import { WebGlRecoveryOverlay } from "../../src/react/bridge/WebGlRecoveryOverlay.tsx";
import { ChatOverlay } from "../../src/react/features/chat/ChatOverlay.tsx";
import { WarHudPage } from "../../src/react/features/warHud/WarHudPage.tsx";
import { MainRouteView } from "../../src/react/shell/MainRouteView.tsx";
import { WAR_HUD_SLICE_ID, installWarHudSlice } from "../../src/react/shell/warHudRegistration.ts";

function seedWarHudText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0033, "Energy"],
        [Lang_TextType.TextType.B0036, "End Turn"],
        [Lang_TextType.TextType.B0050, "Wait"],
        [Lang_TextType.TextType.B0077, "Deal"],
        [Lang_TextType.TextType.B0078, "Take"],
        [Lang_TextType.TextType.B0079, "Cost"],
        [Lang_TextType.TextType.B0090, "Actions"],
        [Lang_TextType.TextType.B0120, "All"],
        [Lang_TextType.TextType.B0140, "CO Info"],
        [Lang_TextType.TextType.B0142, "Power"],
        [Lang_TextType.TextType.B0144, "S-Power"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0155, "Menu"],
        [Lang_TextType.TextType.B0188, "Boot Timer"],
        [Lang_TextType.TextType.B0191, "Turn"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0223, "War Info"],
        [Lang_TextType.TextType.B0232, "Players"],
        [Lang_TextType.TextType.B0260, "Save Game"],
        [Lang_TextType.TextType.B0261, "Load Game"],
        [Lang_TextType.TextType.B0267, "Detailed Info"],
        [Lang_TextType.TextType.B0334, "Base Damage Chart"],
        [Lang_TextType.TextType.B0383, "Chat"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0607, "A.I."],
        [Lang_TextType.TextType.B0676, "Online"],
        [Lang_TextType.TextType.B0677, "Offline"],
        [Lang_TextType.TextType.B0685, "Idle Unit"],
        [Lang_TextType.TextType.B0686, "Idle Tile"],
        [Lang_TextType.TextType.B0691, "Build"],
        [Lang_TextType.TextType.B0828, "Damage Calculator"],
        [Lang_TextType.TextType.B0846, "Pause Time"],
        [Lang_TextType.TextType.B0890, "Auto"],
        [Lang_TextType.TextType.B0891, "POV"],
        [Lang_TextType.TextType.B0896, "No available units"],
        [Lang_TextType.TextType.B0923, "Undo"],
        [Lang_TextType.TextType.B0924, "Redo"],
        [Lang_TextType.TextType.B0954, "Production"],
        [Lang_TextType.TextType.B1114, "Score"],
        [Lang_TextType.TextType.B1174, "In Vision Only"],
        [Lang_TextType.TextType.B1175, "Show Units"],
        [Lang_TextType.TextType.B1217, "Main Objective"],
        [Lang_TextType.TextType.B1220, "Secondary Objective"],
        [Lang_TextType.TextType.B1290, "ms"],
        [Lang_TextType.TextType.B1297, "Ignore Obstructive Units"],
        [Lang_TextType.TextType.B1298, "Ally"],
        [Lang_TextType.TextType.B1299, "Enemy"],
        [Lang_TextType.TextType.B1399, "A.I. Paused"],
        [Lang_TextType.TextType.B1480, "Objectives"],
        [Lang_TextType.TextType.F0138, "Remaining %s"],
        [Lang_TextType.TextType.Fund, "Fund"],
        [Lang_TextType.TextType.Yes, "Yes"],
        [Lang_TextType.TextType.No, "No"],
        [Lang_TextType.TextType.Weather, "Weather"],
        [Lang_TextType.TextType.TalentDraw, "Talent Draw"],
        [Lang_TextType.TextType.WebGlContextLostHint, "Restoring battlefield rendering..."],
        [Lang_TextType.TextType.WebGlContextUnrecoverableTitle, "Rendering Interrupted"],
        [Lang_TextType.TextType.WebGlContextUnrecoverableDesc, "Context lost permanently."],
        [Lang_TextType.TextType.RefreshToRecover, "Refresh to Recover"],
        [Lang_TextType.TextType.LoadingInterfaceModule, "Loading..."],
        [Lang_TextType.TextType.WarHudPlayersExpand, "Expand Players"],
        [Lang_TextType.TextType.WarHudPlayersCollapse, "Collapse Players"],
        [Lang_TextType.TextType.WarHudMoreActions, "More Actions"],
        [Lang_TextType.TextType.WarHudReplayBeginning, "Jump to Start"],
        [Lang_TextType.TextType.WarHudReplayPrevTurn, "Previous Turn"],
        [Lang_TextType.TextType.WarHudReplayPrevAction, "Previous Action"],
        [Lang_TextType.TextType.WarHudReplayPlay, "Play"],
        [Lang_TextType.TextType.WarHudReplayPause, "Pause"],
        [Lang_TextType.TextType.WarHudReplayStepAction, "Step Action"],
        [Lang_TextType.TextType.WarHudReplayNextAction, "Next Action"],
        [Lang_TextType.TextType.WarHudReplayNextTurn, "Next Turn"],
        [Lang_TextType.TextType.WarHudReplayEnd, "Jump to End"],
        [Lang_TextType.TextType.WarHudReplayProgress, "Replay Progress"],
        [Lang_TextType.TextType.WarHudUnitList, "Unit List"],
        [Lang_TextType.TextType.WarHudTileBrief, "Tile Brief"],
        [Lang_TextType.TextType.WarHudUnitBrief, "Unit Brief"],
        [Lang_TextType.TextType.WarHudLoadedUnits, "Loaded Units"],
        [Lang_TextType.TextType.ChatInputPlaceholder, "Type a message..."],
        [Lang_TextType.TextType.B0382, "Send"],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

interface MockWarBundle {
    readonly war: BaseWar_Model_War.War;
    readonly state: {
        turnIndex: number;
        executedOperationsCount: number;
        plannerStateId: ActionPlanners_Constants.StateId;
        isIgnoreAlly: boolean;
        isIgnoreEnemyAttack: boolean;
        isIgnoreEnemyMove: boolean;
        isAutoReplay: boolean;
        isShowAllUnits: boolean;
        visionTeamIndex: number | null;
        persistentText: string;
        isFoggy: boolean;
    };
    readonly setIgnoreAlly: ReturnType<typeof vi.fn>;
    readonly setIgnoreEnemyAttack: ReturnType<typeof vi.fn>;
    readonly setIgnoreEnemyMove: ReturnType<typeof vi.fn>;
    readonly tickVisionTeamIndex: ReturnType<typeof vi.fn>;
}

function createMockWar(options?: {
    readonly kind?: "MultiPlayerWar" | "SinglePlayerWar" | "ReplayWar" | "HalfwayReplayWar";
    readonly isFoggy?: boolean;
    readonly persistentText?: string;
    readonly plannerStateId?: ActionPlanners_Constants.StateId;
    readonly turnIndex?: number;
    readonly executedOperationsCount?: number;
}): MockWarBundle {
    const state = {
        turnIndex: options?.turnIndex ?? 3,
        executedOperationsCount: options?.executedOperationsCount ?? 12,
        plannerStateId: options?.plannerStateId ?? ActionPlanners_Constants.StateId.Idle,
        isIgnoreAlly: false,
        isIgnoreEnemyAttack: false,
        isIgnoreEnemyMove: false,
        isAutoReplay: false,
        isShowAllUnits: false,
        visionTeamIndex: null as number | null,
        persistentText: options?.persistentText ?? "",
        isFoggy: options?.isFoggy ?? false,
    };

    const setIgnoreAlly = vi.fn((v: boolean) => {
        state.isIgnoreAlly = v;
    });
    const setIgnoreEnemyAttack = vi.fn((v: boolean) => {
        state.isIgnoreEnemyAttack = v;
    });
    const setIgnoreEnemyMove = vi.fn((v: boolean) => {
        state.isIgnoreEnemyMove = v;
    });
    const tickVisionTeamIndex = vi.fn(() => {
        state.visionTeamIndex = state.visionTeamIndex === null ? 1 : null;
    });

    const players = [
        {
            getPlayerIndex: () => 1,
            getTeamIndex: () => 1,
            getUserId: () => 101,
            getCoId: () => 1,
            getUnitAndTileSkinId: () => 1,
            getAliveState: () => Players_Constants.AliveStateId.Alive,
            getFund: () => 5000,
            getCoCurrentEnergy: () => 25000,
            getCoMaxEnergy: () => 54000,
            getCoPowerEnergy: () => 20000,
            getCoSuperPowerEnergy: () => 40000,
            getCoEnergyType: () => Cos_Constants.EnergyTypeId.Trilogy,
            getCoZoneExpansionEnergyList: () => [10000],
            getCoZoneRadius: () => 2,
            getCoUsingSkillType: () => CoSkills_Constants.SkillTypeId.Passive,
            getCoSkills: (skillType: CoSkills_Constants.SkillTypeId) => (
                skillType === CoSkills_Constants.SkillTypeId.Passive ? [] : [1]
            ),
            checkCanUseCoSkill: () => true,
            getActiveTalentDraw: () => null,
            getPendingTalentDrawTicketArray: () => [],
            checkIsNeutral: () => false,
            getOverridingSkinId: () => null,
        },
        {
            getPlayerIndex: () => 2,
            getTeamIndex: () => 2,
            getUserId: () => 202,
            getCoId: () => 2,
            getUnitAndTileSkinId: () => 2,
            getAliveState: () => Players_Constants.AliveStateId.Alive,
            getFund: () => 8000,
            getCoCurrentEnergy: () => 10000,
            getCoMaxEnergy: () => 54000,
            getCoPowerEnergy: () => 20000,
            getCoSuperPowerEnergy: () => 40000,
            getCoEnergyType: () => Cos_Constants.EnergyTypeId.Trilogy,
            getCoZoneExpansionEnergyList: () => [10000],
            getCoZoneRadius: () => 1,
            getCoUsingSkillType: () => CoSkills_Constants.SkillTypeId.Passive,
            getCoSkills: (skillType: CoSkills_Constants.SkillTypeId) => (
                skillType === CoSkills_Constants.SkillTypeId.Passive ? [] : [1]
            ),
            checkCanUseCoSkill: () => false,
            getActiveTalentDraw: () => null,
            getPendingTalentDrawTicketArray: () => [],
            checkIsNeutral: () => false,
            getOverridingSkinId: () => null,
        },
    ];

    const tile = {
        getTileTypeId: () => 1,
        getBaseTypeId: () => 1,
        getBaseShapeId: () => 0,
        getObjectTypeId: () => -1,
        getObjectShapeId: () => 0,
        getDecorationTypeId: () => -1,
        getDecorationShapeId: () => 0,
        getGridX: () => 2,
        getGridY: () => 3,
        getPlayerIndex: () => 0,
        getThemeTypeId: () => 0,
        getSkinId: () => 0,
        getHasFog: () => false,
        getIsHighlighted: () => false,
        getUnfixedBuffList: () => [],
        getCustomName: () => "Plains",
        getDefenseAmount: () => 10,
        getCurrentHp: () => 0,
        getMaxHp: () => null,
        getCurrentCapturePoint: () => 0,
        getMaxCapturePoint: () => null,
        getCurrentBuildPoint: () => 0,
        getMaxBuildPoint: () => null,
        getLocationIdList: () => [],
        getPlayer: () => players[0],
        getProducibleUnitTypeArrayForPlayer: () => [],
        getEffectiveSelfUnitProductionSkillCfg: () => null,
    };

    const actionPlanner = {
        getStateId: () => state.plannerStateId,
        checkIsStateRequesting: () => false,
        getIsIgnoreAllyForPreviewingAttackableArea: () => state.isIgnoreAlly,
        setIsIgnoreAllyForPreviewingAttackableArea: setIgnoreAlly,
        getIsIgnoreEnemyForPreviewingAttackableArea: () => state.isIgnoreEnemyAttack,
        setIsIgnoreEnemyForPreviewingAttackableArea: setIgnoreEnemyAttack,
        getIsIgnoreEnemyForPreviewingMovableArea: () => state.isIgnoreEnemyMove,
        setIsIgnoreEnemyForPreviewingMovableArea: setIgnoreEnemyMove,
        getDataForUnitActionsPanel: () => ({
            war,
            destination: new AuxiliaryTypes_GridIndex.GridIndex(2, 3),
            actionList: [
                { actionType: Units_Constants.ActionTypeId.Wait, callback: vi.fn() },
            ],
        }),
        getTileProductionGridIndex: () => new AuxiliaryTypes_GridIndex.GridIndex(2, 3),
        getFocusUnit: () => null,
        getMovePath: () => [],
    };

    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(2, 3);
    const gcData = {
        getWeatherCfg: () => ({ getIcon: () => "" }),
        getTileTemplateCfgByBaseTypeAndObjectType: () => null,
        getTileName: () => "Plains",
        getUnitTemplateCfg: () => null,
        getCoBasicCfg: () => null,
    };

    const war = {
        getIsRunning: () => true,
        getIsExecutingAction: () => false,
        getWarId: () => 999,
        getWarType: () => WarTypes_Constants.WarTypeId.McwStd,
        getGcData: () => gcData,
        getPlayerIndexInTurn: () => 1,
        getPlayerIndexLoggedIn: () => 1,
        getPlayerInTurn: () => players[0],
        getPlayer: (idx: number) => players.find(p => p.getPlayerIndex() === idx) ?? players[0],
        getPlayerManager: () => ({
            getAllPlayers: () => players,
            getWatcherTeamIndexesForSelf: () => new Set<number>([1]),
            getTotalPlayersCount: () => players.length,
        }),
        getTurnManager: () => ({
            getTurnIndex: () => state.turnIndex,
            getPhaseCode: () => Turns_Constants.PhaseCode.Main,
            getPlayerIndexInTurn: () => 1,
        }),
        getExecutedOperationManager: () => ({
            getExecutedOperationsCount: () => state.executedOperationsCount,
        }),
        getFogMap: () => ({
            checkHasFogCurrently: () => state.isFoggy,
        }),
        getTileMap: () => ({
            getMapSize: () => ({ getWidth: () => 10, getHeight: () => 10 }),
            getTile: () => tile,
            getTotalIncomeForPlayer: (idx: number) => (idx === 1 ? 3000 : 4000),
            getTilesCountForPlayer: (idx: number) => (idx === 1 ? 3 : 4),
        }),
        getUnitMap: () => ({
            getAllUnitsOnMap: () => [],
            getUnitOnMap: () => null,
            getUnitsLoadedByLoader: () => [],
        }),
        getWeatherManager: () => ({
            getCurrentWeatherType: () => 0,
            getDesc: () => "Clear skies",
        }),
        getCursor: () => ({
            getGridIndex: () => gridIndex,
        }),
        getActionPlanner: () => actionPlanner,
        getDamagePreviewSettings: () => ({ isEnabled: false, settings: [] }),
        getWarEventManager: () => ({
            getOpaIdArray: () => (state.persistentText ? [1] : []),
            getWarEventAction: () => ({
                getWeaPersistentShowText: () => (state.persistentText ? { getTextArray: () => [] } : null),
            }),
            handleEscapeText: () => state.persistentText,
        }),
        getInstanceWarRule: () => ({
            getTaskObjectiveFullData: () => null,
        }),
        getTaskObjectiveManager: () => ({
            getStateArray: () => [],
        }),
        getIdleUnitGridIndex: () => gridIndex,
        getIdleBuildingGridIndex: () => gridIndex,
        getRetractManager: () => ({
            getCanRetract: () => false,
            getNextRetractId: () => 1,
            getRetractState: () => null,
        }),
        getBootRestTime: () => 3600,
        getVisionTeamIndex: () => state.visionTeamIndex,
        checkCanTickVisionTeamIndex: () => true,
        tickVisionTeamIndex,
        updateTilesAndUnitsOnVisibilityChanged: vi.fn(),
        checkIsHumanInTurn: () => true,
        getIsAiPaused: () => false,
        getNextOperationId: () => 4,
        getTotalOperationsCount: () => 20,
        getIsAutoReplay: () => state.isAutoReplay,
        getIsShowAllUnits: () => state.isShowAllUnits,
        checkIsInBeginning: () => false,
        checkIsInEnd: () => false,
        getView: () => null,
        getField: () => ({
            getActionPlanner: () => actionPlanner,
            getCursor: () => ({ getGridIndex: () => gridIndex }),
        }),
    } as unknown as BaseWar_Model_War.War;

    return {
        war,
        state,
        setIgnoreAlly,
        setIgnoreEnemyAttack,
        setIgnoreEnemyMove,
        tickVisionTeamIndex,
    };
}

function setViewport(width: number, height: number): void {
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    window.dispatchEvent(new Event("resize"));
}

beforeEach(() => {
    seedWarHudText();
    vi.spyOn(Users_Model, "getSelfUserId").mockReturnValue(101);
    vi.spyOn(Users_Model, "getUserNickname").mockImplementation(async uid => `Cmdr${uid}`);
    vi.spyOn(Users_Model, "getUserOnlineState").mockResolvedValue(null);
    AppSessions_WarHudStore.resetForTest();
    AppSessions_ActiveWarStore.resetForTest();
    UiBridges_BoardCameraBridge.resetForTest();
    UiBridges_BoardViewFactory.resetForTest();
    setViewport(1440, 900);
});

afterEach(() => {
    AppSessions_WarHudStore.resetForTest();
    AppSessions_ActiveWarStore.resetForTest();
    UiBridges_BoardCameraBridge.resetForTest();
    UiBridges_BoardViewFactory.resetForTest();
    vi.restoreAllMocks();
});

describe("installWarHudSlice route ownership & hot rollback", () => {
    it("registers the 4 gameplay war routes under sliceId='warHud' and leaves MapEditorWar unowned", () => {
        const uninstall = installWarHudSlice();
        try {
            expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "MultiPlayerWar", warId: 1 })).toBe(true);
            expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "SinglePlayerWar", slotIndex: 0 })).toBe(true);
            expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "ReplayWar", replayId: 5 })).toBe(true);
            expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "HalfwayReplayWar", warId: 2 })).toBe(true);
            expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "MapEditorWar", slotIndex: 0, isReview: false })).toBe(false);

            UiBridges_PanelOverrideRegistry.setDisabledSlices([WAR_HUD_SLICE_ID]);
            expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "MultiPlayerWar", warId: 1 })).toBe(false);
            expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "ReplayWar", replayId: 5 })).toBe(false);
        } finally {
            uninstall();
        }
    });

    it("hands route back to LegacyHybridFallback and clears safe-area insets on hot rollback", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const uninstallSlice = installWarHudSlice();
        const mock = createMockWar({ kind: "MultiPlayerWar" });

        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mock.war as never });
        AppSessions_NavigationStore.resetRoute({ type: "MultiPlayerWar", warId: 999 });

        const { container } = render(
            <MainRouteView
                routeRenderers={{
                    MultiPlayerWar: () => <WarHudPage />,
                }}
            />,
        );

        expect(container.querySelector("[data-war-hud-root='true']")).not.toBeNull();
        expect(UiBridges_BoardCameraBridge.getSafeAreaInsets()?.unit).toBe("viewport");

        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices([WAR_HUD_SLICE_ID]);
        });

        expect(container.querySelector("[data-war-hud-root='true']")).toBeNull();
        expect(container.querySelector("[data-current-route='MultiPlayerWar']")).toHaveAttribute("data-route-owner", "legacy");
        expect(UiBridges_BoardCameraBridge.getSafeAreaInsets()).toBeNull();

        uninstallSlice();
        uninstallHud();
    });
});

describe("WarHudPage adaptive layouts, safe area, events, and coexistence", () => {
    it("adapts cleanly across desktop (1440x900), mobilePortrait (375x812), and mobileLandscapeShort (844x390)", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({ kind: "MultiPlayerWar", persistentText: "Defend the HQ!" });
        const origGetBounding = HTMLElement.prototype.getBoundingClientRect;
        HTMLElement.prototype.getBoundingClientRect = function mockRect(this: HTMLElement) {
            if (this.getAttribute("data-war-hud-topbar") === "true") {
                const h = this.getAttribute("data-war-hud-variant") === "mobileLandscapeShort" ? 36 : 56;
                return { width: window.innerWidth, height: h, top: 0, left: 0, right: window.innerWidth, bottom: h, x: 0, y: 0, toJSON: () => ({}) };
            }
            if (this.getAttribute("data-war-hud-right-rail") === "true") {
                const w = window.innerHeight <= 500 ? 48 : 140;
                return { width: w, height: 220, top: 60, left: window.innerWidth - w, right: window.innerWidth, bottom: 280, x: window.innerWidth - w, y: 60, toJSON: () => ({}) };
            }
            if (this.getAttribute("data-war-hud-mobile-dock") === "true") {
                return { width: 375, height: 108, top: 704, left: 0, right: 375, bottom: 812, x: 0, y: 704, toJSON: () => ({}) };
            }
            if (this.getAttribute("data-war-hud-brief") === "true") {
                const h = this.getAttribute("data-war-hud-brief-variant") === "mini" ? 34 : 68;
                return { width: 220, height: h, top: window.innerHeight - h, left: 0, right: 220, bottom: window.innerHeight, x: 0, y: window.innerHeight - h, toJSON: () => ({}) };
            }
            return origGetBounding.call(this);
        };

        try {
            AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mock.war as never });
            const { container } = render(<WarHudPage />);

            // Desktop
            expect(container.querySelector("[data-war-hud-topbar='true']")).toHaveAttribute("data-war-hud-variant", "desktop");
            expect(container.querySelector("[data-war-hud-right-rail='true']")).not.toBeNull();
            expect(container.querySelector("[data-war-hud-mobile-dock='true']")).toBeNull();
            expect(screen.getByText("Defend the HQ!")).toBeInTheDocument();
            expect(UiBridges_BoardCameraBridge.getSafeAreaInsets()).toEqual({
                top: 60,
                right: 144,
                bottom: 72,
                left: 0,
                unit: "viewport",
            });

            // Mobile Portrait: zero left/right side obstruction, bottom Dock active
            act(() => {
                setViewport(375, 812);
            });
            expect(container.querySelector("[data-war-hud-topbar='true']")).toHaveAttribute("data-war-hud-variant", "mobilePortrait");
            expect(container.querySelector("[data-war-hud-mobile-dock='true']")).not.toBeNull();
            expect(container.querySelector("[data-war-hud-right-rail='true']")).toBeNull();
            expect(UiBridges_BoardCameraBridge.getSafeAreaInsets()).toEqual({
                top: 60,
                right: 0,
                bottom: 112,
                left: 0,
                unit: "viewport",
            });

            // Mobile Short Landscape: ultra-thin top bar + right icon rail + mini brief
            act(() => {
                setViewport(844, 390);
            });
            expect(container.querySelector("[data-war-hud-topbar='true']")).toHaveAttribute("data-war-hud-variant", "mobileLandscapeShort");
            expect(container.querySelector("[data-war-hud-right-rail='true']")).not.toBeNull();
            expect(container.querySelector("[data-war-hud-brief='true']")).toHaveAttribute("data-war-hud-brief-variant", "mini");
            expect(UiBridges_BoardCameraBridge.getSafeAreaInsets()).toEqual({
                top: 40,
                right: 52,
                bottom: 38,
                left: 0,
                unit: "viewport",
            });
        } finally {
            HTMLElement.prototype.getBoundingClientRect = origGetBounding;
            uninstallHud();
        }
    });

    it("renders Replay controls inline in short landscape top bar without a bottom dock", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({ kind: "ReplayWar" });
        setViewport(844, 390);
        AppSessions_ActiveWarStore.setActiveWar({ kind: "ReplayWar", war: mock.war as never });

        const { container } = render(<WarHudPage />);
        expect(container.querySelector("[data-war-hud-replay-controls='true']")).not.toBeNull();
        expect(container.querySelector("[data-war-hud-right-rail='true']")).toBeNull();
        expect(container.querySelector("[data-war-hud-mobile-dock='true']")).toBeNull();
        uninstallHud();
    });

    it("handles inline ActionPlanner ignore ally/enemy toggles directly in React without legacy fallback", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({
            kind: "MultiPlayerWar",
            plannerStateId: ActionPlanners_Constants.StateId.PreviewingUnitAttackableArea,
        });
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mock.war as never });

        render(<WarHudPage />);
        const allyBtn = screen.getByRole("button", { name: "Ally" });
        const enemyBtn = screen.getByRole("button", { name: "Enemy" });
        fireEvent.click(allyBtn);
        fireEvent.click(enemyBtn);

        expect(mock.setIgnoreAlly).toHaveBeenCalledWith(true);
        expect(mock.setIgnoreEnemyAttack).toHaveBeenCalledWith(true);
        uninstallHud();
    });

    it("renders WarHudStore 2B situational overlays natively in React with zero legacy panel opens", async () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({ kind: "MultiPlayerWar" });
        const openPanelById = vi.fn(async () => true);
        const closePanelById = vi.fn(async () => true);
        const unregisterHandle = UiBridges_LegacyRuntime.registerHandle({
            startLegacyApp: async () => {},
            install: () => {},
            uninstallForTest: () => {},
            getInstalledMode: () => "hybrid",
            ensureLegacyEmbeddedReady: async () => {},
            openPanelById,
            closePanelById,
            checkIsPanelOpenById: () => false,
            syncHybridSceneRoute: async () => true,
            clearHybridScene: async () => {},
        });

        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mock.war as never });
        const { container } = render(<WarHudPage />);

        expect(openPanelById).not.toHaveBeenCalled();

        // Trigger ChoosingUnitAction -> renders React BwUnitActionsPanel with 0 legacy calls.
        act(() => {
            mock.state.plannerStateId = ActionPlanners_Constants.StateId.ChoosingUnitAction;
            Notifications_Dispatcher.dispatch("ActionPlannerStateSet", {
                war: mock.war,
                prevStateId: ActionPlanners_Constants.StateId.Idle,
                stateId: ActionPlanners_Constants.StateId.ChoosingUnitAction,
            });
        });

        await waitFor(() => {
            expect(container.querySelector("[data-war-unit-actions='true']")).not.toBeNull();
        });
        expect(openPanelById).not.toHaveBeenCalled();

        // Cancel back to Idle -> unmounts React BwUnitActionsPanel with 0 legacy calls.
        act(() => {
            mock.state.plannerStateId = ActionPlanners_Constants.StateId.Idle;
            Notifications_Dispatcher.dispatch("ActionPlannerStateSet", {
                war: mock.war,
                prevStateId: ActionPlanners_Constants.StateId.ChoosingUnitAction,
                stateId: ActionPlanners_Constants.StateId.Idle,
            });
        });

        await waitFor(() => {
            expect(container.querySelector("[data-war-unit-actions='true']")).toBeNull();
        });

        // Trigger ChoosingTileProductionTarget -> renders React BwProduceUnitPanel with 0 legacy calls.
        act(() => {
            mock.state.plannerStateId = ActionPlanners_Constants.StateId.ChoosingTileProductionTarget;
            Notifications_Dispatcher.dispatch("ActionPlannerStateSet", {
                war: mock.war,
                prevStateId: ActionPlanners_Constants.StateId.Idle,
                stateId: ActionPlanners_Constants.StateId.ChoosingTileProductionTarget,
            });
        });

        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='BwProduceUnitPanel']")).not.toBeNull();
        });
        expect(openPanelById).not.toHaveBeenCalled();
        expect(closePanelById).not.toHaveBeenCalled();

        unregisterHandle();
        uninstallHud();
    });

    it("stops pointer and wheel propagation on HUD surfaces and masks fogged enemy funds in players Popover", async () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({ kind: "MultiPlayerWar", isFoggy: true });
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mock.war as never });

        const parentPointerDown = vi.fn();
        const parentMouseDown = vi.fn();
        const parentClick = vi.fn();
        const parentWheel = vi.fn();
        const { container } = render(
            <div
                onPointerDown={parentPointerDown}
                onMouseDown={parentMouseDown}
                onClick={parentClick}
                onWheel={parentWheel}
            >
                <WarHudPage />
            </div>,
        );

        const topBar = container.querySelector("[data-war-hud-topbar='true']")!;
        fireEvent.pointerDown(topBar);
        fireEvent.wheel(topBar);
        expect(parentPointerDown).not.toHaveBeenCalled();
        expect(parentWheel).not.toHaveBeenCalled();

        fireEvent.click(container.querySelector("[data-war-hud-players-trigger='true']")!);
        const playersList = await screen.findByText("???? (+??)");
        const listContainer = playersList.closest("[data-war-hud-players-list='true']") as HTMLElement;
        expect(listContainer).not.toBeNull();
        expect(listContainer.textContent).toContain("5000 (+3000)");
        expect(listContainer.textContent).toContain("???? (+??)");

        // Blocking dark scrim backdrop & InputGate/OverlayStack registration.
        const modalRoot = document.getElementById("tw-modal-root")!;
        const backdrop = modalRoot.querySelector("[data-tw-popover-backdrop='true']") as HTMLElement;
        const popoverDialog = listContainer.closest("[role='dialog']") as HTMLElement;
        expect(backdrop).not.toBeNull();
        expect(backdrop).toHaveClass("bg-surface-scrim");
        expect(popoverDialog).toHaveAttribute("aria-modal", "true");
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);
        expect(AppSessions_NavigationStore.getOverlayStack().some(o => o.panelId === "WarHudPlayersPopover" && o.blocking)).toBe(true);

        // War Info button removed from popover header; replaced with reactive turn & action counts.
        expect(within(popoverDialog).queryByRole("button", { name: "War Info" })).toBeNull();
        expect(popoverDialog.querySelector("[data-war-hud-players-turn='true']")).toHaveTextContent("T3");
        expect(popoverDialog.querySelector("[data-war-hud-players-actions='true']")).toHaveTextContent("#12");

        act(() => {
            mock.state.turnIndex = 4;
            mock.state.executedOperationsCount = 19;
            Notifications_Dispatcher.dispatch("BwTurnIndexChanged");
            Notifications_Dispatcher.dispatch("WarOperationNormalExecuted");
        });
        expect(popoverDialog.querySelector("[data-war-hud-players-turn='true']")).toHaveTextContent("T4");
        expect(popoverDialog.querySelector("[data-war-hud-players-actions='true']")).toHaveTextContent("#19");

        // Every player row (including fogged rows) shows fund & energy icons.
        const rows = listContainer.querySelectorAll("[data-war-player-row]");
        expect(rows.length).toBe(2);
        for (const row of Array.from(rows)) {
            expect(row.querySelector("[data-war-player-fund-icon='true']")).not.toBeNull();
            expect(row.querySelector("[data-war-player-energy-icon='true']")).not.toBeNull();
        }

        // Clicking inside popover keeps it open.
        fireEvent.click(listContainer);
        expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();

        // Backdrop blocks propagation, stays open until click, then closes cleanly on click.
        parentPointerDown.mockClear();
        parentMouseDown.mockClear();
        parentClick.mockClear();
        parentWheel.mockClear();
        fireEvent.pointerDown(backdrop, { button: 0 });
        fireEvent.mouseDown(backdrop, { button: 0 });
        fireEvent.wheel(backdrop);
        expect(parentPointerDown).not.toHaveBeenCalled();
        expect(parentMouseDown).not.toHaveBeenCalled();
        expect(parentWheel).not.toHaveBeenCalled();
        expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();

        fireEvent.mouseUp(backdrop, { button: 0 });
        fireEvent.click(backdrop, { button: 0 });
        expect(parentClick).not.toHaveBeenCalled();
        await waitFor(() => {
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);

        // Escape and apkBack also close the blocking players popover.
        fireEvent.click(container.querySelector("[data-war-hud-players-trigger='true']")!);
        await screen.findByText("???? (+??)");
        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("consumed");
        });
        await waitFor(() => {
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);

        fireEvent.click(container.querySelector("[data-war-hud-players-trigger='true']")!);
        await screen.findByText("???? (+??)");
        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
        });
        await waitFor(() => {
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);
        uninstallHud();
    });

    it("shows turn and replay operation count in players Popover header for ReplayWar", async () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({ kind: "ReplayWar", turnIndex: 3, executedOperationsCount: 99 });
        AppSessions_ActiveWarStore.setActiveWar({ kind: "ReplayWar", war: mock.war as never });

        const { container } = render(<WarHudPage />);
        fireEvent.click(container.querySelector("[data-war-hud-players-trigger='true']")!);
        const popoverDialog = await screen.findByRole("dialog");
        expect(popoverDialog.querySelector("[data-war-hud-players-turn='true']")).toHaveTextContent("T3");
        expect(popoverDialog.querySelector("[data-war-hud-players-actions='true']")).toHaveTextContent("#4");
        expect(within(popoverDialog).queryByRole("button", { name: "War Info" })).toBeNull();
        expect(popoverDialog.querySelectorAll("[data-war-player-fund-icon='true']").length).toBe(2);
        expect(popoverDialog.querySelectorAll("[data-war-player-energy-icon='true']").length).toBe(2);
        uninstallHud();
    });

    it("isolates war keyboard shortcuts when focusing ChatPanel input and keeps WebGL recovery overlay active", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        Stages_DomHost.install({ enableWebGlFallbackOverlay: false });
        Chat_Store.reset(true);
        const mock = createMockWar({ kind: "MultiPlayerWar" });
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mock.war as never });

        render(
            <>
                <WarHudPage />
                <ChatOverlay open initialTarget={null} openNonce={1} onClose={() => {}} />
                <WebGlRecoveryOverlay />
            </>,
        );

        const chatInput = screen.getByPlaceholderText("Type a message...");
        fireEvent.focus(chatInput);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);

        fireEvent.blur(chatInput);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);

        act(() => {
            UiBridges_CanvasSurfaceBridge.reportWebGlContextLost();
        });
        expect(screen.getByText("Restoring battlefield rendering...")).toBeInTheDocument();

        act(() => {
            UiBridges_CanvasSurfaceBridge.reportWebGlContextUnrecoverable();
        });
        expect(screen.getByText("Rendering Interrupted")).toBeInTheDocument();
        uninstallHud();
    });
});

interface MockBriefUnitOptions {
    readonly unitId: number;
    readonly unitTypeId?: number;
    readonly customName: string;
    readonly hp: number;
    readonly fuel: number;
    readonly attackBonus?: number;
    readonly defenseBonus?: number;
    readonly maxBuildMaterial?: number | null;
    readonly currentBuildMaterial?: number;
    readonly maxProduceMaterial?: number | null;
    readonly currentProduceMaterial?: number;
    readonly flareMaxAmmo?: number | null;
    readonly flareCurrentAmmo?: number;
    readonly primaryWeaponMaxAmmo?: number | null;
    readonly primaryWeaponCurrentAmmo?: number;
}

interface MockBriefTileOptions {
    readonly customName: string;
    readonly defenseAmount: number;
    readonly currentHp?: number;
    readonly maxHp?: number | null;
    readonly currentCapturePoint?: number;
    readonly maxCapturePoint?: number | null;
    readonly currentBuildPoint?: number;
    readonly maxBuildPoint?: number | null;
}

function createBriefCardMockWar(
    tileOpts: MockBriefTileOptions,
    unitOptsList: readonly MockBriefUnitOptions[],
): BaseWar_Model_War.War {
    const base = createMockWar({ kind: "MultiPlayerWar" }).war as unknown as Record<string, unknown>;
    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(2, 3);
    const tile = {
        getTileTypeId: () => 1,
        getBaseTypeId: () => 1,
        getBaseShapeId: () => 0,
        getObjectTypeId: () => -1,
        getObjectShapeId: () => 0,
        getDecorationTypeId: () => -1,
        getDecorationShapeId: () => 0,
        getGridX: () => 2,
        getGridY: () => 3,
        getPlayerIndex: () => 1,
        getThemeTypeId: () => 0,
        getSkinId: () => 1,
        getHasFog: () => false,
        getIsHighlighted: () => false,
        getUnfixedBuffList: () => [],
        getCustomName: () => tileOpts.customName,
        getDefenseAmount: () => tileOpts.defenseAmount,
        getDefenseAmountForUnit: () => tileOpts.defenseAmount,
        getCurrentHp: () => tileOpts.currentHp ?? 0,
        getMaxHp: () => tileOpts.maxHp ?? null,
        getCurrentCapturePoint: () => tileOpts.currentCapturePoint ?? 0,
        getMaxCapturePoint: () => tileOpts.maxCapturePoint ?? null,
        getCurrentBuildPoint: () => tileOpts.currentBuildPoint ?? 0,
        getMaxBuildPoint: () => tileOpts.maxBuildPoint ?? null,
        getLocationIdList: () => [],
        getPlayer: () => (base.getPlayer as (idx: number) => unknown)(1),
        getProducibleUnitTypeArrayForPlayer: () => [],
        getEffectiveSelfUnitProductionSkillCfg: () => null,
    };

    let warRef: Record<string, unknown> = {};
    const units = unitOptsList.map(opt => ({
        getWar: () => warRef,
        getUnitId: () => opt.unitId,
        getUnitTypeId: () => opt.unitTypeId ?? 1,
        getPlayerIndex: () => 1,
        getGridIndex: () => gridIndex,
        getCustomName: () => opt.customName,
        getCurrentHp: () => opt.hp,
        getCurrentFuel: () => opt.fuel,
        getMaxBuildMaterial: () => opt.maxBuildMaterial ?? null,
        getCurrentBuildMaterial: () => opt.currentBuildMaterial ?? 0,
        getMaxProduceMaterial: () => opt.maxProduceMaterial ?? null,
        getCurrentProduceMaterial: () => opt.currentProduceMaterial ?? 0,
        getFlareMaxAmmo: () => opt.flareMaxAmmo ?? null,
        getFlareCurrentAmmo: () => opt.flareCurrentAmmo ?? 0,
        getPrimaryWeaponMaxAmmo: () => opt.primaryWeaponMaxAmmo ?? null,
        getPrimaryWeaponCurrentAmmo: () => opt.primaryWeaponCurrentAmmo ?? 0,
        getIsDiving: () => false,
        checkIsInvisible: () => false,
        getPromotionAttackBonus: () => opt.attackBonus ?? 0,
        getPromotionDefenseBonus: () => opt.defenseBonus ?? 0,
        getAttackModifierByWeather: () => 0,
        getAttackModifierByCo: () => 0,
        getDefenseModifierByCo: () => 0,
        getActionState: () => Units_Constants.ActionStateId.Idle,
        getTemplateCfg: () => ({ getLayer: () => Units_Constants.DisplayLayerId.Ground }),
    }));

    const origEventManager = (base.getWarEventManager as () => Record<string, unknown>)();
    const origPlayerManager = (base.getPlayerManager as () => Record<string, unknown>)();
    warRef = {
        ...base,
        getPlayerManager: () => ({
            ...origPlayerManager,
            getTeamIndex: (idx: number) => idx,
        }),
        getCommonSettingManager: () => ({
            getPlayerRule: () => ({
                getAttackPowerModifier: () => 0,
                getDefenseModifier: () => 0,
            }),
        }),
        getTileMap: () => ({
            getMapSize: () => ({ getWidth: () => 10, getHeight: () => 10 }),
            getTile: () => tile,
            getTotalIncomeForPlayer: (idx: number) => (idx === 1 ? 3000 : 4000),
            getTilesCountForPlayer: (idx: number) => (idx === 1 ? 3 : 4),
            getTotalGlobalAttackBonus: () => 0,
            getTotalGlobalDefenseBonus: () => 0,
        }),
        getUnitMap: () => ({
            getAllUnitsOnMap: () => (units.length > 0 ? [units[0]] : []),
            getUnitOnMap: () => units[0] ?? null,
            getUnitsLoadedByLoader: () => units.slice(1),
        }),
        getWarEventManager: () => ({
            ...origEventManager,
            getOpaAttackPowerModifier: () => 0,
            getOpaDefenseModifier: () => 0,
        }),
    };

    return warRef as unknown as BaseWar_Model_War.War;
}

describe("WarHud brief cards (unified bottom-up horizontal stack)", () => {
    it("renders desktop bottom-up horizontal cards without names, hides toggle with 0 units, and aligns 20x20 sprites directly", () => {
        const uninstallHud = AppSessions_WarHudStore.install();

        // 0 units: toggle hidden, tile name omitted from visible text while kept in aria-label
        const emptyWar = createBriefCardMockWar(
            { customName: "Plains", defenseAmount: 10 },
            [],
        );
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: emptyWar as never });
        const { container, unmount } = render(<WarHudPage />);

        const briefRoot = container.querySelector("[data-war-hud-brief='true']") as HTMLElement;
        expect(briefRoot).toHaveAttribute("data-war-hud-brief-variant", "desktop");
        expect(briefRoot).toHaveClass("flex-col-reverse");
        expect(briefRoot).toHaveClass("gap-0");
        const tileBtn = briefRoot.querySelector("[data-war-hud-tile-brief='true']") as HTMLElement;
        expect(tileBtn).toHaveClass("items-center");
        expect(tileBtn).toHaveAttribute("aria-label", "Tile Brief: Plains");
        expect(tileBtn.textContent).not.toContain("Plains");
        expect(tileBtn.textContent).toContain("x2y3");
        const emptyTileSprite = tileBtn.querySelector("[data-live-tile-sprite]") as HTMLElement;
        expect(emptyTileSprite.parentElement).toBe(tileBtn);
        expect(emptyTileSprite.style.width).toBe("20px");
        expect(emptyTileSprite.style.height).toBe("20px");
        expect(tileBtn.querySelector("[data-war-attr-icon='defense']")).not.toBeNull();
        expect(briefRoot.querySelector("[data-war-hud-unit-brief-toggle='true']")).toBeNull();
        unmount();

        // With HP tile and multiple units covering ammo + material icons
        const occupiedWar = createBriefCardMockWar(
            { customName: "Meteor", defenseAmount: 0, currentHp: 99, maxHp: 99 },
            [
                {
                    unitId: 10,
                    customName: "APC",
                    hp: 100,
                    fuel: 70,
                    attackBonus: 15,
                    defenseBonus: 20,
                    maxBuildMaterial: 2,
                    currentBuildMaterial: 1,
                },
                {
                    unitId: 11,
                    customName: "Tank",
                    hp: 85,
                    fuel: 55,
                    attackBonus: -5,
                    defenseBonus: 10,
                    primaryWeaponMaxAmmo: 9,
                    primaryWeaponCurrentAmmo: 6,
                },
            ],
        );
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: occupiedWar as never });
        const rendered = render(<WarHudPage />);
        const root2 = rendered.container.querySelector("[data-war-hud-brief='true']") as HTMLElement;
        expect(root2).toHaveClass("flex-col-reverse");
        expect(root2).toHaveClass("gap-0");
        const stack2 = root2.querySelector("[data-war-hud-unit-brief-stack='true']") as HTMLElement;
        expect(stack2).toHaveClass("flex-col-reverse");
        expect(stack2).toHaveClass("-mb-px");
        expect(stack2).toHaveClass("overflow-visible");

        const tile2 = root2.querySelector("[data-war-hud-tile-brief='true']") as HTMLElement;
        const toggle2 = root2.querySelector("[data-war-hud-unit-brief-toggle='true']") as HTMLElement;
        const unit10 = stack2.querySelector("[data-war-hud-unit-brief='10']") as HTMLElement;
        const unit11 = stack2.querySelector("[data-war-hud-unit-brief='11']") as HTMLElement;

        // DOM order with flex-col-reverse: bottom tile row (tile -> toggle) -> stack(unit10 closest to tile, unit11 above unit10)
        expect(tile2.compareDocumentPosition(toggle2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(tile2.compareDocumentPosition(stack2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(unit10.compareDocumentPosition(unit11) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(toggle2).toHaveClass("-ml-px");
        expect(unit11).toHaveClass("-mb-px");

        // Sprite alignment: direct children of items-center buttons with identical 20x20 boxes
        const tile2Sprite = tile2.querySelector("[data-live-tile-sprite]") as HTMLElement;
        const unit10Sprite = unit10.querySelector("[data-live-unit-sprite]") as HTMLElement;
        const unit11Sprite = unit11.querySelector("[data-live-unit-sprite]") as HTMLElement;
        expect(tile2Sprite.parentElement).toBe(tile2);
        expect(unit10Sprite.parentElement).toBe(unit10);
        expect(unit11Sprite.parentElement).toBe(unit11);
        expect(tile2Sprite.style.width).toBe("20px");
        expect(tile2Sprite.style.height).toBe("20px");
        expect(unit10Sprite.style.width).toBe("20px");
        expect(unit10Sprite.style.height).toBe("20px");
        expect(tile2).toHaveClass("items-center");
        expect(unit10).toHaveClass("items-center");
        expect(unit11).toHaveClass("items-center");

        // No visible names or HP/F text prefixes
        expect(tile2.textContent).not.toContain("Meteor");
        expect(tile2.querySelector("[data-war-attr-icon='defense']")).not.toBeNull();
        expect(tile2.querySelector("[data-war-attr-icon='hp']")).not.toBeNull();
        expect(tile2.textContent).toContain("99");

        expect(unit10.textContent).not.toContain("APC");
        expect(unit10.textContent).not.toContain("HP ");
        expect(unit10.textContent).not.toContain("F ");
        expect(unit10).toHaveAttribute("aria-label", "Unit Brief: APC");
        expect(unit10.textContent).toContain("A+15% · D+20%");
        expect(unit10.querySelector("[data-war-attr-icon='hp']")).not.toBeNull();
        expect(unit10.querySelector("[data-war-attr-icon='fuel']")).not.toBeNull();
        expect(unit10.querySelector("[data-war-attr-icon='material']")).not.toBeNull();

        expect(unit11.textContent).not.toContain("Tank");
        expect(unit11.querySelector("[data-war-attr-icon='ammo']")).not.toBeNull();
        expect(unit11.textContent).toContain("A-5% · D+10%");

        // Toggle collapses and re-expands unit cards
        expect(toggle2).toHaveAttribute("aria-expanded", "true");
        fireEvent.click(toggle2);
        expect(toggle2).toHaveAttribute("aria-expanded", "false");
        expect(root2.querySelector("[data-war-hud-unit-brief-stack='true']")).toBeNull();

        fireEvent.click(toggle2);
        expect(toggle2).toHaveAttribute("aria-expanded", "true");
        expect(root2.querySelector("[data-war-hud-unit-brief='10']")).not.toBeNull();
        expect(root2.querySelector("[data-war-hud-unit-brief='11']")).not.toBeNull();

        uninstallHud();
    });

    it("maps capture/build tile states to capture icon and flare/produce unit states to ammo/material icons", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const captureWar = createBriefCardMockWar(
            { customName: "City", defenseAmount: 30, currentCapturePoint: 15, maxCapturePoint: 20 },
            [
                {
                    unitId: 20,
                    customName: "Flare",
                    hp: 100,
                    fuel: 60,
                    flareMaxAmmo: 3,
                    flareCurrentAmmo: 2,
                },
                {
                    unitId: 21,
                    customName: "Carrier",
                    hp: 100,
                    fuel: 99,
                    maxProduceMaterial: 4,
                    currentProduceMaterial: 3,
                },
            ],
        );
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: captureWar as never });
        const { container } = render(<WarHudPage />);
        expect(container.querySelector("[data-war-hud-tile-brief='true'] [data-war-attr-icon='capture']")).not.toBeNull();
        expect(container.querySelector("[data-war-hud-unit-brief='20'] [data-war-attr-icon='ammo']")).not.toBeNull();
        expect(container.querySelector("[data-war-hud-unit-brief='21'] [data-war-attr-icon='material']")).not.toBeNull();
        uninstallHud();
    });

    it("renders the same bottom-up horizontal card stack in mobileLandscapeShort (844x390)", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        setViewport(844, 390);
        const war = createBriefCardMockWar(
            { customName: "Factory", defenseAmount: 30, currentCapturePoint: 20, maxCapturePoint: 20 },
            [
                {
                    unitId: 30,
                    customName: "Rig",
                    hp: 90,
                    fuel: 50,
                    maxBuildMaterial: 1,
                    currentBuildMaterial: 1,
                },
                {
                    unitId: 31,
                    customName: "Infantry",
                    hp: 100,
                    fuel: 99,
                },
            ],
        );
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: war as never });
        const { container } = render(<WarHudPage />);

        const briefRoot = container.querySelector("[data-war-hud-brief='true']") as HTMLElement;
        expect(briefRoot).toHaveAttribute("data-war-hud-brief-variant", "mini");
        expect(briefRoot).toHaveClass("flex-col-reverse");
        expect(briefRoot).toHaveClass("gap-0");
        const stack = briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']") as HTMLElement;
        expect(stack).toHaveClass("flex-col-reverse");
        expect(stack).toHaveClass("-mb-px");
        expect(stack).toHaveClass("overflow-visible");

        const tileBtn = briefRoot.querySelector("[data-war-hud-tile-brief='true']") as HTMLElement;
        const unit30 = stack.querySelector("[data-war-hud-unit-brief='30']") as HTMLElement;
        const unit31 = stack.querySelector("[data-war-hud-unit-brief='31']") as HTMLElement;
        expect(unit30.compareDocumentPosition(unit31) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(unit31).toHaveClass("-mb-px");

        const tileSprite = tileBtn.querySelector("[data-live-tile-sprite]") as HTMLElement;
        const unit30Sprite = unit30.querySelector("[data-live-unit-sprite]") as HTMLElement;
        expect(tileSprite.parentElement).toBe(tileBtn);
        expect(unit30Sprite.parentElement).toBe(unit30);
        expect(tileSprite.style.width).toBe("20px");
        expect(unit30Sprite.style.width).toBe("20px");

        expect(briefRoot.textContent).not.toContain("Factory");
        expect(briefRoot.textContent).not.toContain("Rig");
        expect(briefRoot.textContent).not.toContain("Infantry");
        expect(tileBtn.querySelector("[data-war-attr-icon='defense']")).not.toBeNull();
        expect(tileBtn.querySelector("[data-war-attr-icon='capture']")).not.toBeNull();

        const toggle = briefRoot.querySelector("[data-war-hud-unit-brief-toggle='true']") as HTMLElement;
        expect(toggle).not.toBeNull();
        expect(toggle).toHaveClass("-ml-px");
        fireEvent.click(toggle);
        expect(briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']")).toBeNull();
        uninstallHud();
    });

    it("renders bottom-up horizontal card stack in mobilePortrait (375x812) with aligned 20x20 sprites and toggle", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        setViewport(375, 812);
        const war = createBriefCardMockWar(
            { customName: "Airport", defenseAmount: 30, currentCapturePoint: 20, maxCapturePoint: 20 },
            [
                {
                    unitId: 40,
                    customName: "T-Copter",
                    hp: 100,
                    fuel: 99,
                    attackBonus: 10,
                    defenseBonus: 30,
                },
                {
                    unitId: 41,
                    customName: "Mech",
                    hp: 80,
                    fuel: 70,
                    primaryWeaponMaxAmmo: 3,
                    primaryWeaponCurrentAmmo: 2,
                },
            ],
        );
        AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: war as never });
        const { container } = render(<WarHudPage />);

        const briefRoot = container.querySelector("[data-war-hud-brief='true']") as HTMLElement;
        expect(briefRoot).toHaveAttribute("data-war-hud-brief-variant", "mobilePortrait");
        expect(briefRoot).toHaveClass("flex-col-reverse");
        expect(briefRoot).toHaveClass("gap-0");

        const stack = briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']") as HTMLElement;
        expect(stack).toHaveClass("flex-col-reverse");
        expect(stack).toHaveClass("-mb-px");
        expect(stack).toHaveClass("overflow-visible");
        const tileBtn = briefRoot.querySelector("[data-war-hud-tile-brief='true']") as HTMLElement;
        const unit40 = stack.querySelector("[data-war-hud-unit-brief='40']") as HTMLElement;
        const unit41 = stack.querySelector("[data-war-hud-unit-brief='41']") as HTMLElement;

        // DOM order with flex-col-reverse: bottom tile row -> stack(unit40 closest to tile, unit41 above unit40)
        expect(tileBtn.compareDocumentPosition(stack) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(unit40.compareDocumentPosition(unit41) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(unit41).toHaveClass("-mb-px");

        // Direct 20x20 sprites inside items-center buttons (no items-end wrapper)
        const tileSprite = tileBtn.querySelector("[data-live-tile-sprite]") as HTMLElement;
        const unit40Sprite = unit40.querySelector("[data-live-unit-sprite]") as HTMLElement;
        const unit41Sprite = unit41.querySelector("[data-live-unit-sprite]") as HTMLElement;
        expect(tileSprite.parentElement).toBe(tileBtn);
        expect(unit40Sprite.parentElement).toBe(unit40);
        expect(unit41Sprite.parentElement).toBe(unit41);
        expect(tileSprite.style.width).toBe("20px");
        expect(tileSprite.style.height).toBe("20px");
        expect(unit40Sprite.style.width).toBe("20px");
        expect(unit40Sprite.style.height).toBe("20px");
        expect(tileBtn).toHaveClass("items-center");
        expect(unit40).toHaveClass("items-center");

        expect(briefRoot.textContent).not.toContain("Airport");
        expect(briefRoot.textContent).not.toContain("T-Copter");
        expect(briefRoot.textContent).not.toContain("Mech");
        expect(briefRoot.textContent).not.toContain("HP ");
        expect(tileBtn.querySelector("[data-war-attr-icon='defense']")).not.toBeNull();
        expect(tileBtn.querySelector("[data-war-attr-icon='capture']")).not.toBeNull();
        expect(unit40.querySelector("[data-war-attr-icon='hp']")).not.toBeNull();
        expect(unit40.querySelector("[data-war-attr-icon='fuel']")).not.toBeNull();
        expect(unit41.querySelector("[data-war-attr-icon='ammo']")).not.toBeNull();
        // Airport defenseAmount (30) + unit promotion defenseBonus (30) = 60
        expect(unit40.textContent).toContain("A+10% · D+60%");

        const toggle = briefRoot.querySelector("[data-war-hud-unit-brief-toggle='true']") as HTMLElement;
        expect(toggle).toHaveAttribute("aria-expanded", "true");
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        expect(briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']")).toBeNull();
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-expanded", "true");
        expect(briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']")).not.toBeNull();
        uninstallHud();
    });

    it("decouples right quick-action rail and top-left rail from brief card stack height changes in mobileLandscapeShort", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        setViewport(844, 390);

        const base = createMockWar({ kind: "MultiPlayerWar", persistentText: "Hold the bridge!" }).war as unknown as Record<string, unknown>;
        const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(2, 3);
        const tile = {
            getTileTypeId: () => 1,
            getBaseTypeId: () => 1,
            getBaseShapeId: () => 0,
            getObjectTypeId: () => -1,
            getObjectShapeId: () => 0,
            getDecorationTypeId: () => -1,
            getDecorationShapeId: () => 0,
            getGridX: () => 2,
            getGridY: () => 3,
            getPlayerIndex: () => 1,
            getThemeTypeId: () => 0,
            getSkinId: () => 1,
            getHasFog: () => false,
            getIsHighlighted: () => false,
            getUnfixedBuffList: () => [],
            getCustomName: () => "City",
            getDefenseAmount: () => 30,
            getDefenseAmountForUnit: () => 30,
            getCurrentHp: () => 0,
            getMaxHp: () => null,
            getCurrentCapturePoint: () => 20,
            getMaxCapturePoint: () => 20,
            getCurrentBuildPoint: () => 0,
            getMaxBuildPoint: () => null,
            getLocationIdList: () => [],
            getPlayer: () => (base.getPlayer as (idx: number) => unknown)(1),
            getProducibleUnitTypeArrayForPlayer: () => [],
            getEffectiveSelfUnitProductionSkillCfg: () => null,
        };

        let warRef: Record<string, unknown> = {};
        const makeUnit = (unitId: number, customName: string) => ({
            getWar: () => warRef,
            getUnitId: () => unitId,
            getUnitTypeId: () => 1,
            getPlayerIndex: () => 1,
            getGridIndex: () => gridIndex,
            getCustomName: () => customName,
            getCurrentHp: () => 100,
            getCurrentFuel: () => 80,
            getMaxBuildMaterial: () => null,
            getCurrentBuildMaterial: () => 0,
            getMaxProduceMaterial: () => null,
            getCurrentProduceMaterial: () => 0,
            getFlareMaxAmmo: () => null,
            getFlareCurrentAmmo: () => 0,
            getPrimaryWeaponMaxAmmo: () => null,
            getPrimaryWeaponCurrentAmmo: () => 0,
            getIsDiving: () => false,
            checkIsInvisible: () => false,
            getPromotionAttackBonus: () => 0,
            getPromotionDefenseBonus: () => 0,
            getAttackModifierByWeather: () => 0,
            getAttackModifierByCo: () => 0,
            getDefenseModifierByCo: () => 0,
            getActionState: () => Units_Constants.ActionStateId.Idle,
            getTemplateCfg: () => ({ getLayer: () => Units_Constants.DisplayLayerId.Ground }),
        });

        let activeUnits: ReturnType<typeof makeUnit>[] = [];
        const origEventManager = (base.getWarEventManager as () => Record<string, unknown>)();
        const origPlayerManager = (base.getPlayerManager as () => Record<string, unknown>)();
        warRef = {
            ...base,
            getPlayerManager: () => ({
                ...origPlayerManager,
                getTeamIndex: (idx: number) => idx,
            }),
            getCommonSettingManager: () => ({
                getPlayerRule: () => ({
                    getAttackPowerModifier: () => 0,
                    getDefenseModifier: () => 0,
                }),
            }),
            getTileMap: () => ({
                getMapSize: () => ({ getWidth: () => 10, getHeight: () => 10 }),
                getTile: () => tile,
                getTotalIncomeForPlayer: (idx: number) => (idx === 1 ? 3000 : 4000),
                getTilesCountForPlayer: (idx: number) => (idx === 1 ? 3 : 4),
                getTotalGlobalAttackBonus: () => 0,
                getTotalGlobalDefenseBonus: () => 0,
            }),
            getUnitMap: () => ({
                getAllUnitsOnMap: () => (activeUnits.length > 0 ? [activeUnits[0]] : []),
                getUnitOnMap: () => activeUnits[0] ?? null,
                getUnitsLoadedByLoader: () => activeUnits.slice(1),
            }),
            getWarEventManager: () => ({
                ...origEventManager,
                getOpaAttackPowerModifier: () => 0,
                getOpaDefenseModifier: () => 0,
            }),
        };

        try {
            AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: warRef as never });
            const { container } = render(<WarHudPage />);

            const root = container.querySelector("[data-war-hud-root='true']") as HTMLElement;
            const workspace = root.querySelector("[data-war-hud-workspace='true']") as HTMLElement;
            const inlineLayer = workspace.querySelector("[data-war-hud-inline-layer='true']") as HTMLElement;
            const persistentText = inlineLayer.querySelector("[data-war-hud-persistent-text='true']") as HTMLElement;
            const leftColumn = workspace.querySelector("[data-war-hud-left-column='true']") as HTMLElement;
            const rightColumn = workspace.querySelector("[data-war-hud-right-column='true']") as HTMLElement;
            const leftRail = leftColumn.querySelector("[data-war-hud-left-rail='true']") as HTMLElement;
            const rightRail = rightColumn.querySelector("[data-war-hud-right-rail='true']") as HTMLElement;
            const briefRoot = leftColumn.querySelector("[data-war-hud-brief='true']") as HTMLElement;

            // Root flex column must NOT put brief card as a direct sibling shrinking workspace height
            expect(root.querySelector(":scope > [data-war-hud-brief='true']")).toBeNull();
            expect(workspace).not.toBeNull();
            expect(workspace).toHaveClass("pointer-events-none", "relative", "min-h-0", "flex-1", "overflow-hidden");

            // Inline overlay layer is absolutely positioned with rail clearance and bounded text width
            expect(inlineLayer).toHaveClass("pointer-events-none", "absolute", "inset-x-0", "top-0");
            expect(inlineLayer).toHaveClass("pl-[calc(var(--tw-safe-left)+4rem)]", "pr-[calc(var(--tw-safe-right)+4rem)]");
            expect(persistentText).toHaveClass("max-w-[min(100%,44rem)]");

            // Left column houses top-anchored left rail (COP/SCOP) and bottom-anchored height-bounded brief card
            expect(leftColumn).toHaveClass("pointer-events-none", "absolute", "inset-y-0", "left-0", "justify-between");
            expect(leftRail).toHaveClass("max-h-full", "min-h-0", "shrink-0", "pt-1.5");
            expect(leftRail.querySelector("[data-war-hud-action='cop']")).toHaveClass("shrink-0");
            expect(leftRail.querySelector("[data-war-hud-action='scop']")).toHaveClass("shrink-0");
            expect(briefRoot).toHaveAttribute("data-war-hud-brief-variant", "mini");
            expect(briefRoot).toHaveClass("mt-auto", "max-h-full", "min-h-0");
            expect(briefRoot).not.toHaveClass("flex-1");
            expect(briefRoot).not.toHaveClass("h-full");

            // Right column is an independent sibling centered vertically with bounded rail and shrink-0 buttons
            expect(rightColumn.parentElement).toBe(workspace);
            expect(leftColumn.parentElement).toBe(workspace);
            expect(rightColumn).not.toBe(leftColumn);
            expect(rightColumn.contains(briefRoot)).toBe(false);
            expect(rightColumn).toHaveClass("pointer-events-none", "absolute", "inset-y-0", "right-0", "max-h-full", "justify-center");
            expect(rightRail).toHaveClass("max-h-full", "min-h-0", "shrink-0");

            const captureRightState = () => {
                const buttons = Array.from(rightRail.querySelectorAll("[data-war-hud-action]"));
                expect(buttons.length).toBeGreaterThan(0);
                for (const btn of buttons) {
                    expect(btn).toHaveClass("shrink-0");
                }
                return {
                    colClass: rightColumn.className,
                    railClass: rightRail.className,
                    actions: buttons.map(b => b.getAttribute("data-war-hud-action")),
                };
            };
            const baselineRight = captureRightState();
            const baselineLeftRailClass = leftRail.className;

            // Transition 0 -> 2 units (non-scrollable)
            act(() => {
                activeUnits = [makeUnit(1, "APC"), makeUnit(2, "Infantry")];
                Notifications_Dispatcher.dispatch("BwCursorGridIndexChanged");
            });
            const stack2 = briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']") as HTMLElement;
            expect(stack2).toHaveClass("min-h-0", "overflow-visible");
            expect(leftColumn.querySelector("[data-war-hud-right-rail='true']")).toBeNull();
            expect(workspace.querySelector("[data-war-hud-right-column='true']")).toBe(rightColumn);
            expect(rightColumn.querySelector("[data-war-hud-right-rail='true']")).toBe(rightRail);
            expect(captureRightState()).toEqual(baselineRight);
            expect(leftColumn.querySelector("[data-war-hud-left-rail='true']")).toBe(leftRail);
            expect(leftRail.className).toBe(baselineLeftRailClass);

            // Transition 2 -> 5 units (scrollable stack)
            act(() => {
                activeUnits = [
                    makeUnit(1, "Carrier"),
                    makeUnit(2, "Tank"),
                    makeUnit(3, "Artillery"),
                    makeUnit(4, "Recon"),
                    makeUnit(5, "Infantry"),
                ];
                Notifications_Dispatcher.dispatch("BwCursorGridIndexChanged");
            });
            const stack5 = briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']") as HTMLElement;
            expect(stack5).toHaveClass("min-h-0", "max-h-[38dvh]", "overflow-y-auto");
            expect(workspace.querySelector("[data-war-hud-right-column='true']")).toBe(rightColumn);
            expect(rightColumn.querySelector("[data-war-hud-right-rail='true']")).toBe(rightRail);
            expect(captureRightState()).toEqual(baselineRight);
            expect(leftColumn.querySelector("[data-war-hud-left-rail='true']")).toBe(leftRail);
            expect(leftRail.className).toBe(baselineLeftRailClass);

            // Collapse and re-expand unit stack
            const toggle = briefRoot.querySelector("[data-war-hud-unit-brief-toggle='true']") as HTMLElement;
            fireEvent.click(toggle);
            expect(briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']")).toBeNull();
            expect(captureRightState()).toEqual(baselineRight);
            expect(leftRail.className).toBe(baselineLeftRailClass);

            fireEvent.click(toggle);
            expect(briefRoot.querySelector("[data-war-hud-unit-brief-stack='true']")).not.toBeNull();
            expect(captureRightState()).toEqual(baselineRight);
            expect(leftRail.className).toBe(baselineLeftRailClass);
        } finally {
            uninstallHud();
        }
    });

    it("centers CO eye strip and stacks fund above energy with icons across all viewports", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        try {
            const mock = createMockWar({ kind: "MultiPlayerWar", isFoggy: true });
            const origGetCoBasicCfg = mock.war.getGcData().getCoBasicCfg;
            (mock.war.getGcData() as { getCoBasicCfg: () => unknown }).getCoBasicCfg = () => ({
                getImage: () => 1,
            });
            try {
                AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mock.war as never });
                const { container } = render(<WarHudPage />);

                for (const [w, h, variant] of [
                    [1440, 900, "desktop"],
                    [375, 812, "mobilePortrait"],
                    [844, 390, "mobileLandscapeShort"],
                ] as const) {
                    act(() => {
                        setViewport(w, h);
                    });
                    const topBar = container.querySelector("[data-war-hud-topbar='true']") as HTMLElement;
                    expect(topBar).toHaveAttribute("data-war-hud-variant", variant);

                    const coBtn = topBar.querySelector("[data-war-hud-co-btn='true']") as HTMLElement;
                    expect(coBtn).toHaveClass("inline-flex", "items-center", "justify-center", "leading-none");

                    const coEye = coBtn.querySelector("[data-co-eye-id]") as HTMLElement;
                    expect(coEye).toHaveAttribute("data-co-eye-frame", "true");
                    expect(coEye).toHaveClass("box-border", "justify-start", "p-px", "border");
                    expect(coEye.style.backgroundColor).toBe("var(--tw-skin-surface-strong)");
                    expect(coEye.style.borderColor).toBe("var(--tw-skin-border)");
                    expect(coEye.querySelector("[data-sprite-key^='uncompressedTriangle']")).toBeNull();
                    const expectedEyeHeight = variant === "mobileLandscapeShort"
                        ? 24
                        : (variant === "mobilePortrait" ? 20 : 30);
                    const expectedEyeWidth = expectedEyeHeight * 3;
                    expect(coEye).toHaveAttribute("data-co-eye-height", String(expectedEyeHeight));
                    expect(coEye.style.width).toBe(`${expectedEyeWidth + 4}px`);
                    expect(coEye.style.height).toBe(`${expectedEyeHeight + 4}px`);
                    const eyeSprite = coEye.querySelector("[data-sprite-key^='coEye']") as HTMLElement;
                    expect(eyeSprite).not.toBeNull();
                    expect(eyeSprite).toHaveClass("relative", "z-10");
                    expect(eyeSprite.style.height).toBe(`${expectedEyeHeight}px`);
                    expect(Number.parseFloat(eyeSprite.style.width)).toBeLessThanOrEqual(expectedEyeWidth);

                    const fundRow = topBar.querySelector("[data-war-hud-fund-row='true']") as HTMLElement;
                    const energyRow = topBar.querySelector("[data-war-hud-energy-row='true']") as HTMLElement;
                    expect(fundRow).not.toBeNull();
                    expect(energyRow).not.toBeNull();
                    const fundIcon = fundRow.querySelector("[data-war-hud-fund-icon='true']") as HTMLElement;
                    expect(fundIcon).not.toBeNull();
                    const energyIcon = energyRow.querySelector("[data-war-hud-energy-icon='true']") as HTMLElement;
                    expect(energyIcon).not.toBeNull();
                    // Player 1 has 25000 >= 20000 COP threshold in createMockWar
                    expect(energyIcon).toHaveClass("text-status-success");
                    // Fund row precedes energy row and they are stacked in separate rows
                    expect(fundRow.compareDocumentPosition(energyRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

                    const resources = topBar.querySelector("[data-war-hud-resources='true']") as HTMLElement;
                    expect(resources).toHaveClass("flex-col");
                    expect(fundRow.parentElement).toBe(resources);
                    expect(energyRow.parentElement).toBe(resources);
                    expect(fundRow.firstElementChild).toBe(fundIcon);
                    expect(energyRow.firstElementChild).toBe(energyIcon);

                    if (variant === "mobilePortrait") {
                        const meta = topBar.querySelector("[data-war-hud-portrait-meta='true']") as HTMLElement;
                        expect(meta).not.toBeNull();
                        expect(meta.textContent).toContain("T3");
                        const timer = meta.querySelector("[data-war-hud-portrait-timer='true']") as HTMLElement;
                        expect(timer).not.toBeNull();
                        expect(timer.textContent).toBe("01:00:00");
                        expect(meta.compareDocumentPosition(resources) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
                        expect(resources.contains(timer)).toBe(false);
                    }
                    if (variant === "desktop") {
                        expect(topBar.querySelector("[data-war-hud-player-summary='true']")).not.toBeNull();
                    }
                    if (variant === "mobileLandscapeShort") {
                        expect(topBar).toHaveClass("min-h-10");
                    }
                }

                // Energy icon falls back to accent-gold when neither COP nor SCOP is ready
                const player1 = mock.war.getPlayer(1) as { getCoCurrentEnergy: () => number };
                player1.getCoCurrentEnergy = () => 5000;
                act(() => {
                    Notifications_Dispatcher.dispatch("BwTurnIndexChanged");
                });
                act(() => {
                    setViewport(1440, 900);
                });
                const energyIconLow = container.querySelector("[data-war-hud-energy-icon='true']") as HTMLElement;
                expect(energyIconLow).toHaveClass("text-accent-gold");

                // Fogged enemy fund still displays the fund icon
                const player1Fog = mock.war.getPlayer(1) as { getTeamIndex: () => number };
                player1Fog.getTeamIndex = () => 2;
                act(() => {
                    Notifications_Dispatcher.dispatch("BwTurnIndexChanged");
                });
                const foggedFundRow = container.querySelector("[data-war-hud-fund-row='true']") as HTMLElement;
                expect(foggedFundRow.textContent).toContain("???? (+??)");
                expect(foggedFundRow.querySelector("[data-war-hud-fund-icon='true']")).not.toBeNull();

                // ReplayWar desktop hides fund row while keeping energy row and icon
                const replayMock = createMockWar({ kind: "ReplayWar" });
                act(() => {
                    AppSessions_ActiveWarStore.setActiveWar({ kind: "ReplayWar", war: replayMock.war as never });
                });
                expect(container.querySelector("[data-war-hud-fund-row='true']")).toBeNull();
                const replayEnergyRow = container.querySelector("[data-war-hud-energy-row='true']") as HTMLElement;
                expect(replayEnergyRow).not.toBeNull();
                expect(replayEnergyRow.querySelector("[data-war-hud-energy-icon='true']")).not.toBeNull();
            } finally {
                (mock.war.getGcData() as { getCoBasicCfg: unknown }).getCoBasicCfg = origGetCoBasicCfg;
            }
        } finally {
            uninstallHud();
        }
    });

    it("unifies icon-only undo/redo controls at bottom-right across desktop, short landscape, and portrait with safe-area integration", async () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({ kind: "SinglePlayerWar" });
        const retractState = {
            canRetract: true,
            nextRetractId: 2,
            availableIds: new Set<number>([0, 1, 2]),
        };
        const setNextRetractId = vi.fn((id: number) => {
            retractState.nextRetractId = id;
        });
        const fastLoadState = vi.fn();

        const spwWar = mock.war as unknown as {
            getSaveSlotIndex: () => number | null;
            getSinglePlayerScore: () => number | null;
            getRetractManager: () => {
                getCanRetract: () => boolean;
                getNextRetractId: () => number;
                getRetractState: (id: number) => Uint8Array | null;
                setNextRetractId: (id: number) => void;
            };
            fastLoadState: (data: unknown) => void;
        };
        spwWar.getSaveSlotIndex = () => 0;
        spwWar.getSinglePlayerScore = () => null;
        spwWar.getRetractManager = () => ({
            getCanRetract: () => retractState.canRetract,
            getNextRetractId: () => retractState.nextRetractId,
            getRetractState: (id: number) => (retractState.availableIds.has(id) ? new Uint8Array() : null),
            setNextRetractId,
        });
        spwWar.fastLoadState = fastLoadState;

        const origGetBounding = HTMLElement.prototype.getBoundingClientRect;
        HTMLElement.prototype.getBoundingClientRect = function mockRect(this: HTMLElement) {
            if (this.getAttribute("data-war-hud-topbar") === "true") {
                const h = this.getAttribute("data-war-hud-variant") === "mobileLandscapeShort" ? 36 : 56;
                return { width: window.innerWidth, height: h, top: 0, left: 0, right: window.innerWidth, bottom: h, x: 0, y: 0, toJSON: () => ({}) };
            }
            if (this.getAttribute("data-war-hud-right-rail") === "true") {
                const w = window.innerHeight <= 500 ? 48 : 140;
                return { width: w, height: 220, top: 60, left: window.innerWidth - w, right: window.innerWidth, bottom: 280, x: window.innerWidth - w, y: 60, toJSON: () => ({}) };
            }
            if (this.getAttribute("data-war-hud-retract") === "true") {
                return { width: 96, height: 50, top: window.innerHeight - 50, left: window.innerWidth - 96, right: window.innerWidth, bottom: window.innerHeight, x: window.innerWidth - 96, y: window.innerHeight - 50, toJSON: () => ({}) };
            }
            if (this.getAttribute("data-war-hud-mobile-dock") === "true") {
                return { width: 375, height: 108, top: 704, left: 0, right: 375, bottom: 812, x: 0, y: 704, toJSON: () => ({}) };
            }
            if (this.getAttribute("data-war-hud-brief") === "true") {
                const h = this.getAttribute("data-war-hud-brief-variant") === "mini" ? 34 : 40;
                return { width: 160, height: h, top: window.innerHeight - h, left: 0, right: 160, bottom: window.innerHeight, x: 0, y: window.innerHeight - h, toJSON: () => ({}) };
            }
            return origGetBounding.call(this);
        };

        try {
            AppSessions_ActiveWarStore.setActiveWar({ kind: "SinglePlayerWar", war: mock.war as never });
            const { container } = render(<WarHudPage />);

            // Desktop (1440x900): retract lives inside rightColumn, outside rightRail, icon-only, updates bottom safe area
            const desktopRightColumn = container.querySelector("[data-war-hud-right-column='true']") as HTMLElement;
            const desktopRightRail = desktopRightColumn.querySelector("[data-war-hud-right-rail='true']") as HTMLElement;
            const desktopRetract = desktopRightColumn.querySelector("[data-war-hud-retract='true']") as HTMLElement;
            expect(desktopRetract).not.toBeNull();
            expect(desktopRetract).toHaveAttribute("data-war-hud-retract-variant", "desktop");
            expect(desktopRightRail.contains(desktopRetract)).toBe(false);
            expect(desktopRightRail.querySelector("[data-war-hud-action='undo']")).toBeNull();
            expect(desktopRightRail.querySelector("[data-war-hud-action='redo']")).toBeNull();
            expect(desktopRightColumn).toHaveClass("justify-between");

            const desktopUndo = within(desktopRetract).getByRole("button", { name: "Undo" });
            const desktopRedo = within(desktopRetract).getByRole("button", { name: "Redo" });
            expect(desktopUndo.textContent).toBe("");
            expect(desktopRedo.textContent).toBe("");
            expect(desktopUndo).toBeEnabled();
            expect(desktopRedo).toBeEnabled();
            expect(desktopUndo).not.toHaveAttribute("title");
            expect(desktopRedo).not.toHaveAttribute("title");

            // bottom uses max(brief=40, retract=50) + 4 = 54; right uses max(rail=140, retract=96) + 4 = 144
            expect(UiBridges_BoardCameraBridge.getSafeAreaInsets()).toEqual({
                top: 60,
                right: 144,
                bottom: 54,
                left: 0,
                unit: "viewport",
            });

            fireEvent.click(desktopUndo);
            expect(fastLoadState).toHaveBeenCalledTimes(1);
            expect(setNextRetractId).toHaveBeenCalledWith(1);

            fireEvent.click(desktopRedo);
            expect(fastLoadState).toHaveBeenCalledTimes(2);
            expect(setNextRetractId).toHaveBeenCalledWith(2);

            // Restore initial state for remaining checks
            retractState.nextRetractId = 2;
            fastLoadState.mockClear();
            setNextRetractId.mockClear();

            // Mobile Short Landscape (844x390): bottom-right outside rightRail & absent from More Actions popover
            act(() => {
                setViewport(844, 390);
            });
            const shortRightColumn = container.querySelector("[data-war-hud-right-column='true']") as HTMLElement;
            const shortRightRail = shortRightColumn.querySelector("[data-war-hud-right-rail='true']") as HTMLElement;
            const shortRetract = shortRightColumn.querySelector("[data-war-hud-retract='true']") as HTMLElement;
            expect(shortRetract).not.toBeNull();
            expect(shortRetract).toHaveAttribute("data-war-hud-retract-variant", "mobileLandscapeShort");
            expect(shortRightRail.contains(shortRetract)).toBe(false);
            expect(within(shortRetract).getByRole("button", { name: "Undo" }).textContent).toBe("");
            expect(within(shortRetract).getByRole("button", { name: "Redo" }).textContent).toBe("");
            expect(within(shortRetract).getByRole("button", { name: "Undo" })).toHaveAttribute("title", "Undo");
            expect(within(shortRetract).getByRole("button", { name: "Redo" })).toHaveAttribute("title", "Redo");

            // right uses max(rail=48, retract=96) + 4 = 100; bottom uses max(mini brief=34, retract=50) + 4 = 54
            expect(UiBridges_BoardCameraBridge.getSafeAreaInsets()).toEqual({
                top: 40,
                right: 100,
                bottom: 54,
                left: 0,
                unit: "viewport",
            });

            fireEvent.click(within(shortRightRail).getByRole("button", { name: "More Actions" }));
            const morePopover = await screen.findByRole("dialog");
            expect(within(morePopover).getByRole("button", { name: "Save Game" })).toBeInTheDocument();
            expect(within(morePopover).queryByRole("button", { name: "Undo" })).toBeNull();
            expect(within(morePopover).queryByRole("button", { name: "Redo" })).toBeNull();

            // Mobile Portrait (375x812): sits in lower row beside brief card, NOT inside context strip
            act(() => {
                setViewport(375, 812);
            });
            const portraitLowerRow = container.querySelector("[data-war-hud-portrait-lower-row='true']") as HTMLElement;
            expect(portraitLowerRow).not.toBeNull();
            const portraitBrief = portraitLowerRow.querySelector("[data-war-hud-brief='true']") as HTMLElement;
            const portraitRetract = portraitLowerRow.querySelector("[data-war-hud-retract='true']") as HTMLElement;
            expect(portraitBrief).not.toBeNull();
            expect(portraitRetract).not.toBeNull();
            expect(portraitRetract).toHaveAttribute("data-war-hud-retract-variant", "mobilePortrait");

            const contextStrip = container.querySelector("[data-war-hud-context-strip='true']");
            if (contextStrip != null) {
                expect(contextStrip.querySelector("[data-war-hud-action='undo']")).toBeNull();
                expect(contextStrip.querySelector("[data-war-hud-action='redo']")).toBeNull();
            }

            const portraitUndo = within(portraitRetract).getByRole("button", { name: "Undo" });
            const portraitRedo = within(portraitRetract).getByRole("button", { name: "Redo" });
            expect(portraitUndo.textContent).toBe("");
            expect(portraitRedo.textContent).toBe("");
            fireEvent.click(portraitUndo);
            expect(fastLoadState).toHaveBeenCalledTimes(1);
            expect(setNextRetractId).toHaveBeenCalledWith(1);

            // Disabled states reflect canUndo / canRedo
            retractState.nextRetractId = 2;
            retractState.availableIds = new Set<number>([0]);
            act(() => {
                Notifications_Dispatcher.dispatch("SpwRetractStateLoaded");
            });
            expect(within(portraitRetract).getByRole("button", { name: "Undo" })).toBeEnabled();
            expect(within(portraitRetract).getByRole("button", { name: "Redo" })).toBeDisabled();

            // Hidden when canRetract is false
            retractState.canRetract = false;
            act(() => {
                Notifications_Dispatcher.dispatch("SpwRetractStateLoaded");
            });
            expect(container.querySelector("[data-war-hud-retract='true']")).toBeNull();

            // Hidden in MultiPlayerWar
            act(() => {
                setViewport(1440, 900);
                const mpwMock = createMockWar({ kind: "MultiPlayerWar" });
                AppSessions_ActiveWarStore.setActiveWar({ kind: "MultiPlayerWar", war: mpwMock.war as never });
            });
            expect(container.querySelector("[data-war-hud-retract='true']")).toBeNull();
        } finally {
            HTMLElement.prototype.getBoundingClientRect = origGetBounding;
            uninstallHud();
        }
    });

    it("enables undo immediately when SpwRetractStateAdded fires for the active war", () => {
        const uninstallHud = AppSessions_WarHudStore.install();
        const mock = createMockWar({ kind: "SinglePlayerWar" });
        const foreignMock = createMockWar({ kind: "SinglePlayerWar" });
        const retractState = {
            canRetract: true,
            nextRetractId: 1,
            availableIds: new Set<number>([0]),
        };
        const setNextRetractId = vi.fn((id: number) => {
            retractState.nextRetractId = id;
        });
        const fastLoadState = vi.fn();

        const spwWar = mock.war as unknown as {
            getSaveSlotIndex: () => number | null;
            getSinglePlayerScore: () => number | null;
            getRetractManager: () => {
                getCanRetract: () => boolean;
                getNextRetractId: () => number;
                getRetractState: (id: number) => Uint8Array | null;
                setNextRetractId: (id: number) => void;
            };
            fastLoadState: (data: unknown) => void;
        };
        spwWar.getSaveSlotIndex = () => 0;
        spwWar.getSinglePlayerScore = () => null;
        spwWar.getRetractManager = () => ({
            getCanRetract: () => retractState.canRetract,
            getNextRetractId: () => retractState.nextRetractId,
            getRetractState: (id: number) => (retractState.availableIds.has(id) ? new Uint8Array() : null),
            setNextRetractId,
        });
        spwWar.fastLoadState = fastLoadState;

        try {
            setViewport(1440, 900);
            AppSessions_ActiveWarStore.setActiveWar({ kind: "SinglePlayerWar", war: mock.war as never });
            const { container } = render(<WarHudPage />);

            const retractRoot = container.querySelector("[data-war-hud-retract='true']") as HTMLElement;
            expect(retractRoot).not.toBeNull();
            expect(within(retractRoot).getByRole("button", { name: "Undo" })).toBeDisabled();
            expect(within(retractRoot).getByRole("button", { name: "Redo" })).toBeDisabled();

            // WarOperationNormalExecuted fires before retract state is added -> Undo remains disabled
            act(() => {
                Notifications_Dispatcher.dispatch("WarOperationNormalExecuted");
            });
            expect(within(retractRoot).getByRole("button", { name: "Undo" })).toBeDisabled();

            // Foreign-war SpwRetractStateAdded does not refresh the active war's Undo button
            retractState.nextRetractId = 2;
            retractState.availableIds.add(1);
            act(() => {
                Notifications_Dispatcher.dispatch("SpwRetractStateAdded", { war: foreignMock.war as never });
            });
            expect(within(retractRoot).getByRole("button", { name: "Undo" })).toBeDisabled();

            // Active-war SpwRetractStateAdded enables Undo immediately without moving cursor or second action
            act(() => {
                Notifications_Dispatcher.dispatch("SpwRetractStateAdded", { war: mock.war as never });
            });
            const undoBtn = within(retractRoot).getByRole("button", { name: "Undo" });
            expect(undoBtn).toBeEnabled();
            expect(within(retractRoot).getByRole("button", { name: "Redo" })).toBeDisabled();

            fireEvent.click(undoBtn);
            expect(fastLoadState).toHaveBeenCalledTimes(1);
            expect(setNextRetractId).toHaveBeenCalledWith(1);
        } finally {
            uninstallHud();
        }
    });
});
