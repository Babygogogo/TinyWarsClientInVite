import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, Check, Map as MapIcon, Users } from "lucide-react";
import {
    Cos_Constants,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseMultiCoCategoryIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoGroupedGrid, type CoGroupedItem } from "../../../components/CoGroupedGrid.tsx";
import { ReactCoInfoCard } from "../../../components/ReactCoInfoCard.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const enum ShowingInfoType {
    CoName,
    BpRates,
    WlRates,
}

export function ReactCommonChooseMultiCoCategoryIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseMultiCoCategoryIdPanel.OpenData>;
    openData : Common_View_CommonChooseMultiCoCategoryIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSet, setSelectedSet] = useState<Set<number>>(() => {
        if (!openData) {
            return new Set();
        }
        const availSet = new Set(openData.availableCoCategoryIdArray);
        return new Set(openData.currentCoCategoryIdArray.filter(id => availSet.has(id)));
    });
    const [previewCatId, setPreviewCatId]       = useState<number>(Cos_Constants.CategoryId.Empty);
    const [showingInfoType, setShowingInfoType] = useState<ShowingInfoType>(ShowingInfoType.CoName);

    useEffect(() => {
        if (openData) {
            const availSet = new Set(openData.availableCoCategoryIdArray);
            setSelectedSet(new Set(openData.currentCoCategoryIdArray.filter(id => availSet.has(id))));
            setPreviewCatId(Cos_Constants.CategoryId.Empty);
            setShowingInfoType(ShowingInfoType.CoName);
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

    const gcData        = openData.gameConfig;
    const available     = openData.availableCoCategoryIdArray;
    const maxCount      = openData.maxChooseCount;
    const canSelectAll  = openData.callbackOnConfirm != null && (maxCount == null || maxCount >= available.length);
    const isAllSelected = available.length > 0 && selectedSet.size >= available.length;

    const formatRate = (val: number | undefined): string => (val == null ? "--" : `${Math.round(val)}%`);

    const items: CoGroupedItem[] = available.map(catId => {
        const coId = gcData.getCoIdByCategoryId(catId) ?? Cos_Constants.CoId.Empty;
        const name = gcData.getCoCategoryCfg(catId)?.getName() ?? Lang_Constants.UndefinedError;
        let secondaryText: string | undefined;
        if (showingInfoType === ShowingInfoType.BpRates && openData.getBpRates) {
            const [ban, pick] = openData.getBpRates(catId);
            secondaryText = `B ${formatRate(ban)} / P ${formatRate(pick)}`;
        } else if (showingInfoType === ShowingInfoType.WlRates && openData.getWlRates) {
            const [win, lose] = openData.getWlRates(catId);
            secondaryText = `W ${formatRate(win)} / L ${formatRate(lose)}`;
        }
        return {
            id            : catId,
            coId          : coId,
            name          : name,
            secondaryText : secondaryText,
        };
    });

    const previewCoId = gcData.getEnabledCoIdByCategoryId(previewCatId)
        ?? gcData.getCoIdByCategoryId(previewCatId)
        ?? Cos_Constants.CoId.Empty;

    const handleToggleItem = (item: CoGroupedItem): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setPreviewCatId(item.id);
        if (openData.callbackOnConfirm == null) {
            return;
        }
        setSelectedSet(prev => {
            const next = new Set(prev);
            if (next.has(item.id)) {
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
        if (openData.forceUnchosenCoCategoryIdArray?.length) {
            const conflictId = openData.forceUnchosenCoCategoryIdArray.find(id => selectedSet.has(id));
            if (conflictId != null) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                    getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                    getContent : () => Lang_Utils.getFormattedText(
                        Lang_TextType.TextType.F0133,
                        gcData.getCoNameAndTierText(conflictId) ?? Lang_Constants.UndefinedError,
                    ),
                });
                return;
            }
        }
        if (maxCount != null && selectedSet.size > maxCount) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0145, maxCount));
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callbackOnConfirm([...selectedSet]);
        GamePanels_Manager.closePanel(config);
    };

    const handleCycleInfo = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setShowingInfoType(prev => {
            if (prev === ShowingInfoType.CoName) {
                return openData.getBpRates ? ShowingInfoType.BpRates : (openData.getWlRates ? ShowingInfoType.WlRates : ShowingInfoType.CoName);
            }
            if (prev === ShowingInfoType.BpRates) {
                return openData.getWlRates ? ShowingInfoType.WlRates : ShowingInfoType.CoName;
            }
            return ShowingInfoType.CoName;
        });
    };

    return (
        <TwModalPage
            isOpen={true}
            title={openData.getTitleText()}
            subtitle={`${selectedSet.size} / ${maxCount ?? "--"}`}
            icon={<Users className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            leftPaneClassName="w-full lg:w-[46%]"
            onClose={handleClose}
            headerRight={(
                <div className="flex flex-wrap items-center gap-1.5">
                    {(openData.getBpRates || openData.getWlRates) && (
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                            onClick={handleCycleInfo}
                        >
                            {showingInfoType === ShowingInfoType.BpRates ? "BP%" : showingInfoType === ShowingInfoType.WlRates ? "WL%" : "Name"}
                        </TwButton>
                    )}
                    {openData.callbackOnMap && (
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<MapIcon className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                openData.callbackOnMap?.();
                            }}
                        />
                    )}
                    {canSelectAll && (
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
                    )}
                </div>
            )}
            leftPane={(
                <CoGroupedGrid
                    gameConfig={gcData}
                    items={items}
                    isBan={openData.isBan}
                    isSelected={item => selectedSet.has(item.id)}
                    isPreviewing={item => item.id === previewCatId}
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
            <ReactCoInfoCard gameConfig={gcData} coId={previewCoId} />
        </TwModalPage>
    );
}
