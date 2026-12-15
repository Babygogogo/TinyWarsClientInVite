import { useState, type ReactNode } from "react";
import { Image } from "lucide-react";
import {
    Avatars_Utils,
    GamePanels_Manager,
    Helpers_ImageSource,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserSetAvatarPanel,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

export function ReactUserSetAvatarPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserSetAvatarPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const availableIds                  = Avatars_Utils.getAvailableUserAvatarIdArray();
    const [selectedId, setSelectedId]   = useState<number>(() => Users_Model.getSelfAvatarId() ?? 1);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        if (selectedId !== Users_Model.getSelfAvatarId()) {
            Users_Proxy.reqSetAvatarId(selectedId);
        }
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0707)}
            icon={<Image className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    <TwButton variant="primary" onClick={handleConfirm}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </>
            )}
        >
            <div className="flex flex-col gap-4 sm:flex-row">
                {/* Selected Preview */}
                <div className="tw-elevated-surface flex shrink-0 flex-col items-center justify-center gap-2 p-4 sm:w-40">
                    <div
                        className="overflow-hidden border"
                        style={{ borderColor : "var(--tw-border-accent)", backgroundColor : "var(--tw-bg-input)" }}
                    >
                        <SpriteImage
                            atlas="userAvatar"
                            frameKey={Helpers_ImageSource.getUserAvatar(selectedId)}
                            size={96}
                            alt={`Avatar #${selectedId}`}
                        />
                    </div>
                    <span className="font-mono text-xs tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                        #{String(selectedId).padStart(4, "0")}
                    </span>
                </div>

                {/* Avatar Grid */}
                <div className="tw-scrollbar tw-touch-scroll grid max-h-[48vh] flex-1 grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-6">
                    {availableIds.map(avatarId => {
                        const isSelected = avatarId === selectedId;
                        return (
                            <button
                                key={avatarId}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedId(avatarId);
                                }}
                                className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                                style={{
                                    background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                                }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center justify-center p-1.5"
                                    style={{
                                        backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                    }}
                                >
                                    <SpriteImage
                                        atlas="userAvatar"
                                        frameKey={Helpers_ImageSource.getUserAvatar(avatarId)}
                                        size={52}
                                        alt={`Avatar ${avatarId}`}
                                    />
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>
        </TwModalFrame>
    );
}
