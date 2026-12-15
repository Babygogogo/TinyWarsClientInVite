import { useState, type ReactNode } from "react";
import { Globe, Sliders } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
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
    type Users_Views_UserMiscSettingsPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame, TwSwitch } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

const LANGUAGE_OPTIONS: readonly Lang_Constants.LanguageType[] = [
    Lang_Constants.LanguageType.Chinese,
    Lang_Constants.LanguageType.English,
    Lang_Constants.LanguageType.Spanish,
];

export function ReactUserMiscSettingsPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserMiscSettingsPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const [, setTick] = useState(0);
    const refresh     = (): void => setTick(v => v + 1);

    useNotify("UserSettingsIsAutoScrollMapChanged", refresh);
    useNotify("UserSettingsIsReplayResultVisibleChanged", refresh);
    useNotify("UserSettingsIsSetPathModeChanged", refresh);
    useNotify("UserSettingsCanAcceptNotFollowingMessagesChanged", refresh);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const currentLang           = Lang_Utils.getCurrentLanguageType();
    const isAutoScrollMap       = Users_Model.getSelfSettingsIsAutoScrollMap();
    const isReplayResultVisible = Users_Model.getSelfSettingsIsReplayResultVisible();
    const isSetPathMode         = Users_Model.getSelfSettingsIsSetPathMode();
    const canAcceptNotFollowing = Users_Model.getSelfSettingsCanAcceptNotFollowingMessages();

    const openHelp = (textType: Lang_TextType.TextType): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(textType),
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1278)}
            icon={<Sliders className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-lg"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="space-y-3">
                {/* Language Row */}
                <div className="tw-elevated-surface flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-sm font-medium" style={{ color : "var(--tw-text-primary)" }}>
                        <Globe className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />
                        <span>{Lang_Utils.getText(Lang_TextType.TextType.B0627)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {LANGUAGE_OPTIONS.map(langType => {
                            const active = langType === currentLang;
                            return (
                                <TwButton
                                    key={langType}
                                    size="sm"
                                    variant={active ? "primary" : "secondary"}
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        if (Lang_Utils.getCurrentLanguageType() !== langType) {
                                            Lang_Utils.setCurrentLanguageType(langType);
                                            LocalData_Storage.setLanguageType(langType);
                                            Notifications_Dispatcher.dispatch("LanguageChanged");
                                        }
                                    }}
                                >
                                    {Lang_Utils.getLanguageTypeName(langType) || "??"}
                                </TwButton>
                            );
                        })}
                    </div>
                </div>

                {/* 4 Misc Switches */}
                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0793)}
                    checked={isAutoScrollMap}
                    onHelp={() => openHelp(Lang_TextType.TextType.A0823)}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        Users_Proxy.reqUserSetSettings({ isAutoScrollMap : next, coBgmSettings : [] });
                    }}
                />

                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B1241)}
                    checked={isReplayResultVisible}
                    onHelp={() => openHelp(Lang_TextType.TextType.A0824)}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        Users_Proxy.reqUserSetSettings({ isReplayResultVisible : next, coBgmSettings : [] });
                    }}
                />

                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0430)}
                    checked={isSetPathMode}
                    onHelp={() => openHelp(Lang_TextType.TextType.A0822)}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        Users_Proxy.reqUserSetSettings({ isSetPathMode : next, coBgmSettings : [] });
                    }}
                />

                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B1353)}
                    checked={canAcceptNotFollowing}
                    onHelp={() => openHelp(Lang_TextType.TextType.A0888)}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        Users_Proxy.reqUserSetSettings({ canAcceptNotFollowingMessages : next, coBgmSettings : [] });
                    }}
                />
            </div>
        </TwModalFrame>
    );
}
