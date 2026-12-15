import { useEffect, useState, type ReactNode } from "react";
import { Palette } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseSingleSkinIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { SkinCircleIcon } from "../../../components/GameSprites.tsx";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSingleSkinIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleSkinIdPanel.OpenData>;
    openData : Common_View_CommonChooseSingleSkinIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSkinId, setSelectedSkinId] = useState<number | null>(() => openData?.currentSkinId ?? null);

    useEffect(() => {
        setSelectedSkinId(openData?.currentSkinId ?? null);
    }, [openData]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    return (
        <GenericSelectModal
            isOpen={true}
            mode="single-two-tap"
            title={Lang_Utils.getText(Lang_TextType.TextType.B0573)}
            tips={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<Palette className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={openData.availableSkinIdArray}
            getKey={id => id}
            isSelected={id => id === selectedSkinId}
            columnsClass="grid-cols-4 sm:grid-cols-6"
            maxWidthClass="max-w-lg"
            onHelp={openData.getHelpText ? () => {
                const text = openData.getHelpText?.();
                if (text) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                        getContent : () => text,
                    });
                }
            } : undefined}
            onClose={handleClose}
            onItemClick={skinId => {
                if (selectedSkinId === skinId) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                    openData.callback(skinId);
                    GamePanels_Manager.closePanel(config);
                } else {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    setSelectedSkinId(skinId);
                }
            }}
            renderItem={(skinId, selected) => (
                <div className="flex flex-col items-center justify-center gap-1 py-1">
                    <SkinCircleIcon skinId={skinId} isSelected={selected} size={28} />
                    <span className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                        #{skinId}
                    </span>
                </div>
            )}
        />
    );
}
