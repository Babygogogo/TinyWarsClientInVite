import type { ReactNode } from "react";
import type { Common_View_CommonChooseTileTypePanel, GamePanels_Types } from "../../../../internal.ts";
import { SharedMultiTileTypePicker } from "./ReactCommonChooseMultiTileTypePanel.tsx";

export function ReactCommonChooseTileTypePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseTileTypePanel.OpenData>;
    openData : Common_View_CommonChooseTileTypePanel.OpenData | undefined;
}): ReactNode {
    return <SharedMultiTileTypePicker config={config} openData={openData} />;
}
