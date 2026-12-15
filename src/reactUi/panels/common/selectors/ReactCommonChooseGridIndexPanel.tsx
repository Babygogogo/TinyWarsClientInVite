import { useEffect, useState, type ReactNode } from "react";
import { MapPin, Plus, Trash2 } from "lucide-react";
import {
    AuxiliaryTypes_GridIndex,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseGridIndexPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwEmptyState, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

function sortGridIndexes(list: AuxiliaryTypes_GridIndex.GridIndex[]): AuxiliaryTypes_GridIndex.GridIndex[] {
    return list.concat().sort((v1, v2) => (v1.getX() - v2.getX()) || (v1.getY() - v2.getY()));
}

export function ReactCommonChooseGridIndexPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseGridIndexPanel.OpenData>;
    openData : Common_View_CommonChooseGridIndexPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [gridList, setGridList] = useState<AuxiliaryTypes_GridIndex.GridIndex[]>(
        () => sortGridIndexes(openData?.currentGridIndexArray ?? []),
    );

    useEffect(() => {
        setGridList(sortGridIndexes(openData?.currentGridIndexArray ?? []));
    }, [openData]);

    const handleRequestClose = (): void => {
        if (!openData) {
            GamePanels_Manager.closePanel(config);
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent        : () => Lang_Utils.getText(Lang_TextType.TextType.A0418),
            getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.Yes),
            getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.No),
            showButtonClose   : true,
            callback          : () => {
                openData.callbackOnConfirm(sortGridIndexes(gridList));
                GamePanels_Manager.closePanel(config);
            },
            callbackOnCancel  : () => {
                GamePanels_Manager.closePanel(config);
            },
        });
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            handleRequestClose();
        }
    });

    if (!openData) {
        return null;
    }

    const mapSize = openData.mapSize;

    const handleAdd = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1071),
            minValue     : 0,
            maxValue     : mapSize.getWidth() - 1,
            currentValue : 0,
            callback     : x => {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1072),
                    minValue     : 0,
                    maxValue     : mapSize.getHeight() - 1,
                    currentValue : 0,
                    callback     : y => {
                        const nextGrid = new AuxiliaryTypes_GridIndex.GridIndex(x, y);
                        setGridList(prev => {
                            if (prev.some(g => g.checkIsEqual(nextGrid))) {
                                FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0268));
                                return prev;
                            }
                            return sortGridIndexes([...prev, nextGrid]);
                        });
                    },
                });
            },
        });
    };

    const handleDeleteAll = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0851),
            callback   : () => setGridList([]),
        });
    };

    const handleDeleteItem = (target: AuxiliaryTypes_GridIndex.GridIndex): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            callback   : () => setGridList(prev => prev.filter(g => !g.checkIsEqual(target))),
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getFormattedText(Lang_TextType.TextType.F0092, Lang_Utils.getText(Lang_TextType.TextType.B0531))}
            subtitle={`(${Lang_Utils.getText(Lang_TextType.TextType.B0300)}: ${mapSize.getWidth()} x ${mapSize.getHeight()})`}
            icon={<MapPin className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-lg"
            showCloseButton={true}
            closeOnBackdrop={false}
            onClose={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                handleRequestClose();
            }}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <TwButton size="sm" variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={handleAdd}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0320)}
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant="danger"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            disabled={gridList.length === 0}
                            onClick={handleDeleteAll}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0762)}
                        </TwButton>
                    </div>
                    <TwButton
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                            handleRequestClose();
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            {gridList.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="tw-scrollbar tw-touch-scroll grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                    {gridList.map(g => (
                        <div
                            key={`${g.getX()},${g.getY()}`}
                            className="tw-elevated-surface flex items-center justify-between gap-2 px-3 py-2"
                        >
                            <span className="font-mono text-xs font-semibold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>
                                {g.getX()}, {g.getY()}
                            </span>
                            <TwButton
                                size="sm"
                                variant="danger"
                                onClick={() => handleDeleteItem(g)}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0220)}
                            </TwButton>
                        </div>
                    ))}
                </div>
            )}
        </TwModalFrame>
    );
}
