import { useState, type ReactNode } from "react";
import { Layers, Maximize2, Monitor, MonitorSmartphone, Palette } from "lucide-react";
import {
    Common_Model_CommonModel,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    GameVersions_Utils,
    Graphics_Constants,
    Helpers_Compatibility,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Notifications_Dispatcher,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserGraphicSettingsPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame, TwSwitch } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";
import { THEME_OPTIONS, useTheme } from "../../theme/ThemeContext.tsx";

export function ReactUserGraphicSettingsPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserGraphicSettingsPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const { themeId, setThemeId } = useTheme();
    const isZh = Lang_Utils.getCurrentLanguageType() === Lang_Constants.LanguageType.Chinese;

    const [, setTick] = useState(0);
    const refresh     = (): void => setTick(v => v + 1);

    useNotify("UnitAndTileTextureVersionChanged", refresh);
    useNotify("UserSettingsIsShowGridBorderChanged", refresh);
    useNotify("UserSettingsIsUnitFlickeringOnFullEnergyChanged", refresh);
    useNotify("UserSettingsUnitMoveAniSpeedMultiplierPctChanged", refresh);
    useNotify("UserSettingsIsScreenVibrationEnabledChanged", refresh);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const isNewTexture      = Users_Model.getSelfSettingsTextureVersion() === Graphics_Constants.TextureVersionId.V1;
    const isShowGridBorder  = Users_Model.getSelfSettingsIsShowGridBorder();
    const isUnitFlickering  = Users_Model.getSelfSettingsIsUnitFlickeringOnFullEnergy();
    const isUnitMoveFaster  = Users_Model.getSelfSettingsUnitMoveAniSpeedMultiplierPct() === 300;
    const isUnitAnimation   = LocalData_Storage.getShowUnitAnimation();
    const isTileAnimation   = LocalData_Storage.getShowTileAnimation();
    const isWeatherAnim     = LocalData_Storage.getShowWeatherAnimation();
    const isScreenVibration = Users_Model.getSelfSettingsIsScreenVibrationEnabled();

    const handleToggleNewTexture = (): void => {
        if (GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId === Graphics_Constants.TextureResolutionId.Trilogy) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        Users_Proxy.reqUserSetSettings({
            unitAndTileTextureVersion : isNewTexture
                ? Graphics_Constants.TextureVersionId.V0
                : Graphics_Constants.TextureVersionId.V1,
            coBgmSettings : [],
        });
    };

    const handleOrientation = (): void => {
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
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0984)}
            icon={<Monitor className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="space-y-4">
                {/* Official Visual UI Theme Selector */}
                <div className="tw-elevated-surface space-y-2.5 p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                        <Palette className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />
                        <span>{isZh ? "UI 界面主题风格" : "UI Theme Style"}</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {THEME_OPTIONS.map(opt => {
                            const active = opt.id === themeId;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        setThemeId(opt.id);
                                    }}
                                    className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                                    style={{
                                        background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                                    }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner flex h-full flex-col justify-between gap-2 p-2.5"
                                        style={{
                                            backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-surface)",
                                        }}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span
                                                className="text-xs font-bold"
                                                style={{ color : active ? "var(--tw-accent-primary)" : "var(--tw-text-primary)" }}
                                            >
                                                {isZh ? opt.nameZh : opt.nameEn}
                                            </span>
                                            <span className="flex shrink-0 items-center gap-1">
                                                {opt.swatches.map((hex, i) => (
                                                    <span
                                                        key={i}
                                                        className="h-2.5 w-2.5 rounded-full border border-white/25"
                                                        style={{ backgroundColor : hex }}
                                                    />
                                                ))}
                                            </span>
                                        </div>
                                        <p className="text-[11px] leading-snug" style={{ color : "var(--tw-text-muted)" }}>
                                            {isZh ? opt.descZh : opt.descEn}
                                        </p>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* 8 Graphic Switches */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1280)}
                        checked={isNewTexture}
                        onChange={handleToggleNewTexture}
                    />
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0584)}
                        checked={isShowGridBorder}
                        onChange={next => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            Users_Proxy.reqUserSetSettings({ isShowGridBorder : next, coBgmSettings : [] });
                        }}
                    />
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1165)}
                        checked={isUnitFlickering}
                        onChange={next => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            Users_Proxy.reqUserSetSettings({ isUnitFlickeringOnFullEnergy : next, coBgmSettings : [] });
                        }}
                    />
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1368)}
                        checked={isUnitMoveFaster}
                        onChange={next => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            Users_Proxy.reqUserSetSettings({ unitMoveAniSpeedMultiplierPct : next ? 300 : 100, coBgmSettings : [] });
                        }}
                    />
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0629)}
                        checked={isUnitAnimation}
                        onChange={next => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            LocalData_Storage.setShowUnitAnimation(next);
                            if (next) {
                                Common_Model_CommonModel.startUnitAnimationTick();
                            } else {
                                Common_Model_CommonModel.stopUnitAnimationTick();
                            }
                            refresh();
                        }}
                    />
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0630)}
                        checked={isTileAnimation}
                        onChange={next => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            LocalData_Storage.setShowTileAnimation(next);
                            if (next) {
                                Common_Model_CommonModel.startTileAnimationTick();
                            } else {
                                Common_Model_CommonModel.stopTileAnimationTick();
                            }
                            refresh();
                        }}
                    />
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0985)}
                        checked={isWeatherAnim}
                        onChange={next => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            LocalData_Storage.setShowWeatherAnimation(next);
                            Notifications_Dispatcher.dispatch("UserSettingsIsShowWeatherAnimationChanged");
                            refresh();
                        }}
                    />
                    <TwSwitch
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1397)}
                        checked={isScreenVibration}
                        onChange={next => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            Users_Proxy.reqUserSetSettings({ isScreenVibrationEnabled : next, coBgmSettings : [] });
                        }}
                    />
                </div>

                {/* Sub-panel buttons */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <TwButton
                        variant="secondary"
                        className="w-full"
                        icon={<Layers className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetOpacityPanel, void 0);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0827)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full"
                        icon={<MonitorSmartphone className="h-4 w-4" />}
                        onClick={handleOrientation}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0159)}
                    </TwButton>

                    <TwButton
                        variant="secondary"
                        className="w-full"
                        icon={<Maximize2 className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetStageScalePanel, void 0);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0558)}
                    </TwButton>
                </div>
            </div>
        </TwModalFrame>
    );
}
