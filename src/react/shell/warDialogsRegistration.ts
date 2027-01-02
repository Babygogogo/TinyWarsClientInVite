import {
    UiBridges_PanelOverrideRegistry,
} from "../../internal.ts";
import {
    WAR_DIALOGS_OVERRIDE_PANEL_IDS,
    WAR_DIALOGS_SLICE_ID,
    reactWarDialogsBridge,
    type BwCustomCounterListOpenData,
    type BwMapSimpleDialogueListOpenData,
    type BwTalentDrawOpenData,
    type BwTileBuffListOpenData,
    type BwTileStatisticsOpenData,
    type BwUnitBuffListOpenData,
    type BwUnitStatisticsOpenData,
    type ReactWarDialogsController,
    type RwPauseTimeOpenData,
    type RwReplayProgressOpenData,
} from "../bridge/ReactWarDialogsBridge.ts";

export { WAR_DIALOGS_OVERRIDE_PANEL_IDS, WAR_DIALOGS_SLICE_ID };

export function installWarDialogsSlice(
    controller: ReactWarDialogsController = reactWarDialogsBridge,
): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: WAR_DIALOGS_SLICE_ID,
    };

    // Known war menu panels (4)
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "MpwWarMenuPanel",
            {
                open: (openData, context) => {
                    controller.openMpwWarMenu(openData.war, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarMenu(true, "MpwWarMenuPanel");
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "SpwWarMenuPanel",
            {
                open: (openData, context) => {
                    controller.openSpwWarMenu(openData.war, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarMenu(true, "SpwWarMenuPanel");
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "RwWarMenuPanel",
            {
                open: (openData, context) => {
                    controller.openRwWarMenu(openData.war, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarMenu(true, "RwWarMenuPanel");
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "HrwWarMenuPanel",
            {
                open: (openData, context) => {
                    controller.openHrwWarMenu(openData.war, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarMenu(true, "HrwWarMenuPanel");
                },
            },
            registerOptions,
        ),
    );

    // Known war advanced menu panels (2)
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "MpwWarAdvancedMenuPanel",
            {
                open: (openData, context) => {
                    controller.openMpwWarAdvancedMenu(openData.war, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarAdvancedMenu(true, "MpwWarAdvancedMenuPanel");
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "SpwWarAdvancedMenuPanel",
            {
                open: (openData, context) => {
                    controller.openSpwWarAdvancedMenu(openData.war, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarAdvancedMenu(true, "SpwWarAdvancedMenuPanel");
                },
            },
            registerOptions,
        ),
    );

    // Known war info, detail, list, and tool panels (9)
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwWarInfoPanel",
            {
                open: (openData, context) => {
                    controller.openWarInfo(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarInfo(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwWarExtraInfoPanel",
            {
                open: (openData, context) => {
                    controller.openWarExtraInfo(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeWarExtraInfo(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwTileDetailPanel",
            {
                open: (openData, context) => {
                    controller.openTileDetail(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeTileDetail(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwUnitDetailPanel",
            {
                open: (openData, context) => {
                    controller.openUnitDetail(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeUnitDetail(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwUnitListPanel",
            {
                open: (openData, context) => {
                    controller.openUnitList(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeUnitList(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwBoardTransformPanel",
            {
                open: (openData, context) => {
                    controller.openBoardTransform(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeBoardTransform(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwTaskObjectivePanel",
            {
                open: (openData, context) => {
                    controller.openTaskObjective(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeTaskObjective(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwMarkGridPanel",
            {
                open: (openData, context) => {
                    controller.openMarkGrid(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeMarkGrid(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonDamageCalculatorPanel",
            {
                open: (openData, context) => {
                    controller.openDamageCalculator(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeDamageCalculator(true);
                },
            },
            registerOptions,
        ),
    );

    // Unlisted panels outside KnownPanelOpenDataMap (9)
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<RwReplayProgressOpenData, "RwReplayProgressPanel">(
            "RwReplayProgressPanel",
            {
                open: (openData, context) => {
                    controller.openReplayProgress(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeReplayProgress(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<RwPauseTimeOpenData, "RwPauseTimePanel">(
            "RwPauseTimePanel",
            {
                open: (openData, context) => {
                    controller.openPauseTime(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closePauseTime(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BwTileBuffListOpenData, "BwTileBuffListPanel">(
            "BwTileBuffListPanel",
            {
                open: (openData, context) => {
                    controller.openTileBuffList(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeTileBuffList(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BwUnitBuffListOpenData, "BwUnitBuffListPanel">(
            "BwUnitBuffListPanel",
            {
                open: (openData, context) => {
                    controller.openUnitBuffList(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeUnitBuffList(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BwTileStatisticsOpenData, "BwTileStatisticsPanel">(
            "BwTileStatisticsPanel",
            {
                open: (openData, context) => {
                    controller.openTileStatistics(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeTileStatistics(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BwUnitStatisticsOpenData, "BwUnitStatisticsPanel">(
            "BwUnitStatisticsPanel",
            {
                open: (openData, context) => {
                    controller.openUnitStatistics(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeUnitStatistics(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BwCustomCounterListOpenData, "BwCustomCounterListPanel">(
            "BwCustomCounterListPanel",
            {
                open: (openData, context) => {
                    controller.openCustomCounterList(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeCustomCounterList(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BwMapSimpleDialogueListOpenData, "BwMapSimpleDialogueListPanel">(
            "BwMapSimpleDialogueListPanel",
            {
                open: (openData, context) => {
                    controller.openMapSimpleDialogueList(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeMapSimpleDialogueList(true);
                },
            },
            registerOptions,
        ),
    );
    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<BwTalentDrawOpenData, "BwTalentDrawPanel">(
            "BwTalentDrawPanel",
            {
                open: (openData, context) => {
                    controller.openTalentDraw(openData, () => context.notifyClosed());
                },
                close: () => {
                    controller.closeTalentDraw(true);
                },
            },
            registerOptions,
        ),
    );

    const unsubscribeRegistry = UiBridges_PanelOverrideRegistry.subscribe(() => {
        if (UiBridges_PanelOverrideRegistry.isSliceDisabled(WAR_DIALOGS_SLICE_ID)) {
            controller.closeAllSilently();
        }
    });

    let isUninstalled = false;
    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        unsubscribeRegistry();
        controller.closeAllSilently();
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
