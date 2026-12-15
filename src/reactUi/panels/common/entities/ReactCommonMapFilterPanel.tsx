import { useEffect, useState, type ReactNode } from "react";
import { Filter, HelpCircle, RotateCcw, Search, Trash2 } from "lucide-react";
import {
    AuxiliaryTypes_MapFilter,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Collection,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Maps_Constants,
    MapTags_Utils,
    NormalMap_Model_NormalMapModel,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonInputPanel,
    type Common_View_CommonMapFilterPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonMapFilterPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonMapFilterPanel.OpenData>;
    openData : Common_View_CommonMapFilterPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [filter, setFilter] = useState<AuxiliaryTypes_MapFilter.MapFilter>(
        () => openData?.mapFilter?.clone() ?? new AuxiliaryTypes_MapFilter.MapFilter(),
    );
    const [tagLabel, setTagLabel] = useState<string>("");
    const [, setRev]              = useState(0);

    useEffect(() => {
        if (openData) {
            setFilter(openData.mapFilter?.clone() ?? new AuxiliaryTypes_MapFilter.MapFilter());
        }
    }, [openData]);

    useEffect(() => {
        const flags   = filter.mapTagIdFlags ?? 0;
        const tagIds  = MapTags_Utils.getDecodedMapTagIdList(flags);
        if (tagIds.length === 0) {
            setTagLabel("");
            return;
        }
        if (tagIds.length > 1) {
            setTagLabel(String(tagIds.length));
            return;
        }
        let cancelled = false;
        void NormalMap_Model_NormalMapModel.getMapTag().then(mapTagData => {
            if (cancelled) {
                return;
            }
            const nameArr = mapTagData?.getMapTagDataArray()?.find(v => v.getMapTagId() === tagIds[0])?.getNameArray();
            setTagLabel(Lang_Utils.getLanguageText({ textArray : nameArr }) ?? Lang_Constants.UndefinedError);
        });
        return () => {
            cancelled = true;
        };
    }, [filter.mapTagIdFlags, langTick]);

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

    const touchFilter = (updater: (draft: AuxiliaryTypes_MapFilter.MapFilter) => void): void => {
        const cloned = filter.clone();
        updater(cloned);
        setFilter(cloned);
        setRev(v => v + 1);
    };

    const handleModifyMapTag = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const mapTagData = await NormalMap_Model_NormalMapModel.getMapTag();
        const available  = Helpers_Collection.getNonNullElements(
            mapTagData?.getMapTagDataArray()?.map(v => (v.getIsEnabled() ? v.getMapTagId() : null)) ?? [],
        ).sort((a, b) => a - b);

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseMultiNumberPanel, {
            availableNumberArray : available,
            currentNumberArray   : MapTags_Utils.getDecodedMapTagIdList(filter.mapTagIdFlags ?? 0),
            showNumber           : true,
            getTitleText         : () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0092, Lang_Utils.getText(Lang_TextType.TextType.B0445)),
            getNumberMainText    : mapTagId => Lang_Utils.getLanguageText({
                textArray : mapTagData?.getMapTagDataArray()?.find(v => v.getMapTagId() === mapTagId)?.getNameArray(),
            }) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : newTagIds => touchFilter(f => {
                f.mapTagIdFlags = MapTags_Utils.getEncodedMapTagId(newTagIds);
            }),
        });
    };

    const renderRow = ({
        label,
        value,
        onModify,
        onDelete,
    }: {
        label    : string;
        value    : string;
        onModify : () => void;
        onDelete : () => void;
    }): ReactNode => (
        <div className="tw-elevated-surface flex items-center justify-between gap-3 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold" style={{ color : "var(--tw-text-muted)" }}>{label}</div>
                <div className="truncate text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                    {value || "--"}
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
                <TwButton size="sm" variant="secondary" onClick={onModify}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0317)}
                </TwButton>
                <TwButton
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        onDelete();
                    }}
                />
            </div>
        </div>
    );

    const widthStr = (filter.minMapWidth == null && filter.maxMapWidth == null)
        ? ""
        : `${filter.minMapWidth ?? Lang_Utils.getText(Lang_TextType.TextType.B0776)} ~ ${filter.maxMapWidth ?? Lang_Utils.getText(Lang_TextType.TextType.B0776)}`;
    const heightStr = (filter.minMapHeight == null && filter.maxMapHeight == null)
        ? ""
        : `${filter.minMapHeight ?? Lang_Utils.getText(Lang_TextType.TextType.B0776)} ~ ${filter.maxMapHeight ?? Lang_Utils.getText(Lang_TextType.TextType.B0776)}`;

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0228)}
            icon={<Filter className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={false}
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<HelpCircle className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0063),
                                });
                            }}
                        />
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<RotateCcw className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setFilter(new AuxiliaryTypes_MapFilter.MapFilter());
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0391)}
                        </TwButton>
                    </div>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton
                            variant="primary"
                            icon={<Search className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                                openData.callbackOnConfirm(filter);
                                GamePanels_Manager.closePanel(config);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0228)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-2">
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0225),
                    value    : filter.mapName ?? "",
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
                            title        : Lang_Utils.getText(Lang_TextType.TextType.B0225),
                            currentValue : filter.mapName ?? "",
                            maxChars     : 20,
                            canBeEmpty   : true,
                            charRestrict : null,
                            tips         : null,
                            callback     : (p: Common_View_CommonInputPanel.Panel) => touchFilter(f => {
                                f.mapName = p.getInputText();
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.mapName = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0251),
                    value    : filter.mapDesigner ?? "",
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
                            title        : Lang_Utils.getText(Lang_TextType.TextType.B0251),
                            currentValue : filter.mapDesigner ?? "",
                            maxChars     : 20,
                            canBeEmpty   : true,
                            charRestrict : null,
                            tips         : null,
                            callback     : (p: Common_View_CommonInputPanel.Panel) => touchFilter(f => {
                                f.mapDesigner = p.getInputText();
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.mapDesigner = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0922),
                    value    : filter.playersCountRange == null ? "" : `${filter.playersCountRange[0]} ~ ${filter.playersCountRange[1]}`,
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        const minNumber = 2;
                        const maxNumber = Players_Constants.PlayerIndex.Max;
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonDoubleSliderPanel, {
                            minNumber          : minNumber,
                            maxNumber          : maxNumber,
                            currentLowerNumber : filter.playersCountRange?.[0] ?? minNumber,
                            currentUpperNumber : filter.playersCountRange?.[1] ?? maxNumber,
                            getTitleText       : () => Lang_Utils.getText(Lang_TextType.TextType.B0922),
                            callback           : (newMin, newMax) => touchFilter(f => {
                                f.playersCountRange = [newMin, newMax];
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.playersCountRange = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0565),
                    value    : filter.playedTimes == null ? "" : String(filter.playedTimes),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0568),
                            currentValue : filter.playedTimes ?? 0,
                            minValue     : 0,
                            maxValue     : 9999,
                            callback     : val => touchFilter(f => {
                                f.playedTimes = val;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.playedTimes = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0364),
                    value    : filter.globalRatingRange == null ? "" : `${filter.globalRatingRange[0]} ~ ${filter.globalRatingRange[1]}`,
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        const minNumber = 0;
                        const maxNumber = 10;
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonDoubleSliderPanel, {
                            minNumber          : minNumber,
                            maxNumber          : maxNumber,
                            currentLowerNumber : filter.globalRatingRange?.[0] ?? minNumber,
                            currentUpperNumber : filter.globalRatingRange?.[1] ?? maxNumber,
                            getTitleText       : () => Lang_Utils.getText(Lang_TextType.TextType.B0569),
                            callback           : (newMin, newMax) => touchFilter(f => {
                                f.globalRatingRange = [newMin, newMax];
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.globalRatingRange = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0445),
                    value    : tagLabel,
                    onModify : () => void handleModifyMapTag(),
                    onDelete : () => touchFilter(f => {
                        f.mapTagIdFlags = 0;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0034),
                    value    : widthStr,
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        const oldMax   = filter.maxMapWidth;
                        const minValue = 1;
                        const maxValue = Maps_Constants.Common.MaxGridsCount;
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1389),
                            currentValue : filter.minMapWidth,
                            minValue     : minValue,
                            maxValue     : oldMax ?? maxValue,
                            callback     : newMin => {
                                touchFilter(f => {
                                    if (newMin == null) {
                                        delete f.minMapWidth;
                                    } else {
                                        f.minMapWidth = newMin;
                                    }
                                });
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1390),
                                    currentValue : oldMax,
                                    minValue     : newMin ?? minValue,
                                    maxValue     : maxValue,
                                    callback     : newMax => touchFilter(f => {
                                        if (newMax == null) {
                                            delete f.maxMapWidth;
                                        } else {
                                            f.maxMapWidth = newMax;
                                        }
                                    }),
                                });
                            },
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.minMapWidth;
                        delete f.maxMapWidth;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0035),
                    value    : heightStr,
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        const oldMax   = filter.maxMapHeight;
                        const minValue = 1;
                        const maxValue = Maps_Constants.Common.MaxGridsCount;
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1391),
                            currentValue : filter.minMapHeight,
                            minValue     : minValue,
                            maxValue     : oldMax ?? maxValue,
                            callback     : newMin => {
                                touchFilter(f => {
                                    if (newMin == null) {
                                        delete f.minMapHeight;
                                    } else {
                                        f.minMapHeight = newMin;
                                    }
                                });
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1392),
                                    currentValue : oldMax,
                                    minValue     : newMin ?? minValue,
                                    maxValue     : maxValue,
                                    callback     : newMax => touchFilter(f => {
                                        if (newMax == null) {
                                            delete f.maxMapHeight;
                                        } else {
                                            f.maxMapHeight = newMax;
                                        }
                                    }),
                                });
                            },
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.minMapHeight;
                        delete f.maxMapHeight;
                    }),
                })}
            </div>
        </TwModalFrame>
    );
}
