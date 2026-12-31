import {
    Helpers_AssetLoader,
    Logger,
} from "../internal.ts";

export interface SpriteSheetFrameDescriptor {
    readonly kind      : "sheetFrame";
    readonly key       : string;
    readonly sheetName : string;
    readonly sheetUrl  : string;
    readonly imageUrl  : string;
    readonly x         : number;
    readonly y         : number;
    readonly w         : number;
    readonly h         : number;
    readonly offX      : number;
    readonly offY      : number;
    readonly sourceW   : number;
    readonly sourceH   : number;
    readonly sheetW    : number | null;
    readonly sheetH    : number | null;
}

export interface SpriteManifestSnapshot {
    readonly isInitialized    : boolean;
    readonly loadedSheetCount : number;
    readonly revision         : number;
}

export type SpriteManifestListener = (snapshot: SpriteManifestSnapshot) => void;

export interface StandaloneImageDescriptor {
    readonly kind     : "standaloneImage";
    readonly key      : string;
    readonly imageUrl : string;
}

export type SpriteDescriptor = SpriteSheetFrameDescriptor | StandaloneImageDescriptor;

export interface SpriteAssetTransport {
    resolveAssetUrl : (virtualPath: string) => string;
    fetchJson       : <T>(url: string) => Promise<T | null>;
}

interface DefaultResEntry {
    name     : string;
    type     : string;
    url      : string;
    subkeys? : string;
}

interface DefaultResConfig {
    resources : DefaultResEntry[];
}

interface RawSheetFrame {
    x        : number;
    y        : number;
    w        : number;
    h        : number;
    offX?    : number;
    offY?    : number;
    sourceW? : number;
    sourceH? : number;
}

interface RawSheetMeta {
    sheetsize? : unknown;
}

interface RawSheetConfig {
    file   : string;
    frames : Record<string, RawSheetFrame>;
    meta?  : RawSheetMeta;
}

const DEFAULT_RES_VIRTUAL_PATH = "resource/default.res.json";
const RES_ROOT_PREFIX          = "resource/";
const DIRECT_IMAGE_PATH_REGEX  = /\.(png|webp|jpg)$/i;
const SHEET_SIZE_REGEX         = /^\s*([1-9]\d*)\s*x\s*([1-9]\d*)\s*$/i;

type BoardSheetCategory = "tileBase" | "tileDecoration" | "tileObject" | "unit";

interface ResolvedSheetTarget {
    readonly sheetName        : string;
    readonly sheetVirtualPath : string;
}

const BOARD_SPRITE_KEY_REGEX =
    /^(tileBase|tileDecoration|tileObject|tileBuff|unit|unitBuff|unitHp|unitYellowHp|unitPromotion|unitState)_(res\d+)_(ver\d+)_/;

const BOARD_PREFIX_TO_CATEGORY: Readonly<Record<string, BoardSheetCategory>> = {
    tileBase       : "tileBase",
    tileDecoration : "tileDecoration",
    tileObject     : "tileObject",
    tileBuff       : "tileObject",
    unit           : "unit",
    unitBuff       : "unit",
    unitHp         : "unit",
    unitYellowHp   : "unit",
    unitPromotion  : "unit",
    unitState      : "unit",
};

const _defaultTransport: SpriteAssetTransport = {
    resolveAssetUrl : (virtualPath: string): string => {
        return Helpers_AssetLoader.getAssetUrl(virtualPath);
    },
    fetchJson : async <T>(url: string): Promise<T | null> => {
        try {
            const response = await globalThis.fetch(url);
            if (!response.ok) {
                Logger.warn(`VisualAssets_SpriteManifest: failed to fetch ${url}: HTTP ${response.status}`);
                return null;
            }
            return (await response.json()) as T;
        } catch (err) {
            Logger.warn(`VisualAssets_SpriteManifest: error fetching JSON from ${url}:`, err);
            return null;
        }
    },
};

const _INITIAL_SNAPSHOT: SpriteManifestSnapshot = Object.freeze({
    isInitialized    : false,
    loadedSheetCount : 0,
    revision         : 0,
});

let _transport: SpriteAssetTransport           = _defaultTransport;
let _stateGeneration                           = 0;
let _isInitialized                             = false;
let _initPromise: Promise<boolean> | null      = null;
let _listeners                                 = new Set<SpriteManifestListener>();
let _revision                                  = 0;
let _snapshot: SpriteManifestSnapshot          = _INITIAL_SNAPSHOT;

const _sheetNameByKey           = new Map<string, string>();
const _sheetVirtualPathByKey    = new Map<string, string>();
const _sheetVirtualPathsByName  = new Map<string, string[]>();
const _imageVirtualPathByName   = new Map<string, string>();
const _loadedSheetPaths         = new Set<string>();
const _sheetInFlightByPath      = new Map<string, Promise<boolean>>();
const _frameByKey               = new Map<string, SpriteSheetFrameDescriptor>();
const _standaloneByKey          = new Map<string, StandaloneImageDescriptor>();

function _emitSnapshotIfChanged(forceBump = false): void {
    const nextLoadedSheetCount = _loadedSheetPaths.size;
    if (
        !forceBump
        && (_snapshot.isInitialized === _isInitialized)
        && (_snapshot.loadedSheetCount === nextLoadedSheetCount)
    ) {
        return;
    }

    ++_revision;
    const nextSnapshot = Object.freeze<SpriteManifestSnapshot>({
        isInitialized    : _isInitialized,
        loadedSheetCount : nextLoadedSheetCount,
        revision         : _revision,
    });
    _snapshot = nextSnapshot;

    const activeListeners = _listeners;
    for (const listener of Array.from(activeListeners)) {
        if ((_listeners === activeListeners) && activeListeners.has(listener)) {
            listener(nextSnapshot);
        }
    }
}

export function getSnapshot(): SpriteManifestSnapshot {
    return _snapshot;
}

export function subscribe(listener: SpriteManifestListener): () => void {
    const activeListeners = _listeners;
    activeListeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        activeListeners.delete(listener);
    };
}

function _resetState(): void {
    ++_stateGeneration;
    _isInitialized = false;
    _initPromise   = null;
    _sheetNameByKey.clear();
    _sheetVirtualPathByKey.clear();
    _sheetVirtualPathsByName.clear();
    _imageVirtualPathByName.clear();
    _loadedSheetPaths.clear();
    _sheetInFlightByPath.clear();
    _frameByKey.clear();
    _standaloneByKey.clear();
}

function _toResourceVirtualPath(relativeUrl: string): string {
    const trimmed = relativeUrl.replace(/^\/+/, "");
    return trimmed.startsWith(RES_ROOT_PREFIX)
        ? trimmed
        : `${RES_ROOT_PREFIX}${trimmed}`;
}

function _getDirectoryPrefix(virtualPath: string): string {
    const lastSlash = virtualPath.lastIndexOf("/");
    return lastSlash >= 0 ? virtualPath.slice(0, lastSlash + 1) : "";
}

function _isDirectImagePath(key: string): boolean {
    return key.includes("/") || DIRECT_IMAGE_PATH_REGEX.test(key);
}

function _resolveSheetTargetForKey(key: string): ResolvedSheetTarget | null {
    if (!key) {
        return null;
    }

    const explicitSheetName = _sheetNameByKey.get(key);
    const explicitSheetPath = _sheetVirtualPathByKey.get(key);
    if ((explicitSheetName != null) && (explicitSheetPath != null)) {
        return {
            sheetName        : explicitSheetName,
            sheetVirtualPath : explicitSheetPath,
        };
    }

    const inferredSheetName = resolveBoardSheetName(key);
    if (inferredSheetName == null) {
        return null;
    }
    const paths = _sheetVirtualPathsByName.get(inferredSheetName);
    if ((paths == null) || (paths.length === 0)) {
        return null;
    }
    return {
        sheetName        : inferredSheetName,
        sheetVirtualPath : paths[0]!,
    };
}

export function resolveBoardSheetName(key: string): string | null {
    if (!key) {
        return null;
    }
    const match = BOARD_SPRITE_KEY_REGEX.exec(key);
    if (match == null) {
        return null;
    }
    const category = BOARD_PREFIX_TO_CATEGORY[match[1]!];
    if (category == null) {
        return null;
    }
    return `${category}_${match[2]}_${match[3]}_json`;
}

export function isStandardBoardSpriteKey(key: string): boolean {
    return resolveBoardSheetName(key) !== null;
}

function _resolveStandaloneImage(
    key           : string,
    virtualPath   : string,
    warnOnMissing : boolean,
): StandaloneImageDescriptor | null {
    const cached = _standaloneByKey.get(key);
    if (cached != null) {
        return cached;
    }

    const imageUrl = _transport.resolveAssetUrl(virtualPath);
    if (!imageUrl) {
        if (warnOnMissing) {
            Logger.warn(`VisualAssets_SpriteManifest: missing image URL for key "${key}" (${virtualPath})`);
        }
        return null;
    }

    const descriptor = Object.freeze<StandaloneImageDescriptor>({
        kind     : "standaloneImage",
        key      : key,
        imageUrl : imageUrl,
    });
    _standaloneByKey.set(key, descriptor);
    return descriptor;
}

function _isValidDefaultResConfig(data: unknown): data is DefaultResConfig {
    return (data != null) && (typeof data === "object") && Array.isArray((data as DefaultResConfig).resources);
}

function _isValidRawSheetConfig(data: unknown): data is RawSheetConfig {
    if ((data == null) || (typeof data !== "object")) {
        return false;
    }
    const candidate = data as Partial<RawSheetConfig>;
    return (typeof candidate.file === "string")
        && (candidate.file.length > 0)
        && (candidate.frames != null)
        && (typeof candidate.frames === "object")
        && !Array.isArray(candidate.frames);
}

function _isValidFrameNumber(value: unknown): value is number {
    return (typeof value === "number") && Number.isFinite(value);
}

function _parseSheetSize(raw: unknown): Readonly<{ sheetW: number | null; sheetH: number | null }> {
    if (typeof raw !== "string") {
        return { sheetW : null, sheetH : null };
    }
    const match = SHEET_SIZE_REGEX.exec(raw);
    if (match == null) {
        return { sheetW : null, sheetH : null };
    }
    const sheetW = Number(match[1]);
    const sheetH = Number(match[2]);
    if (
        !Number.isSafeInteger(sheetW)
        || !Number.isSafeInteger(sheetH)
        || (sheetW <= 0)
        || (sheetH <= 0)
    ) {
        return { sheetW : null, sheetH : null };
    }
    return { sheetW : sheetW, sheetH : sheetH };
}

function _loadSheetByPath(sheetName: string, sheetVirtualPath: string): Promise<boolean> {
    if (_loadedSheetPaths.has(sheetVirtualPath)) {
        return Promise.resolve(true);
    }

    const existing = _sheetInFlightByPath.get(sheetVirtualPath);
    if (existing != null) {
        return existing;
    }

    if (!sheetVirtualPath) {
        Logger.warn(`VisualAssets_SpriteManifest: unknown sheet "${sheetName}"`);
        return Promise.resolve(false);
    }

    const sheetUrl = _transport.resolveAssetUrl(sheetVirtualPath);
    if (!sheetUrl) {
        Logger.warn(`VisualAssets_SpriteManifest: missing URL for sheet "${sheetName}" (${sheetVirtualPath})`);
        return Promise.resolve(false);
    }

    const generation = _stateGeneration;
    const transport  = _transport;
    const dirPrefix  = _getDirectoryPrefix(sheetVirtualPath);

    let task: Promise<boolean> | null = null;
    task = (async (): Promise<boolean> => {
        let rawSheet: RawSheetConfig | null;
        try {
            rawSheet = await transport.fetchJson<RawSheetConfig>(sheetUrl);
        } catch (err) {
            if (generation === _stateGeneration) {
                Logger.warn(`VisualAssets_SpriteManifest: error loading sheet "${sheetName}" (${sheetUrl}):`, err);
            }
            return false;
        }

        if (generation !== _stateGeneration) {
            return false;
        }

        if (!_isValidRawSheetConfig(rawSheet)) {
            Logger.warn(`VisualAssets_SpriteManifest: invalid sheet JSON for "${sheetName}" (${sheetUrl})`);
            return false;
        }

        const { sheetW, sheetH } = _parseSheetSize(rawSheet.meta?.sheetsize);
        const imageVirtualPath   = `${dirPrefix}${rawSheet.file.replace(/^\/+/, "")}`;
        const imageUrl           = transport.resolveAssetUrl(imageVirtualPath);
        if (!imageUrl) {
            Logger.warn(`VisualAssets_SpriteManifest: missing texture URL for sheet "${sheetName}" (${imageVirtualPath})`);
            return false;
        }

        for (const [frameKey, frame] of Object.entries(rawSheet.frames)) {
            if (
                (frame == null)
                || (typeof frame !== "object")
                || !_isValidFrameNumber(frame.x)
                || !_isValidFrameNumber(frame.y)
                || !_isValidFrameNumber(frame.w)
                || !_isValidFrameNumber(frame.h)
            ) {
                Logger.warn(`VisualAssets_SpriteManifest: malformed frame "${frameKey}" in sheet "${sheetName}"`);
                continue;
            }

            const offX    = _isValidFrameNumber(frame.offX) ? frame.offX : 0;
            const offY    = _isValidFrameNumber(frame.offY) ? frame.offY : 0;
            const sourceW = _isValidFrameNumber(frame.sourceW) ? frame.sourceW : frame.w;
            const sourceH = _isValidFrameNumber(frame.sourceH) ? frame.sourceH : frame.h;

            const descriptor = Object.freeze<SpriteSheetFrameDescriptor>({
                kind      : "sheetFrame",
                key       : frameKey,
                sheetName : sheetName,
                sheetUrl  : sheetUrl,
                imageUrl  : imageUrl,
                x         : frame.x,
                y         : frame.y,
                w         : frame.w,
                h         : frame.h,
                offX      : offX,
                offY      : offY,
                sourceW   : sourceW,
                sourceH   : sourceH,
                sheetW    : sheetW,
                sheetH    : sheetH,
            });
            _frameByKey.set(frameKey, descriptor);
        }

        _loadedSheetPaths.add(sheetVirtualPath);
        _emitSnapshotIfChanged();
        return true;
    })().finally(() => {
        if ((generation === _stateGeneration) && (_sheetInFlightByPath.get(sheetVirtualPath) === task)) {
            _sheetInFlightByPath.delete(sheetVirtualPath);
        }
    });

    _sheetInFlightByPath.set(sheetVirtualPath, task);
    return task;
}

export function setAssetTransport(transport: SpriteAssetTransport | null): void {
    const hadLoadedState = _snapshot.isInitialized || (_snapshot.loadedSheetCount > 0);
    _transport = transport ?? _defaultTransport;
    _resetState();
    if (hadLoadedState) {
        _emitSnapshotIfChanged();
    }
}

export function resetForTest(): void {
    _listeners.clear();
    _listeners = new Set<SpriteManifestListener>();
    _transport = _defaultTransport;
    _resetState();
    _revision  = 0;
    _snapshot  = _INITIAL_SNAPSHOT;
}

export function ensureInitialized(): Promise<boolean> {
    if (_isInitialized) {
        return Promise.resolve(true);
    }

    if (_initPromise != null) {
        return _initPromise;
    }

    const resUrl = _transport.resolveAssetUrl(DEFAULT_RES_VIRTUAL_PATH);
    if (!resUrl) {
        Logger.warn(`VisualAssets_SpriteManifest: missing URL for ${DEFAULT_RES_VIRTUAL_PATH}`);
        return Promise.resolve(false);
    }

    const generation = _stateGeneration;
    const transport  = _transport;

    let task: Promise<boolean> | null = null;
    task = (async (): Promise<boolean> => {
        let resConfig: DefaultResConfig | null;
        try {
            resConfig = await transport.fetchJson<DefaultResConfig>(resUrl);
        } catch (err) {
            if (generation === _stateGeneration) {
                Logger.warn(`VisualAssets_SpriteManifest: error fetching ${DEFAULT_RES_VIRTUAL_PATH}:`, err);
            }
            return false;
        }

        if (generation !== _stateGeneration) {
            return false;
        }

        if (!_isValidDefaultResConfig(resConfig)) {
            Logger.warn(`VisualAssets_SpriteManifest: invalid config in ${DEFAULT_RES_VIRTUAL_PATH}`);
            return false;
        }

        for (const entry of resConfig.resources) {
            if ((entry == null) || (typeof entry.name !== "string") || (typeof entry.url !== "string")) {
                continue;
            }
            const fullVirtualPath = _toResourceVirtualPath(entry.url);
            if (entry.type === "sheet") {
                let paths = _sheetVirtualPathsByName.get(entry.name);
                if (paths == null) {
                    paths = [];
                    _sheetVirtualPathsByName.set(entry.name, paths);
                }
                if (!paths.includes(fullVirtualPath)) {
                    paths.push(fullVirtualPath);
                }
                if (typeof entry.subkeys === "string") {
                    for (const rawKey of entry.subkeys.split(",")) {
                        const subkey = rawKey.trim();
                        if (subkey.length > 0) {
                            _sheetNameByKey.set(subkey, entry.name);
                            _sheetVirtualPathByKey.set(subkey, fullVirtualPath);
                        }
                    }
                }
            } else if (entry.type === "image") {
                _imageVirtualPathByName.set(entry.name, fullVirtualPath);
            }
        }

        _isInitialized = true;
        _emitSnapshotIfChanged();
        return true;
    })().finally(() => {
        if ((generation === _stateGeneration) && (_initPromise === task)) {
            _initPromise = null;
        }
    });

    _initPromise = task;
    return task;
}

export function isInitialized(): boolean {
    return _isInitialized;
}

export function hasKey(key: string): boolean {
    if (!key) {
        return false;
    }
    if ((_resolveSheetTargetForKey(key) != null) || _imageVirtualPathByName.has(key)) {
        return true;
    }
    if (_isDirectImagePath(key)) {
        return _transport.resolveAssetUrl(key) !== "";
    }
    return false;
}

export function getSheetNameForKey(key: string): string | null {
    return _resolveSheetTargetForKey(key)?.sheetName ?? null;
}

export function getLoadedSprite(key: string): SpriteDescriptor | null {
    if (!key) {
        return null;
    }

    const frame = _frameByKey.get(key);
    if (frame != null) {
        return frame;
    }

    const imageVirtualPath = _imageVirtualPathByName.get(key);
    if (imageVirtualPath != null) {
        return _resolveStandaloneImage(key, imageVirtualPath, false);
    }

    if (_isDirectImagePath(key)) {
        return _resolveStandaloneImage(key, key, false);
    }

    return null;
}

export async function resolveSpriteAsync(key: string): Promise<SpriteDescriptor | null> {
    if (!key) {
        return null;
    }

    const ok = await ensureInitialized();
    if (!ok) {
        return null;
    }

    const imageVirtualPath = _imageVirtualPathByName.get(key);
    if (imageVirtualPath != null) {
        return _resolveStandaloneImage(key, imageVirtualPath, true);
    }

    const sheetTarget = _resolveSheetTargetForKey(key);
    if (sheetTarget != null) {
        const loaded = await _loadSheetByPath(sheetTarget.sheetName, sheetTarget.sheetVirtualPath);
        if (!loaded) {
            return null;
        }
        const frame = _frameByKey.get(key) ?? null;
        if (frame == null) {
            Logger.warn(`VisualAssets_SpriteManifest: key "${key}" missing from loaded sheet "${sheetTarget.sheetName}" (${sheetTarget.sheetVirtualPath})`);
        }
        return frame;
    }

    if (_isDirectImagePath(key)) {
        return _resolveStandaloneImage(key, key, true);
    }

    Logger.warn(`VisualAssets_SpriteManifest: unknown sprite key "${key}"`);
    return null;
}

export async function preloadSheets(sheetNames: readonly string[]): Promise<void> {
    const ok = await ensureInitialized();
    if (!ok) {
        return;
    }

    const pathToName = new Map<string, string>();
    for (const sheetName of sheetNames) {
        if (!sheetName) {
            continue;
        }
        const paths = _sheetVirtualPathsByName.get(sheetName);
        if (paths == null) {
            continue;
        }
        for (const sheetVirtualPath of paths) {
            if (!pathToName.has(sheetVirtualPath)) {
                pathToName.set(sheetVirtualPath, sheetName);
            }
        }
    }

    const tasks: Promise<boolean>[] = [];
    for (const [sheetVirtualPath, sheetName] of pathToName) {
        tasks.push(_loadSheetByPath(sheetName, sheetVirtualPath));
    }
    await Promise.all(tasks);
}

export async function preloadSpriteKeys(keys: readonly string[]): Promise<void> {
    const ok = await ensureInitialized();
    if (!ok) {
        return;
    }

    const pathToName = new Map<string, string>();
    for (const key of keys) {
        if (!key) {
            continue;
        }
        const sheetTarget = _resolveSheetTargetForKey(key);
        if ((sheetTarget != null) && !pathToName.has(sheetTarget.sheetVirtualPath)) {
            pathToName.set(sheetTarget.sheetVirtualPath, sheetTarget.sheetName);
        }
    }

    const tasks: Promise<boolean>[] = [];
    for (const [sheetVirtualPath, sheetName] of pathToName) {
        tasks.push(_loadSheetByPath(sheetName, sheetVirtualPath));
    }
    if (tasks.length > 0) {
        await Promise.all(tasks);
    }
}

export interface SpriteFrameCssLayoutOptions {
    readonly scale?        : number;
    readonly targetWidth?  : number;
    readonly targetHeight? : number;
    readonly fit?          : "contain" | "cover" | "stretch";
    readonly pixelated?    : boolean;
}

export type SpriteFrameCssLayout = Readonly<{
    outerWidth           : number;
    outerHeight          : number;
    innerLeft            : number;
    innerTop             : number;
    innerWidth           : number;
    innerHeight          : number;
    backgroundImage      : string;
    backgroundPositionX  : number;
    backgroundPositionY  : number;
    backgroundSizeWidth  : number | null;
    backgroundSizeHeight : number | null;
    scaleX               : number;
    scaleY               : number;
    imageRendering       : "pixelated" | "auto";
}>;

function _normalizeZero(value: number): number {
    return value === 0 ? 0 : value;
}

export function computeSpriteFrameCssLayout(
    frame    : SpriteSheetFrameDescriptor,
    options? : SpriteFrameCssLayoutOptions,
): SpriteFrameCssLayout {
    const x       = Number.isFinite(frame.x) ? frame.x : 0;
    const y       = Number.isFinite(frame.y) ? frame.y : 0;
    const offX    = Number.isFinite(frame.offX) ? frame.offX : 0;
    const offY    = Number.isFinite(frame.offY) ? frame.offY : 0;
    const w       = (Number.isFinite(frame.w) && (frame.w > 0)) ? frame.w : 0;
    const h       = (Number.isFinite(frame.h) && (frame.h > 0)) ? frame.h : 0;
    const sourceW = (Number.isFinite(frame.sourceW) && (frame.sourceW > 0)) ? frame.sourceW : w;
    const sourceH = (Number.isFinite(frame.sourceH) && (frame.sourceH > 0)) ? frame.sourceH : h;

    const targetWidth     = options?.targetWidth;
    const targetHeight    = options?.targetHeight;
    const hasTargetWidth  = (typeof targetWidth === "number") && Number.isFinite(targetWidth) && (targetWidth > 0);
    const hasTargetHeight = (typeof targetHeight === "number") && Number.isFinite(targetHeight) && (targetHeight > 0);
    const rawScale        = (typeof options?.scale === "number") && Number.isFinite(options.scale) && (options.scale > 0)
        ? options.scale
        : 1;

    let scaleX: number;
    let scaleY: number;
    if (hasTargetWidth && hasTargetHeight) {
        const sx  = sourceW > 0 ? (targetWidth / sourceW) : 1;
        const sy  = sourceH > 0 ? (targetHeight / sourceH) : 1;
        const fit = options?.fit ?? "contain";
        if (fit === "stretch") {
            scaleX = sx;
            scaleY = sy;
        } else if (fit === "cover") {
            const s = (sourceW > 0) && (sourceH > 0) ? Math.max(sx, sy) : 1;
            scaleX = s;
            scaleY = s;
        } else {
            const s = (sourceW > 0) && (sourceH > 0) ? Math.min(sx, sy) : 1;
            scaleX = s;
            scaleY = s;
        }
    } else if (hasTargetWidth) {
        const s = sourceW > 0 ? (targetWidth / sourceW) : 1;
        scaleX = s;
        scaleY = s;
    } else if (hasTargetHeight) {
        const s = sourceH > 0 ? (targetHeight / sourceH) : 1;
        scaleX = s;
        scaleY = s;
    } else {
        scaleX = rawScale;
        scaleY = rawScale;
    }

    const backgroundSizeWidth = (typeof frame.sheetW === "number") && Number.isFinite(frame.sheetW) && (frame.sheetW > 0)
        ? _normalizeZero(frame.sheetW * scaleX)
        : null;
    const backgroundSizeHeight = (typeof frame.sheetH === "number") && Number.isFinite(frame.sheetH) && (frame.sheetH > 0)
        ? _normalizeZero(frame.sheetH * scaleY)
        : null;

    return Object.freeze({
        outerWidth           : _normalizeZero(sourceW * scaleX),
        outerHeight          : _normalizeZero(sourceH * scaleY),
        innerLeft            : _normalizeZero(offX * scaleX),
        innerTop             : _normalizeZero(offY * scaleY),
        innerWidth           : _normalizeZero(w * scaleX),
        innerHeight          : _normalizeZero(h * scaleY),
        backgroundImage      : `url("${frame.imageUrl}")`,
        backgroundPositionX  : _normalizeZero(-x * scaleX),
        backgroundPositionY  : _normalizeZero(-y * scaleY),
        backgroundSizeWidth  : backgroundSizeWidth,
        backgroundSizeHeight : backgroundSizeHeight,
        scaleX               : _normalizeZero(scaleX),
        scaleY               : _normalizeZero(scaleY),
        imageRendering       : options?.pixelated === true ? "pixelated" : "auto",
    });
}
