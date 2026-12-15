import { useEffect, type ReactNode } from "react";
import { BookOpen, Download, MonitorSmartphone, RefreshCw, Volume2 } from "lucide-react";
import bg001 from "../../../assets/resource/assets/texture/background/bg_001.png";
import {
    Common_Model_CommonModel,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Graphics_Utils,
    Helpers_Compatibility,
    Helpers_Gzip,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    LocalData_DeprecatedStorage,
    LocalData_Storage,
    Notifications_Dispatcher,
    Sounds_Constants,
    Sounds_SoundPlayer,
} from "../../../internal.ts";
import { MapEditorData } from "../../../proto/schema/CommonProto/Map/MapEditorData.ts";
import { TwButton } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useTheme } from "../../theme/ThemeContext.tsx";

const LANGUAGE_OPTIONS: readonly Lang_Constants.LanguageType[] = [
    Lang_Constants.LanguageType.Chinese,
    Lang_Constants.LanguageType.English,
    Lang_Constants.LanguageType.Spanish,
];

async function checkHasMapCache(): Promise<boolean> {
    return Math.max(...await Promise.all([
        LocalData_DeprecatedStorage.StoreNormalMapRawData.getAllDataCount(),
        LocalData_DeprecatedStorage.StoreCampaignMapRawData.getAllDataCount(),
        LocalData_DeprecatedStorage.StoreMeFullData.getAllDataCount(),
    ])) > 0;
}

async function exportCampaignMapCache(): Promise<number[][]> {
    const result: number[][] = [];
    for (const [, subDict] of await LocalData_DeprecatedStorage.StoreCampaignMapRawData.getAllEncodedDataDict()) {
        for (const [, encodedData] of subDict) {
            if (encodedData.length) {
                result.push(Array.from(encodedData));
            }
        }
    }
    return result;
}

async function exportNormalMapCache(): Promise<number[][]> {
    const result: number[][] = [];
    for (const [, encodedData] of await LocalData_DeprecatedStorage.StoreNormalMapRawData.getAllEncodedDataDict()) {
        if (encodedData.length) {
            result.push(Array.from(encodedData));
        }
    }
    return result;
}

async function exportMapEditorCache(): Promise<number[][]> {
    const result: number[][] = [];
    for (const [, subDict] of await LocalData_DeprecatedStorage.StoreMeFullData.getAllEncodedDataDict()) {
        for (const [, encodedMapEditorData] of subDict) {
            if (encodedMapEditorData.length) {
                const encodedMapRawData = MapEditorData.decode(Helpers_Gzip.decompress(encodedMapEditorData)).getEncodedMapRawData();
                if (encodedMapRawData?.length) {
                    result.push(Array.from(Helpers_Gzip.compress(encodedMapRawData)));
                }
            }
        }
    }
    return result;
}

async function openPanelForExportMapCache(): Promise<void> {
    if (!await checkHasMapCache()) {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0976),
        });
        return;
    }

    const resultArray: number[][][] = [];
    try {
        resultArray.push(...await Promise.all([
            exportCampaignMapCache(),
            exportNormalMapCache(),
            exportMapEditorCache(),
        ]));
    } catch {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0974),
        });
        return;
    }

    const campaignMap = resultArray[0];
    const normalMap   = resultArray[1];
    const mapEditor   = resultArray[2];
    if (campaignMap.length + normalMap.length + mapEditor.length === 0) {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0974),
        });
        return;
    }

    const resultString = JSON.stringify({
        campaignMap : campaignMap,
        normalMap   : normalMap,
        mapEditor   : mapEditor,
    });
    console.log(resultString);

    const copyAndNotify = async (): Promise<void> => {
        try {
            window.focus();
            await navigator.clipboard.writeText(resultString);
        } catch {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0973),
            });
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0975),
        });
        LocalData_Storage.setShowExportMapCachePopup(false);
    };

    if (Common_Model_CommonModel.getIsTransparentTouchLayerTouched()) {
        await copyAndNotify();
    } else {
        if (window.TRANSPARENT_TOUCH_LAYER) {
            window.TRANSPARENT_TOUCH_LAYER.style.pointerEvents = "auto";
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent        : () => Lang_Utils.getText(Lang_TextType.TextType.A0979),
            getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.B0026),
            getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.B0026),
            showButtonClose   : false,
            callback          : async () => {
                Common_Model_CommonModel.setIsTransparentTouchLayerTouched(true);
                await copyAndNotify();
            },
            callbackOnCancel : async () => {
                Common_Model_CommonModel.setIsTransparentTouchLayerTouched(true);
                await copyAndNotify();
            },
        });
    }
}

export function ReactUserLoginBackgroundPanel(): ReactNode {
    useGameLanguage();
    const { themeId }   = useTheme();
    const isLight       = themeId === "warroom-light";
    const currentLang   = Lang_Utils.getCurrentLanguageType();
    const isWebGl       = Graphics_Utils.checkIsWebGl();

    useEffect(() => {
        if (!LocalData_Storage.getShowExportMapCachePopup()) {
            return;
        }
        void (async () => {
            if (!await checkHasMapCache()) {
                LocalData_Storage.setShowExportMapCachePopup(false);
            } else {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                    getTitle         : () => Lang_Utils.getText(Lang_TextType.TextType.B1470),
                    getContent       : () => Lang_Utils.getText(Lang_TextType.TextType.A0971),
                    callback         : () => {
                        void openPanelForExportMapCache();
                    },
                    callbackOnCancel : () => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                        getTitle         : () => Lang_Utils.getText(Lang_TextType.TextType.B1470),
                        getContent       : () => Lang_Utils.getText(Lang_TextType.TextType.A0972),
                        callback         : () => {
                            void openPanelForExportMapCache();
                        },
                        callbackOnCancel : () => LocalData_Storage.setShowExportMapCachePopup(false),
                    }),
                });
            }
        })();
    }, []);

    const handleLanguageSelect = (languageType: Lang_Constants.LanguageType): void => {
        Sounds_SoundPlayer.init();
        if (Lang_Utils.getCurrentLanguageType() !== languageType) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            Lang_Utils.setCurrentLanguageType(languageType);
            LocalData_Storage.setLanguageType(languageType);
            Notifications_Dispatcher.dispatch("LanguageChanged");
        }
    };

    const handleOrientation = (): void => {
        Sounds_SoundPlayer.init();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const inject = window.TW_APK_INJECT;
        if (inject == null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                getContent : () => Lang_Utils.getText(Helpers_Compatibility.isPc ? Lang_TextType.TextType.A0416 : Lang_TextType.TextType.A0417),
            });
            return;
        }

        let currentRotation: number | undefined;
        try {
            currentRotation = inject.getScreenOrientation();
        } catch {
            FloatText.showLang(Lang_TextType.TextType.A0840);
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B0159),
            currentNumber        : currentRotation,
            availableNumberArray : [0, 1, 2, 3],
            getNumberMainText    : num => {
                switch (num) {
                    case 0  : return Lang_Utils.getText(Lang_TextType.TextType.B0377);
                    case 1  : return Lang_Utils.getText(Lang_TextType.TextType.B0419);
                    case 2  : return Lang_Utils.getText(Lang_TextType.TextType.B0591);
                    case 3  : return Lang_Utils.getText(Lang_TextType.TextType.B0597);
                    default : return Lang_Constants.UndefinedError;
                }
            },
            callbackOnConfirm : num => {
                try {
                    LocalData_Storage.setScreenRotation(num);
                    inject.setScreenOrientation(num);
                } catch {
                    FloatText.showLang(Lang_TextType.TextType.A0841);
                }
            },
        });
    };

    return (
        <div
            className="pointer-events-auto fixed inset-0 flex flex-col justify-between overflow-hidden select-none"
            style={{ backgroundColor : "var(--tw-bg-canvas)" }}
            onClick={() => Sounds_SoundPlayer.init()}
        >
            {/* Atmospheric Background */}
            <div
                className="pointer-events-none absolute inset-0 bg-cover bg-center transition-opacity duration-300"
                style={{
                    backgroundImage : `url(${bg001})`,
                    opacity         : isLight ? 0.14 : 0.34,
                }}
            />
            <div
                className="tw-tactical-grid pointer-events-none absolute inset-0"
                style={{
                    background : isLight
                        ? "linear-gradient(135deg, rgba(238,242,247,0.92) 0%, rgba(226,234,246,0.78) 55%, rgba(238,242,247,0.95) 100%)"
                        : "radial-gradient(circle at 22% 50%, rgba(11,16,25,0.45) 0%, rgba(7,11,18,0.9) 75%)",
                }}
            />

            {/* Top Utility Bar */}
            <header className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<BookOpen className="h-3.5 w-3.5" />}
                        onClick={e => {
                            e.stopPropagation();
                            Sounds_SoundPlayer.init();
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonTutorialPanel, void 0);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0978)}
                    </TwButton>

                    {/* Language Pills */}
                    <div className="tw-chamfer-control" style={{ background : "var(--tw-metallic-border)" }}>
                        <div
                            className="tw-chamfer-control-inner flex items-center gap-0.5 p-0.5"
                            style={{ backgroundColor : "var(--tw-bg-surface)" }}
                        >
                            {LANGUAGE_OPTIONS.map(langType => {
                                const isActive = langType === currentLang;
                                return (
                                    <button
                                        key={langType}
                                        type="button"
                                        onClick={e => {
                                            e.stopPropagation();
                                            handleLanguageSelect(langType);
                                        }}
                                        className="tw-chamfer-badge cursor-pointer px-2.5 py-1 text-xs font-medium transition"
                                        style={{
                                            backgroundColor : isActive ? "var(--tw-accent-primary)" : "transparent",
                                            color           : isActive ? "var(--tw-text-on-accent)" : "var(--tw-text-secondary)",
                                        }}
                                    >
                                        {Lang_Utils.getLanguageTypeName(langType) || "??"}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<MonitorSmartphone className="h-3.5 w-3.5" />}
                        onClick={e => {
                            e.stopPropagation();
                            handleOrientation();
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0159)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Download className="h-3.5 w-3.5" />}
                        onClick={e => {
                            e.stopPropagation();
                            Sounds_SoundPlayer.init();
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            void openPanelForExportMapCache();
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1470)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<RefreshCw className="h-3.5 w-3.5" />}
                        onClick={e => {
                            e.stopPropagation();
                            Sounds_SoundPlayer.init();
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChangeVersionPanel, void 0);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0620)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Volume2 className="h-3.5 w-3.5" />}
                        onClick={e => {
                            e.stopPropagation();
                            Sounds_SoundPlayer.init();
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SoundsSettingsPanel, void 0);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0540)}
                    </TwButton>
                </div>
            </header>

            <div className="flex-1" />

            {/* Bottom Copyright & Version Footer */}
            <footer
                className="relative z-10 flex flex-wrap items-end justify-between gap-2 border-t px-4 py-2 text-[11px] sm:px-6"
                style={{
                    borderColor     : "var(--tw-border-subtle)",
                    backgroundColor : "var(--tw-bg-surface)",
                    backdropFilter  : "var(--tw-panel-blur)",
                }}
            >
                <div className="space-y-0.5 leading-snug">
                    {!isWebGl && (
                        <div className="font-semibold" style={{ color : "var(--tw-danger)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.A0736)}
                        </div>
                    )}
                    <div style={{ color : "var(--tw-warning)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.A0733)}
                    </div>
                    <div className="text-[10px]" style={{ color : "var(--tw-text-muted)" }}>
                        <span>{Lang_Utils.getText(Lang_TextType.TextType.A0734)}</span>
                        {" · "}
                        <span>{Lang_Utils.getText(Lang_TextType.TextType.A0735)}</span>
                    </div>
                </div>

                <div className="shrink-0 text-right font-mono text-[11px] font-semibold tabular-nums" style={{ color : "var(--tw-text-secondary)" }}>
                    {`${Lang_Utils.getGameVersionName(window.GAME_VERSION)} · v.${window.CLIENT_VERSION}`}
                </div>
            </footer>
        </div>
    );
}
