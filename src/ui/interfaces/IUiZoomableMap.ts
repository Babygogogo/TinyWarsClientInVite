import {
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
    type Geometries_Constants,
    type Helpers_PointerInput,
    type Ui_Interfaces_IUiContainerBase,
} from "../../internalBoard.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { SerialPlayer } from "../../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export interface IUiZoomableMap extends Ui_Interfaces_IUiContainerBase.IUiContainerBase {
    showMapByMapData({ mapRawData, gameConfig, overridingPlayers }: {
        mapRawData          : MapRawData;
        gameConfig          : GameConfigs_GameConfig.GameConfig;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    }): void;
    showMapByWarData({ warData, overridingPlayers, showInitialWarData }: {
        warData             : SerialWar;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
        showInitialWarData  : boolean;
    }): Promise<void>;

    clearMap(): void;

    getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId;
    setBoardViewTransformId(transformId: Geometries_Constants.BoardViewTransformId): boolean;
    rotateBoardClockwise90(): boolean;
    rotateBoardCounterClockwise90(): boolean;
    flipBoardHorizontal(): boolean;
    flipBoardVertical(): boolean;
    resetBoardViewTransform(): boolean;

    setContentCursor(style: Helpers_PointerInput.MouseStyleType): void;
    setMouseWheelListenerEnabled(enabled: boolean): void;
    setTouchListenerEnabled(enabled: boolean): void;
    setBoundarySpacings(left?: number, right?: number, top?: number, bottom?: number): void;
}
