import { useEffect, useState, type ReactNode } from "react";
import { Building2 } from "lucide-react";
import {
    GamePanels_Manager,
    Graphics_Constants,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    TileObjects_Utils,
    Tiles_Constants_Common,
    Users_Model,
    type Common_View_CommonChooseTileObjectPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { SkinCircleIcon, TileSprite } from "../../../components/GameSprites.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseTileObjectPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseTileObjectPanel.OpenData>;
    openData : Common_View_CommonChooseTileObjectPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedPlayerIdx, setSelectedPlayerIdx] = useState<number | null>(
        () => openData?.currentPlayerIndex ?? null,
    );

    useEffect(() => {
        if (openData) {
            setSelectedPlayerIdx(openData.currentPlayerIndex ?? null);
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

    const version      = Users_Model.getSelfSettingsTextureVersion();
    const playerTabs: Array<{ playerIndex : number | null; skinId : number | null; label : string }> = [
        { playerIndex : null, skinId : null, label : Lang_Utils.getText(Lang_TextType.TextType.B0030) },
        ...openData.finalSkinIdArray.map((skinId, idx) => ({
            playerIndex : idx,
            skinId      : skinId,
            label       : `P${idx}`,
        })),
    ];

    const activeSkinId = selectedPlayerIdx == null
        ? Players_Constants.PlayerIndex.Neutral
        : (openData.finalSkinIdArray[selectedPlayerIdx] ?? Players_Constants.PlayerIndex.Neutral);

    const objectItems: Array<{ objectType : number; shapeId : number; name : string }> = [];
    for (const cfg of TileObjects_Utils.getAllTileObjectCfgArray()) {
        const objectType = cfg.tileObjectTypeId;
        if (objectType === Tiles_Constants_Common.ObjectTypeId.Headquarters
            && selectedPlayerIdx === Players_Constants.PlayerIndex.Neutral
            && !openData.showNeutralHeadquarters
        ) {
            continue;
        }
        if ((selectedPlayerIdx == null && !cfg.isNeutralOnly) || (selectedPlayerIdx != null && cfg.isNeutralOnly)) {
            continue;
        }
        const shapesCount = version === Graphics_Constants.TextureVersionId.V0
            ? cfg.shapesCountInEditorForV0
            : cfg.shapesCountInEditor;
        const name = Lang_Utils.getTileObjectName(objectType, openData.gameConfig) ?? Lang_Constants.UndefinedError;
        for (let shapeId = 0; shapeId < shapesCount; ++shapeId) {
            objectItems.push({ objectType : objectType, shapeId : shapeId, name : name });
        }
    }

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.TileObject)}
            icon={<Building2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            leftPaneClassName="w-full lg:w-56"
            onClose={handleClose}
            leftPane={(
                <div className="space-y-1.5">
                    {playerTabs.map(tab => {
                        const active = tab.playerIndex == selectedPlayerIdx;
                        return (
                            <button
                                key={String(tab.playerIndex)}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedPlayerIdx(tab.playerIndex);
                                }}
                                className="tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110"
                                style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center gap-2 px-3 py-2 text-xs font-semibold"
                                    style={{
                                        backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        color           : active ? "var(--tw-accent-primary)" : "var(--tw-text-primary)",
                                    }}
                                >
                                    {tab.skinId != null && <SkinCircleIcon skinId={tab.skinId} isSelected={true} size={18} />}
                                    <span className="truncate">{tab.label}</span>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                {objectItems.map(item => (
                    <button
                        key={`${item.objectType}-${item.shapeId}`}
                        type="button"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                            openData.callback(item.objectType, item.shapeId, selectedPlayerIdx ?? 0);
                            GamePanels_Manager.closePanel(config);
                        }}
                        className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                        style={{ background : "var(--tw-metallic-border)" }}
                    >
                        <div
                            className="tw-chamfer-control-inner flex flex-col items-center gap-1 p-2.5 text-center"
                            style={{ backgroundColor : "var(--tw-bg-elevated)" }}
                        >
                            <TileSprite
                                objectTypeId={item.objectType}
                                objectShapeId={item.shapeId}
                                skinId={activeSkinId}
                                size={32}
                            />
                            <div className="w-full truncate text-[11px] font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                {item.name}
                            </div>
                            <span className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                #{item.shapeId}
                            </span>
                        </div>
                    </button>
                ))}
            </div>
        </TwModalPage>
    );
}
