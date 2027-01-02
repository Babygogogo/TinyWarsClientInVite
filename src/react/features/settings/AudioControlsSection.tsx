import { useEffect, useState } from "react";
import { Music, Volume2, VolumeX } from "lucide-react";
import {
    AppSessions_LocalSettingsController,
    AppSessions_LocalSettingsStore,
    GameConfigs_Provider,
    type GameConfigs_GameConfig,
    Helpers_GameFlow,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { Slider } from "../../primitives/Slider.tsx";
import { cn } from "../../utils/cn.ts";
import { openChooseSingleBgmModal } from "./settingsSliceStore.ts";

const _localSettingsAdapter = {
    getSnapshot: () => AppSessions_LocalSettingsStore.getSnapshot(),
    subscribe: (listener: AppSessions_LocalSettingsStore.LocalSettingsListener) => (
        AppSessions_LocalSettingsStore.subscribe(listener)
    ),
};

const _playbackAdapter = {
    getSnapshot: () => Sounds_SoundPlayer.getPlaybackSnapshot(),
    subscribe: (listener: (snapshot: Sounds_SoundPlayer.AudioPlaybackSnapshot) => void) => (
        Sounds_SoundPlayer.subscribePlayback(listener)
    ),
};

interface VolumeRowProps {
    readonly id: string;
    readonly label: string;
    readonly isMuted: boolean;
    readonly volume: number;
    readonly onToggleMute: () => void;
    readonly onChangeVolume: (percent: number) => void;
    readonly onCommitVolume: () => void;
}

function VolumeRow({
    id,
    label,
    isMuted,
    volume,
    onToggleMute,
    onChangeVolume,
    onCommitVolume,
}: VolumeRowProps) {
    const percent = Math.round(Math.max(0, Math.min(1, volume)) * 100);
    return (
        <div
            data-sound-row={id}
            className="flex items-center gap-3 rounded-control border border-border-subtle bg-surface-2 px-3 py-2.5"
        >
            <Button
                type="button"
                variant={isMuted ? "danger" : "ghost"}
                size="icon"
                sfx="neutral"
                aria-pressed={isMuted}
                aria-label={label}
                title={label}
                onClick={onToggleMute}
                className="shrink-0"
            >
                {isMuted
                    ? <VolumeX className="size-4" aria-hidden="true" />
                    : <Volume2 className="size-4" aria-hidden="true" />}
            </Button>
            <div className={cn("min-w-0 flex-1", isMuted && "opacity-60")}>
                <Slider
                    id={`tw-volume-${id}`}
                    label={label}
                    min={0}
                    max={100}
                    step={1}
                    value={percent}
                    formatValue={v => `${v}%`}
                    onValueChange={onChangeVolume}
                    onValueCommitted={() => {
                        onCommitVolume();
                    }}
                />
            </div>
        </div>
    );
}

export interface AudioControlsSectionProps {
    readonly gameConfig?: GameConfigs_GameConfig.GameConfig | null;
    readonly className?: string;
}

export function AudioControlsSection({ gameConfig: gameConfigProp, className }: AudioControlsSectionProps) {
    const audio = useExternalStoreSelector(_localSettingsAdapter, s => s.audio);
    const playingBgmCode = useExternalStoreSelector(_playbackAdapter, s => s.playingBgmCode);
    const { t } = useLang();

    const [loadedConfig, setLoadedConfig] = useState<GameConfigs_GameConfig.GameConfig | null>(null);
    const gameConfig = gameConfigProp ?? loadedConfig;

    useEffect(() => {
        if (gameConfigProp != null) {
            return;
        }
        let cancelled = false;
        void GameConfigs_Provider.getLatestGameConfig().then(cfg => {
            if (!cancelled) {
                setLoadedConfig(cfg);
            }
        }).catch(() => {
            // Game config may not be loaded in early/test environments.
        });
        return () => {
            cancelled = true;
        };
    }, [gameConfigProp]);

    const playingBgmName = gameConfig != null
        ? (Lang_Utils.getBgmSfxName(playingBgmCode, gameConfig) ?? "--")
        : "--";

    const handleSwitchPlayingBgm = async (): Promise<void> => {
        const cfg = gameConfig ?? await GameConfigs_Provider.getLatestGameConfig();
        const currentBgmCode = Sounds_SoundPlayer.getPlayingBgmCode();
        openChooseSingleBgmModal({
            gameConfig: cfg,
            currentBgmCode,
            callbackOnConfirm: code => {
                Helpers_GameFlow.getOngoingWar()?.setOverridingBgmCode(code);
            },
            callbackOnCancel: () => {
                Sounds_SoundPlayer.playBgm(currentBgmCode);
            },
        });
    };

    return (
        <div className={cn("flex flex-col gap-2.5", className)}>
            <VolumeRow
                id="main"
                label={t(Lang_TextType.TextType.B1325)}
                isMuted={audio.isMainMute}
                volume={audio.mainVolume}
                onToggleMute={() => {
                    AppSessions_LocalSettingsController.setIsMainMute(!Sounds_SoundPlayer.getIsMainMute());
                }}
                onChangeVolume={percent => {
                    AppSessions_LocalSettingsController.setMainVolume(percent / 100, { persist: false });
                }}
                onCommitVolume={() => {
                    AppSessions_LocalSettingsController.persistAudioSettings();
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                }}
            />

            <VolumeRow
                id="bgm"
                label={t(Lang_TextType.TextType.B0541)}
                isMuted={audio.isBgmMute}
                volume={audio.bgmVolume}
                onToggleMute={() => {
                    AppSessions_LocalSettingsController.setIsBgmMute(!Sounds_SoundPlayer.getIsBgmMute());
                }}
                onChangeVolume={percent => {
                    AppSessions_LocalSettingsController.setBgmVolume(percent / 100, { persist: false });
                }}
                onCommitVolume={() => {
                    AppSessions_LocalSettingsController.persistAudioSettings();
                }}
            />

            <VolumeRow
                id="effect"
                label={t(Lang_TextType.TextType.B0542)}
                isMuted={audio.isEffectMute}
                volume={audio.effectVolume}
                onToggleMute={() => {
                    AppSessions_LocalSettingsController.setIsEffectMute(!Sounds_SoundPlayer.getIsEffectMute());
                }}
                onChangeVolume={percent => {
                    AppSessions_LocalSettingsController.setEffectVolume(percent / 100, { persist: false });
                }}
                onCommitVolume={() => {
                    AppSessions_LocalSettingsController.persistAudioSettings();
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                    <Music className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />
                    <span className="shrink-0 text-[13px] font-medium text-text-secondary">
                        {t(Lang_TextType.TextType.B1281)}
                    </span>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-sound-switch-bgm="true"
                    onClick={() => {
                        void handleSwitchPlayingBgm();
                    }}
                    className="max-w-full"
                >
                    <span className="truncate">{playingBgmName}</span>
                </Button>
            </div>
        </div>
    );
}
