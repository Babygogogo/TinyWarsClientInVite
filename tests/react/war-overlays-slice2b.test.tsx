import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_LangStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AuxiliaryTypes_GridIndex,
    BaseWar_Model_BwHudHelpers,
    Dialogues_Constants,
    Geometries_Constants,
    Helpers_InputGate,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_Constants,
    Lang_TextType,
    Notifications_Dispatcher,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Stages_DomHost,
    UiBridges_AppUiBridge,
    UiBridges_BoardCameraBridge,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    UiBridges_WarUiBridge,
    Units_Constants,
    WarTypes_Constants,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
} from "../../src/internal.ts";
import { MapSimpleDialogue } from "../../src/proto/schema/CommonProto/Map/MapSimpleDialogue.ts";
import { WeaBigDialogueSimple } from "../../src/proto/schema/CommonProto/WarEvent/WeaBigDialogueSimple.ts";
import { WeaSmallDialogueSimple } from "../../src/proto/schema/CommonProto/WarEvent/WeaSmallDialogueSimple.ts";
import {
    WAR_HUD_SLICE_ID,
    createReactWarUiBridgeController,
    installReactWarUiBridge,
} from "../../src/react/bridge/ReactWarUiBridge.ts";
import { computeBoardAnchoredPosition } from "../../src/react/features/warHud/boardAnchorPositioning.ts";
import { WarDamagePreviewOverlay } from "../../src/react/features/warHud/WarDamagePreviewOverlay.tsx";
import { WarPresentationOverlayHost } from "../../src/react/features/warHud/WarPresentationOverlayHost.tsx";
import { WarProduceUnitOverlay } from "../../src/react/features/warHud/WarProduceUnitOverlay.tsx";
import { WarUnitActionsOverlay } from "../../src/react/features/warHud/WarUnitActionsOverlay.tsx";
import { installWarHudSlice } from "../../src/react/shell/warHudRegistration.ts";

function seedSlice2BText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.A0021, "Damage preview settings help."],
        [Lang_TextType.TextType.A0226, "Are you sure you want to skip the story?"],
        [Lang_TextType.TextType.B0008, "A"],
        [Lang_TextType.TextType.B0009, "B"],
        [Lang_TextType.TextType.B0030, "N"],
        [Lang_TextType.TextType.B0049, "Produce"],
        [Lang_TextType.TextType.B0050, "Wait"],
        [Lang_TextType.TextType.B0053, "Insufficient fund"],
        [Lang_TextType.TextType.B0077, "Deal"],
        [Lang_TextType.TextType.B0078, "Take"],
        [Lang_TextType.TextType.B0079, "Cost"],
        [Lang_TextType.TextType.B0090, "Actions"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0267, "Detailed Info"],
        [Lang_TextType.TextType.B0334, "Base Damage Chart"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0665, "Skip"],
        [Lang_TextType.TextType.B0679, "Turn Start!"],
        [Lang_TextType.TextType.B0691, "Build"],
        [Lang_TextType.TextType.B0828, "Damage Calculator"],
        [Lang_TextType.TextType.B0896, "No available units"],
        [Lang_TextType.TextType.B0954, "Production"],
        [Lang_TextType.TextType.B1221, "Progress"],
        [Lang_TextType.TextType.F0138, "Remaining %s"],
        [Lang_TextType.TextType.F0266, "Unit limit reached (%s / %s)"],
        [Lang_TextType.TextType.Fund, "Fund"],
        [Lang_TextType.TextType.Hp, "HP"],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

function setViewport(width: number, height: number): void {
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    window.dispatchEvent(new Event("resize"));
}

function rectsOverlap(
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
): boolean {
    return a.x < b.x + b.width
        && a.x + a.width > b.x
        && a.y < b.y + b.height
        && a.y + a.height > b.y;
}

function minClearance(
    overlay: { x: number; y: number; width: number; height: number },
    target: { x: number; y: number; width: number; height: number },
): number {
    const dx = Math.max(target.x - (overlay.x + overlay.width), overlay.x - (target.x + target.width), 0);
    const dy = Math.max(target.y - (overlay.y + overlay.height), overlay.y - (target.y + target.height), 0);
    return Math.hypot(dx, dy);
}

function createFakeGameConfig(): GameConfigs_GameConfig.GameConfig {
    return {
        getCoBasicCfg: (coId: number) => ({ getImage: () => coId }),
        getCoNameAndTierText: (coId: number) => `CO#${coId}`,
        getUnitTemplateCfg: (unitType: number) => ({
            getProductionCost: () => (unitType === 1 ? 1000 : unitType === 2 ? 7000 : 16000),
            getNameTextId: () => unitType,
            getName: () => `Unit ${unitType}`,
        }),
        getTextArray: (textId: number) => [`Unit ${textId}`],
        getUnitName: (unitType: number) => `Unit ${unitType}`,
    } as unknown as GameConfigs_GameConfig.GameConfig;
}

function createMockWarForOverlays(options?: {
    fund?: number;
    producibleUnitTypes?: number[];
    unitsCount?: number;
    maxUnitsCount?: number | null;
    skillCfg?: {
        getHpLowerLimit: () => number;
        getHpUpperLimit: () => number;
        getCostMultiplierPct: () => number;
    } | null;
    damagePreviewEnabled?: boolean;
}) {
    const state = {
        fund: options?.fund ?? 5000,
        damagePreviewSettings: {
            isEnabled: options?.damagePreviewEnabled ?? false,
            settings: [] as Array<{ playerIndex: number; isForcedInCoZone: boolean; extraCommandTowerCount: number }>,
        },
        isRequesting: false,
    };
    const cancelCurrentState = vi.fn();
    const applyIdle = vi.fn();
    const setStateId = vi.fn();
    const clearAllDataForStates = vi.fn();
    const updateView = vi.fn();
    const setTileProduction = vi.fn();
    const gcData = createFakeGameConfig();
    const cursorGrid = new AuxiliaryTypes_GridIndex.GridIndex(3, 4);

    const player = {
        getPlayerIndex: () => 1,
        getTeamIndex: () => 1,
        getCoId: () => 1,
        getUnitAndTileSkinId: () => 1,
        getFund: () => state.fund,
        getUnitCostModifier: () => 1,
        getUnitCostOffset: () => 0,
    };

    const enemyPlayer = {
        getPlayerIndex: () => 2,
        getTeamIndex: () => 2,
        getCoId: () => 2,
        getUnitAndTileSkinId: () => 2,
        getFund: () => 5000,
        getUnitCostModifier: () => 1,
        getUnitCostOffset: () => 0,
    };

    const tile = {
        getPlayer: () => player,
        getProducibleUnitTypeArrayForPlayer: () => options?.producibleUnitTypes ?? [1, 2, 3],
        getEffectiveSelfUnitProductionSkillCfg: () => options?.skillCfg ?? null,
    };

    const enemyUnit = {
        getPlayerIndex: () => 2,
        getPlayer: () => enemyPlayer,
        getUnitTypeId: () => 1,
        getCurrentHp: () => 100,
    };

    const actionPlanner = {
        getWar: () => war,
        getStateId: () => 1,
        setStateId,
        clearAllDataForStates,
        updateView,
        checkIsStateRequesting: () => state.isRequesting,
        cancelCurrentState,
        setTileProductionGridIndex: setTileProduction,
        getTileProductionGridIndex: () => cursorGrid,
        getFocusUnit: () => null,
        getMovePath: () => [],
    };

    const war = {
        getIsRunning: () => true,
        getWarType: () => WarTypes_Constants.WarTypeId.McwStd,
        getGcData: () => gcData,
        getPlayerIndexInTurn: () => 1,
        getPlayerInTurn: () => player,
        getPlayer: (idx: number) => (idx === 2 ? enemyPlayer : player),
        getCursor: () => ({ getGridIndex: () => cursorGrid }),
        getActionPlanner: () => actionPlanner,
        getTileMap: () => ({ getTile: () => tile }),
        getUnitMap: () => ({
            getUnitOnMap: () => enemyUnit,
            countAllUnitsForPlayer: () => options?.unitsCount ?? 1,
        }),
        getCommonSettingManager: () => ({
            getInstanceWarRule: () => ({
                getWarRuleCommonData: () => ({
                    getPlayerRuleList: () => [
                        {
                            getPlayerIndex: () => 1,
                            getMaxUnitsCount: () => options?.maxUnitsCount ?? null,
                        },
                    ],
                }),
            }),
        }),
        getDamagePreviewSettings: () => state.damagePreviewSettings,
        setDamagePreviewEnabled: vi.fn((enabled: boolean) => {
            state.damagePreviewSettings.isEnabled = enabled;
            Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war: war as never });
        }),
        toggleDamagePreviewForcedInCoZone: vi.fn((playerIndex: number) => {
            const existing = state.damagePreviewSettings.settings.find(v => v.playerIndex === playerIndex);
            if (existing) {
                existing.isForcedInCoZone = !existing.isForcedInCoZone;
            } else {
                state.damagePreviewSettings.settings.push({
                    playerIndex,
                    isForcedInCoZone: true,
                    extraCommandTowerCount: 0,
                });
            }
            Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war: war as never });
        }),
        adjustDamagePreviewExtraCommandTowerCount: vi.fn((playerIndex: number, delta: number) => {
            const existing = state.damagePreviewSettings.settings.find(v => v.playerIndex === playerIndex);
            if (existing) {
                existing.extraCommandTowerCount = Math.max(0, existing.extraCommandTowerCount + delta);
            } else if (delta > 0) {
                state.damagePreviewSettings.settings.push({
                    playerIndex,
                    isForcedInCoZone: false,
                    extraCommandTowerCount: delta,
                });
            }
            Notifications_Dispatcher.dispatch("BwDamagePreviewSettingsChanged", { war: war as never });
        }),
        getWarEventManager: () => ({
            handleEscapeText: (text: string) => text,
        }),
    } as unknown as BaseWar_Model_War.War;

    return {
        war,
        state,
        cursorGrid,
        actionPlanner,
        cancelCurrentState,
        applyIdle,
        setStateId,
    };
}

beforeEach(() => {
    seedSlice2BText();
    vi.useRealTimers();
    setViewport(1440, 900);
    Stages_DomHost.install({ enableWebGlFallbackOverlay: false });
});

afterEach(() => {
    vi.useRealTimers();
    UiBridges_BoardCameraBridge.resetForTest();
    vi.restoreAllMocks();
});

describe("computeBoardAnchoredPosition (D2.4)", () => {
    it("prefers right side on desktop when horizontal space suffices and keeps >=12px gap", () => {
        const result = computeBoardAnchoredPosition({
            targetRect: { x: 400, y: 300, width: 48, height: 48 },
            overlaySize: { width: 180, height: 140 },
            viewport: { width: 1440, height: 900 },
            safeArea: { top: 60, right: 150, bottom: 72, left: 0 },
        });
        expect(result.placement).toBe("right");
        expect(result.x).toBeGreaterThanOrEqual(400 + 48 + 12);
        expect(rectsOverlap({ x: result.x, y: result.y, width: 180, height: 140 }, { x: 400, y: 300, width: 48, height: 48 })).toBe(false);
    });

    it("flips to left side when target is near right safe edge", () => {
        const target = { x: 1180, y: 300, width: 48, height: 48 };
        const result = computeBoardAnchoredPosition({
            targetRect: target,
            overlaySize: { width: 180, height: 140 },
            viewport: { width: 1440, height: 900 },
            safeArea: { top: 60, right: 150, bottom: 72, left: 0 },
        });
        expect(result.placement).toBe("left");
        expect(result.x + 180).toBeLessThanOrEqual(target.x - 12);
    });

    it("flips to top or bottom on 375x812 portrait mobile middle tile without overlapping target", () => {
        const target = { x: 163, y: 360, width: 48, height: 48 };
        const result = computeBoardAnchoredPosition({
            targetRect: target,
            overlaySize: { width: 180, height: 160 },
            viewport: { width: 375, height: 812 },
            safeArea: { top: 60, right: 0, bottom: 112, left: 0 },
        });
        expect(["top", "bottom"]).toContain(result.placement);
        const overlayRect = { x: result.x, y: result.y, width: 180, height: Math.min(160, result.maxHeight) };
        expect(minClearance(overlayRect, target)).toBeGreaterThanOrEqual(12);
        expect(result.y).toBeGreaterThanOrEqual(60);
        expect(result.y + overlayRect.height).toBeLessThanOrEqual(812 - 112);
    });

    it("preserves strictly >=12px clearance with fractional targetRect coordinates", () => {
        const target = { x: 329.0625, y: 344.375, width: 95.125, height: 95.125 };
        const result = computeBoardAnchoredPosition({
            targetRect: target,
            overlaySize: { width: 152, height: 66 },
            viewport: { width: 1440, height: 900 },
            safeArea: { top: 56, right: 140, bottom: 72, left: 0 },
        });
        expect(result.placement).toBe("right");
        expect(minClearance({ x: result.x, y: result.y, width: 152, height: 66 }, target)).toBeGreaterThanOrEqual(12);
    });

    it("clamps height inside safe area and preserves >=12px gap across corners on 1440x900, 375x812, and 844x390", () => {
        const cases = [
            { viewport: { width: 1440, height: 900 }, safeArea: { top: 60, right: 150, bottom: 72, left: 0 } },
            { viewport: { width: 375, height: 812 }, safeArea: { top: 56, right: 0, bottom: 120, left: 0 } },
            { viewport: { width: 844, height: 390 }, safeArea: { top: 40, right: 52, bottom: 38, left: 0 } },
        ];
        for (const c of cases) {
            const targets = [
                { x: 16, y: c.safeArea.top + 8, width: 48, height: 48 },
                { x: c.viewport.width / 2 - 24, y: c.viewport.height / 2 - 24, width: 48, height: 48 },
                { x: c.viewport.width - c.safeArea.right - 64, y: c.viewport.height - c.safeArea.bottom - 56, width: 48, height: 48 },
            ];
            for (const target of targets) {
                const res = computeBoardAnchoredPosition({
                    targetRect: target,
                    overlaySize: { width: 196, height: 260 },
                    viewport: c.viewport,
                    safeArea: c.safeArea,
                });
                const h = Math.min(260, res.maxHeight);
                const w = Math.min(196, res.maxWidth);
                expect(res.x).toBeGreaterThanOrEqual(Math.max(8, c.safeArea.left));
                expect(res.x + w).toBeLessThanOrEqual(c.viewport.width - Math.max(8, c.safeArea.right));
                expect(res.y).toBeGreaterThanOrEqual(Math.max(8, c.safeArea.top));
                expect(res.y + h).toBeLessThanOrEqual(c.viewport.height - Math.max(8, c.safeArea.bottom));
                expect(minClearance({ x: res.x, y: res.y, width: w, height: h }, target)).toBeGreaterThanOrEqual(12);
            }
        }
    });
});

describe("WarUnitActionsOverlay (BwUnitActionsPanel)", () => {
    it("renders actions, cost text, handles W/S/Arrow/J/K/Esc keyboard navigation, and stops pointer/wheel propagation", () => {
        Keyboard_KbManager.init();
        const mock = createMockWarForOverlays();
        const waitCb = vi.fn();
        const attackCb = vi.fn();
        const sfxSpy = vi.spyOn(Sounds_SoundPlayer, "playShortSfx").mockImplementation(() => {});
        const lowerListener = vi.fn();
        const removeLower = Keyboard_KbManager.addListener(lowerListener, null, -1);

        const parentPointer = vi.fn();
        const parentWheel = vi.fn();
        const { container } = render(
            <div onPointerDown={parentPointer} onWheel={parentWheel}>
                <WarUnitActionsOverlay
                    openData={{
                        war: mock.war,
                        destination: new AuxiliaryTypes_GridIndex.GridIndex(3, 4),
                        actionList: [
                            { actionType: Units_Constants.ActionTypeId.Wait, callback: waitCb },
                            { actionType: Units_Constants.ActionTypeId.ProduceUnit, produceUnitType: 1, costForProduceUnit: 1000, callback: attackCb },
                        ],
                    }}
                    revision={1}
                    safeArea={{ top: 56, right: 140, bottom: 72, left: 0 }}
                    spriteSyncRevision={0}
                />
            </div>,
        );

        const panel = container.querySelector("[data-war-unit-actions='true']")!;
        expect(panel).toHaveAttribute("data-panel-id", "BwUnitActionsPanel");
        expect(screen.getByText("Cost: 1000")).toBeInTheDocument();

        // Pointer/wheel events must not bubble to canvas.
        fireEvent.pointerDown(panel);
        fireEvent.wheel(panel);
        expect(parentPointer).not.toHaveBeenCalled();
        expect(parentWheel).not.toHaveBeenCalled();

        // Navigate down with S, verify WarInputController listener sees isHandled=true.
        fireEvent.keyDown(window, { key: "s" });
        expect(container.querySelector("[data-unit-action-index='1']")).toHaveAttribute("data-selected", "true");
        expect(lowerListener).toHaveBeenCalledWith(expect.objectContaining({ isHandled: true }));
        expect(sfxSpy).toHaveBeenCalledWith(Sounds_Constants.ShortSfxCode.CursorMove01);

        // Wrap back up with ArrowUp.
        fireEvent.keyDown(window, { key: "ArrowUp" });
        expect(container.querySelector("[data-unit-action-index='0']")).toHaveAttribute("data-selected", "true");

        // Confirm with J.
        fireEvent.keyDown(window, { key: "j" });
        expect(waitCb).toHaveBeenCalledTimes(1);

        // Cancel with K.
        fireEvent.keyDown(window, { key: "k" });
        expect(mock.cancelCurrentState).toHaveBeenCalledTimes(1);

        removeLower();
    });

    it("blocks A/Y leakage to lower-priority KbManager listeners and cancels exactly once on DOM Escape with NavigationBackController", () => {
        Keyboard_KbManager.init();
        const mock = createMockWarForOverlays();
        const lowerListener = vi.fn();
        const removeLower = Keyboard_KbManager.addListener(lowerListener, null, -1);
        const removeWarBack = AppSessions_NavigationBackController.setWarBackHandler(() => {
            mock.cancelCurrentState();
            return "consumed";
        });
        const onDomEscape = (event: KeyboardEvent): void => {
            AppSessions_NavigationBackController.handleDomEscape(event);
        };
        window.addEventListener("keydown", onDomEscape, false);

        try {
            render(
                <WarUnitActionsOverlay
                    openData={{
                        war: mock.war,
                        destination: new AuxiliaryTypes_GridIndex.GridIndex(3, 4),
                        actionList: [
                            { actionType: Units_Constants.ActionTypeId.Wait, callback: vi.fn() },
                        ],
                    }}
                    revision={1}
                    safeArea={{ top: 56, right: 140, bottom: 72, left: 0 }}
                    spriteSyncRevision={0}
                />,
            );

            fireEvent.keyDown(window, { key: "a" });
            fireEvent.keyDown(window, { key: "y" });
            expect(lowerListener).toHaveBeenCalledTimes(2);
            for (const call of lowerListener.mock.calls) {
                expect(call[0]).toMatchObject({ isHandled: true });
            }

            fireEvent.keyDown(window, { key: "Escape" });
            expect(mock.cancelCurrentState).toHaveBeenCalledTimes(1);
        } finally {
            window.removeEventListener("keydown", onDomEscape, false);
            removeWarBack();
            removeLower();
        }
    });
});

describe("WarDamagePreviewOverlay (BwDamagePreviewPanel)", () => {
    it("displays attack/counter values, toggles settings with A0021 help, adjusts COZ/towers, and opens calculator", () => {
        const mock = createMockWarForOverlays();
        const showHelpSpy = vi.spyOn(UiBridges_AppUiBridge, "showHelp").mockImplementation(() => {});
        const openLegacySpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        vi.spyOn(BaseWar_Model_BwHudHelpers, "calculateDamagePreview").mockReturnValue({
            attackDamage: 55,
            counterDamage: 20,
            attackerHp: 100,
            targetHp: 100,
            isTargetUnit: true,
        });
        vi.spyOn(BaseWar_Model_BwHudHelpers, "buildDamageCalculatorData").mockReturnValue({
            gameConfig: mock.war.getGcData(),
            weatherType: 0,
            attackerData: {} as never,
            defenderData: {} as never,
        });

        const { container, rerender } = render(
            <WarDamagePreviewOverlay
                openData={{ war: mock.war }}
                actionPlanner={null}
                cursorBrief={null}
                safeArea={{ top: 56, right: 140, bottom: 72, left: 0 }}
                spriteSyncRevision={0}
            />,
        );

        expect(container.querySelector("[data-damage-preview-attack='true']")).toHaveTextContent("55 / 100");
        expect(container.querySelector("[data-damage-preview-counter='true']")).toHaveTextContent("20 / 100");

        // Toggle settings ON -> shows A0021 help and enables settings.
        fireEvent.click(container.querySelector("[data-damage-preview-settings-toggle='true']")!);
        expect(showHelpSpy).toHaveBeenCalledTimes(1);
        expect(mock.war.setDamagePreviewEnabled).toHaveBeenCalledWith(true);

        rerender(
            <WarDamagePreviewOverlay
                openData={{ war: mock.war }}
                actionPlanner={{
                    stateId: 1,
                    isRequesting: false,
                    isExecutingAction: false,
                    showIgnoreAlly: false,
                    isIgnoreAlly: false,
                    showIgnoreEnemy: false,
                    isIgnoreEnemy: false,
                    damagePreview: {
                        attackDamage: 55,
                        counterDamage: 20,
                        attackerHp: 100,
                        targetHp: 100,
                        isTargetUnit: true,
                    },
                    damagePreviewSettingsEnabled: true,
                    targetForcedInCoZone: true,
                    targetExtraCommandTowerCount: 2,
                }}
                cursorBrief={null}
                safeArea={{ top: 56, right: 140, bottom: 72, left: 0 }}
                spriteSyncRevision={1}
            />,
        );

        expect(container.querySelector("[data-damage-preview-tower-count='true']")).toHaveTextContent("+2");
        fireEvent.click(container.querySelector("[data-damage-preview-coz-toggle='true']")!);
        fireEvent.click(container.querySelector("[data-damage-preview-tower-add='true']")!);
        fireEvent.click(container.querySelector("[data-damage-preview-tower-sub='true']")!);
        expect(mock.war.toggleDamagePreviewForcedInCoZone).toHaveBeenCalledWith(2);
        expect(mock.war.adjustDamagePreviewExtraCommandTowerCount).toHaveBeenCalledWith(2, 1);
        expect(mock.war.adjustDamagePreviewExtraCommandTowerCount).toHaveBeenCalledWith(2, -1);

        // Calculator entry delegates via openPanelOrLegacy("CommonDamageCalculatorPanel", ...).
        fireEvent.click(container.querySelector("[data-damage-preview-calculator-btn='true']")!);
        expect(openLegacySpy).toHaveBeenCalledWith(
            "CommonDamageCalculatorPanel",
            expect.objectContaining({ war: mock.war, needReviseWeaponType: false }),
        );
    });
});

describe("WarProduceUnitOverlay (BwProduceUnitPanel)", () => {
    it("uses AdaptiveOverlay/OverlayChrome (D2.5), computes remaining funds, emits open/close notifications, and yields to legacy modal", () => {
        const mock = createMockWarForOverlays({ fund: 5000, producibleUnitTypes: [1, 2, 3] });
        const openedSpy = vi.fn();
        const closedSpy = vi.fn();
        const removeOpen = Notifications_Dispatcher.addEventListener("BwProduceUnitPanelOpened", openedSpy);
        const removeClose = Notifications_Dispatcher.addEventListener("BwProduceUnitPanelClosed", closedSpy);

        setViewport(844, 390);
        const { unmount } = render(
            <WarProduceUnitOverlay
                openData={{ war: mock.war, gridIndex: new AuxiliaryTypes_GridIndex.GridIndex(1, 1) }}
                revision={1}
                spriteSyncRevision={0}
            />,
        );

        const dialog = document.querySelector("[data-panel-id='BwProduceUnitPanel']")!;
        expect(dialog).toHaveAttribute("data-tw-modal-compact", "true");
        expect(dialog.querySelector("[data-tw-overlay-header='true']")).not.toBeNull();
        expect(dialog.querySelector("[data-tw-overlay-footer='true']")).not.toBeNull();
        expect(dialog.querySelector("[data-produce-unit-fund='true']")).toHaveTextContent("5000 - 1000 = 4000");
        expect(openedSpy).toHaveBeenCalledTimes(1);
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        // Unaffordable unit check shows B0053 toast.
        const toastSpy = vi.spyOn(UiBridges_AppUiBridge, "showToast").mockImplementation(() => {});
        const expensiveCard = dialog.querySelector("[data-produce-unit-type='2']")!;
        expect(expensiveCard).toHaveAttribute("data-affordable", "false");
        fireEvent.click(expensiveCard);
        fireEvent.click(dialog.querySelector("[data-produce-unit-confirm-btn='true']")!);
        expect(toastSpy).toHaveBeenCalledWith("Insufficient fund");

        // Legacy child modal opens -> React ProduceUnit yields pointer/visibility.
        act(() => {
            UiBridges_CanvasSurfaceBridge.setActiveLegacyModalPanelIds(["BwUnitDetailPanel"]);
        });
        expect(document.querySelector("[data-tw-overlay='bottom-sheet']")).toHaveClass("invisible");

        act(() => {
            UiBridges_CanvasSurfaceBridge.setActiveLegacyModalPanelIds([]);
        });
        expect(document.querySelector("[data-tw-overlay='bottom-sheet']")).not.toHaveClass("invisible");

        // Note: also test keyboard grid navigation with ArrowRight / ArrowLeft (previous click selected unit 2).
        expect(dialog.querySelector("[data-produce-unit-type='2']")).toHaveAttribute("data-selected", "true");
        fireEvent.keyDown(window, { key: "ArrowRight" });
        expect(dialog.querySelector("[data-produce-unit-type='3']")).toHaveAttribute("data-selected", "true");
        fireEvent.keyDown(window, { key: "ArrowLeft" });
        expect(dialog.querySelector("[data-produce-unit-type='2']")).toHaveAttribute("data-selected", "true");
        fireEvent.keyDown(window, { key: "ArrowLeft" });
        expect(dialog.querySelector("[data-produce-unit-type='1']")).toHaveAttribute("data-selected", "true");

        // Pressing K cancels back to Idle.
        fireEvent.keyDown(window, { key: "k" });
        expect(mock.setStateId).toHaveBeenCalled();

        unmount();
        expect(closedSpy).toHaveBeenCalledTimes(1);
        removeOpen();
        removeClose();
    });

    it("shows unit limit toast (F0266) when player has reached max units count", () => {
        const mock = createMockWarForOverlays({ fund: 9000, unitsCount: 5, maxUnitsCount: 5 });
        const toastSpy = vi.spyOn(UiBridges_AppUiBridge, "showToast").mockImplementation(() => {});

        render(
            <WarProduceUnitOverlay
                openData={{ war: mock.war, gridIndex: new AuxiliaryTypes_GridIndex.GridIndex(1, 1) }}
                revision={1}
                spriteSyncRevision={0}
            />,
        );

        fireEvent.click(document.querySelector("[data-produce-unit-confirm-btn='true']")!);
        expect(toastSpy).toHaveBeenCalledWith("Unit limit reached (5 / 5)");
    });
});

describe("ReactWarUiBridge & combat/story presentations", () => {
    it("renders BeginTurnBanner and resolves Promise on auto-finish or click skip", async () => {
        vi.useFakeTimers();
        const controller = createReactWarUiBridgeController();
        const uninstall = installReactWarUiBridge(controller);

        render(<WarPresentationOverlayHost controller={controller} />);

        const gc = createFakeGameConfig();
        let p: Promise<void> = Promise.resolve();
        act(() => {
            p = UiBridges_WarUiBridge.showBeginTurn({
                gameConfig: gc,
                playerIndex: 1,
                teamIndex: 1,
                nickname: "Commander",
                coId: 1,
                unitAndTileSkinId: 1,
            });
        });
        let resolved = false;
        void p.then(() => {
            resolved = true;
        });

        expect(document.querySelector("[data-war-begin-turn='true']")).not.toBeNull();
        expect(screen.getByText("Commander")).toBeInTheDocument();
        expect(screen.getByText("Turn Start!")).toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(2100);
        });
        await p;
        expect(resolved).toBe(true);
        expect(document.querySelector("[data-war-begin-turn='true']")).toBeNull();

        // Click skip resolves immediately.
        let p2: Promise<void> = Promise.resolve();
        act(() => {
            p2 = UiBridges_WarUiBridge.showBeginTurn({
                gameConfig: gc,
                playerIndex: 2,
                teamIndex: 2,
                nickname: "Rival",
                coId: 2,
                unitAndTileSkinId: 2,
            });
        });
        let skipped = false;
        void p2.then(() => {
            skipped = true;
        });
        fireEvent.click(document.querySelector("[data-war-begin-turn='true']")!);
        await p2;
        expect(skipped).toBe(true);

        uninstall();
    });

    it("does not reset BeginTurnBanner auto-close timer when unrelated bridge state updates", async () => {
        vi.useFakeTimers();
        const controller = createReactWarUiBridgeController();
        const uninstall = installReactWarUiBridge(controller);
        const mock = createMockWarForOverlays();
        const gc = createFakeGameConfig();

        render(<WarPresentationOverlayHost controller={controller} />);

        let p: Promise<void> = Promise.resolve();
        act(() => {
            p = UiBridges_WarUiBridge.showBeginTurn({
                gameConfig: gc,
                playerIndex: 1,
                teamIndex: 1,
                nickname: "TimerStable",
                coId: 1,
                unitAndTileSkinId: 1,
            });
        });
        let resolved = false;
        void p.then(() => {
            resolved = true;
        });

        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(resolved).toBe(false);

        // Trigger unrelated host re-renders via manual situational overlay updates.
        act(() => {
            controller.openManualUnitActions({
                war: mock.war,
                destination: new AuxiliaryTypes_GridIndex.GridIndex(1, 1),
                actionList: [],
            });
            controller.closeManualUnitActions();
        });

        // Remaining ~950ms (250 enter + 1500 hold + 200 exit = 1950ms total) must still finish without restarting.
        act(() => {
            vi.advanceTimersByTime(1000);
        });
        await p;
        expect(resolved).toBe(true);
        expect(document.querySelector("[data-war-begin-turn='true']")).toBeNull();

        uninstall();
    });

    it("renders CaptureProgressOverlay, plays Capture SFX when full, and supports click skip", async () => {
        vi.useFakeTimers();
        const controller = createReactWarUiBridgeController();
        const uninstall = installReactWarUiBridge(controller);
        const sfxSpy = vi.spyOn(Sounds_SoundPlayer, "playShortSfx").mockImplementation(() => {});

        render(<WarPresentationOverlayHost controller={controller} />);

        let p: Promise<void> = Promise.resolve();
        act(() => {
            p = UiBridges_WarUiBridge.showCaptureProgress({
                maxValue: 20,
                currentValue: 10,
                newValue: 20,
            });
        });
        expect(document.querySelector("[data-war-capture-progress='true']")).not.toBeNull();

        // Click skip immediately settles.
        fireEvent.click(document.querySelector("[data-war-capture-progress='true']")!);
        await p;
        expect(sfxSpy).toHaveBeenCalledWith(Sounds_Constants.ShortSfxCode.ButtonNeutral01);

        // Full completion with prefers-reduced-motion plays Capture SFX.
        const origMatchMedia = window.matchMedia;
        window.matchMedia = vi.fn().mockImplementation((query: string) => ({
            matches: query.includes("prefers-reduced-motion"),
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
        }));
        try {
            let p2: Promise<void> = Promise.resolve();
            act(() => {
                p2 = UiBridges_WarUiBridge.showCaptureProgress({
                    maxValue: 20,
                    currentValue: 10,
                    newValue: 20,
                });
            });
            act(() => {
                vi.advanceTimersByTime(500);
            });
            await p2;
            expect(sfxSpy).toHaveBeenCalledWith(Sounds_Constants.ShortSfxCode.Capture);
        } finally {
            window.matchMedia = origMatchMedia;
        }

        uninstall();
    });

    it("renders BigDialogue with live language switching, aside mode, speaker dimming, and Skip confirm", async () => {
        const controller = createReactWarUiBridgeController();
        const uninstall = installReactWarUiBridge(controller);
        const mock = createMockWarForOverlays();
        let confirmedCallback: (() => void) | null = null;
        vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(opts => {
            expect(opts.getContent()).toBe("Are you sure you want to skip the story?");
            confirmedCallback = () => {
                void opts.callback();
            };
        });

        render(<WarPresentationOverlayHost controller={controller} />);

        const actionData = WeaBigDialogueSimple.fromJson({
            backgroundId: 1,
            dataArray: [
                {
                    dataForCoDialogue: {
                        side: Dialogues_Constants.BigDialogueSideId.Left,
                        coId: 1,
                        nameArray: [],
                        textArray: [
                            { languageType: Lang_Constants.LanguageType.Chinese, text: "中文台词" },
                            { languageType: Lang_Constants.LanguageType.English, text: "English line" },
                        ],
                    },
                },
                {
                    dataForCoDialogue: {
                        side: Dialogues_Constants.BigDialogueSideId.Right,
                        coId: 2,
                        nameArray: [],
                        textArray: [
                            { languageType: Lang_Constants.LanguageType.English, text: "Reply line" },
                        ],
                    },
                },
                {
                    dataForAside: {
                        textArray: [
                            { languageType: Lang_Constants.LanguageType.English, text: "Narration text" },
                        ],
                    },
                },
            ],
        });

        act(() => {
            AppSessions_LangStore.setLanguageType(Lang_Constants.LanguageType.English);
        });
        let p: Promise<void> = Promise.resolve();
        act(() => {
            p = UiBridges_WarUiBridge.showBigDialogue({ war: mock.war, actionData });
        });
        expect(document.querySelector("[data-dialogue-content='true']")).toHaveTextContent("English line");

        // Live language switch updates text immediately.
        act(() => {
            AppSessions_LangStore.setLanguageType(Lang_Constants.LanguageType.Chinese);
        });
        expect(document.querySelector("[data-dialogue-content='true']")).toHaveTextContent("中文台词");

        act(() => {
            AppSessions_LangStore.setLanguageType(Lang_Constants.LanguageType.English);
        });

        // Advance to Right speaker -> Left dims.
        fireEvent.click(document.querySelector("[data-war-big-dialogue='true']")!);
        expect(document.querySelector("[data-dialogue-portrait='left']")).toHaveAttribute("data-speaking", "false");
        expect(document.querySelector("[data-dialogue-portrait='right']")).toHaveAttribute("data-speaking", "true");

        // Skip button triggers confirm callback -> resolves Promise.
        fireEvent.click(document.querySelector("[data-dialogue-skip-btn='true']")!);
        expect(confirmedCallback).not.toBeNull();
        act(() => {
            confirmedCallback?.();
        });
        await p;
        expect(document.querySelector("[data-war-big-dialogue='true']")).toBeNull();

        uninstall();
    });

    it("reuses WarSmallDialogueOverlay for both BwSmallDialoguePanel and BwMapSimpleDialoguePanel", async () => {
        const controller = createReactWarUiBridgeController();
        const uninstall = installReactWarUiBridge(controller);
        const mock = createMockWarForOverlays();

        render(<WarPresentationOverlayHost controller={controller} />);

        const smallData = WeaSmallDialogueSimple.fromJson({
            dataArray: [
                {
                    dataForCoDialogue: {
                        side: Dialogues_Constants.SmallDialogueSideId.Bottom,
                        coId: 1,
                        nameArray: [],
                        textArray: [{ languageType: Lang_Constants.LanguageType.English, text: "Bottom hi" }],
                    },
                },
                {
                    dataForCoDialogue: {
                        side: Dialogues_Constants.SmallDialogueSideId.Top,
                        coId: 2,
                        nameArray: [],
                        textArray: [{ languageType: Lang_Constants.LanguageType.English, text: "Top reply" }],
                    },
                },
            ],
        });

        let p1: Promise<void> = Promise.resolve();
        act(() => {
            p1 = UiBridges_WarUiBridge.showSmallDialogue({ war: mock.war, actionData: smallData });
        });
        expect(document.querySelector("[data-panel-id='BwSmallDialoguePanel']")).not.toBeNull();
        fireEvent.click(document.querySelector("[data-war-small-dialogue='true']")!);
        expect(document.querySelector("[data-dialogue-bubble='bottom']")).toHaveAttribute("data-speaking", "false");
        expect(document.querySelector("[data-dialogue-bubble='top']")).toHaveAttribute("data-speaking", "true");
        fireEvent.click(document.querySelector("[data-war-small-dialogue='true']")!);
        await p1;

        const mapSimple = MapSimpleDialogue.fromJson({
            dialogueId: 1,
            dialogueNameArray: [],
            dataArray: [
                {
                    dataForAside: {
                        side: Dialogues_Constants.SmallDialogueSideId.Bottom,
                        textArray: [{ languageType: Lang_Constants.LanguageType.English, text: "Map note" }],
                    },
                },
            ],
        });
        const mapSimpleOverride = UiBridges_PanelOverrideRegistry.getOverride("BwMapSimpleDialoguePanel");
        expect(mapSimpleOverride).not.toBeNull();
        const closedCb = vi.fn();
        await act(async () => {
            await mapSimpleOverride!.open(
                { war: mock.war, dialogueData: mapSimple, callbackOnClose: closedCb },
                { panelId: "BwMapSimpleDialoguePanel", layer: 0, notifyClosed: vi.fn() },
            );
        });
        expect(document.querySelector("[data-panel-id='BwMapSimpleDialoguePanel']")).not.toBeNull();
        expect(document.querySelector("[data-dialogue-content-bottom='true']")).toHaveTextContent("Map note");
        fireEvent.click(document.querySelector("[data-war-small-dialogue='true']")!);
        expect(closedCb).toHaveBeenCalledTimes(1);

        uninstall();
    });

    it("guarantees Promise resolution on concurrent overwrite, unmount (not StrictMode remount), and warHud hot rollback", async () => {
        const controller = createReactWarUiBridgeController();
        const uninstallHud = installWarHudSlice(controller);
        const uninstallBridge = installReactWarUiBridge(controller);
        const gc = createFakeGameConfig();

        const { unmount } = render(
            <StrictMode>
                <WarPresentationOverlayHost controller={controller} />
            </StrictMode>,
        );

        // Wait a microtask to ensure StrictMode mount/unmount/remount did NOT prematurely settle.
        let firstPromise: Promise<void> = Promise.resolve();
        act(() => {
            firstPromise = UiBridges_WarUiBridge.showBeginTurn({
                gameConfig: gc,
                playerIndex: 1,
                teamIndex: 1,
                nickname: "First",
                coId: 1,
                unitAndTileSkinId: 1,
            });
        });
        let firstResolved = false;
        void firstPromise.then(() => {
            firstResolved = true;
        });
        await Promise.resolve();
        expect(firstResolved).toBe(false);

        // Concurrent overwrite immediately resolves firstPromise.
        let secondPromise: Promise<void> = Promise.resolve();
        act(() => {
            secondPromise = UiBridges_WarUiBridge.showBeginTurn({
                gameConfig: gc,
                playerIndex: 2,
                teamIndex: 2,
                nickname: "Second",
                coId: 2,
                unitAndTileSkinId: 2,
            });
        });
        await firstPromise;
        expect(firstResolved).toBe(true);

        // Hot rollback disables all 8 warHud overrides + resolves pending secondPromise.
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwUnitActionsPanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwDamagePreviewPanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwProduceUnitPanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwBeginTurnPanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwCaptureProgressPanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwBigDialoguePanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwSmallDialoguePanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwMapSimpleDialoguePanel")).toBe(true);

        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices([WAR_HUD_SLICE_ID]);
        });
        await secondPromise;
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwUnitActionsPanel")).toBe(false);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BwBeginTurnPanel")).toBe(false);
        expect(UiBridges_PanelOverrideRegistry.isRouteOwnedByReact({ type: "MultiPlayerWar", warId: 1 })).toBe(false);

        // Re-enable and verify real host unmount settles active Promise.
        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices([]);
        });
        const thirdPromise = UiBridges_WarUiBridge.showCaptureProgress({
            maxValue: 20,
            currentValue: 0,
            newValue: 10,
        });
        unmount();
        await thirdPromise;

        // Avoid unused warnings on imported symbols.
        void AppSessions_NavigationStore;
        void Geometries_Constants;

        uninstallBridge();
        uninstallHud();
    });
});
