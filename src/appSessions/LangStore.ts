import {
    AuxiliaryTypes_ExternalStore,
    Lang_Constants,
} from "../internal.ts";

export type LangSnapshot = Readonly<{
    languageType : Lang_Constants.LanguageType;
    isTextLoaded : boolean;
    revision     : number;
}>;

export type LangListener = AuxiliaryTypes_ExternalStore.StoreListener<LangSnapshot>;

const _INITIAL_SNAPSHOT: LangSnapshot = Object.freeze({
    languageType : Lang_Constants.LanguageType.Chinese,
    isTextLoaded : false,
    revision     : 0,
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
            languageType : languageType,
            isTextLoaded : prev.isTextLoaded,
            revision     : prev.revision + 1,
        });
    });
}

export function setTextLoaded(isLoaded: boolean): LangSnapshot {
    return _store.update((prev) => {
        if (Object.is(prev.isTextLoaded, isLoaded)) {
            return prev;
        }
        return Object.freeze({
            languageType : prev.languageType,
            isTextLoaded : isLoaded,
            revision     : prev.revision + 1,
        });
    });
}

export function reset(): LangSnapshot {
    return _store.reset(true);
}
