import { useCallback } from "react";
import {
    AppSessions_LangStore,
    AuxiliaryTypes_ExternalStore,
    Lang_Constants,
    Lang_Utils,
    type Lang_TextType,
} from "../../internal.ts";
import { useExternalStoreSelector } from "./useExternalStoreSelector.ts";

export interface UseLangResult {
    readonly languageType: Lang_Constants.LanguageType;
    readonly isTextLoaded: boolean;
    readonly loadingLanguageType: Lang_Constants.LanguageType | null;
    readonly t: (textType: Lang_TextType.TextType) => string;
    readonly tf: (textType: Lang_TextType.TextType, ...params: Array<number | string | undefined>) => string;
    readonly switchLanguage: (language: Lang_Constants.LanguageType) => Promise<boolean>;
}

const _langStoreAdapter = {
    getSnapshot: () => AppSessions_LangStore.getSnapshot(),
    subscribe: (listener: (snapshot: AppSessions_LangStore.LangSnapshot) => void) => AppSessions_LangStore.subscribe(listener),
};

export function useLang(): UseLangResult {
    const state = useExternalStoreSelector(
        _langStoreAdapter,
        snapshot => ({
            languageType: snapshot.languageType,
            isTextLoaded: snapshot.isTextLoaded,
            loadingLanguageType: snapshot.loadingLanguageType,
            revision: snapshot.revision,
        }),
        AuxiliaryTypes_ExternalStore.shallowEqual,
    );

    const t = useCallback((textType: Lang_TextType.TextType): string => {
        try {
            return Lang_Utils.getText(textType, state.languageType);
        } catch {
            return "";
        }
    }, [state.languageType, state.isTextLoaded, state.revision]);

    const tf = useCallback((
        textType: Lang_TextType.TextType,
        ...params: Array<number | string | undefined>
    ): string => {
        try {
            return Lang_Utils.getFormattedText(textType, ...params);
        } catch {
            return "";
        }
    }, [state.languageType, state.isTextLoaded, state.revision]);

    const switchLanguage = useCallback((language: Lang_Constants.LanguageType): Promise<boolean> => {
        return Lang_Utils.changeLanguageType(language);
    }, []);

    return {
        languageType: state.languageType,
        isTextLoaded: state.isTextLoaded,
        loadingLanguageType: state.loadingLanguageType,
        t,
        tf,
        switchLanguage,
    };
}
