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
    type Common_View_CommonChooseUnitAndPlayerIndexPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { SkinCircleIcon, UnitSprite } from "../../../components/GameSprites.tsx";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseUnitAndPlayerIndexPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseUnitAndPlayerIndexPanel.OpenData>;
    openData : Common_View_CommonChooseUnitAndPlayerIndexPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSkinIdx, setSelectedSkinIdx] = useState(0);
    const [selectedUnitType, setSelectedUnitType] = useState<number>(() => openData?.currentUnitType ?? openData?.unitTypeArray[0] ?? 0);

    useEffect(() => {
        if (!openData) {
            return;
        }
        const idx = openData.playerIndexArray.findIndex(p => p == openData.currentSkinId);
        setSelectedSkinIdx(idx >= 0 ? idx : 0);
        setSelectedUnitType(
            openData.unitTypeArray.find(u => u == openData.currentUnitType)
            ?? openData.unitTypeArray[0]
            ?? 0,
        );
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

    const validSkinPairs = openData.playerIndexArray.length === openData.finalSkinIdArray.length;
    const activePlayerIndex = validSkinPairs
        ? (openData.playerIndexArray[selectedSkinIdx] ?? openData.playerIndexArray[0])
        : (openData.playerIndexArray[0] ?? 1);
    const activeSkinId = validSkinPairs
        ? (openData.finalSkinIdArray[selectedSkinIdx] ?? openData.finalSkinIdArray[0])
        : (openData.finalSkinIdArray[0] ?? 1);

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callback(selectedUnitType, activePlayerIndex);
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0913)}
            icon={<Shield className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-4xl"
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
            <div className="space-y-4">
                {validSkinPairs && (
                    <div className="flex flex-wrap gap-2">
                        {openData.playerIndexArray.map((pIdx, idx) => {
                            const fSkinId = openData.finalSkinIdArray[idx];
                            const active  = idx === selectedSkinIdx;
                            return (
                                <button
                                    key={pIdx}
                                    type="button"
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        setSelectedSkinIdx(idx);
                                    }}
                                    className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                                    style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                                >
                                    <span
                                        className="tw-chamfer-control-inner flex items-center gap-2 px-3 py-1.5 text-xs font-semibold"
                                        style={{
                                            backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                            color           : active ? "var(--tw-accent-primary)" : "var(--tw-text-primary)",
                                        }}
                                    >
                                        <SkinCircleIcon skinId={fSkinId} isSelected={true} size={20} />
                                        P{pIdx}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}

                <div className="tw-scrollbar tw-touch-scroll grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                    {openData.unitTypeArray.map(unitType => {
                        const active = unitType === selectedUnitType;
                        return (
                            <button
                                key={unitType}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedUnitType(unitType);
                                }}
                                className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                                style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-center gap-2.5 px-3 py-2"
                                    style={{ backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                                >
                                    <UnitSprite
                                        unitTypeId={unitType}
                                        skinId={activeSkinId}
                                        playerIndex={activePlayerIndex}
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
                            </button>
                        );
                    })}
                </div>
            </div>
        </TwModalFrame>
    );
}
