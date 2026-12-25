import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    GameConfigs_GameConfig,
    Helpers_AssetLoader,
    Helpers_Misc,
    Helpers_Text,
    GameConfigs_Gateway,
} from "../internal.ts";
import { FullConfig } from "../proto/schema/CommonProto/Config/FullConfig.ts";

const _latestVersionController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, string>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, string>({
        fetchData : async () => {
            const res = await GameConfigs_Gateway.reqCommonLatestConfigVersion();
            if (res.ok) {
                return { ok : true, data : res.data.getVersion() };
            }
            return res.reason === "serverError"
                ? { ok : false, reason : res.reason, errorCode : res.errorCode }
                : res;
        },
    }),
});

const _gameConfigController = AuxiliaryTypes_ReadResource.createMemoryReadResource<string, GameConfigs_GameConfig.GameConfig>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, GameConfigs_GameConfig.GameConfig>({
        fetchData : async (version: string) => {
            const configBin = await Helpers_AssetLoader.fetchBinary(`resource/config/FullConfig${version}.bin`);
            const rawConfig = configBin ? FullConfig.decode(new Uint8Array(configBin)) : null;
            return {
                ok   : true,
                data : rawConfig == null ? null : new GameConfigs_GameConfig.GameConfig(version, rawConfig),
            };
        },
    }),
});

export const LatestVersionResource: AuxiliaryTypes_ReadResource.ReadResource<null, string> = _latestVersionController.resource;
export const GameConfigResource: AuxiliaryTypes_ReadResource.ReadResource<string, GameConfigs_GameConfig.GameConfig> = _gameConfigController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "GameConfigs_Provider.LatestVersionResource",
    "public",
    _latestVersionController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "GameConfigs_Provider.GameConfigResource",
    "public",
    _gameConfigController,
);

////////////////////////////////////////////////////////////////////////////////
// Exports.
////////////////////////////////////////////////////////////////////////////////
export function init(): void {
    // nothing to do.
}

export async function getLatestConfigVersion(): Promise<string> {
    return Helpers_Misc.getExisted(await LatestVersionResource.load(null));
}
export function setLatestConfigVersion(version: string): void {
    _latestVersionController.setData(null, version);
}
async function getLatestConfigNum(): Promise<number> {
    return parseInt((await getLatestConfigVersion()).substring(1));
}
export async function getPreviousConfigVersion(version: string): Promise<string | null> {
    if (version.length != 8) {
        return null;
    }

    const rawNum = parseInt(version.substring(1));
    if (isNaN(rawNum)) {
        return null;
    }

    const num = rawNum - 1;
    if ((num < 0) || (num > await getLatestConfigNum())) {
        return null;
    }

    return `${version[0]}${Helpers_Text.getNumText(num, 7)}`;
}
export async function getNextConfigVersion(version: string): Promise<string | null> {
    if (version.length != 8) {
        return null;
    }

    const rawNum = parseInt(version.substring(1));
    if (isNaN(rawNum)) {
        return null;
    }

    const num = rawNum + 1;
    if ((num < 0) || (num > await getLatestConfigNum())) {
        return null;
    }

    return `${version[0]}${Helpers_Text.getNumText(num, 7)}`;
}

export async function getGameConfig(version: string): Promise<GameConfigs_GameConfig.GameConfig> {
    return Helpers_Misc.getExisted(await GameConfigResource.load(version));
}
export async function getLatestGameConfig(): Promise<GameConfigs_GameConfig.GameConfig> {
    return await getGameConfig(await getLatestConfigVersion());
}
