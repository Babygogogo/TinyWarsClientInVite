import { useEffect, useState, type ReactNode } from "react";
import { Filter, HelpCircle, RotateCcw, Search, Trash2 } from "lucide-react";
import {
    AuxiliaryTypes_RoomFilter,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    type Common_View_CommonInputPanel,
    type Common_View_CommonRoomFilterPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonRoomFilterPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonRoomFilterPanel.OpenData>;
    openData : Common_View_CommonRoomFilterPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [filter, setFilter] = useState<AuxiliaryTypes_RoomFilter.RoomFilter>(
        () => openData?.roomFilter?.clone() ?? new AuxiliaryTypes_RoomFilter.RoomFilter(),
    );
    const [inRoomName, setInRoomName]       = useState<string>("");
    const [notInRoomName, setNotInRoomName] = useState<string>("");
    const [gameConfig, setGameConfig]       = useState<GameConfigs_GameConfig.GameConfig | null>(null);
    const [, setRev]                        = useState(0);

    useEffect(() => {
        if (openData) {
            setFilter(openData.roomFilter?.clone() ?? new AuxiliaryTypes_RoomFilter.RoomFilter());
        }
    }, [openData]);

    useEffect(() => {
        let cancelled = false;
        void GameConfigs_Provider.getLatestGameConfig().then(gc => {
            if (!cancelled) {
                setGameConfig(gc);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [langTick]);

    useEffect(() => {
        const uid = filter.userIdInRoom;
        if (uid == null) {
            setInRoomName("");
            return;
        }
        let cancelled = false;
        void Users_Model.getUserNickname(uid).then(name => {
            if (!cancelled) {
                setInRoomName(name ?? Lang_Constants.UndefinedError);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [filter.userIdInRoom, langTick]);

    useEffect(() => {
        const uid = filter.userIdNotInRoom;
        if (uid == null) {
            setNotInRoomName("");
            return;
        }
        let cancelled = false;
        void Users_Model.getUserNickname(uid).then(name => {
            if (!cancelled) {
                setNotInRoomName(name ?? Lang_Constants.UndefinedError);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [filter.userIdNotInRoom, langTick]);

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

    const touchFilter = (updater: (draft: AuxiliaryTypes_RoomFilter.RoomFilter) => void): void => {
        const cloned = filter.clone();
        updater(cloned);
        setFilter(cloned);
        setRev(v => v + 1);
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

    const coCategoryName = filter.coCategoryId == null
        ? ""
        : (gameConfig?.getCoCategoryCfg(filter.coCategoryId)?.getName() ?? Lang_Constants.UndefinedError);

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
                                setFilter(new AuxiliaryTypes_RoomFilter.RoomFilter());
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0567)}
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
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0814),
                    value    : filter.roomId == null ? "" : String(filter.roomId),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0814),
                            currentValue : filter.roomId ?? 0,
                            minValue     : 0,
                            maxValue     : 99999999,
                            callback     : val => touchFilter(f => {
                                f.roomId = val;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.roomId = null;
                    }),
                })}
                {openData.isMapNameEnabled && renderRow({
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
                        f.mapName = "";
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0023),
                    value    : inRoomName,
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonSearchSingleUserPanel, {
                            getTitleText      : () => Lang_Utils.getText(Lang_TextType.TextType.B0023),
                            callbackOnConfirm : uid => touchFilter(f => {
                                f.userIdInRoom = uid;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.userIdInRoom = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0027),
                    value    : notInRoomName,
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonSearchSingleUserPanel, {
                            getTitleText      : () => Lang_Utils.getText(Lang_TextType.TextType.B0027),
                            callbackOnConfirm : uid => touchFilter(f => {
                                f.userIdNotInRoom = uid;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.userIdNotInRoom = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0028),
                    value    : coCategoryName,
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        void GameConfigs_Provider.getLatestGameConfig().then(gc => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoCategoryIdPanel, {
                                currentCoCategoryId        : filter.coCategoryId ?? null,
                                gameConfig                 : gc,
                                availableCoCategoryIdArray : gc.getAllEnabledCoCategoryIdArray(),
                                isBan                      : false,
                                callbackOnConfirm          : catId => touchFilter(f => {
                                    f.coCategoryId = catId;
                                }),
                            });
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.coCategoryId = null;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0020),
                    value    : filter.hasFog == null ? "" : (Lang_Utils.getTextForYesOrNo(filter.hasFog) ?? ""),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        touchFilter(f => {
                            f.hasFog = !f.hasFog;
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        f.hasFog = null;
                    }),
                })}
            </div>
        </TwModalFrame>
    );
}
