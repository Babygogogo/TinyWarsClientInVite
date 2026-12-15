import { useEffect, useState, type ReactNode } from "react";
import { Bookmark } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    GridMarks_Constants,
    Helpers_ImageSource,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseSingleGridMarkPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GameSprite } from "../../../components/GameSprites.tsx";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSingleGridMarkPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleGridMarkPanel.OpenData>;
    openData : Common_View_CommonChooseSingleGridMarkPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedId, setSelectedId] = useState<number | null>(() => openData?.currentMarkTypeId ?? null);

    useEffect(() => {
        setSelectedId(openData?.currentMarkTypeId ?? null);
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
            title={Lang_Utils.getText(Lang_TextType.TextType.B0914)}
            tips={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<Bookmark className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={GridMarks_Constants.AllGridMarkTypeId}
            getKey={id => id}
            isSelected={id => id === selectedId}
            columnsClass="grid-cols-4 sm:grid-cols-6"
            maxWidthClass="max-w-xl"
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
            onItemClick={markTypeId => {
                if (selectedId === markTypeId) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                    openData.callback(markTypeId);
                    GamePanels_Manager.closePanel(config);
                } else {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    setSelectedId(markTypeId);
                }
            }}
            renderItem={markTypeId => (
                <div className="flex flex-col items-center justify-center gap-1 py-1">
                    <GameSprite
                        frameKey={Helpers_ImageSource.getGridMark(markTypeId)}
                        size={32}
                        pixelated={true}
                    />
                    <span className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                        #{markTypeId}
                    </span>
                </div>
            )}
        />
    );
}
