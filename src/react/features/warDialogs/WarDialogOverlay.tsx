import {
    AuxiliaryTypes_ExternalStore,
    GridMarks_Constants,
    Lang_TextType,
    UiBridges_CanvasSurfaceBridge,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay, type AdaptiveOverlayProps } from "../../primitives/BottomSheet.tsx";
import { cn } from "../../utils/cn.ts";

export const WAR_DIALOG_Z_BASE = "z-30";
export const WAR_DIALOG_Z_CHILD = "z-[31]";
export const WAR_DIALOG_Z_NESTED = "z-[32]";
export const WAR_DIALOG_Z_PICKER = "z-[33]";
export const WAR_DIALOG_Z_SUB_STATS = "z-[34]";

const _canvasSurfaceStoreAdapter = {
    getSnapshot: () => UiBridges_CanvasSurfaceBridge.getSnapshot(),
    subscribe: (listener: UiBridges_CanvasSurfaceBridge.CanvasSurfaceListener) => (
        UiBridges_CanvasSurfaceBridge.subscribe(listener)
    ),
};

export function useHasActiveLegacyModal(): boolean {
    return useExternalStoreSelector(
        _canvasSurfaceStoreAdapter,
        s => s.activeLegacyModalPanelIds.length > 0,
    );
}

export interface WarDialogOverlayProps extends Omit<AdaptiveOverlayProps, "containerClassName"> {
    readonly zClassName?: string;
}

export function WarDialogOverlay({
    zClassName = WAR_DIALOG_Z_BASE,
    blocking = true,
    scope = "route",
    dismissibleByEscape = true,
    closeOnScrimClick = true,
    showCloseButton = true,
    closeButtonLabel,
    ...rest
}: WarDialogOverlayProps) {
    const { t } = useLang();
    const hasLegacyModal = useHasActiveLegacyModal();

    return (
        <AdaptiveOverlay
            {...rest}
            scope={scope}
            blocking={blocking && !hasLegacyModal}
            dismissibleByEscape={dismissibleByEscape}
            closeOnScrimClick={closeOnScrimClick}
            showCloseButton={showCloseButton}
            closeButtonLabel={closeButtonLabel ?? t(Lang_TextType.TextType.B0204)}
            containerClassName={cn(
                zClassName,
                hasLegacyModal && "invisible pointer-events-none",
            )}
        />
    );
}

const _markTypeStore = AuxiliaryTypes_ExternalStore.createExternalStore<number>(
    GridMarks_Constants.TypeId.MinMarkTypeId,
);

export function useWarDialogSelectedMarkType(): number {
    return useExternalStoreSelector(_markTypeStore, value => value);
}

export function setWarDialogSelectedMarkType(markTypeId: number): void {
    _markTypeStore.update(() => markTypeId);
}

export function resetWarDialogSelectedMarkTypeForTest(): void {
    _markTypeStore.reset(true);
}
