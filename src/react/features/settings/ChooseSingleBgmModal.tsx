import { useEffect, useMemo, useState } from "react";
import { Check, HelpCircle, Music, Search, X } from "lucide-react";
import {
    Lang_TextType,
    Lang_Utils,
    Sounds_SoundPlayer,
    Sounds_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { Input } from "../../primitives/Input.tsx";
import { cn } from "../../utils/cn.ts";
import type { ChooseBgmRequest } from "./settingsSliceStore.ts";

const _playbackAdapter = {
    getSnapshot: () => Sounds_SoundPlayer.getPlaybackSnapshot(),
    subscribe: (listener: (snapshot: Sounds_SoundPlayer.AudioPlaybackSnapshot) => void) => (
        Sounds_SoundPlayer.subscribePlayback(listener)
    ),
};

function _splitBgmName(rawName: string): { readonly name: string; readonly tag: string | null } {
    const idx = rawName.lastIndexOf("(");
    if (idx >= 0 && rawName.endsWith(")")) {
        return {
            name: rawName.slice(0, idx).trim(),
            tag: rawName.slice(idx + 1, rawName.length - 1).trim(),
        };
    }
    return { name: rawName, tag: null };
}

export interface ChooseSingleBgmModalProps {
    readonly request: ChooseBgmRequest | null;
    readonly onClose: () => void;
}

export function ChooseSingleBgmModal({ request, onClose }: ChooseSingleBgmModalProps) {
    const playingBgmCode = useExternalStoreSelector(_playbackAdapter, s => s.playingBgmCode);
    const { t, languageType } = useLang();

    const [filterText, setFilterText] = useState("");
    const [selectedBgmCode, setSelectedBgmCode] = useState<number | null>(null);

    useEffect(() => {
        if (request == null) {
            setFilterText("");
            setSelectedBgmCode(null);
            return;
        }
        setFilterText("");
        setSelectedBgmCode(request.currentBgmCode ?? Sounds_SoundPlayer.getPlayingBgmCode());
    }, [request]);

    const tracks = useMemo(() => {
        if (request == null) {
            return [];
        }
        void languageType;
        const normalizedFilter = filterText.trim().toLocaleLowerCase();
        const result: Array<{ readonly bgmCode: number; readonly name: string; readonly tag: string | null }> = [];
        for (const bgmCode of Sounds_Utils.getAllBgmCodeArray()) {
            const fullName = Lang_Utils.getBgmSfxName(bgmCode, request.gameConfig) ?? "";
            if ((normalizedFilter.length > 0) && (!fullName.toLocaleLowerCase().includes(normalizedFilter))) {
                continue;
            }
            const parts = _splitBgmName(fullName || `--`);
            result.push({
                bgmCode,
                name: parts.name,
                tag: parts.tag,
            });
        }
        return result;
    }, [request, filterText, languageType]);

    const handleCancel = (): void => {
        request?.callbackOnCancel?.();
        onClose();
    };

    const handleConfirm = (bgmCode?: number): void => {
        if (request == null) {
            onClose();
            return;
        }
        const targetCode = bgmCode ?? selectedBgmCode ?? Sounds_SoundPlayer.getPlayingBgmCode();
        onClose();
        request.callbackOnConfirm(targetCode);
    };

    const ongoingName = request != null
        ? (Lang_Utils.getBgmSfxName(playingBgmCode, request.gameConfig) ?? "----")
        : "----";

    return (
        <AdaptiveOverlay
            open={request != null}
            onClose={handleCancel}
            panelId="SoundsChooseSingleBgmPanel"
            scope="route"
            layer={20}
            containerClassName="z-[32]"
            size="md"
            title={t(Lang_TextType.TextType.B0541)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
            footer={(
                <>
                    <Button variant="secondary" sfx="cancel" onClick={handleCancel}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        variant="primary"
                        sfx="confirm"
                        disabled={selectedBgmCode == null}
                        onClick={() => handleConfirm()}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex shrink-0 flex-col gap-2">
                <div className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-1.5">
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                        <Music className="size-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                        <span className="shrink-0 text-text-muted">{t(Lang_TextType.TextType.B1281)}</span>
                        <span className="truncate font-medium text-text-primary">{ongoingName}</span>
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t(Lang_TextType.TextType.B0143)}
                        title={t(Lang_TextType.TextType.B0143)}
                        onClick={() => {
                            UiBridges_AppUiBridge.showHelp({
                                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0820),
                            });
                        }}
                        className="size-7 min-h-0 min-w-0 shrink-0"
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                </div>

                <Input
                    value={filterText}
                    placeholder={t(Lang_TextType.TextType.B0132)}
                    leftSlot={<Search className="size-4" aria-hidden="true" />}
                    rightSlot={filterText.length > 0 ? (
                        <button
                            type="button"
                            aria-label={t(Lang_TextType.TextType.B0154)}
                            onClick={() => setFilterText("")}
                            className="inline-flex cursor-pointer items-center justify-center rounded-control p-0.5 text-text-muted hover:text-text-primary"
                        >
                            <X className="size-3.5" aria-hidden="true" />
                        </button>
                    ) : undefined}
                    onChange={event => setFilterText(event.target.value)}
                />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto rounded-control border border-border-subtle bg-surface-1 p-1.5">
                {tracks.length === 0 ? (
                    <EmptyState
                        icon={<Music className="size-5" aria-hidden="true" />}
                        title={t(Lang_TextType.TextType.B0278)}
                    />
                ) : (
                    <div className="flex flex-col gap-1" role="listbox" aria-label={t(Lang_TextType.TextType.B0541)}>
                        {tracks.map(track => {
                            const isSelected = selectedBgmCode === track.bgmCode;
                            return (
                                <button
                                    key={track.bgmCode}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    data-bgm-code={track.bgmCode}
                                    onClick={() => {
                                        setSelectedBgmCode(track.bgmCode);
                                        Sounds_SoundPlayer.playBgm(track.bgmCode);
                                    }}
                                    onDoubleClick={() => {
                                        handleConfirm(track.bgmCode);
                                    }}
                                    className={cn(
                                        "flex min-h-[var(--tw-control-height-md)] w-full cursor-pointer items-center justify-between gap-2 rounded-control border px-2.5 py-1.5 text-left text-[13px]",
                                        "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                        isSelected
                                            ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                            : "border-transparent bg-surface-2/60 text-text-secondary hover:border-border-default hover:bg-surface-2 hover:text-text-primary",
                                    )}
                                >
                                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                                        <span className="break-words font-medium leading-snug">{track.name}</span>
                                        {track.tag != null && track.tag.length > 0 && (
                                            <Badge variant="neutral" size="sm">
                                                {track.tag}
                                            </Badge>
                                        )}
                                    </span>
                                    {isSelected && <Check className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </AdaptiveOverlay>
    );
}
