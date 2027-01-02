import { useEffect, useState } from "react";
import { Music, RotateCcw } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    GameConfigs_Provider,
    type GameConfigs_GameConfig,
    Helpers_ImageSource,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    Users_Proxy,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { CoCategoryPickerModal } from "./CoCategoryPickerModal.tsx";
import { openChooseSingleBgmModal } from "./settingsSliceStore.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export interface CoBgmSettingsModalProps {
    readonly open: boolean;
    readonly gameConfig?: GameConfigs_GameConfig.GameConfig | null;
    readonly onClose: () => void;
}

export function CoBgmSettingsModal({ open, gameConfig: gameConfigProp, onClose }: CoBgmSettingsModalProps) {
    const coBgmSettings = useExternalStoreSelector(_authStoreAdapter, s => s.settings.coBgmSettings);
    const { t } = useLang();

    const [loadedConfig, setLoadedConfig] = useState<GameConfigs_GameConfig.GameConfig | null>(null);
    const [selectedCoCategoryId, setSelectedCoCategoryId] = useState<number | null>(null);
    const [coPickerOpen, setCoPickerOpen] = useState(false);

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

    useEffect(() => {
        if (!open) {
            setCoPickerOpen(false);
            return;
        }
        if (gameConfig != null) {
            const enabledIds = gameConfig.getAllEnabledCoCategoryIdArray();
            setSelectedCoCategoryId(prev => (
                prev != null && enabledIds.includes(prev) ? prev : (enabledIds[0] ?? null)
            ));
        }
    }, [open, gameConfig]);

    const coCategoryCfg = (gameConfig != null && selectedCoCategoryId != null)
        ? gameConfig.getCoCategoryCfg(selectedCoCategoryId)
        : null;
    const coId = (gameConfig != null && selectedCoCategoryId != null)
        ? gameConfig.getCoIdByCategoryId(selectedCoCategoryId)
        : null;
    const coEyeKey = (gameConfig != null && coId != null)
        ? Helpers_ImageSource.getCoEye(gameConfig, coId, true)
        : null;

    const customCoBgm = selectedCoCategoryId != null
        ? coBgmSettings.find(v => v.coCategoryId === selectedCoCategoryId)?.bgmCodeArray
        : undefined;
    const effectiveCoBgmArray: readonly number[] = customCoBgm ?? (coCategoryCfg?.getBgmCodeArray() ?? []);

    const handleChooseCoBgm = (slotIndex: 0 | 1 | 2): void => {
        if ((gameConfig == null) || (selectedCoCategoryId == null)) {
            return;
        }
        const currentBgmCode = effectiveCoBgmArray[slotIndex];
        openChooseSingleBgmModal({
            gameConfig,
            currentBgmCode,
            callbackOnConfirm: newBgmCode => {
                const nextArray = [
                    slotIndex === 0 ? newBgmCode : (effectiveCoBgmArray[0] ?? 0),
                    slotIndex === 1 ? newBgmCode : (effectiveCoBgmArray[1] ?? 0),
                    slotIndex === 2 ? newBgmCode : (effectiveCoBgmArray[2] ?? 0),
                ];
                void Users_Proxy.reqUserSetCoBgmSettings(selectedCoCategoryId, nextArray).then(res => {
                    if (res.ok) {
                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                    }
                });
            },
        });
    };

    const handleResetCoBgm = (): void => {
        if (selectedCoCategoryId == null) {
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            callback: () => {
                void Users_Proxy.reqUserSetCoBgmSettings(selectedCoCategoryId, null).then(res => {
                    if (res.ok) {
                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                    }
                });
            },
        });
    };

    return (
        <>
            <AdaptiveOverlay
                open={open}
                onClose={onClose}
                panelId="UserSetCoBgmSettingsPanel"
                scope="route"
                layer={10}
                containerClassName="z-[31]"
                size="md"
                title={t(Lang_TextType.TextType.B0992)}
                closeButtonLabel={t(Lang_TextType.TextType.B0204)}
                footer={(
                    <>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            leftIcon={<RotateCcw className="size-3.5" aria-hidden="true" />}
                            disabled={selectedCoCategoryId == null}
                            onClick={handleResetCoBgm}
                            className="mr-auto"
                        >
                            {t(Lang_TextType.TextType.B0567)}
                        </Button>
                        <Button variant="primary" sfx="neutral" onClick={onClose}>
                            {t(Lang_TextType.TextType.B0204)}
                        </Button>
                    </>
                )}
            >
                <div data-sound-co-section="true" className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                            {coEyeKey != null && (
                                <SpriteIcon
                                    spriteKey={coEyeKey}
                                    width={40}
                                    height={26}
                                    pixelated={false}
                                    className="shrink-0 rounded-control border border-border-subtle bg-surface-0"
                                />
                            )}
                            <span className="truncate text-sm font-medium text-text-primary">
                                {coCategoryCfg?.getName() ?? "--"}
                            </span>
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={gameConfig == null}
                            data-co-bgm-choose-co="true"
                            onClick={() => setCoPickerOpen(true)}
                        >
                            {t(Lang_TextType.TextType.B0425)}
                        </Button>
                    </div>

                    <div className="flex flex-col gap-2">
                        {([
                            { idx: 0 as const, label: t(Lang_TextType.TextType.B0576) },
                            { idx: 1 as const, label: t(Lang_TextType.TextType.B0577) },
                            { idx: 2 as const, label: t(Lang_TextType.TextType.B0578) },
                        ]).map(slot => {
                            const bgmName = gameConfig != null
                                ? (Lang_Utils.getBgmSfxName(effectiveCoBgmArray[slot.idx], gameConfig) ?? "--")
                                : "--";
                            return (
                                <div
                                    key={slot.idx}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2"
                                >
                                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary">
                                        <Music className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                                        <span>{slot.label}</span>
                                    </span>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        disabled={gameConfig == null || selectedCoCategoryId == null}
                                        data-co-bgm-slot={slot.idx}
                                        onClick={() => handleChooseCoBgm(slot.idx)}
                                        className="max-w-full"
                                    >
                                        <span className="truncate">{bgmName}</span>
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </AdaptiveOverlay>

            <CoCategoryPickerModal
                open={open && coPickerOpen}
                gameConfig={gameConfig}
                currentCoCategoryId={selectedCoCategoryId}
                onSelect={id => setSelectedCoCategoryId(id)}
                onClose={() => setCoPickerOpen(false)}
            />
        </>
    );
}
