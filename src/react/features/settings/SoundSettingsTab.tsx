import { useEffect, useState } from "react";
import { ChevronRight, Music, UserRound } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    GameConfigs_Provider,
    type GameConfigs_GameConfig,
    Lang_TextType,
    Lang_Utils,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { AudioControlsSection } from "./AudioControlsSection.tsx";
import { openCoBgmSettingsModal, openSceneBgmSettingsModal } from "./settingsSliceStore.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export function SoundSettingsTab() {
    const isLoggedIn = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isLoggedIn);
    const settings = useExternalStoreSelector(_authStoreAdapter, s => s.settings);
    const { t } = useLang();

    const [gameConfig, setGameConfig] = useState<GameConfigs_GameConfig.GameConfig | null>(null);

    useEffect(() => {
        let cancelled = false;
        void GameConfigs_Provider.getLatestGameConfig().then(cfg => {
            if (!cancelled) {
                setGameConfig(cfg);
            }
        }).catch(() => {
            // Game config may not be loaded in early/test environments.
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const lobbyBgmName = gameConfig != null
        ? (Lang_Utils.getBgmSfxName(settings.lobbyBgmCode, gameConfig) ?? "--")
        : "--";
    const mapEditorBgmName = gameConfig != null
        ? (Lang_Utils.getBgmSfxName(settings.mapEditorBgmCode, gameConfig) ?? "--")
        : "--";

    return (
        <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {t(Lang_TextType.TextType.SettingsTabSound)}
                </h3>
                <AudioControlsSection gameConfig={gameConfig} />
            </section>

            {isLoggedIn && (
                <>
                    <section
                        data-sound-scene-entry="true"
                        className="flex items-center justify-between gap-3 rounded-panel border border-border-default bg-surface-1 p-3"
                    >
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <div className="flex items-center gap-2">
                                <Music className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
                                <h3 className="text-[13px] font-semibold text-text-primary">
                                    {`${t(Lang_TextType.TextType.B1286)} · ${t(Lang_TextType.TextType.B1287)}`}
                                </h3>
                            </div>
                            <span className="truncate text-xs text-text-secondary">
                                {`${t(Lang_TextType.TextType.B1288)}: ${lobbyBgmName} · ${t(Lang_TextType.TextType.B0271)}: ${mapEditorBgmName}`}
                            </span>
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            rightIcon={<ChevronRight className="size-3.5" aria-hidden="true" />}
                            data-open-scene-bgm-settings="true"
                            onClick={() => openSceneBgmSettingsModal(gameConfig != null ? { gameConfig } : undefined)}
                            className="shrink-0"
                        >
                            {t(Lang_TextType.TextType.B0560)}
                        </Button>
                    </section>

                    <section
                        data-sound-co-entry="true"
                        className="flex items-center justify-between gap-3 rounded-panel border border-border-default bg-surface-1 p-3"
                    >
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <div className="flex items-center gap-2">
                                <UserRound className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
                                <h3 className="text-[13px] font-semibold text-text-primary">
                                    {t(Lang_TextType.TextType.B0992)}
                                </h3>
                            </div>
                            <span className="truncate text-xs text-text-muted">
                                {`${t(Lang_TextType.TextType.B0576)} · ${t(Lang_TextType.TextType.B0577)} · ${t(Lang_TextType.TextType.B0578)}`}
                            </span>
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            rightIcon={<ChevronRight className="size-3.5" aria-hidden="true" />}
                            data-open-co-bgm-settings="true"
                            onClick={() => openCoBgmSettingsModal(gameConfig != null ? { gameConfig } : undefined)}
                            className="shrink-0"
                        >
                            {t(Lang_TextType.TextType.B0560)}
                        </Button>
                    </section>
                </>
            )}
        </div>
    );
}
