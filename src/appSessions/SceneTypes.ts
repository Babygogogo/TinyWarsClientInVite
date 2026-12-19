import type {
    HalfwayReplayWar_Model_HrwWar,
    MapEditor_Models_MeWar,
    MultiFreeRoom_Model_MfrRoomCreator,
    MultiPlayerWar_Model_MpwWar,
    ReplayWar_Model_RwWar,
    ReplayWar_Types,
    SinglePlayerWars_War,
} from "../internal.ts";

export type AppScene =
    | { readonly type : "Boot" }
    | { readonly type : "Login" }
    | { readonly type : "Lobby" }
    | { readonly type : "LobbyShell" }
    | { readonly type : "MultiPlayerWar";   readonly war : MultiPlayerWar_Model_MpwWar.MpwWar }
    | { readonly type : "SinglePlayerWar";  readonly war : SinglePlayerWars_War.War }
    | { readonly type : "ReplayWar";        readonly war : ReplayWar_Model_RwWar.RwWar }
    | { readonly type : "HalfwayReplayWar"; readonly war : HalfwayReplayWar_Model_HrwWar.HrwWar }
    | { readonly type : "MapEditorWar";     readonly war : MapEditor_Models_MeWar.MeWar }
    | { readonly type : "MpwMyWarList" }
    | { readonly type : "SpmWarList" }
    | { readonly type : "RwReplayList";       readonly openData : ReplayWar_Types.ReplayListOpenData }
    | { readonly type : "WatchWarList" }
    | { readonly type : "McrRoomInfo";        readonly roomId : number }
    | { readonly type : "CcrRoomInfo";        readonly roomId : number }
    | { readonly type : "MfrRoomInfo";        readonly roomId : number }
    | { readonly type : "MfrCreateSettings";  readonly roomCreator : MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator }
    | { readonly type : "SrrCreateMapList" }
    | { readonly type : "CampaignCreateMaps"; readonly campaignId : number }
    | { readonly type : "RlwCampaignList" }
    | { readonly type : "RlwCamp" };

export type AppSceneSnapshot = Readonly<{
    scene    : AppScene;
    revision : number;
}>;
