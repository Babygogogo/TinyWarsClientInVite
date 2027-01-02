import { useEffect, useState } from "react";
import { HelpCircle, Plus, Trash2 } from "lucide-react";
import {
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    Sounds_Constants,
    Sounds_SoundPlayer,
    TileBuffs_Constants,
    TileBuffs_Utils_Common,
    UiBridges_AppUiBridge,
    UnitBuffs_Constants,
    UnitBuffs_Utils_Common,
    type Notifications_Mapping,
    type Tiles_Tile,
    type Units_Unit,
} from "../../../internal.ts";
import type { TileBuff } from "../../../proto/schema/CommonProto/Structure/TileBuff.ts";
import type { UnitBuff } from "../../../proto/schema/CommonProto/Structure/UnitBuff.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { cn } from "../../utils/cn.ts";
import {
    getOverlayHeaderActionButtonClassName,
    getOverlayHeaderIconButtonClassName,
} from "../../primitives/OverlayChrome.tsx";
import { WAR_DIALOG_Z_NESTED, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface BuffListModalProps {
    readonly kind: "tile" | "unit";
    readonly tile?: Tiles_Tile.Tile;
    readonly unit?: Units_Unit.Unit;
    readonly canModify: boolean;
    readonly onClose: () => void;
}

function _parseExpireText(text: string): { turnIndex: number | null; playerIndex: number | null } {
    const nums = text
        .split(" ")
        .map(v => Number.parseInt(v, 10))
        .filter(v => Number.isFinite(v));
    if (nums.length === 0) {
        return { turnIndex: null, playerIndex: null };
    }
    return {
        turnIndex: nums[0],
        playerIndex: nums[1] ?? 0,
    };
}

export function BuffListModal({
    kind,
    tile,
    unit,
    canModify,
    onClose,
}: BuffListModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const [revision, setRevision] = useState(0);
    const [pickerOpen, setPickerOpen] = useState(false);
    void languageType;
    void revision;

    useEffect(() => {
        if (kind === "tile") {
            return Notifications_Dispatcher.addEventListener(
                "BwTileBuffChanged",
                (data: Notifications_Mapping.Mapping["BwTileBuffChanged"]) => {
                    if (data.tile === tile) {
                        setRevision(prev => prev + 1);
                    }
                },
            );
        }
        return Notifications_Dispatcher.addEventListener(
            "BwUnitBuffChanged",
            (data: Notifications_Mapping.Mapping["BwUnitBuffChanged"]) => {
                if (data.unit === unit) {
                    setRevision(prev => prev + 1);
                }
            },
        );
    }, [kind, tile, unit]);

    const buffList: ReadonlyArray<TileBuff | UnitBuff> = kind === "tile"
        ? (tile?.getUnfixedBuffList() ?? [])
        : (unit?.getBuffList() ?? []);

    const handleOpenHelp = (textType: Lang_TextType.TextType): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(textType),
        });
    };

    const handleTogglePicker = (): void => {
        if (buffList.length >= 10) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        setPickerOpen(prev => !prev);
    };

    const handlePickBuffType = (buffTypeId: number): void => {
        setPickerOpen(false);
        UiBridges_AppUiBridge.inputText({
            title: Lang_Utils.getText(Lang_TextType.TextType.EndTime),
            charRestrict: "0-9 ",
            currentValue: "",
            maxChars: 10,
            tips: Lang_Utils.getText(Lang_TextType.TextType.A0743),
            canBeEmpty: true,
            callback: (text, closePanel) => {
                const { turnIndex, playerIndex } = _parseExpireText(text);
                if (kind === "tile" && tile != null) {
                    if (!TileBuffs_Utils_Common.checkIsValidTypeId(buffTypeId)) {
                        throw Helpers_Misc.newError(`Invalid buffType: ${buffTypeId}`);
                    }
                    const newBuff = TileBuffs_Utils_Common.create({
                        buffTypeId,
                        expiringTurnIndex: turnIndex,
                        expiringPlayerIndex: playerIndex,
                        extraParams: null,
                    });
                    tile.addUnfixedBuff(newBuff, true);
                } else if (kind === "unit" && unit != null) {
                    const newBuff = UnitBuffs_Utils_Common.create({
                        buffTypeId,
                        expiringTurnIndex: turnIndex,
                        expiringPlayerIndex: playerIndex,
                        extraParams: null,
                    });
                    unit.addBuff(newBuff, true);
                }
                closePanel();
            },
        });
    };

    const handleTouchBuffName = (buff: TileBuff | UnitBuff): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const buffTypeId = buff.getBuffTypeId();
        const desc = kind === "tile"
            ? (Lang_Utils.getTileBuffDesc(buffTypeId) ?? Lang_Constants.UndefinedError)
            : (Lang_Utils.getUnitBuffDesc(buffTypeId) ?? Lang_Constants.UndefinedError);

        if (!canModify) {
            UiBridges_AppUiBridge.showHelp({
                getContent: () => desc,
            });
            return;
        }
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => `${desc}\n\n${Lang_Utils.getText(Lang_TextType.TextType.A0741)}`,
            showRedConfirm: true,
            callback: () => {
                if (kind === "tile" && tile != null) {
                    tile.deleteUnfixedBuff(buff as TileBuff, true);
                } else if (kind === "unit" && unit != null) {
                    unit.deleteBuff(buff as UnitBuff, true);
                }
            },
        });
    };

    const handleEditExpire = (buff: TileBuff | UnitBuff): void => {
        if (!canModify) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        UiBridges_AppUiBridge.inputText({
            title: Lang_Utils.getText(Lang_TextType.TextType.EndTime),
            charRestrict: "0-9 ",
            currentValue: "",
            maxChars: 10,
            tips: Lang_Utils.getText(Lang_TextType.TextType.A0743),
            canBeEmpty: true,
            callback: (text, closePanel) => {
                const { turnIndex, playerIndex } = _parseExpireText(text);
                buff.setExpiringTurnIndex(turnIndex);
                buff.setExpiringPlayerIndex(playerIndex);
                if (kind === "tile" && tile != null) {
                    Notifications_Dispatcher.dispatch("BwTileBuffChanged", { tile });
                } else if (kind === "unit" && unit != null) {
                    Notifications_Dispatcher.dispatch("BwUnitBuffChanged", { unit });
                }
                closePanel();
            },
        });
    };

    const handleTouchExtraParams = (buff: TileBuff | UnitBuff): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const buffTypeId = buff.getBuffTypeId();
        const isSupported = kind === "tile"
            ? TileBuffs_Utils_Common.checkIsExtraParamSupported(buffTypeId)
            : UnitBuffs_Utils_Common.getIsExtraParamSupported(buffTypeId);
        if (!canModify || !isSupported) {
            const desc = kind === "tile"
                ? (Lang_Utils.getTileBuffExtraParamDesc(buffTypeId) ?? Lang_Constants.UndefinedError)
                : (Lang_Utils.getUnitBuffExtraParamDesc(buffTypeId) ?? Lang_Constants.UndefinedError);
            UiBridges_AppUiBridge.showHelp({
                getContent: () => desc,
            });
            return;
        }
        UiBridges_AppUiBridge.showToast("TODO!");
    };

    const allCandidateIds = kind === "tile"
        ? TileBuffs_Constants.AllBuffTypeIdArray
        : UnitBuffs_Constants.AllBuffTypeIdArray;

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId={kind === "tile" ? "BwTileBuffListPanel" : "BwUnitBuffListPanel"}
            zClassName={WAR_DIALOG_Z_NESTED}
            size="md"
            title={t(Lang_TextType.TextType.AbnormalStates)}
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Help"
                        onClick={() => handleOpenHelp(Lang_TextType.TextType.A0742)}
                        className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                    {canModify && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-buff-add-btn="true"
                            leftIcon={<Plus className="size-3.5 shrink-0" aria-hidden="true" />}
                            onClick={handleTogglePicker}
                            className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                        >
                            {t(Lang_TextType.TextType.B0805)}
                        </Button>
                    )}
                </>
            )}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-3">
                {pickerOpen && canModify && (
                    <div
                        data-buff-picker="true"
                        className="flex flex-wrap gap-1.5 rounded-control border border-accent-gold-border bg-surface-2 p-2.5"
                    >
                        {allCandidateIds.map(buffTypeId => (
                            <Button
                                key={buffTypeId}
                                type="button"
                                variant="secondary"
                                size="sm"
                                data-buff-pick-id={buffTypeId}
                                onClick={() => handlePickBuffType(buffTypeId)}
                            >
                                {kind === "tile"
                                    ? (Lang_Utils.getTileBuffName(buffTypeId) ?? Lang_Constants.UndefinedError)
                                    : (Lang_Utils.getUnitBuffName(buffTypeId) ?? Lang_Constants.UndefinedError)}
                            </Button>
                        ))}
                    </div>
                )}

                {buffList.length === 0 ? (
                    <EmptyState title={t(Lang_TextType.TextType.B0278)} />
                ) : (
                    <div className="flex flex-col gap-1.5">
                        <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 px-2.5 text-xs font-semibold text-text-muted">
                            <span>{t(Lang_TextType.TextType.B0805)}</span>
                            <button
                                type="button"
                                onClick={() => handleOpenHelp(Lang_TextType.TextType.A0738)}
                                className="inline-flex cursor-pointer items-center gap-1 text-left hover:text-text-primary"
                            >
                                <span>{`${t(Lang_TextType.TextType.EndTime)} ?`}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => handleOpenHelp(Lang_TextType.TextType.A0739)}
                                className="inline-flex cursor-pointer items-center gap-1 text-left hover:text-text-primary"
                            >
                                <span>{`${t(Lang_TextType.TextType.B1229)} ?`}</span>
                            </button>
                        </div>
                        {buffList.map((buff, index) => {
                            const buffTypeId = buff.getBuffTypeId();
                            const buffName = kind === "tile"
                                ? (Lang_Utils.getTileBuffName(buffTypeId) ?? Lang_Constants.UndefinedError)
                                : (Lang_Utils.getUnitBuffName(buffTypeId) ?? Lang_Constants.UndefinedError);
                            const expiringTurn = buff.getExpiringTurnIndex();
                            const expiringPlayer = buff.getExpiringPlayerIndex();
                            const expireText = ((expiringTurn == null) || (expiringPlayer == null))
                                ? "--"
                                : `${t(Lang_TextType.TextType.B0191)}${expiringTurn}, P${expiringPlayer}`;
                            const extraParams = buff.getExtraParamArray();
                            const extraText = extraParams?.length ? extraParams.join(", ") : "--";

                            return (
                                <div
                                    key={`${buffTypeId}-${index}`}
                                    className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2 text-xs"
                                >
                                    <button
                                        type="button"
                                        onClick={() => handleTouchBuffName(buff)}
                                        className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left font-medium text-text-primary hover:text-accent-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                    >
                                        {canModify && <Trash2 className="size-3.5 shrink-0 text-status-error" aria-hidden="true" />}
                                        <span className="truncate">{buffName}</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!canModify}
                                        onClick={() => handleEditExpire(buff)}
                                        className="tw-tabular min-w-0 truncate text-left font-mono text-text-secondary enabled:cursor-pointer enabled:hover:text-text-primary"
                                    >
                                        {expireText}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleTouchExtraParams(buff)}
                                        className="tw-tabular min-w-0 cursor-pointer truncate text-left font-mono text-text-secondary hover:text-text-primary"
                                    >
                                        {extraText}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </WarDialogOverlay>
    );
}
