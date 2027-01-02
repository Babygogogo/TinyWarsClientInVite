import { useEffect, useState } from "react";
import { Check, Download, ExternalLink, HelpCircle } from "lucide-react";
import {
    GameVersions_Constants,
    GameVersions_Utils,
    Helpers_AppEnv,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { getOverlayHeaderIconButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { cn } from "../../utils/cn.ts";

const GAME_VERSION_LIST: readonly GameVersions_Constants.TypeName[] = [
    GameVersions_Constants.TypeName.Legacy,
    GameVersions_Constants.TypeName.Test,
    GameVersions_Constants.TypeName.Dor,
    GameVersions_Constants.TypeName.Trilogy,
    GameVersions_Constants.TypeName.TinyWars2,
];

function _getDownloadFilename(version: GameVersions_Constants.TypeName): string | null {
    switch (version) {
        case GameVersions_Constants.TypeName.Legacy:
            return "TinyWars_Classic_Landscape.apk";
        case GameVersions_Constants.TypeName.Test:
            return "TinyWars_Experimental_Landscape.apk";
        case GameVersions_Constants.TypeName.Dor:
            return "TinyWars_DoR_Landscape.apk";
        case GameVersions_Constants.TypeName.Trilogy:
            return "TinyWars_Trilogy_Landscape.apk";
        case GameVersions_Constants.TypeName.TinyWars2:
            return "TinyWars2_Landscape.apk";
        default:
            return null;
    }
}

function _triggerApkDownload(filename: string): void {
    const link = document.createElement("a");
    link.href = `https://tinywars.online/game/legacy/file/${filename}`;
    link.click();
}

export interface ChangeVersionModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

function _safeGameVersionName(version: GameVersions_Constants.TypeName): string {
    try {
        return Lang_Utils.getGameVersionName(version) || version;
    } catch {
        return version;
    }
}

function _safeGameVersionDesc(version: GameVersions_Constants.TypeName): string {
    try {
        return Lang_Utils.getGameVersionDesc(version) || "";
    } catch {
        return "";
    }
}

export function ChangeVersionModal({ open, onClose }: ChangeVersionModalProps) {
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const currentVersion = Helpers_AppEnv.getGameVersion();
    const [selectedVersion, setSelectedVersion] = useState<GameVersions_Constants.TypeName>(currentVersion);

    useEffect(() => {
        if (open) {
            setSelectedVersion(Helpers_AppEnv.getGameVersion());
        }
    }, [open]);

    if (!open) {
        return null;
    }

    const handleSwitch = (): void => {
        if (selectedVersion === currentVersion) {
            onClose();
            return;
        }
        const url = GameVersions_Utils.getGameEssentialConfig(selectedVersion)?.clientUrl;
        if (url != null && typeof window !== "undefined" && typeof window.open === "function") {
            window.open(url);
        }
        onClose();
    };

    const handleDownloadApk = (): void => {
        const filename = _getDownloadFilename(selectedVersion);
        if (filename == null) {
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0555),
            callback: () => {
                _triggerApkDownload(filename);
                onClose();
            },
        });
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonChangeVersionPanel"
            scope="route"
            layer={10}
            containerClassName="z-[31]"
            size="md"
            title={t(Lang_TextType.TextType.B1277)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            headerActions={(
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t(Lang_TextType.TextType.B0143)}
                    title={t(Lang_TextType.TextType.B0143)}
                    onClick={() => {
                        UiBridges_AppUiBridge.showHelp({
                            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0219),
                        });
                    }}
                    className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                >
                    <HelpCircle className="size-4" aria-hidden="true" />
                </Button>
            )}
            footer={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<Download className="size-4" aria-hidden="true" />}
                        onClick={handleDownloadApk}
                    >
                        {t(Lang_TextType.TextType.B1179)}
                    </Button>
                    <Button type="button" variant="secondary" sfx="cancel" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        sfx="confirm"
                        disabled={selectedVersion === currentVersion}
                        rightIcon={<ExternalLink className="size-3.5" aria-hidden="true" />}
                        onClick={handleSwitch}
                    >
                        {t(Lang_TextType.TextType.B0520)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t(Lang_TextType.TextType.B1277)}>
                {GAME_VERSION_LIST.map(version => {
                    const isSelected = selectedVersion === version;
                    const isCurrent = currentVersion === version;
                    const name = _safeGameVersionName(version);
                    const desc = _safeGameVersionDesc(version);
                    return (
                        <button
                            key={version}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            data-game-version={version}
                            onClick={() => setSelectedVersion(version)}
                            className={cn(
                                "flex w-full cursor-pointer flex-col rounded-control border px-3 py-2.5 text-left",
                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                isSelected
                                    ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                    : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-strong hover:text-text-primary",
                            )}
                        >
                            <div className="flex w-full items-start justify-between gap-2">
                                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                    <span className="text-sm font-semibold text-text-primary">{name}</span>
                                    {isCurrent && (
                                        <Badge variant="success" size="sm">
                                            {t(Lang_TextType.TextType.B0623)}
                                        </Badge>
                                    )}
                                </div>
                                <Check
                                    data-selected-check={isSelected ? "true" : "false"}
                                    className={cn(
                                        "mt-0.5 size-4 shrink-0 text-accent-gold",
                                        !isSelected && "invisible",
                                    )}
                                    aria-hidden="true"
                                />
                            </div>
                            {desc.length > 0 && (
                                <p className="mt-1 w-full whitespace-pre-line text-xs leading-snug text-text-secondary">
                                    {desc}
                                </p>
                            )}
                        </button>
                    );
                })}
            </div>
        </AdaptiveOverlay>
    );
}
