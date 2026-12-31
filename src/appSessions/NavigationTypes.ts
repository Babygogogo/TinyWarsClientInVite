import type {
    AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_MapFilter,
    HalfwayReplayWar_Model_HrwWar,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwWar,
    ReplayWar_Model_RwWar,
    SinglePlayerWars_War,
} from "../internal.ts";

export type LobbyMenuId = "Mcr" | "Ccr" | "Mfr" | "Mmr" | "Mrr" | "Atr" | "Spm" | "Ww";
export type RoomRouteType = "Mcr" | "Ccr" | "Mfr" | "Mmr" | "Mrr" | "Atr";
export type JoinableRoomRouteType = "Mcr" | "Ccr" | "Mfr";
export type CreateMapListMode = "Mcr" | "Ccr" | "Scr" | "Srr";
export type CreateSettingsMode = "Mcr" | "Ccr" | "Mfr" | "Scr" | "Srr";
export type WatchWarTabId = "Ongoing" | "MakeRequest" | "HandleRequest" | "DeleteWatcher";

export interface CreateMapListOpenDraft {
    readonly mapFilter            : AuxiliaryTypes_MapFilter.MapFilter | null;
    readonly mapSorter            : AuxiliaryTypes_AuxiliaryTypes.MapSorter | null;
    readonly usePreviousFilter    : boolean;
    readonly usePreviousPageIndex : boolean;
}

export type BackSource = "escape" | "browserPopState" | "apkBack" | "ui";

export type BackResult =
    | "consumed"
    | "blocked"
    | "yieldToLegacy"
    | "yieldToWar"
    | "rootWarning"
    | "exitAllowed"
    | "noop";

export type LegacyModalBackResult = "consumed" | "blocked" | "none";

export type MainRoute =
    | { readonly type : "Boot" }
    | { readonly type : "Login" }
    | { readonly type : "Lobby" }
    | { readonly type : "LobbyMenu";               readonly menu : LobbyMenuId }
    | { readonly type : "MultiPlayerWar";          readonly warId? : number | null }
    | { readonly type : "SinglePlayerWar";         readonly slotIndex? : number | null }
    | { readonly type : "ReplayWar";               readonly replayId : number }
    | { readonly type : "HalfwayReplayWar";        readonly warId? : number | null }
    | { readonly type : "MapEditorWar";            readonly slotIndex : number; readonly isReview : boolean }
    | { readonly type : "MpwMyWarList" }
    | { readonly type : "MpwJoinRoomList";         readonly preferredRoomType : JoinableRoomRouteType; readonly draftId? : string | null }
    | { readonly type : "MpwMyRoomList" }
    | { readonly type : "RoomInfo";                readonly roomType : RoomRouteType; readonly roomId : number }
    | { readonly type : "CreateMapList";           readonly mode : CreateMapListMode; readonly draftId? : string | null }
    | { readonly type : "CreateSettings";          readonly mode : CreateSettingsMode; readonly draftId : string }
    | { readonly type : "PreviewMapList";          readonly mode : "Mrr" | "Mmr"; readonly hasFog : boolean }
    | { readonly type : "PreviewMapList";          readonly mode : "Atr"; readonly tourneyId : number }
    | { readonly type : "WatchWar";                readonly tab : WatchWarTabId; readonly draftId? : string | null }
    | { readonly type : "RwReplayList";            readonly draftId? : string | null }
    | { readonly type : "SpmWarList" }
    | { readonly type : "CampaignCreateCampaigns" }
    | { readonly type : "CampaignCreateMaps";      readonly campaignId : number }
    | { readonly type : "RlwCampaignList" }
    | { readonly type : "RlwCamp" };

export type OverlayScope = "route" | "global";

export type OverlaySource = "react" | "override";

export type OverlayCloseReason =
    | "close"
    | "escape"
    | "back"
    | "routeChanged"
    | "loginReset"
    | "replaced"
    | "reset";

export interface OverlayEntry {
    readonly overlayId            : string;
    readonly panelId              : string;
    readonly source               : OverlaySource;
    readonly blocking             : boolean;
    readonly dismissibleByEscape  : boolean;
    readonly scope                : OverlayScope;
    readonly preserveOnLoginReset : boolean;
    readonly layer                : number;
    readonly draftId              : string | null;
    readonly orderSeq             : number;
    readonly revision             : number;
}

export interface PushOverlayInput {
    readonly overlayId?            : string;
    readonly panelId               : string;
    readonly source?               : OverlaySource;
    readonly blocking?             : boolean;
    readonly dismissibleByEscape?  : boolean;
    readonly scope?                : OverlayScope;
    readonly preserveOnLoginReset? : boolean;
    readonly layer?                : number;
    readonly draftId?              : string | null;
    readonly orderSeq?             : number;
    readonly onDismiss?            : (reason: OverlayCloseReason) => void;
}

export interface RouteTransitionOptions {
    readonly isLoginReset? : boolean;
    readonly force?        : boolean;
}

export type NavigationSnapshot = Readonly<{
    mainStack    : readonly MainRoute[];
    currentRoute : MainRoute;
    overlayStack : readonly OverlayEntry[];
    revision     : number;
}>;

export type ActiveWarKind =
    | "MultiPlayerWar"
    | "SinglePlayerWar"
    | "ReplayWar"
    | "HalfwayReplayWar"
    | "MapEditorWar";

export type ActiveWarEntry =
    | { readonly kind : "MultiPlayerWar";   readonly war : MultiPlayerWar_Model_MpwWar.MpwWar }
    | { readonly kind : "SinglePlayerWar";  readonly war : SinglePlayerWars_War.War }
    | { readonly kind : "ReplayWar";        readonly war : ReplayWar_Model_RwWar.RwWar }
    | { readonly kind : "HalfwayReplayWar"; readonly war : HalfwayReplayWar_Model_HrwWar.HrwWar }
    | { readonly kind : "MapEditorWar";     readonly war : MapEditor_Models_MeWar.MeWar };

export type ActiveWarSnapshot = Readonly<{
    activeWar : ActiveWarEntry | null;
    revision  : number;
}>;
