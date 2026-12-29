import {
    AppSessions_LangStore,
    Lang_Constants,
    Lang_Utils,
    LocalData_Storage,
    Logger,
    Notifications_Dispatcher,
} from "../internal.ts";
import commonTextZhUrl from "./CommonText.0.json?url&no-inline";
import commonTextEnUrl from "./CommonText.1.json?url&no-inline";
import commonTextEsUrl from "./CommonText.2.json?url&no-inline";

export const CommonText: Record<number, (string | undefined)[]> = {};

const _loadedLanguages = new Set<Lang_Constants.LanguageType>();
const _loadPromises = new Map<Lang_Constants.LanguageType, Promise<void>>();
const _prefetchInFlight = new Set<Lang_Constants.LanguageType>();
let _resetGeneration = 0;

function _getCommonTextUrl(languageType: Lang_Constants.LanguageType): string {
    switch (languageType) {
        case Lang_Constants.LanguageType.Chinese :
            return commonTextZhUrl;
        case Lang_Constants.LanguageType.English :
            return commonTextEnUrl;
        case Lang_Constants.LanguageType.Spanish :
            return commonTextEsUrl;
        default :
            throw new Error(`Unsupported languageType for CommonText: ${languageType}`);
    }
}

export function isLanguageLoaded(languageType: Lang_Constants.LanguageType): boolean {
    return _loadedLanguages.has(languageType);
}

export function ensureLanguageLoaded(languageType: Lang_Constants.LanguageType): Promise<void> {
    if (_loadedLanguages.has(languageType)) {
        return Promise.resolve();
    }
    const existing = _loadPromises.get(languageType);
    if (existing) {
        return existing;
    }

    const generation = _resetGeneration;
    const promise = _loadLanguage(languageType, generation).finally(() => {
        if (_loadPromises.get(languageType) === promise) {
            _loadPromises.delete(languageType);
        }
    });
    _loadPromises.set(languageType, promise);
    return promise;
}

export function prefetchLanguageInBackground(
    languageType: Lang_Constants.LanguageType,
    onNewlyLoaded?: () => void,
): void {
    if (isLanguageLoaded(languageType) || _prefetchInFlight.has(languageType)) {
        return;
    }

    const generation = _resetGeneration;
    _prefetchInFlight.add(languageType);
    ensureLanguageLoaded(languageType).then(
        () => {
            if (generation !== _resetGeneration) {
                return;
            }
            _prefetchInFlight.delete(languageType);
            if (_loadedLanguages.has(languageType)) {
                onNewlyLoaded?.();
            }
        },
        (error: unknown) => {
            if (generation !== _resetGeneration) {
                return;
            }
            _prefetchInFlight.delete(languageType);
            try {
                Logger.warn(`Failed to prefetch CommonText for language ${languageType}:`, error);
            } catch {
                // ignore logging failures in minimal environments
            }
        },
    );
}

export async function init(initialLanguageType?: Lang_Constants.LanguageType): Promise<void> {
    const rawLanguage = initialLanguageType ?? LocalData_Storage.getLanguageType();
    const targetLanguage = Lang_Utils.checkIsValidLanguageType(rawLanguage)
        ? rawLanguage
        : Lang_Constants.LanguageType.English;

    await ensureLanguageLoaded(targetLanguage);

    const secondaryLanguage = Lang_Utils.getSecondaryLanguageType(targetLanguage);
    if (secondaryLanguage !== targetLanguage) {
        prefetchLanguageInBackground(secondaryLanguage, () => {
            Notifications_Dispatcher.dispatch("LanguageChanged");
        });
    }
}

export function resetForTest(): void {
    ++_resetGeneration;
    _loadedLanguages.clear();
    _loadPromises.clear();
    _prefetchInFlight.clear();
    for (const key of Object.keys(CommonText)) {
        delete CommonText[Number(key)];
    }
}

async function _loadLanguage(languageType: Lang_Constants.LanguageType, generation: number): Promise<void> {
    const url = _getCommonTextUrl(languageType);
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to load CommonText.${languageType}: HTTP ${response.status}`);
    }

    const data: unknown = await response.json();
    if ((data == null) || (typeof data !== "object") || Array.isArray(data)) {
        throw new Error(`Invalid CommonText.${languageType}: expected a text dictionary`);
    }

    const entries = Object.entries(data);
    if (!entries.length) {
        throw new Error(`Invalid CommonText.${languageType}: empty text dictionary`);
    }

    const validatedEntries: Array<[number, string]> = [];
    for (const [key, text] of entries) {
        if ((!/^(0|[1-9]\d*)$/.test(key)) || (typeof text !== "string")) {
            throw new Error(`Invalid CommonText.${languageType} entry: ${key}`);
        }
        validatedEntries.push([Number(key), text]);
    }

    if (generation !== _resetGeneration) {
        return;
    }

    for (const [id, text] of validatedEntries) {
        let bucket = CommonText[id];
        if (!bucket) {
            bucket = [];
            CommonText[id] = bucket;
        }
        bucket[languageType] = text;
    }

    _loadedLanguages.add(languageType);
    AppSessions_LangStore.markLanguageLoaded(languageType);
}
