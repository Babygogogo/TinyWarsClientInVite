import { useEffect, useState, type ReactNode } from "react";
import { Palette, UserCheck } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseCoAndColorPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoEyeImage, SkinCircleIcon } from "../../../components/GameSprites.tsx";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseCoAndColorPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseCoAndColorPanel.OpenData>;
    openData : Common_View_CommonChooseCoAndColorPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [coId, setCoId]     = useState<number>(() => openData?.currentCoId ?? 0);
    const [skinId, setSkinId] = useState<number>(() => openData?.currentSkinId ?? 1);

    useEffect(() => {
        if (openData) {
            setCoId(openData.currentCoId);
            setSkinId(openData.currentSkinId);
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

    const gcData = openData.gcData;

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0560)}
            icon={<UserCheck className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-md"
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
                            openData.callback(coId, skinId);
                            GamePanels_Manager.closePanel(config);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </>
            )}
        >
            <div className="space-y-3">
                {/* CO Picker Row */}
                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                        <CoEyeImage gameConfig={gcData} coId={coId} skinId={skinId} width={64} height={28} />
                        <span className="truncate text-sm font-bold" style={{ color : "var(--tw-text-primary)" }}>
                            {gcData.getCoBasicCfg(coId)?.getName() ?? Lang_Constants.UndefinedError}
                        </span>
                    </div>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel, {
                                gameConfig         : gcData,
                                availableCoIdArray : openData.availableCoIdArray,
                                currentCoId        : coId,
                                isBan              : false,
                                callbackOnConfirm  : nextCoId => setCoId(nextCoId),
                            });
                        }}
                    >
                        CO
                    </TwButton>
                </div>

                {/* Color Picker Row */}
                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <div className="flex items-center gap-3">
                        <SkinCircleIcon skinId={skinId} isSelected={true} size={28} />
                        <span className="font-mono text-xs font-semibold tabular-nums" style={{ color : "var(--tw-text-secondary)" }}>
                            #{skinId}
                        </span>
                    </div>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Palette className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleSkinIdPanel, {
                                availableSkinIdArray : openData.availableSkinIdArray,
                                currentSkinId        : skinId,
                                callback             : nextSkinId => setSkinId(nextSkinId),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0397)}
                    </TwButton>
                </div>
            </div>
        </TwModalFrame>
    );
}
