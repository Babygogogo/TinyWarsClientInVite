import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type UiThemeId = "tactical-dark" | "warroom-light" | "command-glass";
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
        descZh   : "承袭 DoR 深色军工钢板与琥珀/雷达青信号，低疲劳高对比",
        descEn   : "Days of Ruin dark steel panels with amber & radar-cyan accents",
        swatches : ["#131c2b", "#f5b841", "#38bdf8"],
    },
    {
        id       : "warroom-light",
        nameZh   : "战情图轻明风",
        nameEn   : "Modern War-Room",
        descZh   : "高可读浅色作战地图板面，适合长列表、规则配置与编辑器",
        descEn   : "Crisp light briefing cards suited for long lists & rule editors",
        swatches : ["#ffffff", "#1d4ed8", "#d97706"],
    },
    {
        id       : "command-glass",
        nameZh   : "透明指挥终端",
        nameEn   : "Translucent HUD",
        descZh   : "毛玻璃悬浮层配合青色高亮框线，最大限度透出底层战棋地图",
        descEn   : "Frosted floating HUD preserving maximum battlefield visibility",
        swatches : ["#0d1829", "#22d3ee", "#fbbf24"],
    },
];

const STORAGE_KEY_THEME = "tw_react_proto_theme";
const STORAGE_KEY_LANG  = "tw_react_proto_lang";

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
        const raw = localStorage.getItem(STORAGE_KEY_THEME);
        if ((raw === "tactical-dark") || (raw === "warroom-light") || (raw === "command-glass")) {
            return raw;
        }
    } catch {
        // ignore storage restrictions
    }
    return "tactical-dark";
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
    const [themeId, setThemeId] = useState<UiThemeId>(loadStoredTheme);
    const [lang, setLang]       = useState<UiLang>(loadStoredLang);

    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY_THEME, themeId);
        } catch {
            // ignore
        }
    }, [themeId]);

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
