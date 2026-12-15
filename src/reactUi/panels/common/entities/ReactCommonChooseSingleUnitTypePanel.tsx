import { useEffect, useState, type ReactNode } from "react";
import { Shield } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Common_View_CommonChooseSingleUnitTypePanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { UnitSprite } from "../../../components/GameSprites.tsx";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSingleUnitTypePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleUnitTypePanel.OpenData>;
    openData : Common_View_CommonChooseSingleUnitTypePanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedType, setSelectedType] = useState<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>(
        () => openData?.currentUnitType,
    );

    useEffect(() => {
        setSelectedType(openData?.currentUnitType);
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

    const skinId = openData.overridingSkinId ?? openData.skinId;

    return (
        <GenericSelectModal
            isOpen={true}
            mode="single-two-tap"
            title={openData.getTitleText?.() ?? Lang_Utils.getText(Lang_TextType.TextType.B0516)}
            tips={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<Shield className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={openData.unitTypeArray}
            getKey={id => id}
            isSelected={id => id === selectedType}
            columnsClass="grid-cols-2 sm:grid-cols-4"
            maxWidthClass="max-w-4xl"
            onClose={handleClose}
            onItemClick={unitType => {
                if (selectedType === unitType) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                    openData.callback(unitType);
                    GamePanels_Manager.closePanel(config);
                } else {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    setSelectedType(unitType);
                }
            }}
            renderItem={unitType => (
                <div className="flex items-center gap-2.5">
                    <UnitSprite
                        unitTypeId={unitType}
                        skinId={skinId}
                        playerIndex={openData.playerIndex}
                        size={28}
                    />
                    <div className="min-w-0 flex-1">
                        <div className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                            #{unitType}
                        </div>
                        <div className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getUnitName(unitType, openData.gameConfig) ?? Lang_Constants.UndefinedError}
                        </div>
                    </div>
                </div>
            )}
        />
    );
}
