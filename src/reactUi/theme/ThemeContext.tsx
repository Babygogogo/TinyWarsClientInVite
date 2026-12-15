import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
    LocalData_Storage,
    Notifications_Dispatcher,
} from "../../internal.ts";
import { useNotify } from "../hooks/useNotify.tsx";

export type UiThemeId = LocalData_Storage.UiThemeId;
export type UiLang = "zh" | "en";

export interface ThemeOption {
    id          : UiThemeId;
    nameZh      : string;
    nameEn      : string;
    descZh      : string;
    descEn      : string;
    swatches    : [string, string, string];
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
    {
        id       : "tactical-dark",
        nameZh   : "暗钢战术风",
        nameEn   : "Tactical Steel",
        descZh   : "承袭 DoR 深色军工钢板与拉丝金属切角边框，低疲劳高对比",
        descEn   : "Days of Ruin dark steel cards with brushed metallic bevels",
        swatches : ["#121b2a", "#f5b841", "#38bdf8"],
    },
    {
        id       : "warroom-light",
        nameZh   : "战情图轻明风",
        nameEn   : "Modern War-Room",
        descZh   : "高可读浅色作战板面配精工银线切角，适合长列表与规则配置",
        descEn   : "Crisp light briefing cards with machined silver-cobalt hairlines",
        swatches : ["#ffffff", "#1d4ed8", "#d97706"],
    },
    {
        id       : "command-glass",
        nameZh   : "透明指挥终端",
        nameEn   : "Translucent HUD",
        descZh   : "毛玻璃悬浮切角卡片配青色镀铬框线，最大限度透出底层战棋地图",
        descEn   : "Frosted chamfered HUD with luminous chrome-cyan hairlines",
        swatches : ["#0c1626", "#22d3ee", "#fbbf24"],
    },
];

const STORAGE_KEY_LANG = "tw_react_proto_lang";

interface ThemeContextValue {
    themeId     : UiThemeId;
    setThemeId  : (id: UiThemeId) => void;
    lang        : UiLang;
    setLang     : (lang: UiLang) => void;
    t           : (zh: string, en: string) => string;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function loadStoredTheme(): UiThemeId {
    try {
        return LocalData_Storage.getUiTheme();
    } catch {
        return "tactical-dark";
    }
}

function loadStoredLang(): UiLang {
    try {
        const raw = localStorage.getItem(STORAGE_KEY_LANG);
        if ((raw === "zh") || (raw === "en")) {
            return raw;
        }
    } catch {
        // ignore storage restrictions
    }
    return "zh";
}

export function ThemeProvider({ children }: { children: ReactNode }): ReactNode {
    const [themeId, setThemeIdState]    = useState<UiThemeId>(loadStoredTheme);
    const [lang, setLang]               = useState<UiLang>(loadStoredLang);

    const setThemeId = useCallback((nextId: UiThemeId) => {
        setThemeIdState(nextId);
        try {
            LocalData_Storage.setUiTheme(nextId);
            Notifications_Dispatcher.dispatch("UiThemeChanged");
        } catch {
            // ignore storage errors in restricted environments
        }
    }, []);

    useNotify("UiThemeChanged", () => {
        const next = loadStoredTheme();
        setThemeIdState(prev => (prev === next ? prev : next));
    });

    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY_LANG, lang);
        } catch {
            // ignore
        }
    }, [lang]);

    const t = (zh: string, en: string): string => (lang === "zh" ? zh : en);

    return (
        <ThemeContext.Provider
            value={{
                themeId    : themeId,
                setThemeId : setThemeId,
                lang       : lang,
                setLang    : setLang,
                t          : t,
            }}
        >
            <div
                data-tw-theme={themeId}
                className="contents"
                style={{ color : "var(--tw-text-primary)" }}
            >
                {children}
            </div>
        </ThemeContext.Provider>
    );
}

export function useTheme(): ThemeContextValue {
    const ctx = useContext(ThemeContext);
    if (!ctx) {
        throw new Error("useTheme must be used inside ThemeProvider.");
    }
    return ctx;
}
