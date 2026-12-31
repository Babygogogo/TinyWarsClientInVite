import {
    Egret_Res,
    Helpers_AssetLoader,
    Logger,
    VisualAssets_SpriteManifest,
    type Ui_Types_UiSkin,
    type Ui_Types_UiComponentType,
    type Ui_Types_UiSkinAttrs,
} from "./internalBoard.ts";

export type UiComponentType = Ui_Types_UiComponentType.UiComponentType;
export type UiSkin = Ui_Types_UiSkin.UiSkin;
export type UiSkinAttrs = Ui_Types_UiSkinAttrs.UiSkinAttrs;

export interface ResManagerRuntimeAdapter {
    registerVersionController : (vcs: Egret_Res.IVersionController) => void;
    loadConfig                : (url: string, resourceRoot: string) => Promise<void> | null | undefined;
    getResByUrl               : <T = unknown>(url: string) => Promise<T> | null | undefined;
    loadGroup                 : (name: string) => Promise<void> | null | undefined;
    setDynamicSubkeyResolver? : (resolver: Egret_Res.DynamicSubkeyResolver | null) => void;
}

const DEFAULT_RES_CONFIG_FILENAME = "default.res.json";
const DEFAULT_RES_ROOT            = "resource/";
const ALL_SKINS_FILENAME          = "resource/AllSkins.json";
const LEGACY_MAIN_GROUP_NAME      = "main";

const _defaultRuntimeAdapter: ResManagerRuntimeAdapter = {
    registerVersionController : vcs => Egret_Res.registerVersionController(vcs),
    loadConfig                : (url, resourceRoot) => Egret_Res.loadConfig(url, resourceRoot),
    getResByUrl               : url => Egret_Res.getResByUrl(url),
    loadGroup                 : name => Egret_Res.loadGroup(name),
    setDynamicSubkeyResolver  : resolver => Egret_Res.getConfig().setDynamicSubkeyResolver(resolver),
};

function _resolveBoardSubkey(key: string): Egret_Res.DynamicSubkeyResolution | null {
    const sheetName = VisualAssets_SpriteManifest.resolveBoardSheetName(key);
    return sheetName != null
        ? { sheetName : sheetName, subkey : key }
        : null;
}

let _runtimeAdapter                : ResManagerRuntimeAdapter = _defaultRuntimeAdapter;
let _resetGeneration               = 0;
let _legacySkinsUrl                : string | null = null;
let _isVersionControllerRegistered = false;
let _isConfigLoaded                = false;
let _isLegacySkinsLoaded           = false;
let _isLoadedMainResource          = false;
let _configPromise                 : Promise<void> | null = null;
let _legacySkinsPromise            : Promise<void> | null = null;
let _legacyMainGroupPromise        : Promise<void> | null = null;
const _skinDict                    = new Map<string, Ui_Types_UiSkin.UiSkin>();

export function ensureConfigLoaded(): Promise<void> {
    if (_isConfigLoaded) {
        return Promise.resolve();
    }
    if (_configPromise != null) {
        return _configPromise;
    }

    const generation = _resetGeneration;
    const adapter = _runtimeAdapter;
    let isSettled = false;
    const promise = (async () => {
        try {
            if (!_isVersionControllerRegistered) {
                adapter.registerVersionController(new VersionController());
                if (generation === _resetGeneration) {
                    _isVersionControllerRegistered = true;
                }
            }
            await adapter.loadConfig(DEFAULT_RES_CONFIG_FILENAME, DEFAULT_RES_ROOT);
            if (generation === _resetGeneration) {
                adapter.setDynamicSubkeyResolver?.(_resolveBoardSubkey);
                _isConfigLoaded = true;
            }
        } catch (reason) {
            Logger.error("ResManager.ensureConfigLoaded() error! ", reason);
            throw reason;
        } finally {
            isSettled = true;
            if (generation === _resetGeneration) {
                _configPromise = null;
            }
        }
    })();

    if (!isSettled && (generation === _resetGeneration)) {
        _configPromise = promise;
    }
    return promise;
}

export function ensureLegacySkinsLoaded(): Promise<void> {
    if (_isLegacySkinsLoaded) {
        return Promise.resolve();
    }
    if (_legacySkinsPromise != null) {
        return _legacySkinsPromise;
    }

    const generation = _resetGeneration;
    const adapter = _runtimeAdapter;
    let isSettled = false;
    const promise = (async () => {
        try {
            await ensureConfigLoaded();
            if (generation !== _resetGeneration) {
                return;
            }
            const rawSkinDict = await adapter.getResByUrl<Record<string, Ui_Types_UiSkin.UiSkin>>(ALL_SKINS_FILENAME);
            if (!rawSkinDict) {
                throw new Error(`ResManager.ensureLegacySkinsLoaded() empty skin dict for ${ALL_SKINS_FILENAME}`);
            }
            if (generation === _resetGeneration) {
                _skinDict.clear();
                for (const key in rawSkinDict) {
                    const skin = rawSkinDict[key]!;
                    _skinDict.set(key, skin);

                    const selfSkinName = skin.selfSkinName;
                    if (selfSkinName) {
                        _skinDict.set(selfSkinName, skin);
                    }
                }
                _isLegacySkinsLoaded = true;
            }
        } catch (reason) {
            Logger.error("ResManager.ensureLegacySkinsLoaded() error! ", reason);
            throw reason;
        } finally {
            isSettled = true;
            if (generation === _resetGeneration) {
                _legacySkinsPromise = null;
            }
        }
    })();

    if (!isSettled && (generation === _resetGeneration)) {
        _legacySkinsPromise = promise;
    }
    return promise;
}

export function ensureLegacyMainGroupLoaded(): Promise<void> {
    if (_isLoadedMainResource) {
        return Promise.resolve();
    }
    if (_legacyMainGroupPromise != null) {
        return _legacyMainGroupPromise;
    }

    const generation = _resetGeneration;
    const adapter = _runtimeAdapter;
    let isSettled = false;
    const promise = (async () => {
        try {
            await ensureConfigLoaded();
            if (generation !== _resetGeneration) {
                return;
            }
            await adapter.loadGroup(LEGACY_MAIN_GROUP_NAME);
            if (generation === _resetGeneration) {
                _isLoadedMainResource = true;
            }
        } catch (reason) {
            Logger.error("ResManager.ensureLegacyMainGroupLoaded() error! ", reason);
            throw reason;
        } finally {
            isSettled = true;
            if (generation === _resetGeneration) {
                _legacyMainGroupPromise = null;
            }
        }
    })();

    if (!isSettled && (generation === _resetGeneration)) {
        _legacyMainGroupPromise = promise;
    }
    return promise;
}

export function checkIsConfigLoaded(): boolean {
    return _isConfigLoaded;
}

export function checkIsLegacySkinsLoaded(): boolean {
    return _isLegacySkinsLoaded;
}

export function checkIsLoadedMainResource(): boolean {
    return _isLoadedMainResource;
}

export function getSkin(alias: string): Ui_Types_UiSkin.UiSkin | undefined {
    return _skinDict.get(alias);
}

export function setLegacySkinsUrl(url: string | null): void {
    _legacySkinsUrl = ((typeof url === "string") && (url.length > 0)) ? url : null;
}

export function getLegacySkinsUrl(): string | null {
    return _legacySkinsUrl;
}

export function setRuntimeAdapterForTest(adapter: Partial<ResManagerRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter ? { ..._defaultRuntimeAdapter, ...adapter } : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    const previousAdapter = _runtimeAdapter;
    ++_resetGeneration;
    _runtimeAdapter                = _defaultRuntimeAdapter;
    _legacySkinsUrl                = null;
    _isVersionControllerRegistered = false;
    _isConfigLoaded                = false;
    _isLegacySkinsLoaded           = false;
    _isLoadedMainResource          = false;
    _configPromise                 = null;
    _legacySkinsPromise            = null;
    _legacyMainGroupPromise        = null;
    _skinDict.clear();
    previousAdapter.setDynamicSubkeyResolver?.(null);
}

class VersionController implements Egret_Res.IVersionController {
    public async init(): Promise<void> {
        // nothing to do
    }

    public getVirtualUrl(url: string): string {
        const normalized = url.replace(/^\/+/, "");
        if (normalized === ALL_SKINS_FILENAME) {
            if (_legacySkinsUrl != null) {
                return _legacySkinsUrl;
            }
            Logger.error(`ResManager.VersionController: legacy skins URL is not registered for ${ALL_SKINS_FILENAME}`);
            return "";
        }
        return Helpers_AssetLoader.getAssetUrl(url);
    }
}
