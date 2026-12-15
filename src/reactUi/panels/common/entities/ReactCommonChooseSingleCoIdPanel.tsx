import { useEffect, useState, type ReactNode } from "react";
import { UserCheck } from "lucide-react";
import {
    Cos_Constants,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Common_View_CommonChooseSingleCoIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoGroupedGrid, type CoGroupedItem } from "../../../components/CoGroupedGrid.tsx";
import { ReactCoInfoCard } from "../../../components/ReactCoInfoCard.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSingleCoIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleCoIdPanel.OpenData>;
    openData : Common_View_CommonChooseSingleCoIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedCoId, setSelectedCoId] = useState<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>(
        () => openData?.currentCoId,
    );
    const [previewCoId, setPreviewCoId] = useState<number>(
        () => openData?.currentCoId ?? Cos_Constants.CoId.Empty,
    );

    useEffect(() => {
        if (openData) {
            setSelectedCoId(openData.currentCoId);
            setPreviewCoId(openData.currentCoId ?? Cos_Constants.CoId.Empty);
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

    const items: CoGroupedItem[] = openData.availableCoIdArray.map(coId => ({
        id   : coId,
        coId : coId,
        name : openData.gameConfig.getCoBasicCfg(coId)?.getName() ?? Lang_Constants.UndefinedError,
    }));

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0145)}
            subtitle={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<UserCheck className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            leftPaneClassName="w-full lg:w-[46%]"
            onClose={handleClose}
            leftPane={(
                <CoGroupedGrid
                    gameConfig={openData.gameConfig}
                    items={items}
                    isBan={openData.isBan}
                    isSelected={item => item.id === selectedCoId}
                    isPreviewing={item => item.id === previewCoId}
                    onItemClick={item => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setPreviewCoId(item.id);
                        if (selectedCoId === item.id) {
                            openData.callbackOnConfirm(item.id);
                            if (!openData.keepOpenOnConfirm) {
                                GamePanels_Manager.closePanel(config);
                            }
                        } else {
                            setSelectedCoId(item.id);
                        }
                    }}
                />
            )}
            footer={(
                <div className="flex items-center gap-2">
                    {openData.callbackOnSetNull && (
                        <TwButton
                            variant="secondary"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                openData.callbackOnSetNull?.();
                                GamePanels_Manager.closePanel(config);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0022)}
                        </TwButton>
                    )}
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            <ReactCoInfoCard gameConfig={openData.gameConfig} coId={previewCoId} />
        </TwModalPage>
    );
}
