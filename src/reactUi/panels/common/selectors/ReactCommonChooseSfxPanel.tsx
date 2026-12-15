import { useEffect, useState, type ReactNode } from "react";
import { Volume2 } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Sounds_Utils,
    type Common_View_CommonChooseSfxPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSfxPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSfxPanel.OpenData>;
    openData : Common_View_CommonChooseSfxPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const sfxList                       = Sounds_Utils.getAllSfxCodeArray();
    const [selectedSfx, setSelectedSfx] = useState<number>(() => openData?.currentSfxCode ?? sfxList[0] ?? 0);

    useEffect(() => {
        if (openData) {
            setSelectedSfx(openData.currentSfxCode ?? sfxList[0] ?? 0);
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

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0542)}
            icon={<Volume2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="tw-scrollbar tw-touch-scroll max-h-[56vh] space-y-1.5 overflow-y-auto pr-1">
                {sfxList.map(sfxCode => {
                    const isSelected = sfxCode === selectedSfx;
                    const name       = Lang_Utils.getBgmSfxName(sfxCode, openData.gameConfig) ?? Lang_Constants.UndefinedError;
                    return (
                        <div
                            key={sfxCode}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                                setSelectedSfx(sfxCode);
                                Sounds_SoundPlayer.playShortSfx(sfxCode);
                            }}
                            onKeyDown={e => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setSelectedSfx(sfxCode);
                                    Sounds_SoundPlayer.playShortSfx(sfxCode);
                                }
                            }}
                            className="tw-chamfer-control w-full cursor-pointer transition hover:brightness-110"
                            style={{ background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                        >
                            <div
                                className="tw-chamfer-control-inner flex items-center justify-between gap-3 px-3.5 py-2"
                                style={{ backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                            >
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="font-mono text-xs tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                        #{sfxCode}
                                    </span>
                                    <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                        {name}
                                    </span>
                                </div>
                                <TwButton
                                    size="sm"
                                    variant={isSelected ? "primary" : "secondary"}
                                    onClick={e => {
                                        e.stopPropagation();
                                        GamePanels_Manager.closePanel(config);
                                        openData.callback(sfxCode);
                                    }}
                                >
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0258)}
                                </TwButton>
                            </div>
                        </div>
                    );
                })}
            </div>
        </TwModalFrame>
    );
}
