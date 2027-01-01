import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
    Lang_CommonText,
    Lang_Utils,
    Sounds_SoundPlayer,
    Stages_DomHost,
    VisualAssets_SpriteManifest,
} from "../../internal.ts";
import "../styles/base.css";
import { ToastViewport } from "../primitives/Toast.tsx";
import { GalleryApp } from "./GalleryApp.tsx";

export async function mountDevGallery(): Promise<void> {
    Stages_DomHost.install({ enableWebGlFallbackOverlay: false });
    Stages_DomHost.applyCanvasVisibility(false);

    try {
        await Lang_CommonText.init();
    } catch (error) {
        console.warn("DevGallery: failed to load CommonText.", error);
    }

    try {
        Lang_Utils.init();
    } catch (error) {
        console.warn("DevGallery: failed to init Lang_Utils.", error);
    }

    try {
        await VisualAssets_SpriteManifest.ensureInitialized();
    } catch (error) {
        console.warn("DevGallery: failed to init SpriteManifest.", error);
    }

    try {
        await Sounds_SoundPlayer.init();
    } catch {
        // Ignore audio init errors in headless browsers.
    }

    const uiRoot = Stages_DomHost.getUiRoot();
    if (uiRoot == null) {
        throw new Error("DevGallery: missing #tw-ui-root container.");
    }

    Stages_DomHost.dismissLoadingOverlay();

    const root = createRoot(uiRoot);
    root.render(
        <StrictMode>
            <GalleryApp />
            <ToastViewport />
        </StrictMode>,
    );
}
