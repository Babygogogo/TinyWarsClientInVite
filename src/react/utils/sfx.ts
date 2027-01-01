import {
    Sounds_Constants,
    Sounds_SoundPlayer,
} from "../../internal.ts";

export type UiSfxKind = "neutral" | "confirm" | "cancel" | "forbidden" | "none";

export function playUiSfx(kind: UiSfxKind = "neutral"): void {
    let code: Sounds_Constants.ShortSfxCode;
    switch (kind) {
        case "none":
            return;
        case "confirm":
            code = Sounds_Constants.ShortSfxCode.ButtonConfirm01;
            break;
        case "cancel":
            code = Sounds_Constants.ShortSfxCode.ButtonCancel01;
            break;
        case "forbidden":
            code = Sounds_Constants.ShortSfxCode.ButtonForbidden01;
            break;
        case "neutral":
        default:
            code = Sounds_Constants.ShortSfxCode.ButtonNeutral01;
            break;
    }

    try {
        void Sounds_SoundPlayer.playShortSfx(code);
    } catch {
        // Ignore uninitialized audio errors in headless or minimal environments.
    }
}
