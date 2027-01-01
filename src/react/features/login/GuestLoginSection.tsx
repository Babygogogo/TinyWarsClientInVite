import {
    AlertTriangle,
    ArrowUpCircle,
    Check,
    KeyRound,
    ShieldCheck,
    UserRound,
    Zap,
} from "lucide-react";
import { Lang_TextType } from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";

export interface GuestLoginSectionProps {
    readonly compact?: boolean;
    readonly isPortraitMobile?: boolean;
    readonly isSubmitting: boolean;
    readonly onGuestLogin: () => void;
}

export function GuestLoginSection({
    compact = false,
    isPortraitMobile = false,
    isSubmitting,
    onGuestLogin,
}: GuestLoginSectionProps) {
    const { t } = useLang();
    const cellPadClass = compact
        ? "px-2.5 py-1 text-xs leading-snug"
        : (isPortraitMobile ? "px-2.5 py-1.5 text-xs leading-snug" : "px-3 py-2 text-[13px] leading-snug");

    return (
        <div
            data-login-guest-panel="true"
            className={cn(
                "flex flex-col",
                compact ? "gap-1.5" : (isPortraitMobile ? "gap-2.5" : "gap-3"),
            )}
        >
            <div className="overflow-hidden rounded-control border border-border-default bg-surface-2/50">
                <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                        <tr className="border-b border-border-default bg-surface-2">
                            <th
                                scope="col"
                                className={cn("w-1/2 border-r border-border-subtle font-semibold text-accent-gold", cellPadClass)}
                            >
                                <span className="inline-flex items-center gap-1.5">
                                    <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.GuestAccountBadge)}</span>
                                </span>
                            </th>
                            <th
                                scope="col"
                                className={cn("w-1/2 font-semibold text-status-success", cellPadClass)}
                            >
                                <span className="inline-flex items-center gap-1.5">
                                    <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.FormalAccount)}</span>
                                </span>
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                        <tr>
                            <td className={cn("border-r border-border-subtle align-top text-text-primary", cellPadClass)}>
                                <span className="flex items-start gap-1.5">
                                    <Zap className="mt-0.5 size-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.GuestCompareFastEntry)}</span>
                                </span>
                            </td>
                            <td className={cn("align-top text-text-primary", cellPadClass)}>
                                <span className="flex items-start gap-1.5">
                                    <KeyRound className="mt-0.5 size-3.5 shrink-0 text-focus-ring" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.FormalCompareAccountLogin)}</span>
                                </span>
                            </td>
                        </tr>
                        <tr>
                            <td className={cn("border-r border-border-subtle align-top text-text-primary", cellPadClass)}>
                                <span className="flex items-start gap-1.5">
                                    <Check className="mt-0.5 size-3.5 shrink-0 text-status-success" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.AccountCompareFullGameplay)}</span>
                                </span>
                            </td>
                            <td className={cn("align-top text-text-primary", cellPadClass)}>
                                <span className="flex items-start gap-1.5">
                                    <Check className="mt-0.5 size-3.5 shrink-0 text-status-success" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.AccountCompareFullGameplay)}</span>
                                </span>
                            </td>
                        </tr>
                        <tr>
                            <td className={cn("border-r border-border-subtle bg-status-warning-subtle align-top text-text-primary", cellPadClass)}>
                                <span className="flex items-start gap-1.5">
                                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-status-warning" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.GuestCompareBrowserOnly)}</span>
                                </span>
                            </td>
                            <td className={cn("align-top text-text-primary", cellPadClass)}>
                                <span className="flex items-start gap-1.5">
                                    <Check className="mt-0.5 size-3.5 shrink-0 text-status-success" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.FormalCompareCrossDevice)}</span>
                                </span>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div
                className={cn(
                    "flex items-start gap-1.5 rounded-control border border-accent-gold-border bg-accent-gold-subtle text-text-primary",
                    compact ? "px-2.5 py-1 text-xs leading-snug" : "px-3 py-1.5 text-xs leading-snug",
                )}
            >
                <ArrowUpCircle className="mt-0.5 size-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                <span>{t(Lang_TextType.TextType.GuestUpgradeAnytimeNote)}</span>
            </div>

            <div className={compact ? "mt-0.5" : "mt-1"}>
                <Button
                    type="button"
                    variant="primary"
                    size={compact ? "md" : "lg"}
                    sfx="confirm"
                    loading={isSubmitting}
                    leftIcon={<UserRound className="size-4" aria-hidden="true" />}
                    onClick={onGuestLogin}
                    className="w-full"
                >
                    {t(Lang_TextType.TextType.GuestLoginAction)}
                </Button>
            </div>
        </div>
    );
}
