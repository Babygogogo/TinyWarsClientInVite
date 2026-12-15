import { useState, type ReactNode } from "react";
import { Music2 } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserSceneBgmSettingsPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserSceneBgmSettingsPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Users_Views_UserSceneBgmSettingsPanel.OpenData>;
    openData : Users_Views_UserSceneBgmSettingsPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();
    const [, setTick] = useState(0);
    const refresh     = (): void => setTick(v => v + 1);

    useNotify("MsgUserSetSceneBgmSettings", () => {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        refresh();
    });

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const gameConfig = openData?.gameConfig;
    if (gameConfig == null) {
        return null;
    }

    const lobbyBgmCode     = Users_Model.getSelfSettingsBgmCodeForLobby();
    const mapEditorBgmCode = Users_Model.getSelfSettingsBgmCodeForMapEditor();

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1286)}
            icon={<Music2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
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
                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <span className="text-sm font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B1288)}
                    </span>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SoundsChooseSingleBgmPanel, {
                                gameConfig        : gameConfig,
                                currentBgmCode    : lobbyBgmCode,
                                callbackOnConfirm : bgmCode => {
                                    if (bgmCode === lobbyBgmCode) {
                                        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
                                    } else {
                                        Users_Proxy.reqUserSetSceneBgmSettings({ lobbyBgmCode : bgmCode });
                                    }
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getBgmSfxName(lobbyBgmCode, gameConfig) ?? Lang_Constants.UndefinedError}
                    </TwButton>
                </div>

                <div className="tw-elevated-surface flex items-center justify-between gap-3 p-3.5">
                    <span className="text-sm font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0271)}
                    </span>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SoundsChooseSingleBgmPanel, {
                                gameConfig        : gameConfig,
                                currentBgmCode    : mapEditorBgmCode,
                                callbackOnConfirm : bgmCode => {
                                    if (bgmCode === mapEditorBgmCode) {
                                        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
                                    } else {
                                        Users_Proxy.reqUserSetSceneBgmSettings({ mapEditorBgmCode : bgmCode });
                                    }
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getBgmSfxName(mapEditorBgmCode, gameConfig) ?? Lang_Constants.UndefinedError}
                    </TwButton>
                </div>
            </div>
        </TwModalFrame>
    );
}
