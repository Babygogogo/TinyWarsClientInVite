import type {
    HalfwayReplayWar_Model_HrwWar,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwWar,
    ReplayWar_Model_RwWar,
    SinglePlayerWars_War,
} from "../internal.ts";

export type MainRoute =
    | { readonly type : "Boot" }
    | { readonly type : "Login" }
    | { readonly type : "Lobby" }
    | { readonly type : "LobbyShell" }
    | { readonly type : "MultiPlayerWar";     readonly warId? : number | null }
    | { readonly type : "SinglePlayerWar";    readonly slotIndex? : number | null }
    | { readonly type : "ReplayWar";          readonly replayId : number }
    | { readonly type : "HalfwayReplayWar";   readonly warId? : number | null }
    | { readonly type : "MapEditorWar";       readonly slotIndex : number; readonly isReview : boolean }
    | { readonly type : "MpwMyWarList" }
    | { readonly type : "SpmWarList" }
    | { readonly type : "RwReplayList";       readonly draftId? : string | null }
    | { readonly type : "WatchWarList" }
    | { readonly type : "McrRoomInfo";        readonly roomId : number }
    | { readonly type : "CcrRoomInfo";        readonly roomId : number }
    | { readonly type : "MfrRoomInfo";        readonly roomId : number }
    | { readonly type : "MfrCreateSettings";  readonly draftId : string }
    | { readonly type : "SrrCreateMapList" }
    | { readonly type : "CampaignCreateMaps"; readonly campaignId : number }
    | { readonly type : "RlwCampaignList" }
    | { readonly type : "RlwCamp" };

export type OverlayScope = "route" | "global";

export type OverlaySource = "react" | "override";

export type OverlayCloseReason =
    | "close"
    | "escape"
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
