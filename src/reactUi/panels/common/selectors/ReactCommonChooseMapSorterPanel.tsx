import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpDown, Check } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Maps_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseMapSorterPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const SORT_TYPES: readonly Maps_Constants.SortType[] = [
    Maps_Constants.SortType.MapName,
    Maps_Constants.SortType.NormalMapId,
    Maps_Constants.SortType.DesignerName,
    Maps_Constants.SortType.Popularity,
    Maps_Constants.SortType.GlobalRating,
    Maps_Constants.SortType.MyRating,
    Maps_Constants.SortType.PlayersCountUnneutral,
    Maps_Constants.SortType.GridsCount,
];

export function ReactCommonChooseMapSorterPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseMapSorterPanel.OpenData>;
    openData : Common_View_CommonChooseMapSorterPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [sortType, setSortType]       = useState<Maps_Constants.SortType>(
        () => openData?.currentSorter?.sortType ?? Maps_Constants.SortType.MapName,
    );
    const [isAscending, setIsAscending] = useState<boolean>(
        () => openData?.currentSorter?.isAscending ?? true,
    );

    useEffect(() => {
        if (openData) {
            setSortType(openData.currentSorter?.sortType ?? Maps_Constants.SortType.MapName);
            setIsAscending(openData.currentSorter?.isAscending ?? true);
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

    const handleConfirm = (): void => {
        if (sortType == null) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callbackOnConfirm({
            sortType    : sortType,
            isAscending : isAscending,
        });
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1049)}
            icon={<ArrowUpDown className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-md"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setIsAscending(v => !v);
                        }}
                        className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                        style={{ background : isAscending ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                    >
                        <span
                            className="tw-chamfer-control-inner flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                            style={{
                                backgroundColor : isAscending ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                color           : isAscending ? "var(--tw-accent-primary)" : "var(--tw-text-secondary)",
                            }}
                        >
                            <Check className={`h-3.5 w-3.5 ${isAscending ? "opacity-100" : "opacity-25"}`} />
                            {Lang_Utils.getText(Lang_TextType.TextType.B1106)}
                        </span>
                    </button>

                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SORT_TYPES.map(type => {
                    const active = type === sortType;
                    return (
                        <button
                            key={type}
                            type="button"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setSortType(type);
                            }}
                            className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                            style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                        >
                            <div
                                className="tw-chamfer-control-inner px-3 py-2 text-xs font-semibold"
                                style={{
                                    backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                    color           : active ? "var(--tw-accent-primary)" : "var(--tw-text-primary)",
                                }}
                            >
                                {Lang_Utils.getMapSortTypeName(type) ?? Lang_Constants.UndefinedError}
                            </div>
                        </button>
                    );
                })}
            </div>
        </TwModalFrame>
    );
}
