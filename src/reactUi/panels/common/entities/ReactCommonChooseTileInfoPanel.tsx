import { useEffect, useState, type ReactNode } from "react";
import { Layers, Trash2 } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    TileObjects_Utils,
    type Common_View_CommonChooseTileInfoPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TileSprite } from "../../../components/GameSprites.tsx";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

type TileInfoData = Common_View_CommonChooseTileInfoPanel.OpenData["currentTileInfo"];

export function ReactCommonChooseTileInfoPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseTileInfoPanel.OpenData>;
    openData : Common_View_CommonChooseTileInfoPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [tileInfo, setTileInfo] = useState<TileInfoData | null>(
        () => (openData ? { ...openData.currentTileInfo } : null),
    );

    useEffect(() => {
        if (openData) {
            setTileInfo({ ...openData.currentTileInfo });
        } else {
            setTileInfo(null);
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

    if (!openData || !tileInfo) {
        return null;
    }

    const skinId = openData.finalSkinIdArray[tileInfo.tilePlayerIndex] ?? 0;

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0516)}
            icon={<Layers className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-lg"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    <TwButton
                        variant="primary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                            openData.callback(tileInfo);
                            GamePanels_Manager.closePanel(config);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </>
            )}
        >
            <div className="space-y-3">
                {/* Base Layer */}
                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <div className="flex items-center gap-3">
                        <TileSprite
                            baseTypeId={tileInfo.tileBaseType}
                            baseShapeId={tileInfo.tileBaseShapeId}
                            skinId={skinId}
                            size={36}
                        />
                        <span className="text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.TileBase)}
                        </span>
                    </div>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseTileBasePanel, {
                                currentBaseType : tileInfo.tileBaseType,
                                gameConfig      : openData.gameConfig,
                                callback        : (baseType, shapeId) => setTileInfo(prev => (prev ? {
                                    ...prev,
                                    tileBaseType    : baseType,
                                    tileBaseShapeId : shapeId,
                                } : prev)),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0317)}
                    </TwButton>
                </div>

                {/* Decoration Layer */}
                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <div className="flex items-center gap-3">
                        <TileSprite
                            decorationTypeId={tileInfo.tileDecorationType}
                            decorationShapeId={tileInfo.tileDecorationShapeId}
                            skinId={skinId}
                            size={36}
                        />
                        <span className="text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.TileDecoration)}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <TwButton
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseTileDecorationPanel, {
                                    currentDecorationType : tileInfo.tileDecorationType,
                                    gameConfig            : openData.gameConfig,
                                    callback              : (decorationType, shapeId) => setTileInfo(prev => (prev ? {
                                        ...prev,
                                        tileDecorationType    : decorationType,
                                        tileDecorationShapeId : shapeId,
                                    } : prev)),
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0317)}
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setTileInfo(prev => (prev ? {
                                    ...prev,
                                    tileDecorationType    : 0,
                                    tileDecorationShapeId : 0,
                                } : prev));
                            }}
                        />
                    </div>
                </div>

                {/* Object Layer */}
                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <div className="flex items-center gap-3">
                        <TileSprite
                            objectTypeId={tileInfo.tileObjectType}
                            objectShapeId={tileInfo.tileObjectShapeId}
                            skinId={skinId}
                            size={36}
                        />
                        <span className="text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.TileObject)}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <TwButton
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                const cfg = TileObjects_Utils.getTileObjectCfg(tileInfo.tileObjectType);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseTileObjectPanel, {
                                    currentPlayerIndex : (!cfg || cfg.isNeutralOnly) ? undefined : tileInfo.tilePlayerIndex,
                                    gameConfig         : openData.gameConfig,
                                    finalSkinIdArray   : openData.finalSkinIdArray,
                                    callback           : (objectType, shapeId, playerIndex) => setTileInfo(prev => (prev ? {
                                        ...prev,
                                        tileObjectType    : objectType,
                                        tileObjectShapeId : shapeId,
                                        tilePlayerIndex   : playerIndex,
                                    } : prev)),
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0317)}
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setTileInfo(prev => (prev ? {
                                    ...prev,
                                    tileObjectType    : 0,
                                    tileObjectShapeId : 0,
                                    tilePlayerIndex   : 0,
                                } : prev));
                            }}
                        />
                    </div>
                </div>
            </div>
        </TwModalFrame>
    );
}
