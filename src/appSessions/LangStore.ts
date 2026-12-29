import {
    AuxiliaryTypes_ExternalStore,
    Lang_Constants,
} from "../internal.ts";

export type LangSnapshot = Readonly<{
    languageType        : Lang_Constants.LanguageType;
    isTextLoaded        : boolean;
    loadedLanguages     : readonly Lang_Constants.LanguageType[];
    loadingLanguageType : Lang_Constants.LanguageType | null;
    revision            : number;
}>;

export type LangListener = AuxiliaryTypes_ExternalStore.StoreListener<LangSnapshot>;

const _EMPTY_LOADED_LANGUAGES: readonly Lang_Constants.LanguageType[] = Object.freeze([]);

const _INITIAL_SNAPSHOT: LangSnapshot = Object.freeze({
    languageType        : Lang_Constants.LanguageType.Chinese,
    isTextLoaded        : false,
    loadedLanguages     : _EMPTY_LOADED_LANGUAGES,
    loadingLanguageType : null,
    revision            : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<LangSnapshot>(_INITIAL_SNAPSHOT);

export function getSnapshot(): LangSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: LangListener): () => void {
    return _store.subscribe(listener);
}

export function setLanguageType(languageType: Lang_Constants.LanguageType): LangSnapshot {
    return _store.update((prev) => {
        if (Object.is(prev.languageType, languageType)) {
            return prev;
        }
        return Object.freeze({
            languageType        : languageType,
            isTextLoaded        : prev.isTextLoaded,
            loadedLanguages     : prev.loadedLanguages,
            loadingLanguageType : prev.loadingLanguageType,
            revision            : prev.revision + 1,
        });
    });
}

export function setTextLoaded(isLoaded: boolean): LangSnapshot {
    return _store.update((prev) => {
        if (Object.is(prev.isTextLoaded, isLoaded)) {
            return prev;
        }
        return Object.freeze({
            languageType        : prev.languageType,
            isTextLoaded        : isLoaded,
            loadedLanguages     : prev.loadedLanguages,
            loadingLanguageType : prev.loadingLanguageType,
            revision            : prev.revision + 1,
        });
    });
}

export function markLanguageLoaded(languageType: Lang_Constants.LanguageType): LangSnapshot {
    return _store.update((prev) => {
        if (prev.loadedLanguages.includes(languageType)) {
            if (prev.isTextLoaded) {
                return prev;
            }
            return Object.freeze({
                languageType        : prev.languageType,
                isTextLoaded        : true,
                loadedLanguages     : prev.loadedLanguages,
                loadingLanguageType : prev.loadingLanguageType,
                revision            : prev.revision + 1,
            });
        }
        const nextLoadedLanguages = Object.freeze([...prev.loadedLanguages, languageType].sort((a, b) => a - b));
        return Object.freeze({
            languageType        : prev.languageType,
            isTextLoaded        : true,
            loadedLanguages     : nextLoadedLanguages,
            loadingLanguageType : prev.loadingLanguageType,
            revision            : prev.revision + 1,
        });
    });
}

export function setLoadingLanguageType(languageType: Lang_Constants.LanguageType | null): LangSnapshot {
    return _store.update((prev) => {
        if (Object.is(prev.loadingLanguageType, languageType)) {
            return prev;
        }
        return Object.freeze({
            languageType        : prev.languageType,
            isTextLoaded        : prev.isTextLoaded,
            loadedLanguages     : prev.loadedLanguages,
            loadingLanguageType : languageType,
            revision            : prev.revision + 1,
        });
    });
}

export function reset(): LangSnapshot {
    return _store.reset(true);
}
