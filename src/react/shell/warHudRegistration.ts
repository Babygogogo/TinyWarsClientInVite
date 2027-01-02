import {
    UiBridges_PanelOverrideRegistry,
} from "../../internal.ts";
import {
    WAR_HUD_SLICE_ID,
    reactWarUiBridge,
    type ReactWarUiBridgeController,
} from "../bridge/ReactWarUiBridge.ts";

export { WAR_HUD_SLICE_ID };

export const WAR_HUD_ROUTE_TYPES = [
    "MultiPlayerWar",
    "SinglePlayerWar",
    "ReplayWar",
    "HalfwayReplayWar",
] as const;

export function installWarHudSlice(
    controller: ReactWarUiBridgeController = reactWarUiBridge,
): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: WAR_HUD_SLICE_ID,
    };

    for (const routeType of WAR_HUD_ROUTE_TYPES) {
        unregisters.push(
            UiBridges_PanelOverrideRegistry.registerReactRoute(routeType, registerOptions),
        );
    }

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwUnitActionsPanel",
            {
                open: openData => {
                    controller.openManualUnitActions(openData);
                },
                close: () => {
                    controller.closeManualUnitActions();
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwDamagePreviewPanel",
            {
                open: openData => {
                    controller.openManualDamagePreview(openData);
                },
                close: () => {
                    controller.closeManualDamagePreview();
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "BwProduceUnitPanel",
            {
                open: openData => {
                    controller.openManualProduceUnit(openData);
                },
                close: () => {
                    controller.closeManualProduceUnit();
                },
            },
            registerOptions,
        ),
    );

    let isUninstalled = false;
    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        controller.clearManualOverlaysSilently();
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
