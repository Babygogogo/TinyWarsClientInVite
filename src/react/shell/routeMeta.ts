import {
    type AppSessions_NavigationTypes,
    Lang_TextType,
} from "../../internal.ts";

export type MainRouteLayoutWidth = "full" | "wide" | "narrow";

export interface MainRouteMeta {
    readonly titleTextType: Lang_TextType.TextType | null;
    readonly showAppHeader: boolean;
    readonly isWarRoute: boolean;
    readonly layoutWidth: MainRouteLayoutWidth;
}

function _getLobbyMenuTitle(menu: AppSessions_NavigationTypes.LobbyMenuId): Lang_TextType.TextType {
    switch (menu) {
        case "Mcr":
            return Lang_TextType.TextType.B1011;
        case "Ccr":
            return Lang_TextType.TextType.B0646;
        case "Mfr":
            return Lang_TextType.TextType.B0557;
        case "Mmr":
            return Lang_TextType.TextType.B1012;
        case "Mrr":
            return Lang_TextType.TextType.B0404;
        case "Atr":
            return Lang_TextType.TextType.B1022;
        case "Spm":
            return Lang_TextType.TextType.B0138;
        case "Ww":
            return Lang_TextType.TextType.B0206;
        default: {
            const _exhaustive: never = menu;
            void _exhaustive;
            return Lang_TextType.TextType.B1288;
        }
    }
}

export function getMainRouteMeta(route: AppSessions_NavigationTypes.MainRoute): MainRouteMeta {
    switch (route.type) {
        case "Boot":
            return {
                titleTextType: null,
                showAppHeader: false,
                isWarRoute: false,
                layoutWidth: "full",
            };
        case "Login":
            return {
                titleTextType: Lang_TextType.TextType.B0173,
                showAppHeader: false,
                isWarRoute: false,
                layoutWidth: "full",
            };
        case "Lobby":
            return {
                titleTextType: Lang_TextType.TextType.B1288,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "full",
            };
        case "LobbyMenu":
            return {
                titleTextType: _getLobbyMenuTitle(route.menu),
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "full",
            };
        case "MultiPlayerWar":
            return {
                titleTextType: Lang_TextType.TextType.B0137,
                showAppHeader: false,
                isWarRoute: true,
                layoutWidth: "full",
            };
        case "SinglePlayerWar":
            return {
                titleTextType: Lang_TextType.TextType.B0138,
                showAppHeader: false,
                isWarRoute: true,
                layoutWidth: "full",
            };
        case "ReplayWar":
        case "HalfwayReplayWar":
            return {
                titleTextType: Lang_TextType.TextType.B0710,
                showAppHeader: false,
                isWarRoute: true,
                layoutWidth: "full",
            };
        case "MapEditorWar":
            return {
                titleTextType: Lang_TextType.TextType.B0271,
                showAppHeader: false,
                isWarRoute: true,
                layoutWidth: "full",
            };
        case "MpwMyWarList":
            return {
                titleTextType: Lang_TextType.TextType.B0588,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "MpwJoinRoomList":
            return {
                titleTextType: Lang_TextType.TextType.B0580,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "MpwMyRoomList":
            return {
                titleTextType: Lang_TextType.TextType.B0410,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "RoomInfo":
            return {
                titleTextType: Lang_TextType.TextType.B0398,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "CreateMapList":
            return {
                titleTextType: Lang_TextType.TextType.B0227,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "CreateSettings":
            return {
                titleTextType: Lang_TextType.TextType.B0571,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "narrow",
            };
        case "PreviewMapList":
            return {
                titleTextType: Lang_TextType.TextType.B0594,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "WatchWar":
            return {
                titleTextType: Lang_TextType.TextType.B0206,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "RwReplayList":
            return {
                titleTextType: Lang_TextType.TextType.B0092,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "SpmWarList":
            return {
                titleTextType: Lang_TextType.TextType.B0138,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "CampaignCreateCampaigns":
        case "CampaignCreateMaps":
            return {
                titleTextType: Lang_TextType.TextType.B1135,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "RlwCampaignList":
            return {
                titleTextType: Lang_TextType.TextType.RlwCampaign,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        case "RlwCamp":
            return {
                titleTextType: Lang_TextType.TextType.RlwCamp,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "wide",
            };
        default: {
            const _exhaustive: never = route;
            void _exhaustive;
            return {
                titleTextType: null,
                showAppHeader: true,
                isWarRoute: false,
                layoutWidth: "full",
            };
        }
    }
}
