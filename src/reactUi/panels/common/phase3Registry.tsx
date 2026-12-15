import type { ReactNode } from "react";
import {
    GamePanels_Dict,
    GamePanels_ReactBridge,
    type Common_View_CommonApiPanel,
    type Common_View_CommonChooseCoAndColorPanel,
    type Common_View_CommonChooseGridIndexPanel,
    type Common_View_CommonChooseMapSorterPanel,
    type Common_View_CommonChooseMultiCoCategoryIdPanel,
    type Common_View_CommonChooseMultiCoIdPanel,
    type Common_View_CommonChooseMultiIntegerPanel,
    type Common_View_CommonChooseMultiNumberPanel,
    type Common_View_CommonChooseMultiTileTypePanel,
    type Common_View_CommonChooseMultiUnitTypePanel,
    type Common_View_CommonChooseOverridingSkinIdPanel,
    type Common_View_CommonChooseSfxPanel,
    type Common_View_CommonChooseSingleCoCategoryIdPanel,
    type Common_View_CommonChooseSingleCoIdPanel,
    type Common_View_CommonChooseSingleGridMarkPanel,
    type Common_View_CommonChooseSingleMapEditorSlotPanel,
    type Common_View_CommonChooseSingleNormalMapIdPanel,
    type Common_View_CommonChooseSingleNumberPanel,
    type Common_View_CommonChooseSingleSkinIdPanel,
    type Common_View_CommonChooseSingleSpmSaveSlotPanel,
    type Common_View_CommonChooseSingleTileTypePanel,
    type Common_View_CommonChooseSingleUnitTypePanel,
    type Common_View_CommonChooseTileBasePanel,
    type Common_View_CommonChooseTileDecorationPanel,
    type Common_View_CommonChooseTileInfoPanel,
    type Common_View_CommonChooseTileObjectPanel,
    type Common_View_CommonChooseTileTypePanel,
    type Common_View_CommonChooseUnitAndPlayerIndexPanel,
    type Common_View_CommonChooseUnitAttrPanel,
    type Common_View_CommonChooseUnitTagPanel,
    type Common_View_CommonCoInfoPanel,
    type Common_View_CommonCoListPanel,
    type Common_View_CommonCoStatisticsFilterPanel,
    type Common_View_CommonCoStatisticsPanel,
    type Common_View_CommonDamageCalculatorPanel,
    type Common_View_CommonDamageChartPanel,
    type Common_View_CommonDoubleSliderPanel,
    type Common_View_CommonExpressionTypeIdPanel,
    type Common_View_CommonGameChartPanel,
    type Common_View_CommonInputDurationPanel,
    type Common_View_CommonInputExpressionPanel,
    type Common_View_CommonInputIntegerPanel,
    type Common_View_CommonInputLanguageTextPanel,
    type Common_View_CommonInputNullableIntegerPanel,
    type Common_View_CommonInputPanel,
    type Common_View_CommonInputShortLangTextPanel,
    type Common_View_CommonMapFilterPanel,
    type Common_View_CommonMapWarStatisticsPanel,
    type Common_View_CommonRoomFilterPanel,
    type Common_View_CommonSearchMultiUserPanel,
    type Common_View_CommonSearchSingleUserPanel,
    type Common_View_CommonShowCoCategoryIdPanel,
    type Common_View_CommonShowCoIdPanel,
    type Common_View_CommonShowGameModePanel,
    type Common_View_CommonShowLangTextPanel,
    type Common_View_CommonShowMapPanel,
    type Common_View_CommonShowMapTagIdPanel,
    type Common_View_CommonShowPlayerListPanel,
    type Common_View_CommonShowSelectedCoCategoryIdPanel,
    type Common_View_CommonShowUnitTypePanel,
    type Common_View_CommonTileChartPanel,
    type Common_View_CommonWarEventListPanel,
    type GamePanels_Types,
} from "../../../internal.ts";

// Group 1 — Generic Inputs (8)
import { ReactCommonDoubleSliderPanel } from "./inputs/ReactCommonDoubleSliderPanel.tsx";
import { ReactCommonInputDurationPanel } from "./inputs/ReactCommonInputDurationPanel.tsx";
import { ReactCommonInputExpressionPanel } from "./inputs/ReactCommonInputExpressionPanel.tsx";
import { ReactCommonInputIntegerPanel } from "./inputs/ReactCommonInputIntegerPanel.tsx";
import { ReactCommonInputLanguageTextPanel } from "./inputs/ReactCommonInputLanguageTextPanel.tsx";
import { ReactCommonInputNullableIntegerPanel } from "./inputs/ReactCommonInputNullableIntegerPanel.tsx";
import { ReactCommonInputPanel } from "./inputs/ReactCommonInputPanel.tsx";
import { ReactCommonInputShortLangTextPanel } from "./inputs/ReactCommonInputShortLangTextPanel.tsx";

// Group 2 — Number, Enum & Slot Selectors (10)
import { ReactCommonChooseGridIndexPanel } from "./selectors/ReactCommonChooseGridIndexPanel.tsx";
import { ReactCommonChooseMapSorterPanel } from "./selectors/ReactCommonChooseMapSorterPanel.tsx";
import { ReactCommonChooseMultiIntegerPanel } from "./selectors/ReactCommonChooseMultiIntegerPanel.tsx";
import { ReactCommonChooseMultiNumberPanel } from "./selectors/ReactCommonChooseMultiNumberPanel.tsx";
import { ReactCommonChooseSfxPanel } from "./selectors/ReactCommonChooseSfxPanel.tsx";
import { ReactCommonChooseSingleGridMarkPanel } from "./selectors/ReactCommonChooseSingleGridMarkPanel.tsx";
import { ReactCommonChooseSingleMapEditorSlotPanel } from "./selectors/ReactCommonChooseSingleMapEditorSlotPanel.tsx";
import { ReactCommonChooseSingleNumberPanel } from "./selectors/ReactCommonChooseSingleNumberPanel.tsx";
import { ReactCommonChooseSingleSpmSaveSlotPanel } from "./selectors/ReactCommonChooseSingleSpmSaveSlotPanel.tsx";
import { ReactCommonExpressionTypeIdPanel } from "./selectors/ReactCommonExpressionTypeIdPanel.tsx";

// Group 3 — CO, Skin, Unit, Tile & Filter Selectors (26)
import { ReactCommonChooseCoAndColorPanel } from "./entities/ReactCommonChooseCoAndColorPanel.tsx";
import { ReactCommonChooseMultiCoCategoryIdPanel } from "./entities/ReactCommonChooseMultiCoCategoryIdPanel.tsx";
import { ReactCommonChooseMultiCoIdPanel } from "./entities/ReactCommonChooseMultiCoIdPanel.tsx";
import { ReactCommonChooseMultiTileTypePanel } from "./entities/ReactCommonChooseMultiTileTypePanel.tsx";
import { ReactCommonChooseMultiUnitTypePanel } from "./entities/ReactCommonChooseMultiUnitTypePanel.tsx";
import { ReactCommonChooseOverridingSkinIdPanel } from "./entities/ReactCommonChooseOverridingSkinIdPanel.tsx";
import { ReactCommonChooseSingleCoCategoryIdPanel } from "./entities/ReactCommonChooseSingleCoCategoryIdPanel.tsx";
import { ReactCommonChooseSingleCoIdPanel } from "./entities/ReactCommonChooseSingleCoIdPanel.tsx";
import { ReactCommonChooseSingleNormalMapIdPanel } from "./entities/ReactCommonChooseSingleNormalMapIdPanel.tsx";
import { ReactCommonChooseSingleSkinIdPanel } from "./entities/ReactCommonChooseSingleSkinIdPanel.tsx";
import { ReactCommonChooseSingleTileTypePanel } from "./entities/ReactCommonChooseSingleTileTypePanel.tsx";
import { ReactCommonChooseSingleUnitTypePanel } from "./entities/ReactCommonChooseSingleUnitTypePanel.tsx";
import { ReactCommonChooseTileBasePanel } from "./entities/ReactCommonChooseTileBasePanel.tsx";
import { ReactCommonChooseTileDecorationPanel } from "./entities/ReactCommonChooseTileDecorationPanel.tsx";
import { ReactCommonChooseTileInfoPanel } from "./entities/ReactCommonChooseTileInfoPanel.tsx";
import { ReactCommonChooseTileObjectPanel } from "./entities/ReactCommonChooseTileObjectPanel.tsx";
import { ReactCommonChooseTileTypePanel } from "./entities/ReactCommonChooseTileTypePanel.tsx";
import { ReactCommonChooseUnitAndPlayerIndexPanel } from "./entities/ReactCommonChooseUnitAndPlayerIndexPanel.tsx";
import { ReactCommonChooseUnitAttrPanel } from "./entities/ReactCommonChooseUnitAttrPanel.tsx";
import { ReactCommonChooseUnitTagPanel } from "./entities/ReactCommonChooseUnitTagPanel.tsx";
import { ReactCommonCoInfoPanel } from "./entities/ReactCommonCoInfoPanel.tsx";
import { ReactCommonCoListPanel } from "./entities/ReactCommonCoListPanel.tsx";
import { ReactCommonCoStatisticsFilterPanel } from "./entities/ReactCommonCoStatisticsFilterPanel.tsx";
import { ReactCommonCoStatisticsPanel } from "./entities/ReactCommonCoStatisticsPanel.tsx";
import { ReactCommonMapFilterPanel } from "./entities/ReactCommonMapFilterPanel.tsx";
import { ReactCommonRoomFilterPanel } from "./entities/ReactCommonRoomFilterPanel.tsx";

// Group 4 — Display, Charts & Utilities (18)
import { ReactCommonApiPanel } from "./display/ReactCommonApiPanel.tsx";
import { ReactCommonDamageCalculatorPanel } from "./display/ReactCommonDamageCalculatorPanel.tsx";
import { ReactCommonDamageChartPanel } from "./display/ReactCommonDamageChartPanel.tsx";
import { ReactCommonGameChartPanel } from "./display/ReactCommonGameChartPanel.tsx";
import { ReactCommonMapWarStatisticsPanel } from "./display/ReactCommonMapWarStatisticsPanel.tsx";
import { ReactCommonSearchMultiUserPanel } from "./display/ReactCommonSearchMultiUserPanel.tsx";
import { ReactCommonSearchSingleUserPanel } from "./display/ReactCommonSearchSingleUserPanel.tsx";
import { ReactCommonShowCoCategoryIdPanel } from "./display/ReactCommonShowCoCategoryIdPanel.tsx";
import { ReactCommonShowCoIdPanel } from "./display/ReactCommonShowCoIdPanel.tsx";
import { ReactCommonShowGameModePanel } from "./display/ReactCommonShowGameModePanel.tsx";
import { ReactCommonShowLangTextPanel } from "./display/ReactCommonShowLangTextPanel.tsx";
import { ReactCommonShowMapPanel } from "./display/ReactCommonShowMapPanel.tsx";
import { ReactCommonShowMapTagIdPanel } from "./display/ReactCommonShowMapTagIdPanel.tsx";
import { ReactCommonShowPlayerListPanel } from "./display/ReactCommonShowPlayerListPanel.tsx";
import { ReactCommonShowSelectedCoCategoryIdPanel } from "./display/ReactCommonShowSelectedCoCategoryIdPanel.tsx";
import { ReactCommonShowUnitTypePanel } from "./display/ReactCommonShowUnitTypePanel.tsx";
import { ReactCommonTileChartPanel } from "./display/ReactCommonTileChartPanel.tsx";
import { ReactCommonWarEventListPanel } from "./display/ReactCommonWarEventListPanel.tsx";

export function registerPhase3Panels(): void {
    const dict = GamePanels_Dict.getDict();

    // Group 1 — Generic Inputs (8)
    GamePanels_ReactBridge.registerPanel(dict.CommonInputPanel, "CommonInputPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonInputIntegerPanel, "CommonInputIntegerPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonInputNullableIntegerPanel, "CommonInputNullableIntegerPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonInputDurationPanel, "CommonInputDurationPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonInputLanguageTextPanel, "CommonInputLanguageTextPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonInputShortLangTextPanel, "CommonInputShortLangTextPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonInputExpressionPanel, "CommonInputExpressionPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonDoubleSliderPanel, "CommonDoubleSliderPanel");

    // Group 2 — Number, Enum & Slot Selectors (10)
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleNumberPanel, "CommonChooseSingleNumberPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseMultiIntegerPanel, "CommonChooseMultiIntegerPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseMultiNumberPanel, "CommonChooseMultiNumberPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseGridIndexPanel, "CommonChooseGridIndexPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleGridMarkPanel, "CommonChooseSingleGridMarkPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSfxPanel, "CommonChooseSfxPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonExpressionTypeIdPanel, "CommonExpressionTypeIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseMapSorterPanel, "CommonChooseMapSorterPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleMapEditorSlotPanel, "CommonChooseSingleMapEditorSlotPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleSpmSaveSlotPanel, "CommonChooseSingleSpmSaveSlotPanel");

    // Group 3 — CO, Skin, Unit, Tile & Filter Selectors (26)
    GamePanels_ReactBridge.registerPanel(dict.CommonCoListPanel, "CommonCoListPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonCoInfoPanel, "CommonCoInfoPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonCoStatisticsPanel, "CommonCoStatisticsPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonCoStatisticsFilterPanel, "CommonCoStatisticsFilterPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleCoIdPanel, "CommonChooseSingleCoIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseMultiCoIdPanel, "CommonChooseMultiCoIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleCoCategoryIdPanel, "CommonChooseSingleCoCategoryIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseMultiCoCategoryIdPanel, "CommonChooseMultiCoCategoryIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseCoAndColorPanel, "CommonChooseCoAndColorPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleSkinIdPanel, "CommonChooseSingleSkinIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseOverridingSkinIdPanel, "CommonChooseOverridingSkinIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleUnitTypePanel, "CommonChooseSingleUnitTypePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseMultiUnitTypePanel, "CommonChooseMultiUnitTypePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseUnitAndPlayerIndexPanel, "CommonChooseUnitAndPlayerIndexPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseUnitAttrPanel, "CommonChooseUnitAttrPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseUnitTagPanel, "CommonChooseUnitTagPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleTileTypePanel, "CommonChooseSingleTileTypePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseMultiTileTypePanel, "CommonChooseMultiTileTypePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseTileTypePanel, "CommonChooseTileTypePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseTileBasePanel, "CommonChooseTileBasePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseTileDecorationPanel, "CommonChooseTileDecorationPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseTileObjectPanel, "CommonChooseTileObjectPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseTileInfoPanel, "CommonChooseTileInfoPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonChooseSingleNormalMapIdPanel, "CommonChooseSingleNormalMapIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonMapFilterPanel, "CommonMapFilterPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonRoomFilterPanel, "CommonRoomFilterPanel");

    // Group 4 — Display, Charts & Utilities (18)
    GamePanels_ReactBridge.registerPanel(dict.CommonShowMapPanel, "CommonShowMapPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowMapTagIdPanel, "CommonShowMapTagIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowCoIdPanel, "CommonShowCoIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowCoCategoryIdPanel, "CommonShowCoCategoryIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowSelectedCoCategoryIdPanel, "CommonShowSelectedCoCategoryIdPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowGameModePanel, "CommonShowGameModePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowLangTextPanel, "CommonShowLangTextPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowPlayerListPanel, "CommonShowPlayerListPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonShowUnitTypePanel, "CommonShowUnitTypePanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonApiPanel, "CommonApiPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonGameChartPanel, "CommonGameChartPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonDamageChartPanel, "CommonDamageChartPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonTileChartPanel, "CommonTileChartPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonDamageCalculatorPanel, "CommonDamageCalculatorPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonMapWarStatisticsPanel, "CommonMapWarStatisticsPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonSearchSingleUserPanel, "CommonSearchSingleUserPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonSearchMultiUserPanel, "CommonSearchMultiUserPanel");
    GamePanels_ReactBridge.registerPanel(dict.CommonWarEventListPanel, "CommonWarEventListPanel");
}

function asConfig<T>(config: GamePanels_Types.PanelConfig<unknown>): GamePanels_Types.PanelConfig<T> {
    return config as GamePanels_Types.PanelConfig<T>;
}

function asOpenData<T>(openData: unknown): T | undefined {
    return openData as T | undefined;
}

export function renderPhase3Panel(entry: GamePanels_ReactBridge.ReactPanelEntry<unknown>): ReactNode {
    const key = entry.config.skinName;

    switch (entry.componentKey) {
        // Group 1 — Generic Inputs (8)
        case "CommonInputPanel":
            return (
                <ReactCommonInputPanel
                    key={key}
                    config={asConfig<Common_View_CommonInputPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonInputPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonInputIntegerPanel":
            return (
                <ReactCommonInputIntegerPanel
                    key={key}
                    config={asConfig<Common_View_CommonInputIntegerPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonInputIntegerPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonInputNullableIntegerPanel":
            return (
                <ReactCommonInputNullableIntegerPanel
                    key={key}
                    config={asConfig<Common_View_CommonInputNullableIntegerPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonInputNullableIntegerPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonInputDurationPanel":
            return (
                <ReactCommonInputDurationPanel
                    key={key}
                    config={asConfig<Common_View_CommonInputDurationPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonInputDurationPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonInputLanguageTextPanel":
            return (
                <ReactCommonInputLanguageTextPanel
                    key={key}
                    config={asConfig<Common_View_CommonInputLanguageTextPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonInputLanguageTextPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonInputShortLangTextPanel":
            return (
                <ReactCommonInputShortLangTextPanel
                    key={key}
                    config={asConfig<Common_View_CommonInputShortLangTextPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonInputShortLangTextPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonInputExpressionPanel":
            return (
                <ReactCommonInputExpressionPanel
                    key={key}
                    config={asConfig<Common_View_CommonInputExpressionPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonInputExpressionPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonDoubleSliderPanel":
            return (
                <ReactCommonDoubleSliderPanel
                    key={key}
                    config={asConfig<Common_View_CommonDoubleSliderPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonDoubleSliderPanel.OpenData>(entry.openData)}
                />
            );

        // Group 2 — Number, Enum & Slot Selectors (10)
        case "CommonChooseSingleNumberPanel":
            return (
                <ReactCommonChooseSingleNumberPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleNumberPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleNumberPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseMultiIntegerPanel":
            return (
                <ReactCommonChooseMultiIntegerPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseMultiIntegerPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseMultiIntegerPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseMultiNumberPanel":
            return (
                <ReactCommonChooseMultiNumberPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseMultiNumberPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseMultiNumberPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseGridIndexPanel":
            return (
                <ReactCommonChooseGridIndexPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseGridIndexPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseGridIndexPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleGridMarkPanel":
            return (
                <ReactCommonChooseSingleGridMarkPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleGridMarkPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleGridMarkPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSfxPanel":
            return (
                <ReactCommonChooseSfxPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSfxPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSfxPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonExpressionTypeIdPanel":
            return (
                <ReactCommonExpressionTypeIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonExpressionTypeIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonExpressionTypeIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseMapSorterPanel":
            return (
                <ReactCommonChooseMapSorterPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseMapSorterPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseMapSorterPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleMapEditorSlotPanel":
            return (
                <ReactCommonChooseSingleMapEditorSlotPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleMapEditorSlotPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleMapEditorSlotPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleSpmSaveSlotPanel":
            return (
                <ReactCommonChooseSingleSpmSaveSlotPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleSpmSaveSlotPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleSpmSaveSlotPanel.OpenData>(entry.openData)}
                />
            );

        // Group 3 — CO, Skin, Unit, Tile & Filter Selectors (26)
        case "CommonCoListPanel":
            return (
                <ReactCommonCoListPanel
                    key={key}
                    config={asConfig<Common_View_CommonCoListPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonCoListPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonCoInfoPanel":
            return (
                <ReactCommonCoInfoPanel
                    key={key}
                    config={asConfig<Common_View_CommonCoInfoPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonCoInfoPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonCoStatisticsPanel":
            return (
                <ReactCommonCoStatisticsPanel
                    key={key}
                    config={asConfig<Common_View_CommonCoStatisticsPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonCoStatisticsPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonCoStatisticsFilterPanel":
            return (
                <ReactCommonCoStatisticsFilterPanel
                    key={key}
                    config={asConfig<Common_View_CommonCoStatisticsFilterPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonCoStatisticsFilterPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleCoIdPanel":
            return (
                <ReactCommonChooseSingleCoIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleCoIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleCoIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseMultiCoIdPanel":
            return (
                <ReactCommonChooseMultiCoIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseMultiCoIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseMultiCoIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleCoCategoryIdPanel":
            return (
                <ReactCommonChooseSingleCoCategoryIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleCoCategoryIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleCoCategoryIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseMultiCoCategoryIdPanel":
            return (
                <ReactCommonChooseMultiCoCategoryIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseMultiCoCategoryIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseMultiCoCategoryIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseCoAndColorPanel":
            return (
                <ReactCommonChooseCoAndColorPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseCoAndColorPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseCoAndColorPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleSkinIdPanel":
            return (
                <ReactCommonChooseSingleSkinIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleSkinIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleSkinIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseOverridingSkinIdPanel":
            return (
                <ReactCommonChooseOverridingSkinIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseOverridingSkinIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseOverridingSkinIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleUnitTypePanel":
            return (
                <ReactCommonChooseSingleUnitTypePanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleUnitTypePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleUnitTypePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseMultiUnitTypePanel":
            return (
                <ReactCommonChooseMultiUnitTypePanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseMultiUnitTypePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseMultiUnitTypePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseUnitAndPlayerIndexPanel":
            return (
                <ReactCommonChooseUnitAndPlayerIndexPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseUnitAndPlayerIndexPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseUnitAndPlayerIndexPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseUnitAttrPanel":
            return (
                <ReactCommonChooseUnitAttrPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseUnitAttrPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseUnitAttrPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseUnitTagPanel":
            return (
                <ReactCommonChooseUnitTagPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseUnitTagPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseUnitTagPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleTileTypePanel":
            return (
                <ReactCommonChooseSingleTileTypePanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleTileTypePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleTileTypePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseMultiTileTypePanel":
            return (
                <ReactCommonChooseMultiTileTypePanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseMultiTileTypePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseMultiTileTypePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseTileTypePanel":
            return (
                <ReactCommonChooseTileTypePanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseTileTypePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseTileTypePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseTileBasePanel":
            return (
                <ReactCommonChooseTileBasePanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseTileBasePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseTileBasePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseTileDecorationPanel":
            return (
                <ReactCommonChooseTileDecorationPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseTileDecorationPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseTileDecorationPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseTileObjectPanel":
            return (
                <ReactCommonChooseTileObjectPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseTileObjectPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseTileObjectPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseTileInfoPanel":
            return (
                <ReactCommonChooseTileInfoPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseTileInfoPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseTileInfoPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonChooseSingleNormalMapIdPanel":
            return (
                <ReactCommonChooseSingleNormalMapIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonChooseSingleNormalMapIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonChooseSingleNormalMapIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonMapFilterPanel":
            return (
                <ReactCommonMapFilterPanel
                    key={key}
                    config={asConfig<Common_View_CommonMapFilterPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonMapFilterPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonRoomFilterPanel":
            return (
                <ReactCommonRoomFilterPanel
                    key={key}
                    config={asConfig<Common_View_CommonRoomFilterPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonRoomFilterPanel.OpenData>(entry.openData)}
                />
            );

        // Group 4 — Display, Charts & Utilities (18)
        case "CommonShowMapPanel":
            return (
                <ReactCommonShowMapPanel
                    key={key}
                    config={asConfig<Common_View_CommonShowMapPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowMapPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowMapTagIdPanel":
            return (
                <ReactCommonShowMapTagIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonShowMapTagIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowMapTagIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowCoIdPanel":
            return (
                <ReactCommonShowCoIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonShowCoIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowCoIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowCoCategoryIdPanel":
            return (
                <ReactCommonShowCoCategoryIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonShowCoCategoryIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowCoCategoryIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowSelectedCoCategoryIdPanel":
            return (
                <ReactCommonShowSelectedCoCategoryIdPanel
                    key={key}
                    config={asConfig<Common_View_CommonShowSelectedCoCategoryIdPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowSelectedCoCategoryIdPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowGameModePanel":
            return (
                <ReactCommonShowGameModePanel
                    key={key}
                    config={asConfig<Common_View_CommonShowGameModePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowGameModePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowLangTextPanel":
            return (
                <ReactCommonShowLangTextPanel
                    key={key}
                    config={asConfig<Common_View_CommonShowLangTextPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowLangTextPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowPlayerListPanel":
            return (
                <ReactCommonShowPlayerListPanel
                    key={key}
                    config={asConfig<Common_View_CommonShowPlayerListPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowPlayerListPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonShowUnitTypePanel":
            return (
                <ReactCommonShowUnitTypePanel
                    key={key}
                    config={asConfig<Common_View_CommonShowUnitTypePanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonShowUnitTypePanel.OpenData>(entry.openData)}
                />
            );
        case "CommonApiPanel":
            return (
                <ReactCommonApiPanel
                    key={key}
                    config={asConfig<Common_View_CommonApiPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonApiPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonGameChartPanel":
            return (
                <ReactCommonGameChartPanel
                    key={key}
                    config={asConfig<Common_View_CommonGameChartPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonGameChartPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonDamageChartPanel":
            return (
                <ReactCommonDamageChartPanel
                    key={key}
                    config={asConfig<Common_View_CommonDamageChartPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonDamageChartPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonTileChartPanel":
            return (
                <ReactCommonTileChartPanel
                    key={key}
                    config={asConfig<Common_View_CommonTileChartPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonTileChartPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonDamageCalculatorPanel":
            return (
                <ReactCommonDamageCalculatorPanel
                    key={key}
                    config={asConfig<Common_View_CommonDamageCalculatorPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonDamageCalculatorPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonMapWarStatisticsPanel":
            return (
                <ReactCommonMapWarStatisticsPanel
                    key={key}
                    config={asConfig<Common_View_CommonMapWarStatisticsPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonMapWarStatisticsPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonSearchSingleUserPanel":
            return (
                <ReactCommonSearchSingleUserPanel
                    key={key}
                    config={asConfig<Common_View_CommonSearchSingleUserPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonSearchSingleUserPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonSearchMultiUserPanel":
            return (
                <ReactCommonSearchMultiUserPanel
                    key={key}
                    config={asConfig<Common_View_CommonSearchMultiUserPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonSearchMultiUserPanel.OpenData>(entry.openData)}
                />
            );
        case "CommonWarEventListPanel":
            return (
                <ReactCommonWarEventListPanel
                    key={key}
                    config={asConfig<Common_View_CommonWarEventListPanel.OpenData>(entry.config)}
                    openData={asOpenData<Common_View_CommonWarEventListPanel.OpenData>(entry.openData)}
                />
            );

        default:
            return null;
    }
}
