import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Mountain } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseMultiTileTypePanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TileSprite } from "../../../components/GameSprites.tsx";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function SharedMultiTileTypePicker({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<any>;
    openData : {
        gameConfig             : GameConfigs_GameConfig.GameConfig;
        currentTileTypeArray   : number[];
        availableTileTypeArray : number[];
        getHelpText?           : (() => string) | null;
        callbackOnConfirm      : (tileTypeIdArray: number[]) => void;
    } | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSet, setSelectedSet] = useState<Set<number>>(
        () => new Set(openData?.currentTileTypeArray ?? []),
    );

    useEffect(() => {
        setSelectedSet(new Set(openData?.currentTileTypeArray ?? []));
    }, [openData]);

    const sortedTileTypes = useMemo(
        () => (openData?.availableTileTypeArray ?? []).concat().sort((a, b) => a - b),
        [openData],
    );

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

    const isAllSelected = sortedTileTypes.length > 0 && sortedTileTypes.every(id => selectedSet.has(id));

    return (
        <GenericSelectModal
            isOpen={true}
            mode="multi"
            title={Lang_Utils.getFormattedText(Lang_TextType.TextType.F0092, Lang_Utils.getText(Lang_TextType.TextType.B0718))}
            icon={<Mountain className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={sortedTileTypes}
            getKey={id => id}
            isSelected={id => selectedSet.has(id)}
            columnsClass="grid-cols-2 sm:grid-cols-4"
            maxWidthClass="max-w-4xl"
            showSelectAll={true}
            isAllSelected={isAllSelected}
            onToggleAll={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(isAllSelected ? new Set() : new Set(sortedTileTypes));
            }}
            selectedText={`${Lang_Utils.getText(Lang_TextType.TextType.B1274)}: ${selectedSet.size} / ${openData.availableTileTypeArray.length}`}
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
            onConfirm={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                openData.callbackOnConfirm([...selectedSet].sort((a, b) => a - b));
                GamePanels_Manager.closePanel(config);
            }}
            onItemClick={tileType => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(prev => {
                    const next = new Set(prev);
                    if (next.has(tileType)) {
                        next.delete(tileType);
                    } else {
                        next.add(tileType);
                    }
                    return next;
                });
            }}
            renderItem={tileType => (
                <div className="flex items-center gap-2.5">
                    <TileSprite
                        baseTypeId={openData.gameConfig.getTileBaseTypeByTileType(tileType) ?? -1}
                        baseShapeId={0}
                        objectTypeId={openData.gameConfig.getTileObjectTypeByTileType(tileType) ?? -1}
                        objectShapeId={0}
                        skinId={Players_Constants.PlayerIndex.Neutral}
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

export function ReactCommonChooseMultiTileTypePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseMultiTileTypePanel.OpenData>;
    openData : Common_View_CommonChooseMultiTileTypePanel.OpenData | undefined;
}): ReactNode {
    return <SharedMultiTileTypePicker config={config} openData={openData} />;
}
