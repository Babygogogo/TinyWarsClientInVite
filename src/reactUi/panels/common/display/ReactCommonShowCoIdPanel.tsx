import { useEffect, useState, type ReactNode } from "react";
import { Users } from "lucide-react";
import {
    Cos_Constants,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonShowCoIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoGroupedGrid, type CoGroupedItem } from "../../../components/CoGroupedGrid.tsx";
import { ReactCoInfoCard } from "../../../components/ReactCoInfoCard.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonShowCoIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowCoIdPanel.OpenData>;
    openData : Common_View_CommonShowCoIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [chosenCoIdSet, setChosenCoIdSet] = useState<Set<number>>(() => {
        if (!openData) {
            return new Set();
        }
        const avail = new Set(openData.availableCoIdArray);
        return new Set(openData.currentCoIdArray.filter(id => avail.has(id)));
    });
    const [previewCoId, setPreviewCoId] = useState<number>(Cos_Constants.CoId.Empty);

    useEffect(() => {
        if (openData) {
            const avail = new Set(openData.availableCoIdArray);
            setChosenCoIdSet(new Set(openData.currentCoIdArray.filter(id => avail.has(id))));
            setPreviewCoId(Cos_Constants.CoId.Empty);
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
            title={openData.getTitleText?.() ?? Lang_Utils.getText(Lang_TextType.TextType.B0140)}
            icon={<Users className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            leftPaneClassName="w-full lg:w-[46%]"
            onClose={handleClose}
            leftPane={(
                <CoGroupedGrid
                    gameConfig={openData.gameConfig}
                    items={items}
                    isBan={openData.isBan}
                    showCoId={openData.showCoId}
                    isSelected={item => chosenCoIdSet.has(item.id)}
                    isPreviewing={item => item.id === previewCoId}
                    onItemClick={item => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setPreviewCoId(item.id);
                        setChosenCoIdSet(new Set([item.id]));
                    }}
                />
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <ReactCoInfoCard gameConfig={openData.gameConfig} coId={previewCoId} />
        </TwModalPage>
    );
}
