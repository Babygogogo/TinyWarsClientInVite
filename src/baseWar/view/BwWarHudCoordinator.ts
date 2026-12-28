import {
    AppSessions_WarHudStore,
    GamePanels_Dict,
    GamePanels_Manager,
} from "../../internalLegacy.ts";

let _unsubscribe: (() => void) | null = null;
let _lastUnitActions: AppSessions_WarHudStore.WarHudOverlaysSlice["unitActions"] = null;
let _lastDamagePreview: AppSessions_WarHudStore.WarHudOverlaysSlice["damagePreview"] = null;
let _lastProduceUnit: AppSessions_WarHudStore.WarHudOverlaysSlice["produceUnit"] = null;

export function init(): void {
    if (_unsubscribe != null) {
        return;
    }

    _unsubscribe = AppSessions_WarHudStore.subscribeSelector(
        snapshot => snapshot.overlays,
        _syncOverlays,
    );
    _syncOverlays(AppSessions_WarHudStore.getSnapshot().overlays);
}

export function uninstallForTest(): void {
    const unsubscribe = _unsubscribe;
    _unsubscribe = null;
    unsubscribe?.();

    _lastUnitActions = null;
    _lastDamagePreview = null;
    _lastProduceUnit = null;
}

function _syncOverlays(overlays: AppSessions_WarHudStore.WarHudOverlaysSlice): void {
    if (
        (overlays.unitActions === _lastUnitActions)
        && (overlays.damagePreview === _lastDamagePreview)
        && (overlays.produceUnit === _lastProduceUnit)
    ) {
        return;
    }

    const panelDict = GamePanels_Dict.getDict();

    if (overlays.unitActions !== _lastUnitActions) {
        const next = overlays.unitActions;
        _lastUnitActions = next;
        if (next != null) {
            GamePanels_Manager.openPanel(panelDict.BwUnitActionsPanel, next.openData);
        } else {
            GamePanels_Manager.closePanel(panelDict.BwUnitActionsPanel);
        }
    }

    if (overlays.damagePreview !== _lastDamagePreview) {
        const next = overlays.damagePreview;
        _lastDamagePreview = next;
        if (next != null) {
            GamePanels_Manager.openPanel(panelDict.BwDamagePreviewPanel, next.openData);
        } else {
            GamePanels_Manager.closePanel(panelDict.BwDamagePreviewPanel);
        }
    }

    if (overlays.produceUnit !== _lastProduceUnit) {
        const next = overlays.produceUnit;
        _lastProduceUnit = next;
        if (next != null) {
            GamePanels_Manager.openPanel(panelDict.BwProduceUnitPanel, next.openData);
        } else {
            GamePanels_Manager.closePanel(panelDict.BwProduceUnitPanel);
        }
    }
}
