import { useEffect, useState, type ReactNode } from "react";
import { Mountain } from "lucide-react";
import {
    ForceSkins_Utils,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseSingleTileTypePanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TileSprite } from "../../../components/GameSprites.tsx";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSingleTileTypePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleTileTypePanel.OpenData>;
    openData : Common_View_CommonChooseSingleTileTypePanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedType, setSelectedType] = useState<number>(() => openData?.currentTileType ?? 0);

    useEffect(() => {
        if (openData) {
            setSelectedType(openData.currentTileType);
        }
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

    const skinId = ForceSkins_Utils.getDefaultSkinId(Players_Constants.PlayerIndex.Neutral);

    return (
        <GenericSelectModal
            isOpen={true}
            mode="single-two-tap"
            title={Lang_Utils.getText(Lang_TextType.TextType.B0516)}
            tips={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<Mountain className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={openData.tileTypeArray}
            getKey={id => id}
            isSelected={id => id === selectedType}
            columnsClass="grid-cols-2 sm:grid-cols-4"
            maxWidthClass="max-w-4xl"
            onClose={handleClose}
            onItemClick={tileType => {
                if (selectedType === tileType) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                    openData.callback(tileType);
                    GamePanels_Manager.closePanel(config);
                } else {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    setSelectedType(tileType);
                }
            }}
            renderItem={tileType => (
                <div className="flex items-center gap-2.5">
                    <TileSprite
                        baseTypeId={openData.gameConfig.getTileBaseTypeByTileType(tileType) ?? -1}
                        baseShapeId={0}
                        objectTypeId={openData.gameConfig.getTileObjectTypeByTileType(tileType) ?? -1}
                        objectShapeId={0}
                        skinId={skinId}
                        size={28}
                    />
                    <div className="min-w-0 flex-1">
                        <div className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                            #{tileType}
                        </div>
                        <div className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getTileName(tileType, openData.gameConfig) ?? Lang_Constants.UndefinedError}
                        </div>
                    </div>
                </div>
            )}
        />
    );
}
