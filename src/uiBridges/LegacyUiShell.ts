import {
    BaseWar_View_BwWarHudCoordinator,
    Ui_Utils_UiSizerHelpers,
    UiBridges_LegacyScenePanelSync,
    UiBridges_LegacyUiBridgeAdapter,
} from "../internal.ts";

let _isInstalled = false;

export function install(): void {
    if (_isInstalled) {
        return;
    }
    _isInstalled = true;

    UiBridges_LegacyUiBridgeAdapter.install();
    UiBridges_LegacyScenePanelSync.install();
    BaseWar_View_BwWarHudCoordinator.init();
    Ui_Utils_UiSizerHelpers.init();
}
