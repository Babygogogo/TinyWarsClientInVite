import { ZoomIn } from "lucide-react";
import { Lang_TextType } from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Modal } from "../../primitives/Modal.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";
import { playUiSfx } from "../../utils/sfx.ts";

export interface CoBustThumbnailButtonProps {
    readonly bustKey: string;
    readonly coName: string;
    readonly size: 64 | 80;
    readonly onClick: () => void;
    readonly className?: string;
}

export function CoBustThumbnailButton({
    bustKey,
    coName,
    size,
    onClick,
    className,
}: CoBustThumbnailButtonProps) {
    return (
        <button
            type="button"
            data-co-bust-trigger="true"
            data-bust-size={size}
            aria-label={coName}
            title={coName}
            onClick={() => {
                playUiSfx("neutral");
                onClick();
            }}
            className={cn(
                "group relative flex shrink-0 cursor-pointer items-end justify-center overflow-hidden rounded-control border border-border-subtle bg-surface-0",
                "transition-colors duration-[var(--tw-duration-fast)] hover:border-accent-gold-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                size === 64 ? "h-16 w-16" : "h-20 w-20",
                className,
            )}
        >
            <SpriteIcon
                spriteKey={bustKey}
                width={size}
                height={size}
                pixelated={false}
                className="border-0 bg-transparent"
            />
            <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0.5 bottom-0.5 inline-flex size-4 items-center justify-center rounded-control bg-surface-3/85 text-text-muted transition-colors duration-[var(--tw-duration-fast)] group-hover:text-accent-gold"
            >
                <ZoomIn className="size-3" />
            </span>
        </button>
    );
}

export interface CoBustPreviewModalProps {
    readonly open: boolean;
    readonly bustKey: string | null;
    readonly coId: number;
    readonly coName: string;
    readonly onClose: () => void;
}

export function CoBustPreviewModal({
    open,
    bustKey,
    coId,
    coName,
    onClose,
}: CoBustPreviewModalProps) {
    const { t } = useLang();
    const { width, height, mode } = useViewportMode();

    if (bustKey == null) {
        return null;
    }

    const isShortLandscape = mode === "mobileLandscapeShort";
    const previewWidth = Math.min(360, Math.max(160, width - 96));
    const previewHeight = Math.min(450, Math.max(160, height - (isShortLandscape ? 120 : 180)));

    return (
        <Modal
            open={open}
            onClose={onClose}
            panelId="CommonCoBustPreviewPanel"
            scope="route"
            layer={25}
            containerClassName="z-[34]"
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            title={(
                <span className="inline-flex min-w-0 flex-wrap items-baseline gap-1.5">
                    <span className="truncate">{coName}</span>
                    <span className="tw-tabular font-mono text-xs font-normal text-text-muted">{`#${coId}`}</span>
                </span>
            )}
            className="w-auto min-w-[min(18rem,calc(100vw-1.5rem))] max-w-[min(26rem,calc(100vw-1.5rem))]"
            bodyClassName="flex items-center justify-center overflow-hidden"
        >
            <div
                data-co-bust-preview-frame="true"
                className="flex items-end justify-center overflow-hidden rounded-control border border-border-subtle bg-surface-0 p-2"
            >
                <SpriteIcon
                    spriteKey={bustKey}
                    width={previewWidth}
                    height={previewHeight}
                    pixelated={false}
                    alt={coName}
                    className="border-0 bg-transparent"
                />
            </div>
        </Modal>
    );
}
