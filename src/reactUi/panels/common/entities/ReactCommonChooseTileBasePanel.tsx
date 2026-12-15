import { useEffect, useState, type ReactNode } from "react";
import { Layers } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    TileBases_Utils,
    type Common_View_CommonChooseTileBasePanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TileSprite } from "../../../components/GameSprites.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseTileBasePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseTileBasePanel.OpenData>;
    openData : Common_View_CommonChooseTileBasePanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const baseCfgList = TileBases_Utils.getAllEnabledTileBaseCfgArray();
    const [selectedBaseType, setSelectedBaseType] = useState<number>(
        () => openData?.currentBaseType ?? baseCfgList[0]?.tileBaseTypeId ?? 0,
    );

    useEffect(() => {
        if (openData) {
            const found = baseCfgList.find(v => v.tileBaseTypeId === openData.currentBaseType);
            setSelectedBaseType(found ? found.tileBaseTypeId : (baseCfgList[0]?.tileBaseTypeId ?? 0));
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

    const activeCfg   = TileBases_Utils.getTileBaseCfg(selectedBaseType);
    const shapesCount = activeCfg?.shapesCount ?? 0;

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.TileBase)}
            icon={<Layers className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-4xl"
            leftPaneClassName="w-full lg:w-64"
            onClose={handleClose}
            leftPane={(
                <div className="space-y-1.5">
                    {baseCfgList.map(cfg => {
                        const active = cfg.tileBaseTypeId === selectedBaseType;
                        return (
                            <button
                                key={cfg.tileBaseTypeId}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedBaseType(cfg.tileBaseTypeId);
                                }}
                                className="tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110"
                                style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold"
                                    style={{
                                        backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        color           : active ? "var(--tw-accent-primary)" : "var(--tw-text-primary)",
                                    }}
                                >
                                    <span className="truncate">
                                        {Lang_Utils.getTileBaseName(cfg.tileBaseTypeId, openData.gameConfig) ?? Lang_Constants.UndefinedError}
                                    </span>
                                    <span className="font-mono text-[10px]" style={{ color : "var(--tw-text-muted)" }}>
                                        #{cfg.tileBaseTypeId}
                                    </span>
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
                {Array.from({ length : shapesCount }, (_, shapeId) => (
                    <button
                        key={shapeId}
                        type="button"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                            openData.callback(selectedBaseType, shapeId);
                            GamePanels_Manager.closePanel(config);
                        }}
                        className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                        style={{ background : "var(--tw-metallic-border)" }}
                    >
                        <div
                            className="tw-chamfer-control-inner flex flex-col items-center gap-1.5 p-2.5"
                            style={{ backgroundColor : "var(--tw-bg-elevated)" }}
                        >
                            <TileSprite
                                baseTypeId={selectedBaseType}
                                baseShapeId={shapeId}
                                skinId={Players_Constants.PlayerIndex.Neutral}
                                size={34}
                            />
                            <span className="font-mono text-[11px] font-semibold tabular-nums" style={{ color : "var(--tw-text-secondary)" }}>
                                #{shapeId}
                            </span>
                        </div>
                    </button>
                ))}
            </div>
        </TwModalPage>
    );
}
