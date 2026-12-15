import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpDown, BookMarked } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    TileBases_Utils,
    TileDecorations_Utils,
    TileObjects_Utils,
    type Common_View_CommonExpressionTypeIdPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const enum Category {
    UnitType,
    UnitMoveType,
    TileType,
    TileBaseType,
    TileObjectType,
    TileDecorationType,
    TileBuff,
    CoCategory,
    Weather,
    PlayerAliveState,
    WarOperation,
}

const enum SortType {
    TypeId,
    TypeName,
}

const ALL_CATEGORIES: readonly Category[] = [
    Category.UnitType,
    Category.UnitMoveType,
    Category.TileType,
    Category.TileBaseType,
    Category.TileObjectType,
    Category.TileDecorationType,
    Category.TileBuff,
    Category.CoCategory,
    Category.PlayerAliveState,
    Category.Weather,
    Category.WarOperation,
];

function getCategoryName(category: Category): string {
    switch (category) {
        case Category.TileType           : return Lang_Utils.getText(Lang_TextType.TextType.B1357);
        case Category.UnitType           : return Lang_Utils.getText(Lang_TextType.TextType.B1358);
        case Category.UnitMoveType       : return Lang_Utils.getText(Lang_TextType.TextType.B1362);
        case Category.TileBaseType       : return Lang_Utils.getText(Lang_TextType.TextType.B1199);
        case Category.TileObjectType     : return Lang_Utils.getText(Lang_TextType.TextType.B1201);
        case Category.TileDecorationType : return Lang_Utils.getText(Lang_TextType.TextType.B1203);
        case Category.TileBuff           : return Lang_Utils.getText(Lang_TextType.TextType.B1361);
        case Category.Weather            : return Lang_Utils.getText(Lang_TextType.TextType.B1359);
        case Category.CoCategory         : return Lang_Utils.getText(Lang_TextType.TextType.B1213);
        case Category.PlayerAliveState   : return Lang_Utils.getText(Lang_TextType.TextType.PlayerAliveState);
        case Category.WarOperation       : return Lang_Utils.getText(Lang_TextType.TextType.B1360);
    }
}

function formatCategoryEntries(
    arr: Array<{ typeId : number; typeName : string }>,
    sortType: SortType,
): string {
    const cloned = arr.concat();
    if (sortType === SortType.TypeName) {
        cloned.sort((v1, v2) => v1.typeName.toLocaleLowerCase().localeCompare(v2.typeName.toLocaleLowerCase()));
    } else {
        cloned.sort((v1, v2) => v1.typeId - v2.typeId);
    }
    return cloned.map(v => `${v.typeId}  ${v.typeName}`).join("\n");
}

function generateCategoryText(
    category: Category,
    sortType: SortType,
    gameConfig: GameConfigs_GameConfig.GameConfig,
): string {
    switch (category) {
        case Category.UnitType:
            return formatCategoryEntries(
                gameConfig.getAllUnitTypeArray().map(v => ({
                    typeId   : v,
                    typeName : Lang_Utils.getUnitName(v, gameConfig) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.UnitMoveType:
            return formatCategoryEntries(
                gameConfig.getAllMoveTypeIdArray().map(v => ({
                    typeId   : v,
                    typeName : Lang_Utils.getMoveTypeName(v, gameConfig) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.TileType:
            return formatCategoryEntries(
                gameConfig.getAllTileTypeArraySortedByWeight().map(v => ({
                    typeId   : v,
                    typeName : Lang_Utils.getTileName(v, gameConfig) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.TileBaseType:
            return formatCategoryEntries(
                TileBases_Utils.getAllEnabledTileBaseCfgArray().map(v => ({
                    typeId   : v.tileBaseTypeId,
                    typeName : Lang_Utils.getTileBaseName(v.tileBaseTypeId, gameConfig) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.TileObjectType:
            return formatCategoryEntries(
                TileObjects_Utils.getAllTileObjectCfgArray().map(v => ({
                    typeId   : v.tileObjectTypeId,
                    typeName : Lang_Utils.getTileObjectName(v.tileObjectTypeId, gameConfig) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.TileDecorationType:
            return formatCategoryEntries(
                TileDecorations_Utils.getAllTileDecorationCfgArray().map(v => ({
                    typeId   : v.tileDecorationTypeId,
                    typeName : Lang_Utils.getTileDecorationName(v.tileDecorationTypeId, gameConfig) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.TileBuff:
            return Lang_Utils.getText(Lang_TextType.TextType.A0759);
        case Category.CoCategory:
            return formatCategoryEntries(
                gameConfig.getAllEnabledCoCategoryIdArray().map(v => ({
                    typeId   : v,
                    typeName : gameConfig.getCoCategoryCfg(v)?.getName() ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.PlayerAliveState: {
            const text1 = formatCategoryEntries(
                Players_Constants.AllAliveStateIdArray.map(v => ({
                    typeId   : v,
                    typeName : Lang_Utils.getPlayerAliveStateName(v) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
            return `${text1}\n\n${Lang_Utils.getText(Lang_TextType.TextType.A0272)}`;
        }
        case Category.Weather:
            return formatCategoryEntries(
                gameConfig.getAllWeatherTypeArray().map(v => ({
                    typeId   : v,
                    typeName : Lang_Utils.getWeatherName(v, gameConfig) ?? Lang_Constants.UndefinedError,
                })),
                sortType,
            );
        case Category.WarOperation:
            return Lang_Utils.getText(Lang_TextType.TextType.A0708);
    }
}

export function ReactCommonExpressionTypeIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonExpressionTypeIdPanel.OpenData>;
    openData : Common_View_CommonExpressionTypeIdPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [category, setCategory] = useState<Category>(Category.UnitType);
    const [sortType, setSortType] = useState<SortType>(SortType.TypeId);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const contentText = useMemo(() => {
        if (!openData) {
            return "";
        }
        return generateCategoryText(category, sortType, openData.gameConfig);
    }, [openData, category, sortType, langTick]);

    if (!openData) {
        return null;
    }

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1168)}
            icon={<BookMarked className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-4xl"
            leftPaneClassName="w-full lg:w-64"
            onClose={handleClose}
            headerRight={(
                <TwButton
                    size="sm"
                    variant="secondary"
                    icon={<ArrowUpDown className="h-3.5 w-3.5" />}
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setSortType(v => (v === SortType.TypeId ? SortType.TypeName : SortType.TypeId));
                    }}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B1049)}
                </TwButton>
            )}
            leftPane={(
                <div className="space-y-1.5">
                    {ALL_CATEGORIES.map(cat => {
                        const active = cat === category;
                        return (
                            <button
                                key={cat}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setCategory(cat);
                                }}
                                className="tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110"
                                style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner px-3 py-2 text-xs font-semibold"
                                    style={{
                                        backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        color           : active ? "var(--tw-accent-primary)" : "var(--tw-text-primary)",
                                    }}
                                >
                                    {getCategoryName(cat)}
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}
        >
            <pre
                className="tw-elevated-surface h-full w-full overflow-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap select-text"
                style={{ color : "var(--tw-text-primary)" }}
            >
                {contentText}
            </pre>
        </TwModalPage>
    );
}
