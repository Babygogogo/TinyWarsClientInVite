import { useEffect, useMemo, useState } from "react";
import { Award, Check, HelpCircle } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    Helpers_ImageSource,
    Lang_TextType,
    Lang_Utils,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Proxy,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

function _formatTimestamp(timestamp: number): string {
    const datePart = Lang_Utils.getTimestampShortText(timestamp, { hour: false, minute: false, second: false });
    const timePart = Lang_Utils.getTimestampShortText(timestamp, { year: false, month: false, date: false });
    return `${datePart} ${timePart}`;
}

export interface MedalPickerModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function MedalPickerModal({ open, onClose }: MedalPickerModalProps) {
    const ownMedalArray = useExternalStoreSelector(_authStoreAdapter, s => s.profile.ownMedalArray);
    const showMedalIdArray = useExternalStoreSelector(_authStoreAdapter, s => s.profile.showMedalIdArray);
    const { t } = useLang();

    const currentShowMedalId = showMedalIdArray[0] ?? null;
    const [selectedMedalId, setSelectedMedalId] = useState<number | null>(currentShowMedalId);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (open) {
            setSelectedMedalId(currentShowMedalId);
        }
    }, [open, currentShowMedalId]);

    const activeMedals = useMemo(() => {
        if (!open) {
            return [];
        }
        const now = Timer_TimerModel.getServerTimestamp();
        return ownMedalArray.filter(m => (m.expireTimestamp == null) || (m.expireTimestamp >= now));
    }, [open, ownMedalArray]);

    const selectedMedalInfo = selectedMedalId != null
        ? (activeMedals.find(m => m.medalId === selectedMedalId) ?? null)
        : null;

    const handleConfirm = async (): Promise<void> => {
        if (isSaving) {
            return;
        }
        if (selectedMedalId === currentShowMedalId) {
            onClose();
            return;
        }
        setIsSaving(true);
        try {
            const payload = selectedMedalId != null ? [selectedMedalId] : [];
            const res = await Users_Proxy.reqUserSetShowMedalIdArray(payload);
            if (res.ok) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                onClose();
            }
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserMedalPanel"
            scope="route"
            layer={10}
            size="lg"
            title={t(Lang_TextType.TextType.B1018)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
            footer={(
                <>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        leftIcon={<HelpCircle className="size-4" aria-hidden="true" />}
                        onClick={() => {
                            UiBridges_AppUiBridge.showHelp({
                                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0402),
                            });
                        }}
                        className="mr-auto"
                    >
                        {t(Lang_TextType.TextType.B0143)}
                    </Button>
                    <Button variant="secondary" sfx="cancel" disabled={isSaving} onClick={onClose}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        variant="primary"
                        sfx="confirm"
                        loading={isSaving}
                        onClick={() => {
                            void handleConfirm();
                        }}
                    >
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="min-h-0 flex-1 overflow-y-auto rounded-control border border-border-subtle bg-surface-1 p-2">
                {activeMedals.length === 0 ? (
                    <EmptyState
                        icon={<Award className="size-5" aria-hidden="true" />}
                        title={t(Lang_TextType.TextType.A0401)}
                    />
                ) : (
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                        {activeMedals.map(medal => {
                            const isSelected = selectedMedalId === medal.medalId;
                            return (
                                <button
                                    key={medal.medalId}
                                    type="button"
                                    aria-pressed={isSelected}
                                    data-medal-id={medal.medalId}
                                    onClick={() => {
                                        setSelectedMedalId(prev => prev === medal.medalId ? null : medal.medalId);
                                    }}
                                    className={cn(
                                        "relative flex cursor-pointer items-center justify-center rounded-control border p-1.5",
                                        "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                        isSelected
                                            ? "border-accent-gold-border bg-accent-gold-subtle"
                                            : "border-border-subtle bg-surface-2 hover:border-border-strong",
                                    )}
                                >
                                    <span className="inline-flex size-12 items-center justify-center">
                                        <SpriteIcon
                                            spriteKey={Helpers_ImageSource.getMedal(medal.medalId)}
                                            width={36}
                                            height={36}
                                        />
                                    </span>
                                    {isSelected && (
                                        <span className="absolute right-1 top-1 inline-flex size-4 items-center justify-center rounded-full bg-accent-gold text-surface-0">
                                            <Check className="size-3" aria-hidden="true" />
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {selectedMedalInfo != null && (
                <div className="flex shrink-0 flex-col gap-2 rounded-control border border-border-default bg-surface-2 p-3">
                    <div className="flex items-start gap-2.5">
                        <SpriteIcon
                            spriteKey={Helpers_ImageSource.getMedal(selectedMedalInfo.medalId)}
                            width={36}
                            height={36}
                            className="shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-accent-gold">
                                {t(Lang_TextType.TextType.B1019)}
                            </div>
                            <p className="mt-0.5 text-[13px] leading-snug text-text-primary">
                                {(() => {
                                    try {
                                        return Lang_Utils.getMedalDesc(selectedMedalInfo.medalId) ?? "--";
                                    } catch {
                                        return "--";
                                    }
                                })()}
                            </p>
                        </div>
                    </div>
                    <div className="tw-tabular flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-text-secondary">
                        <span>{`${t(Lang_TextType.TextType.B1020)}: ${_formatTimestamp(selectedMedalInfo.obtainTimestamp)}`}</span>
                        <span>
                            {`${t(Lang_TextType.TextType.B1021)}: ${selectedMedalInfo.expireTimestamp != null ? _formatTimestamp(selectedMedalInfo.expireTimestamp) : "--"}`}
                        </span>
                    </div>
                </div>
            )}
        </AdaptiveOverlay>
    );
}
