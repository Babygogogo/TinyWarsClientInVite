import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import {
    Helpers_AppEnv,
    Lang_TextType,
    LocalData_Storage,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";

export interface ApkScreenOrientationModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

const ORIENTATION_OPTIONS = [
    { value: 0, labelKey: Lang_TextType.TextType.B0377 },
    { value: 1, labelKey: Lang_TextType.TextType.B0419 },
    { value: 2, labelKey: Lang_TextType.TextType.B0591 },
    { value: 3, labelKey: Lang_TextType.TextType.B0597 },
] as const;

export function ApkScreenOrientationModal({ open, onClose }: ApkScreenOrientationModalProps) {
    const { t } = useLang();
    const [selectedOrientation, setSelectedOrientation] = useState<number>(0);

    useEffect(() => {
        if (!open) {
            return;
        }
        const inject = Helpers_AppEnv.getApkBridge();
        if (inject == null) {
            return;
        }
        try {
            setSelectedOrientation(inject.getScreenOrientation());
        } catch {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0840);
            onClose();
        }
    }, [open, onClose]);

    const handleConfirm = (): void => {
        const inject = Helpers_AppEnv.getApkBridge();
        if (inject == null) {
            onClose();
            return;
        }
        try {
            LocalData_Storage.setScreenRotation(selectedOrientation);
            inject.setScreenOrientation(selectedOrientation);
            onClose();
        } catch {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0841);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="ApkScreenOrientationModal"
            scope="route"
            size="sm"
            title={t(Lang_TextType.TextType.B0159)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button variant="secondary" sfx="cancel" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button variant="primary" sfx="confirm" onClick={handleConfirm}>
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t(Lang_TextType.TextType.B0159)}>
                {ORIENTATION_OPTIONS.map(option => {
                    const isSelected = selectedOrientation === option.value;
                    return (
                        <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => setSelectedOrientation(option.value)}
                            className={cn(
                                "flex min-h-[var(--tw-control-height-md)] cursor-pointer items-center justify-between gap-2 rounded-control border px-3 py-2 text-left text-sm transition-colors duration-[var(--tw-duration-fast)]",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                isSelected
                                    ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                    : "border-border-default bg-surface-2 text-text-secondary hover:border-border-strong hover:text-text-primary",
                            )}
                        >
                            <span>{t(option.labelKey)}</span>
                            {isSelected && <Check className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                        </button>
                    );
                })}
            </div>
        </AdaptiveOverlay>
    );
}
