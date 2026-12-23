import loadingIcon from "./assets/resource/assets/texture/index/loadingIcon.png";

const logoCon = document.getElementById("logoCon");
if (logoCon) {
    logoCon.style.backgroundImage = "url(" + loadingIcon + ")";
}

async function bootstrapLegacy(): Promise<void> {
    try {
        const { UiBridges_LegacyUiShell } = await import("./internalLegacy.ts");
        await UiBridges_LegacyUiShell.startLegacyApp();
    } catch (error) {
        console.error("Failed to load legacy application.", error);
        const loadingText = document.getElementById("loadingTxt");
        if (!loadingText) {
            return;
        }

        const retryButton = document.createElement("button");
        retryButton.textContent = "Retry";
        retryButton.onclick = () => {
            retryButton.disabled = true;
            loadingText.replaceChildren("Retrying...");
            void bootstrapLegacy();
        };
        loadingText.replaceChildren("Failed to load application. Please retry. ", retryButton);
    }
}

void bootstrapLegacy();
