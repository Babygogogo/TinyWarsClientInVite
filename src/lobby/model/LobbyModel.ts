import {
    Lobby_BadgeController,
} from "../../internal.ts";

export async function checkIsRedForStartButton(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasStartButtonRed;
}

export async function checkIsRedForGameSettings(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasGameSettingsRed;
}

export async function checkIsRedForMultiPlayer(includeRanked = false): Promise<boolean> {
    const snapshot = await Lobby_BadgeController.ensureHydrated();
    return includeRanked ? snapshot.hasMultiPlayerRedWithRanked : snapshot.hasMultiPlayerRedWithoutRanked;
}

export async function checkIsRedForRankedMode(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasRankedModeRed;
}

export async function checkIsRedForMultiCustomMode(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasMultiCustomModeRed;
}

export async function checkIsRedForMultiFreeMode(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasMultiFreeModeRed;
}

export async function checkIsRedForMultiCoopMode(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasMultiCoopModeRed;
}

export async function checkIsRedForMultiMatchMode(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasMultiMatchModeRed;
}

export async function checkIsRedForAutoTourneyMode(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasAutoTourneyModeRed;
}
