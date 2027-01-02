import { useState, type ReactNode } from "react";
import { HelpCircle, Trash2 } from "lucide-react";
import {
    Graphics_Constants,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../internal.ts";
import { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { Badge, Button, Input, Modal, Textarea, showToast } from "../primitives/index.ts";
import {
    reactAppUiBridge,
    type ActiveInputEntry,
    type ReactAppUiBridgeController,
} from "./ReactAppUiBridge.ts";
import { APP_GLOBAL_SLICE_ID, useIsSliceEnabled } from "./ReactPanelRegistry.ts";

function _safeCallText(fn: (() => string) | undefined, fallback: string): string {
    if (fn == null) {
        return fallback;
    }
    try {
        const value = fn();
        return (typeof value === "string") && (value.length > 0) ? value : fallback;
    } catch {
        return fallback;
    }
}

function _buildRestrictRegex(restrict: string | null | undefined): RegExp | null {
    if ((restrict == null) || (restrict.length === 0)) {
        return null;
    }
    try {
        return new RegExp(`^[${restrict}]*$`);
    } catch {
        return null;
    }
}

function _clampInt(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, Math.trunc(value)));
}

function _formatDays(seconds: number): string {
    return `${(seconds / 86400).toFixed(2)}d`;
}

function _safeFormatDuration(seconds: number): string {
    try {
        return Lang_Utils.getTimeDurationText2(seconds);
    } catch {
        return `${seconds}s`;
    }
}

function _safeLanguageName(languageType: number): string {
    try {
        return Lang_Utils.getLanguageTypeName(languageType) ?? String(languageType);
    } catch {
        return String(languageType);
    }
}

interface TextInputDialogProps {
    readonly entry: Extract<ActiveInputEntry, { kind: "text" }>;
    readonly controller: ReactAppUiBridgeController;
}

function TextInputDialog({ entry, controller }: TextInputDialogProps) {
    const { t } = useLang();
    const { id, options } = entry;
    const [value, setValue] = useState(options.currentValue ?? "");
    const [errorText, setErrorText] = useState<string | null>(null);
    const restrictRegex = _buildRestrictRegex(options.charRestrict);

    const handleChange = (raw: string): void => {
        const truncated = options.maxChars != null ? raw.slice(0, options.maxChars) : raw;
        if ((restrictRegex != null) && (!restrictRegex.test(truncated))) {
            return;
        }
        setValue(truncated);
        if (errorText != null) {
            setErrorText(null);
        }
    };

    const handleConfirm = (): void => {
        const trimmed = value.trim();
        setValue(trimmed);
        if ((!options.canBeEmpty) && (trimmed.length === 0)) {
            const msg = t(Lang_TextType.TextType.A0787);
            setErrorText(msg);
            showToast(msg, { variant: "warning" });
            return;
        }
        if ((options.minLength != null) && (trimmed.length < options.minLength)) {
            const msg = t(Lang_TextType.TextType.A0155);
            setErrorText(msg);
            showToast(msg, { variant: "warning" });
            return;
        }
        controller.confirmInputText(id, trimmed);
    };

    return (
        <Modal
            open
            onClose={() => controller.settleInputCancel(id)}
            title={options.title}
            panelId="CommonInputPanel"
            overlayId={`app-input-${id}`}
            scope="route"
            layer={Graphics_Constants.DisplayLayerId.Hud1}
            containerClassName="z-[35]"
            closeOnScrimClick={false}
            dismissibleByEscape
            showCloseButton
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Trash2 className="size-3.5" aria-hidden="true" />}
                        onClick={() => {
                            setValue("");
                            setErrorText(null);
                        }}
                    >
                        {t(Lang_TextType.TextType.B0391)}
                    </Button>
                    <Button variant="secondary" onClick={() => controller.settleInputCancel(id)}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button variant="primary" onClick={handleConfirm}>
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-3">
                {options.isMultiLine ? (
                    <Textarea
                        autoFocus
                        value={value}
                        maxLength={options.maxChars ?? undefined}
                        placeholder={options.tips ?? undefined}
                        error={errorText}
                        rows={4}
                        onChange={event => handleChange(event.target.value)}
                    />
                ) : (
                    <Input
                        autoFocus
                        value={value}
                        maxLength={options.maxChars ?? undefined}
                        placeholder={options.tips ?? undefined}
                        error={errorText}
                        onChange={event => handleChange(event.target.value)}
                        onKeyDown={event => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                handleConfirm();
                            }
                        }}
                    />
                )}
                {options.maxChars != null && (
                    <div className="tw-tabular text-right text-xs text-text-muted">
                        {value.length} / {options.maxChars}
                    </div>
                )}
            </div>
        </Modal>
    );
}

interface IntegerInputDialogProps {
    readonly entry: Extract<ActiveInputEntry, { kind: "integer" }>;
    readonly controller: ReactAppUiBridgeController;
}

const INTEGER_STEP_DELTAS = [-100, -10, -1, 1, 10, 100] as const;

function IntegerInputDialog({ entry, controller }: IntegerInputDialogProps) {
    const { t } = useLang();
    const { id, options } = entry;
    const [draft, setDraft] = useState(String(options.currentValue));
    const [errorText, setErrorText] = useState<string | null>(null);

    const parsedValue = draft.trim().length > 0 ? Number(draft.trim()) : NaN;
    const isOutOfRange = Number.isFinite(parsedValue)
        && ((parsedValue < options.minValue) || (parsedValue > options.maxValue));

    const applyDelta = (delta: number): void => {
        const base = Number.isFinite(parsedValue) ? Math.trunc(parsedValue) : options.currentValue;
        const next = _clampInt(base + delta, options.minValue, options.maxValue);
        setDraft(String(next));
        setErrorText(null);
    };

    const handleConfirm = (): void => {
        const trimmed = draft.trim();
        const num = trimmed.length > 0 ? Number(trimmed) : NaN;
        if ((!Number.isFinite(num)) || (!Number.isInteger(num)) || (num < options.minValue) || (num > options.maxValue)) {
            const msg = t(Lang_TextType.TextType.A0098);
            setErrorText(msg);
            showToast(msg, { variant: "warning" });
            return;
        }
        controller.confirmInputInteger(id, num);
    };

    return (
        <Modal
            open
            onClose={() => controller.settleInputCancel(id)}
            title={_safeCallText(options.getTitle, "")}
            panelId="CommonInputIntegerPanel"
            overlayId={`app-input-${id}`}
            scope="route"
            layer={Graphics_Constants.DisplayLayerId.Hud1}
            containerClassName="z-[35]"
            closeOnScrimClick={false}
            dismissibleByEscape
            showCloseButton
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    {options.getHelpText != null && (
                        <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<HelpCircle className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_AppUiBridge.showHelp({ getContent: options.getHelpText! })}
                        >
                            {t(Lang_TextType.TextType.B0143)}
                        </Button>
                    )}
                    <Button variant="secondary" onClick={() => controller.settleInputCancel(id)}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button variant="primary" onClick={handleConfirm}>
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={isOutOfRange ? "warning" : "neutral"} numeric>
                        {`${t(Lang_TextType.TextType.B0319)}: [${options.minValue}, ${options.maxValue}]`}
                    </Badge>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setDraft(String(options.minValue));
                                setErrorText(null);
                            }}
                        >
                            {options.minValue}
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setDraft("0");
                                setErrorText(null);
                            }}
                        >
                            {t(Lang_TextType.TextType.B0391)}
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setDraft(String(options.maxValue));
                                setErrorText(null);
                            }}
                        >
                            {options.maxValue}
                        </Button>
                    </div>
                </div>
                <Input
                    autoFocus
                    type="text"
                    inputMode="numeric"
                    value={draft}
                    error={errorText}
                    className="tw-tabular text-center text-base"
                    onChange={event => {
                        setDraft(event.target.value);
                        if (errorText != null) {
                            setErrorText(null);
                        }
                    }}
                    onKeyDown={event => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            handleConfirm();
                        }
                    }}
                />
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {INTEGER_STEP_DELTAS.map(delta => (
                        <Button
                            key={delta}
                            variant="secondary"
                            size="sm"
                            className="tw-tabular"
                            onClick={() => applyDelta(delta)}
                        >
                            {delta > 0 ? `+${delta}` : String(delta)}
                        </Button>
                    ))}
                </div>
            </div>
        </Modal>
    );
}

interface NullableIntegerInputDialogProps {
    readonly entry: Extract<ActiveInputEntry, { kind: "nullableInteger" }>;
    readonly controller: ReactAppUiBridgeController;
}

function NullableIntegerInputDialog({ entry, controller }: NullableIntegerInputDialogProps) {
    const { t } = useLang();
    const { id, options } = entry;
    const [draft, setDraft] = useState(options.currentValue == null ? "" : String(options.currentValue));
    const [errorText, setErrorText] = useState<string | null>(null);

    const parsedValue = draft.trim().length > 0 ? Number(draft.trim()) : null;
    const isOutOfRange = (parsedValue != null)
        && Number.isFinite(parsedValue)
        && ((parsedValue < options.minValue) || (parsedValue > options.maxValue));

    const applyDelta = (delta: number): void => {
        const base = (parsedValue != null) && Number.isFinite(parsedValue)
            ? Math.trunc(parsedValue)
            : (options.currentValue ?? 0);
        const next = _clampInt(base + delta, options.minValue, options.maxValue);
        setDraft(String(next));
        setErrorText(null);
    };

    const handleConfirm = (): void => {
        const trimmed = draft.trim();
        if (trimmed.length === 0) {
            controller.confirmInputNullableInteger(id, null);
            return;
        }
        const num = Number(trimmed);
        if ((!Number.isFinite(num)) || (!Number.isInteger(num)) || (num < options.minValue) || (num > options.maxValue)) {
            const msg = t(Lang_TextType.TextType.A0098);
            setErrorText(msg);
            showToast(msg, { variant: "warning" });
            return;
        }
        controller.confirmInputNullableInteger(id, num);
    };

    return (
        <Modal
            open
            onClose={() => controller.settleInputCancel(id)}
            title={_safeCallText(options.getTitle, "")}
            panelId="CommonInputNullableIntegerPanel"
            overlayId={`app-input-${id}`}
            scope="route"
            layer={Graphics_Constants.DisplayLayerId.Hud1}
            containerClassName="z-[35]"
            closeOnScrimClick={false}
            dismissibleByEscape
            showCloseButton
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    {options.getHelpText != null && (
                        <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<HelpCircle className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_AppUiBridge.showHelp({ getContent: options.getHelpText! })}
                        >
                            {t(Lang_TextType.TextType.B0143)}
                        </Button>
                    )}
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setDraft("");
                            setErrorText(null);
                        }}
                    >
                        {t(Lang_TextType.TextType.B0022)}
                    </Button>
                    <Button variant="secondary" onClick={() => controller.settleInputCancel(id)}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button variant="primary" onClick={handleConfirm}>
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={isOutOfRange ? "warning" : "neutral"} numeric>
                        {`${t(Lang_TextType.TextType.B0319)}: [${options.minValue}, ${options.maxValue}]`}
                    </Badge>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setDraft(String(options.minValue));
                                setErrorText(null);
                            }}
                        >
                            {options.minValue}
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setDraft("0");
                                setErrorText(null);
                            }}
                        >
                            {t(Lang_TextType.TextType.B0391)}
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setDraft(String(options.maxValue));
                                setErrorText(null);
                            }}
                        >
                            {options.maxValue}
                        </Button>
                    </div>
                </div>
                <Input
                    autoFocus
                    type="text"
                    inputMode="numeric"
                    value={draft}
                    placeholder={t(Lang_TextType.TextType.B0022)}
                    error={errorText}
                    className="tw-tabular text-center text-base"
                    onChange={event => {
                        setDraft(event.target.value);
                        if (errorText != null) {
                            setErrorText(null);
                        }
                    }}
                    onKeyDown={event => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            handleConfirm();
                        }
                    }}
                />
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {INTEGER_STEP_DELTAS.map(delta => (
                        <Button
                            key={delta}
                            variant="secondary"
                            size="sm"
                            className="tw-tabular"
                            onClick={() => applyDelta(delta)}
                        >
                            {delta > 0 ? `+${delta}` : String(delta)}
                        </Button>
                    ))}
                </div>
            </div>
        </Modal>
    );
}

interface DualLangInputDialogProps {
    readonly id: number;
    readonly panelId: "CommonInputShortLangTextPanel" | "CommonInputLanguageTextPanel";
    readonly title: string;
    readonly maxLength: number;
    readonly allowEmpty: boolean;
    readonly isMultiLine: boolean;
    readonly currentTextArray: readonly LanguageText[];
    readonly getHelpText?: () => string;
    readonly onConfirm: (textArray: LanguageText[]) => void;
    readonly onCancel: () => void;
}

function DualLangInputDialog(props: DualLangInputDialogProps) {
    const {
        id,
        panelId,
        title,
        maxLength,
        allowEmpty,
        isMultiLine,
        currentTextArray,
        getHelpText,
        onConfirm,
        onCancel,
    } = props;
    const { t, tf, languageType } = useLang();
    const primaryLang = languageType;
    const secondaryLang = Lang_Utils.getSecondaryLanguageType(primaryLang);

    const readLangText = (langType: number): string => {
        try {
            return Lang_Utils.getLanguageText({
                textArray: currentTextArray as LanguageText[],
                languageType: langType,
                useAlternate: false,
            }) ?? "";
        } catch {
            return "";
        }
    };

    const [text1, setText1] = useState(() => readLangText(primaryLang));
    const [text2, setText2] = useState(() => readLangText(secondaryLang));
    const [errorText, setErrorText] = useState<string | null>(null);

    const handleConfirm = (): void => {
        const trimmed1 = text1.trim();
        const trimmed2 = text2.trim();
        if ((trimmed1.length === 0) && (trimmed2.length === 0)) {
            if (allowEmpty) {
                onConfirm([]);
                return;
            }
            const msg = t(Lang_TextType.TextType.A0156);
            setErrorText(msg);
            showToast(msg, { variant: "warning" });
            return;
        }
        const nextArray: LanguageText[] = [];
        if (trimmed1.length > 0) {
            nextArray.push(LanguageText.fromJson({ languageType: primaryLang, text: trimmed1 }));
        }
        if (trimmed2.length > 0) {
            nextArray.push(LanguageText.fromJson({ languageType: secondaryLang, text: trimmed2 }));
        }
        if (nextArray.some(item => (item.getText() ?? "").length > maxLength)) {
            const msg = tf(Lang_TextType.TextType.F0034, maxLength);
            setErrorText(msg);
            showToast(msg, { variant: "warning" });
            return;
        }
        onConfirm(nextArray);
    };

    const renderField = (
        label: string,
        value: string,
        setValue: (next: string) => void,
        autoFocus: boolean,
    ): ReactNode => (
        <div className="flex flex-col gap-1">
            {isMultiLine ? (
                <Textarea
                    autoFocus={autoFocus}
                    label={`${label} (${value.length}/${maxLength})`}
                    value={value}
                    maxLength={maxLength}
                    rows={3}
                    onChange={event => {
                        setValue(event.target.value);
                        if (errorText != null) {
                            setErrorText(null);
                        }
                    }}
                />
            ) : (
                <Input
                    autoFocus={autoFocus}
                    label={`${label} (${value.length}/${maxLength})`}
                    value={value}
                    maxLength={maxLength}
                    rightSlot={(
                        <button
                            type="button"
                            aria-label={t(Lang_TextType.TextType.B0391)}
                            onClick={() => {
                                setValue("");
                                if (errorText != null) {
                                    setErrorText(null);
                                }
                            }}
                            className="inline-flex items-center rounded p-0.5 text-text-muted hover:text-text-primary cursor-pointer"
                        >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                    )}
                    onChange={event => {
                        setValue(event.target.value);
                        if (errorText != null) {
                            setErrorText(null);
                        }
                    }}
                />
            )}
        </div>
    );

    return (
        <Modal
            open
            onClose={onCancel}
            title={title}
            panelId={panelId}
            overlayId={`app-input-${id}`}
            scope="route"
            layer={Graphics_Constants.DisplayLayerId.Hud1}
            containerClassName="z-[35]"
            closeOnScrimClick={false}
            dismissibleByEscape
            showCloseButton
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    {getHelpText != null && (
                        <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<HelpCircle className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_AppUiBridge.showHelp({ getContent: getHelpText })}
                        >
                            {t(Lang_TextType.TextType.B0143)}
                        </Button>
                    )}
                    <Button variant="secondary" onClick={onCancel}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button variant="primary" onClick={handleConfirm}>
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-3">
                {renderField(_safeLanguageName(primaryLang), text1, setText1, true)}
                {renderField(_safeLanguageName(secondaryLang), text2, setText2, false)}
                {errorText != null && (
                    <p role="alert" className="text-xs leading-snug text-status-error">
                        {errorText}
                    </p>
                )}
            </div>
        </Modal>
    );
}

interface DurationInputDialogProps {
    readonly entry: Extract<ActiveInputEntry, { kind: "duration" }>;
    readonly controller: ReactAppUiBridgeController;
}

const DURATION_BUTTONS: ReadonlyArray<{ readonly label: string; readonly delta: number }> = [
    { label: "+1s", delta: 1 },
    { label: "+1m", delta: 60 },
    { label: "+1h", delta: 3600 },
    { label: "+1d", delta: 86400 },
    { label: "-1s", delta: -1 },
    { label: "-1m", delta: -60 },
    { label: "-1h", delta: -3600 },
    { label: "-1d", delta: -86400 },
    { label: "+10s", delta: 10 },
    { label: "+10m", delta: 600 },
    { label: "+10h", delta: 36000 },
    { label: "+10d", delta: 864000 },
    { label: "-10s", delta: -10 },
    { label: "-10m", delta: -600 },
    { label: "-10h", delta: -36000 },
    { label: "-10d", delta: -864000 },
];

function DurationInputDialog({ entry, controller }: DurationInputDialogProps) {
    const { t } = useLang();
    const { id, options } = entry;
    const [seconds, setSeconds] = useState(() => _clampInt(options.currentValue, options.minValue, options.maxValue));
    const [draft, setDraft] = useState(() => String(_clampInt(options.currentValue, options.minValue, options.maxValue)));

    const applySeconds = (nextRaw: number): void => {
        const clamped = _clampInt(nextRaw, options.minValue, options.maxValue);
        setSeconds(clamped);
        setDraft(String(clamped));
    };

    const handleConfirm = (): void => {
        const trimmed = draft.trim();
        const parsed = trimmed.length > 0 ? Number(trimmed) : NaN;
        const resolved = Number.isFinite(parsed) && (parsed >= options.minValue) && (parsed <= options.maxValue)
            ? Math.trunc(parsed)
            : seconds;
        controller.confirmInputDuration(id, resolved);
    };

    return (
        <Modal
            open
            onClose={() => controller.settleInputCancel(id)}
            title={options.title}
            description={options.tips ?? undefined}
            panelId="CommonInputDurationPanel"
            overlayId={`app-input-${id}`}
            scope="route"
            layer={Graphics_Constants.DisplayLayerId.Hud1}
            containerClassName="z-[35]"
            closeOnScrimClick={false}
            dismissibleByEscape
            showCloseButton
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    {options.getHelpText != null && (
                        <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<HelpCircle className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_AppUiBridge.showHelp({ getContent: options.getHelpText! })}
                        >
                            {t(Lang_TextType.TextType.B0143)}
                        </Button>
                    )}
                    <Button variant="secondary" onClick={() => controller.settleInputCancel(id)}>
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button variant="primary" onClick={handleConfirm}>
                        {t(Lang_TextType.TextType.B0026)}
                    </Button>
                </>
            )}
        >
            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2">
                    <span className="tw-tabular text-base font-semibold text-accent-gold">
                        {_safeFormatDuration(seconds)}
                    </span>
                    <Badge variant="neutral" numeric>{_formatDays(seconds)}</Badge>
                </div>
                <Input
                    type="text"
                    inputMode="numeric"
                    value={draft}
                    className="tw-tabular text-center"
                    onChange={event => {
                        const raw = event.target.value;
                        setDraft(raw);
                        const num = Number(raw.trim());
                        if (Number.isFinite(num) && (num >= options.minValue) && (num <= options.maxValue)) {
                            setSeconds(Math.trunc(num));
                        }
                    }}
                    onBlur={() => {
                        const trimmed = draft.trim();
                        const parsed = trimmed.length > 0 ? Number(trimmed) : NaN;
                        applySeconds(Number.isFinite(parsed) ? parsed : options.minValue);
                    }}
                />
                <div className="grid grid-cols-4 gap-1.5">
                    {DURATION_BUTTONS.map(item => (
                        <Button
                            key={item.label}
                            variant="secondary"
                            size="sm"
                            className="tw-tabular"
                            onClick={() => applySeconds(seconds + item.delta)}
                        >
                            {item.label}
                        </Button>
                    ))}
                </div>
            </div>
        </Modal>
    );
}

export interface ReactAppUiDialogsProps {
    readonly controller?: ReactAppUiBridgeController;
}

export function ReactAppUiDialogs({ controller = reactAppUiBridge }: ReactAppUiDialogsProps) {
    const isEnabled = useIsSliceEnabled(APP_GLOBAL_SLICE_ID);
    const snapshot = useExternalStoreSelector(controller, s => s);
    const { t } = useLang();

    if (!isEnabled) {
        return null;
    }

    const { activeAlert, activeConfirm, activeError, activeHelp, activeInput } = snapshot;

    return (
        <>
            {activeAlert != null && (
                <Modal
                    key={`alert-${activeAlert.id}`}
                    open
                    size="sm"
                    panelId="CommonAlertPanel"
                    overlayId={`app-alert-${activeAlert.id}`}
                    scope="global"
                    layer={Graphics_Constants.DisplayLayerId.Notify0}
                    containerClassName="z-[35]"
                    preserveOnLoginReset={Boolean(activeAlert.options.preserveOnLoginReset)}
                    closeOnScrimClick={false}
                    dismissibleByEscape
                    showCloseButton
                    closeButtonLabel={t(Lang_TextType.TextType.B0204)}
                    title={_safeCallText(activeAlert.options.getTitle, t(Lang_TextType.TextType.B0088))}
                    onClose={() => controller.settleAlert(activeAlert.id, "close")}
                    footer={(
                        <Button
                            variant="primary"
                            onClick={() => controller.settleAlert(activeAlert.id, "confirm")}
                        >
                            {t(Lang_TextType.TextType.B0026)}
                        </Button>
                    )}
                >
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">
                        {_safeCallText(activeAlert.options.getContent, "")}
                    </p>
                </Modal>
            )}

            {activeConfirm != null && (
                <Modal
                    key={`confirm-${activeConfirm.id}`}
                    open
                    size="sm"
                    panelId="CommonConfirmPanel"
                    overlayId={`app-confirm-${activeConfirm.id}`}
                    scope="global"
                    layer={Graphics_Constants.DisplayLayerId.Notify0}
                    containerClassName="z-[35]"
                    preserveOnLoginReset={Boolean(activeConfirm.options.preserveOnLoginReset)}
                    closeOnScrimClick={false}
                    showCloseButton={Boolean(activeConfirm.options.showButtonClose)}
                    dismissibleByEscape={Boolean(activeConfirm.options.showButtonClose) || (activeConfirm.options.callbackOnCancel == null)}
                    closeButtonLabel={t(Lang_TextType.TextType.B0204)}
                    title={_safeCallText(activeConfirm.options.getTitle, t(Lang_TextType.TextType.B0088))}
                    onClose={() => controller.settleConfirm(activeConfirm.id, "close")}
                    footer={(
                        <>
                            <Button
                                variant="secondary"
                                onClick={() => controller.settleConfirm(activeConfirm.id, "cancel")}
                            >
                                {_safeCallText(activeConfirm.options.getTextForCancel, t(Lang_TextType.TextType.B0154))}
                            </Button>
                            <Button
                                variant={activeConfirm.options.showRedConfirm ? "danger" : "primary"}
                                onClick={() => controller.settleConfirm(activeConfirm.id, "confirm")}
                            >
                                {_safeCallText(activeConfirm.options.getTextForConfirm, t(Lang_TextType.TextType.B0026))}
                            </Button>
                        </>
                    )}
                >
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">
                        {_safeCallText(activeConfirm.options.getContent, "")}
                    </p>
                </Modal>
            )}

            {activeHelp != null && (
                <Modal
                    key={`help-${activeHelp.id}`}
                    open
                    size="md"
                    panelId="CommonHelpPanel"
                    overlayId={`app-help-${activeHelp.id}`}
                    scope="global"
                    layer={Graphics_Constants.DisplayLayerId.Notify0}
                    containerClassName="z-[36]"
                    closeOnScrimClick
                    dismissibleByEscape
                    showCloseButton
                    closeButtonLabel={t(Lang_TextType.TextType.B0204)}
                    title={_safeCallText(activeHelp.options.getTitle, t(Lang_TextType.TextType.B0143))}
                    onClose={() => controller.closeHelp(activeHelp.id)}
                    footer={(
                        <Button variant="secondary" onClick={() => controller.closeHelp(activeHelp.id)}>
                            {t(Lang_TextType.TextType.B0204)}
                        </Button>
                    )}
                >
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">
                        {_safeCallText(activeHelp.options.getContent, "")}
                    </p>
                </Modal>
            )}

            {activeInput?.kind === "text" && (
                <TextInputDialog key={`input-${activeInput.id}`} entry={activeInput} controller={controller} />
            )}
            {activeInput?.kind === "integer" && (
                <IntegerInputDialog key={`input-${activeInput.id}`} entry={activeInput} controller={controller} />
            )}
            {activeInput?.kind === "nullableInteger" && (
                <NullableIntegerInputDialog key={`input-${activeInput.id}`} entry={activeInput} controller={controller} />
            )}
            {activeInput?.kind === "shortLangText" && (
                <DualLangInputDialog
                    key={`input-${activeInput.id}`}
                    id={activeInput.id}
                    panelId="CommonInputShortLangTextPanel"
                    title={_safeCallText(activeInput.options.getTitleText, t(Lang_TextType.TextType.B0708))}
                    maxLength={activeInput.options.maxTextLength}
                    allowEmpty={Boolean(activeInput.options.allowEmpty)}
                    isMultiLine={false}
                    currentTextArray={activeInput.options.currentTextArray}
                    getHelpText={activeInput.options.getHelpText}
                    onConfirm={textArray => controller.confirmInputShortLangText(activeInput.id, textArray)}
                    onCancel={() => controller.settleInputCancel(activeInput.id)}
                />
            )}
            {activeInput?.kind === "languageText" && (
                <DualLangInputDialog
                    key={`input-${activeInput.id}`}
                    id={activeInput.id}
                    panelId="CommonInputLanguageTextPanel"
                    title={_safeCallText(activeInput.options.getTitle, "")}
                    maxLength={activeInput.options.maxLength}
                    allowEmpty={false}
                    isMultiLine={Boolean(activeInput.options.isMultiline)}
                    currentTextArray={activeInput.options.currentTextArray ?? []}
                    onConfirm={textArray => controller.confirmInputLanguageText(activeInput.id, textArray)}
                    onCancel={() => controller.settleInputCancel(activeInput.id)}
                />
            )}
            {activeInput?.kind === "duration" && (
                <DurationInputDialog key={`input-${activeInput.id}`} entry={activeInput} controller={controller} />
            )}

            {activeError != null && (
                <Modal
                    key={`error-${activeError.id}`}
                    open
                    size="md"
                    panelId="CommonErrorPanel"
                    overlayId={`app-error-${activeError.id}`}
                    scope="global"
                    layer={Graphics_Constants.DisplayLayerId.Top}
                    preserveOnLoginReset
                    containerClassName="z-50"
                    closeOnScrimClick
                    dismissibleByEscape
                    showCloseButton
                    closeButtonLabel={t(Lang_TextType.TextType.B0204)}
                    title={t(Lang_TextType.TextType.A0056)}
                    onClose={() => controller.settleError(activeError.id)}
                    footer={(
                        <Button variant="primary" onClick={() => controller.settleError(activeError.id)}>
                            {t(Lang_TextType.TextType.B0204)}
                        </Button>
                    )}
                >
                    <div className="flex flex-col gap-3">
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">
                            {activeError.content}
                        </p>
                        <p className="rounded-control border border-status-error/40 bg-status-error-subtle px-3 py-2 text-xs leading-relaxed text-text-secondary">
                            {t(Lang_TextType.TextType.A0777)}
                        </p>
                    </div>
                </Modal>
            )}
        </>
    );
}
