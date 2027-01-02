import { useEffect, useState } from "react";
import { Music } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    GameConfigs_Provider,
    type GameConfigs_GameConfig,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    Users_Proxy,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { openChooseSingleBgmModal } from "./settingsSliceStore.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export interface SceneBgmSettingsModalProps {
    readonly open: boolean;
    readonly gameConfig?: GameConfigs_GameConfig.GameConfig | null;
    readonly onClose: () => void;
}

export function SceneBgmSettingsModal({ open, gameConfig: gameConfigProp, onClose }: SceneBgmSettingsModalProps) {
    const settings = useExternalStoreSelector(_authStoreAdapter, s => s.settings);
    const { t } = useLang();

    const [loadedConfig, setLoadedConfig] = useState<GameConfigs_GameConfig.GameConfig | null>(null);
    const gameConfig = gameConfigProp ?? loadedConfig;

    useEffect(() => {
        if (!open || gameConfigProp != null) {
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
    }, [open, gameConfigProp]);

    const handleChooseSceneBgm = (scene: "lobby" | "mapEditor"): void => {
        if (gameConfig == null) {
            return;
        }
        const currentBgmCode = scene === "lobby" ? settings.lobbyBgmCode : settings.mapEditorBgmCode;
        openChooseSingleBgmModal({
            gameConfig,
            currentBgmCode,
            callbackOnConfirm: newBgmCode => {
                if (newBgmCode === currentBgmCode) {
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                    return;
                }
                const payload = scene === "lobby"
                    ? { lobbyBgmCode: newBgmCode }
                    : { mapEditorBgmCode: newBgmCode };
                void Users_Proxy.reqUserSetSceneBgmSettings(payload).then(res => {
                    if (res.ok) {
                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                    }
                });
            },
        });
    };

    const lobbyBgmName = gameConfig != null
        ? (Lang_Utils.getBgmSfxName(settings.lobbyBgmCode, gameConfig) ?? "--")
        : "--";
    const mapEditorBgmName = gameConfig != null
        ? (Lang_Utils.getBgmSfxName(settings.mapEditorBgmCode, gameConfig) ?? "--")
        : "--";

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSceneBgmSettingsPanel"
            scope="route"
            layer={10}
            containerClassName="z-[31]"
            size="md"
            title={`${t(Lang_TextType.TextType.B1286)} · ${t(Lang_TextType.TextType.B1287)}`}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <Button variant="primary" sfx="neutral" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div data-sound-scene-section="true" className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-primary">
                        <Music className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                        <span>{t(Lang_TextType.TextType.B1288)}</span>
                    </span>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={gameConfig == null}
                        data-scene-bgm="lobby"
                        onClick={() => handleChooseSceneBgm("lobby")}
                        className="max-w-full"
                    >
                        <span className="truncate">{lobbyBgmName}</span>
                    </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-primary">
                        <Music className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                        <span>{t(Lang_TextType.TextType.B0271)}</span>
                    </span>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={gameConfig == null}
                        data-scene-bgm="mapEditor"
                        onClick={() => handleChooseSceneBgm("mapEditor")}
                        className="max-w-full"
                    >
                        <span className="truncate">{mapEditorBgmName}</span>
                    </Button>
                </div>
            </div>
        </AdaptiveOverlay>
    );
}
