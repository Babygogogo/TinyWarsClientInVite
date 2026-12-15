import { useEffect, useState, type ReactNode } from "react";
import { Disc3, Music2, UserCheck, Volume2, VolumeX } from "lucide-react";
import {
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
    type Sounds_Panels_SettingsPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame, TwSlider } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactSoundsSettingsPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Sounds_Panels_SettingsPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const [, setTick]                     = useState(0);
    const [latestConfig, setLatestConfig] = useState<GameConfigs_GameConfig.GameConfig | null>(null);
    const refresh                         = (): void => setTick(v => v + 1);

    useEffect(() => {
        void GameConfigs_Provider.getLatestGameConfig().then(setLatestConfig);
    }, []);

    useNotify("SoundManagerPlayingBgmCodeChanged", refresh);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const mainVol       = Math.round(Sounds_SoundPlayer.getMainVolume() * 100);
    const bgmVol        = Math.round(Sounds_SoundPlayer.getBgmVolume() * 100);
    const effectVol     = Math.round(Sounds_SoundPlayer.getEffectVolume() * 100);
    const isMainMute    = Sounds_SoundPlayer.getIsMainMute();
    const isBgmMute     = Sounds_SoundPlayer.getIsBgmMute();
    const isEffectMute  = Sounds_SoundPlayer.getIsEffectMute();
    const playingBgm    = Sounds_SoundPlayer.getPlayingBgmCode();
    const hasUserId     = Users_Model.getSelfUserId() != null;

    const handleSwitchBgm = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const currentBgmCode = Sounds_SoundPlayer.getPlayingBgmCode();
        const gameConfig     = await GameConfigs_Provider.getLatestGameConfig();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SoundsChooseSingleBgmPanel, {
            gameConfig        : gameConfig,
            currentBgmCode    : currentBgmCode,
            callbackOnCancel  : () => {
                Sounds_SoundPlayer.playBgm(currentBgmCode);
            },
            callbackOnConfirm : bgmCode => {
                Helpers_GameFlow.getOngoingWar()?.setOverridingBgmCode(bgmCode);
            },
        });
    };

    const handleCoBgm = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetCoBgmSettingsPanel, {
            gameConfig : await GameConfigs_Provider.getLatestGameConfig(),
        });
    };

    const handleSceneBgm = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSceneBgmSettingsPanel, {
            gameConfig : await GameConfigs_Provider.getLatestGameConfig(),
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0540)}
            icon={<Volume2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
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
                <TwSlider
                    label={Lang_Utils.getText(Lang_TextType.TextType.B1325)}
                    min={0}
                    max={100}
                    value={mainVol}
                    valueText={`${mainVol}`}
                    leftAddon={(
                        <MuteToggleButton
                            isMuted={isMainMute}
                            onToggle={() => {
                                const next = !isMainMute;
                                Sounds_SoundPlayer.setIsMainMute(next);
                                Sounds_SoundPlayer.setIsMainMuteToStore();
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                refresh();
                            }}
                        />
                    )}
                    onChange={val => {
                        Sounds_SoundPlayer.setMainVolume(val / 100);
                        refresh();
                    }}
                    onCommit={() => {
                        Sounds_SoundPlayer.setMainVolumeToStore();
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    }}
                />

                <TwSlider
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0541)}
                    min={0}
                    max={100}
                    value={bgmVol}
                    valueText={`${bgmVol}`}
                    leftAddon={(
                        <MuteToggleButton
                            isMuted={isBgmMute}
                            onToggle={() => {
                                const next = !isBgmMute;
                                Sounds_SoundPlayer.setIsBgmMute(next);
                                Sounds_SoundPlayer.setIsBgmMuteToStore();
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                refresh();
                            }}
                        />
                    )}
                    onChange={val => {
                        Sounds_SoundPlayer.setBgmVolume(val / 100);
                        refresh();
                    }}
                    onCommit={() => {
                        Sounds_SoundPlayer.setBgmVolumeToStore();
                    }}
                />

                <TwSlider
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0542)}
                    min={0}
                    max={100}
                    value={effectVol}
                    valueText={`${effectVol}`}
                    leftAddon={(
                        <MuteToggleButton
                            isMuted={isEffectMute}
                            onToggle={() => {
                                const next = !isEffectMute;
                                Sounds_SoundPlayer.setIsEffectMute(next);
                                Sounds_SoundPlayer.setIsEffectMuteToStore();
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                refresh();
                            }}
                        />
                    )}
                    onChange={val => {
                        Sounds_SoundPlayer.setEffectVolume(val / 100);
                        refresh();
                    }}
                    onCommit={() => {
                        Sounds_SoundPlayer.setEffectVolumeToStore();
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    }}
                />

                <div className="tw-elevated-surface space-y-2.5 p-3.5">
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B1281)}
                        </span>
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<Disc3 className="h-3.5 w-3.5" />}
                            onClick={() => void handleSwitchBgm()}
                        >
                            {latestConfig ? (Lang_Utils.getBgmSfxName(playingBgm, latestConfig) ?? "--") : "--"}
                        </TwButton>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor : "var(--tw-border-subtle)" }}>
                        <span className="text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B1286)}
                        </span>
                        <div className="flex flex-wrap gap-2">
                            {hasUserId && (
                                <TwButton
                                    size="sm"
                                    variant="secondary"
                                    icon={<UserCheck className="h-3.5 w-3.5" />}
                                    onClick={() => void handleCoBgm()}
                                >
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0425)}
                                </TwButton>
                            )}
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<Music2 className="h-3.5 w-3.5" />}
                                onClick={() => void handleSceneBgm()}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B1287)}
                            </TwButton>
                        </div>
                    </div>
                </div>
            </div>
        </TwModalFrame>
    );
}

function MuteToggleButton({
    isMuted,
    onToggle,
}: {
    isMuted  : boolean;
    onToggle : () => void;
}): ReactNode {
    return (
        <button
            type="button"
            onClick={onToggle}
            className="tw-chamfer-badge cursor-pointer p-1 transition hover:bg-white/10"
            style={{ color : isMuted ? "var(--tw-danger)" : "var(--tw-accent-primary)" }}
            aria-label={isMuted ? "Unmute" : "Mute"}
        >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
    );
}
