import {
    type AppSessions_NavigationTypes,
    GameModes_Constants,
    Lang_TextType,
    Lang_Utils,
    type Lobby_BadgeStore,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";

export type LobbyCardAccent = "primary" | "gold" | "success";

export const LOBBY_CARD_ACCENT_CLASSES: Readonly<Record<LobbyCardAccent, string>> = {
    primary: "border-l-[3px] border-l-accent-primary hover:border-border-strong hover:border-l-accent-primary-hover",
    gold: "border-l-[3px] border-l-accent-gold hover:border-accent-gold-border hover:border-l-accent-gold",
    success: "border-l-[3px] border-l-status-success hover:border-status-success-border hover:border-l-status-success",
};

export interface MultiPlayerSubmodeDef {
    readonly menu: Extract<AppSessions_NavigationTypes.LobbyMenuId, "Mcr" | "Ccr" | "Mfr" | "Mmr" | "Atr">;
    readonly modeId: GameModes_Constants.ModeId;
    readonly getLabel: (t: (textType: Lang_TextType.TextType) => string) => string;
    readonly isRed: (badge: Lobby_BadgeStore.LobbyBadgeSnapshot) => boolean;
}

export const MULTIPLAYER_SUBMODES: readonly MultiPlayerSubmodeDef[] = [
    {
        menu: "Mcr",
        modeId: GameModes_Constants.ModeId.Versus,
        getLabel: t => t(Lang_TextType.TextType.B1011),
        isRed: badge => badge.hasMultiCustomModeRed,
    },
    {
        menu: "Ccr",
        modeId: GameModes_Constants.ModeId.Coop,
        getLabel: t => t(Lang_TextType.TextType.B0646),
        isRed: badge => badge.hasMultiCoopModeRed,
    },
    {
        menu: "Mfr",
        modeId: GameModes_Constants.ModeId.Free,
        getLabel: t => t(Lang_TextType.TextType.B0557),
        isRed: badge => badge.hasMultiFreeModeRed,
    },
    {
        menu: "Mmr",
        modeId: GameModes_Constants.ModeId.UnrankedMatch,
        getLabel: t => t(Lang_TextType.TextType.B1012),
        isRed: badge => badge.hasMultiMatchModeRed,
    },
    {
        menu: "Atr",
        modeId: GameModes_Constants.ModeId.AutoTourney,
        getLabel: t => t(Lang_TextType.TextType.B1022),
        isRed: badge => badge.hasAutoTourneyModeRed,
    },
];

export interface LobbyBadgeCounts {
    readonly myTurnWarCount: number;
    readonly actionableRoomCount: number;
    readonly watchRequestCount: number;
    readonly totalActionableCount: number;
}

export function getLobbyBadgeCounts(badge: Lobby_BadgeStore.LobbyBadgeSnapshot): LobbyBadgeCounts {
    const myTurnWarCount = badge.server.myTurnWarArray.length;
    const actionableRoomCount = badge.server.mcrActionableRoomIdArray.length
        + badge.server.ccrActionableRoomIdArray.length
        + badge.server.mfrActionableRoomIdArray.length
        + badge.server.mrrActionableRoomIdArray.length
        + badge.server.mmrActionableRoomIdArray.length
        + badge.server.atrActionableRoomIdArray.length;
    const watchRequestCount = badge.server.watchRequestedWarIdArray.length;

    return {
        myTurnWarCount,
        actionableRoomCount,
        watchRequestCount,
        totalActionableCount: myTurnWarCount + actionableRoomCount + watchRequestCount,
    };
}

export function getMultiPlayerSubmode(
    menu: AppSessions_NavigationTypes.LobbyMenuId,
): MultiPlayerSubmodeDef | null {
    return MULTIPLAYER_SUBMODES.find(item => item.menu === menu) ?? null;
}

export function confirmOpenExternalUrl(label: string, url: string): void {
    if ((typeof window === "undefined") || (typeof window.open !== "function")) {
        return;
    }
    UiBridges_AppUiBridge.showConfirm({
        getContent: () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0065, label),
        callback: () => {
            window.open(url, "_blank", "noopener,noreferrer");
        },
    });
}
