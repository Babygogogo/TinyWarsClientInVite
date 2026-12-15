import { useEffect, useState, type ReactNode } from "react";
import { Check, Users } from "lucide-react";
import {
    Cos_Constants,
    FloatText,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseMultiCoIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoGroupedGrid, type CoGroupedItem } from "../../../components/CoGroupedGrid.tsx";
import { ReactCoInfoCard } from "../../../components/ReactCoInfoCard.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseMultiCoIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseMultiCoIdPanel.OpenData>;
    openData : Common_View_CommonChooseMultiCoIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSet, setSelectedSet] = useState<Set<number>>(() => {
        if (!openData) {
            return new Set();
        }
        const availSet = new Set(openData.availableCoIdArray);
        return new Set(openData.currentCoIdArray.filter(id => availSet.has(id)));
    });
    const [previewCoId, setPreviewCoId] = useState<number>(Cos_Constants.CoId.Empty);

    useEffect(() => {
        if (openData) {
            const availSet = new Set(openData.availableCoIdArray);
            setSelectedSet(new Set(openData.currentCoIdArray.filter(id => availSet.has(id))));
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

    const available      = openData.availableCoIdArray;
    const maxCount       = openData.maxChooseCount;
    const minCount       = openData.minChooseCount;
    const canSelectAll   = openData.callbackOnConfirm != null && (maxCount == null || maxCount >= available.length);
    const isAllSelected  = available.length > 0 && selectedSet.size >= available.length;

    const items: CoGroupedItem[] = available.map(coId => ({
        id   : coId,
        coId : coId,
        name : openData.gameConfig.getCoBasicCfg(coId)?.getName() ?? Lang_Constants.UndefinedError,
    }));

    const handleToggleItem = (item: CoGroupedItem): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setPreviewCoId(item.id);
        setSelectedSet(prev => {
            const next = new Set(prev);
            if (next.has(item.id)) {
                if (minCount != null && next.size <= minCount) {
                    if (minCount !== 1) {
                        FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0150, minCount));
                    }
                    return prev;
                }
                next.delete(item.id);
                return next;
            }
            if (maxCount != null && next.size >= maxCount) {
                if (maxCount === 1) {
                    next.clear();
                    next.add(item.id);
                    return next;
                }
                FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0145, maxCount));
                return prev;
            }
            next.add(item.id);
            return next;
        });
    };

    const handleConfirm = (): void => {
        if (maxCount != null && selectedSet.size > maxCount) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0145, maxCount));
            return;
        }
        if (minCount != null && selectedSet.size < minCount) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0150, minCount));
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callbackOnConfirm([...selectedSet]);
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(maxCount === 1 ? Lang_TextType.TextType.B0145 : Lang_TextType.TextType.B0898)}
            subtitle={`${selectedSet.size} / ${maxCount ?? "--"}`}
            icon={<Users className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            leftPaneClassName="w-full lg:w-[46%]"
            onClose={handleClose}
            headerRight={canSelectAll ? (
                <button
                    type="button"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setSelectedSet(isAllSelected ? new Set() : new Set(available));
                    }}
                    className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                    style={{ background : isAllSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                >
                    <span
                        className="tw-chamfer-control-inner flex items-center gap-1.5 px-3 py-1 text-xs font-semibold"
                        style={{
                            backgroundColor : isAllSelected ? "var(--tw-accent-primary)" : "var(--tw-bg-elevated)",
                            color           : isAllSelected ? "var(--tw-text-on-accent)" : "var(--tw-text-primary)",
                        }}
                    >
                        <Check className={`h-3.5 w-3.5 ${isAllSelected ? "opacity-100" : "opacity-35"}`} />
                        {Lang_Utils.getText(Lang_TextType.TextType.B0761)}
                    </span>
                </button>
            ) : undefined}
            leftPane={(
                <CoGroupedGrid
                    gameConfig={openData.gameConfig}
                    items={items}
                    isBan={openData.isBan}
                    isSelected={item => selectedSet.has(item.id)}
                    isPreviewing={item => item.id === previewCoId}
                    onItemClick={handleToggleItem}
                />
            )}
            footer={(
                <div className="flex items-center gap-2">
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    {openData.callbackOnConfirm != null && (
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    )}
                </div>
            )}
        >
            <ReactCoInfoCard gameConfig={openData.gameConfig} coId={previewCoId} />
        </TwModalPage>
    );
}
