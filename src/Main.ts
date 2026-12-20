import loadingIcon from "./assets/resource/assets/texture/index/loadingIcon.png";
import { UiBridges_LegacyUiShell } from "./internal.ts";

const logoCon = document.getElementById("logoCon");
if (logoCon) {
    logoCon.style.backgroundImage = "url(" + loadingIcon + ")";
}

void UiBridges_LegacyUiShell.startLegacyApp();
