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
    type Common_View_CommonChooseSingleCoCategoryIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoGroupedGrid, type CoGroupedItem } from "../../../components/CoGroupedGrid.tsx";
import { ReactCoInfoCard } from "../../../components/ReactCoInfoCard.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSingleCoCategoryIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleCoCategoryIdPanel.OpenData>;
    openData : Common_View_CommonChooseSingleCoCategoryIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedCatId, setSelectedCatId] = useState<number | null>(
        () => openData?.currentCoCategoryId ?? null,
    );
    const [previewCatId, setPreviewCatId] = useState<number>(Cos_Constants.CategoryId.Empty);

    useEffect(() => {
        if (openData) {
            setSelectedCatId(openData.currentCoCategoryId);
            setPreviewCatId(Cos_Constants.CategoryId.Empty);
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

    const gcData = openData.gameConfig;
    const items: CoGroupedItem[] = openData.availableCoCategoryIdArray.map(catId => ({
        id   : catId,
        coId : gcData.getCoIdByCategoryId(catId) ?? Cos_Constants.CoId.Empty,
        name : gcData.getCoCategoryCfg(catId)?.getName() ?? Lang_Constants.UndefinedError,
    }));

    const previewCoId = gcData.getEnabledCoIdByCategoryId(previewCatId)
        ?? gcData.getCoIdByCategoryId(previewCatId)
        ?? Cos_Constants.CoId.Empty;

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
                    gameConfig={gcData}
                    items={items}
                    isBan={openData.isBan}
                    isSelected={item => item.id === selectedCatId}
                    isPreviewing={item => item.id === previewCatId}
                    onItemClick={item => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setPreviewCatId(item.id);
                        if (selectedCatId === item.id) {
                            openData.callbackOnConfirm(item.id);
                            GamePanels_Manager.closePanel(config);
                        } else {
                            setSelectedCatId(item.id);
                        }
                    }}
                />
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <ReactCoInfoCard gameConfig={gcData} coId={previewCoId} />
        </TwModalPage>
    );
}
