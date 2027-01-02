import { useCallback, useEffect, useRef, useState } from "react";
import { Award, SkipForward } from "lucide-react";
import {
    Lang_TextType,
    Lang_Utils,
    MultiPlayerWar_Model_MpwProxy,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    RogueLike_Constants,
    RogueLike_Utils,
    RogueLike_War,
    SinglePlayerWars_LocalGateway,
    SinglePlayerWars_War,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { WoContainer } from "../../../proto/schema/CommonProto/WarOperation/WoContainer.ts";
import { closePanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import type { BwTalentDrawOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface TalentDrawModalProps {
    readonly openData: BwTalentDrawOpenData;
    readonly onClose: () => void;
}

function _rarityCardClass(rarity: RogueLike_Constants.RarityId): string {
    if (rarity === RogueLike_Constants.RarityId.Legendary) {
        return "border-accent-gold-border bg-accent-gold-subtle/40";
    }
    if (rarity === RogueLike_Constants.RarityId.Rare) {
        return "border-focus-ring/60 bg-accent-primary/15";
    }
    return "border-border-default bg-surface-2";
}

function _rarityTextClass(rarity: RogueLike_Constants.RarityId): string {
    if (rarity === RogueLike_Constants.RarityId.Legendary) {
        return "text-accent-gold";
    }
    if (rarity === RogueLike_Constants.RarityId.Rare) {
        return "text-focus-ring";
    }
    return "text-text-primary";
}

export function TalentDrawModal({ openData, onClose }: TalentDrawModalProps) {
    const { t, languageType } = useLang();
    const war = openData.war;
    const [isSubmitting, setIsSubmitting] = useState(false);
    const closedRef = useRef(false);
    void languageType;

    const safeClose = useCallback((): void => {
        if (closedRef.current) {
            return;
        }
        closedRef.current = true;
        onClose();
    }, [onClose]);

    useEffect(() => {
        return () => {
            void closePanelOrLegacy("RlwOwnedTalentListPanel");
            void closePanelOrLegacy("SpwPlayerTalentPanel");
        };
    }, []);

    useEffect(() => {
        return Notifications_Dispatcher.addEventListener(
            "BwPlayerTalentDrawChanged",
            () => {
                if (!war.getIsRunning() || (war.getPlayerInTurn().getActiveTalentDraw() == null)) {
                    safeClose();
                }
            },
        );
    }, [war, safeClose]);

    const playerInTurn = war.getIsRunning() ? war.getPlayerInTurn() : null;
    const offerIds = playerInTurn?.getActiveTalentDraw()?.getOfferArray() ?? [];

    useEffect(() => {
        if (!war.getIsRunning() || (offerIds.length <= 0)) {
            safeClose();
        }
    }, [war, offerIds.length, safeClose]);

    const claimTalent = async (talentId: number): Promise<void> => {
        if (isSubmitting) {
            return;
        }
        if (!war.getIsRunning()) {
            safeClose();
            return;
        }
        setIsSubmitting(true);
        try {
            if (war instanceof SinglePlayerWars_War.War) {
                await SinglePlayerWars_LocalGateway.reqPlayerClaimTalentDraw(war, talentId);
            } else if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
                MultiPlayerWar_Model_MpwProxy.reqMpwExecuteWarOperation(
                    war,
                    WoContainer.fromJson({
                        WoPlayerClaimTalentDraw: { talentId },
                    }),
                );
            }
            safeClose();
        } finally {
            setIsSubmitting(false);
        }
    };

    if ((playerInTurn == null) || (offerIds.length <= 0)) {
        return null;
    }

    const gcData = war.getGcData();
    const ownedArray = playerInTurn.getOwnedTalentArray();
    const pendingCount = playerInTurn.getPendingTalentDrawTicketArray().length;

    const handleOwnedTalents = (): void => {
        if (!war.getIsRunning()) {
            return;
        }
        void openPanelOrLegacyUnsafe("RlwOwnedTalentListPanel", {
            gameConfig: gcData,
            war,
            initialPlayerIndex: playerInTurn.getPlayerIndex(),
        });
    };

    const handleSkip = (): void => {
        if (!war.getIsRunning()) {
            safeClose();
            return;
        }
        const isRlw = war instanceof RogueLike_War.War;
        const bonusScore = isRlw ? RogueLike_Utils.calculateSkipActiveTalentDrawScoreGainForWar(war) : 0;
        UiBridges_AppUiBridge.showConfirm({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RlwSkip),
            getContent: () => isRlw
                ? Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatConfirmSkipInBattleTalentDrawWithScore, bonusScore)
                : Lang_Utils.getText(Lang_TextType.TextType.ConfirmSkipInBattleTalentDraw),
            callback: () => {
                void claimTalent(0);
            },
        });
    };

    return (
        <WarDialogOverlay
            open
            onClose={safeClose}
            panelId="BwTalentDrawPanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="lg"
            title={t(Lang_TextType.TextType.InBattleTalentDraw)}
            description={t(Lang_TextType.TextType.HelpInBattleTalentDraw)}
            headerActions={(
                <Badge variant="gold">
                    {Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatPendingDrawTickets, pendingCount)}
                </Badge>
            )}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        data-talent-owned-btn="true"
                        leftIcon={<Award className="size-4 shrink-0" aria-hidden="true" />}
                        onClick={handleOwnedTalents}
                    >
                        {t(Lang_TextType.TextType.RlwOwnedTalents)}
                    </Button>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            data-talent-skip-btn="true"
                            disabled={isSubmitting}
                            leftIcon={<SkipForward className="size-4 shrink-0" aria-hidden="true" />}
                            onClick={handleSkip}
                        >
                            {t(Lang_TextType.TextType.RlwSkip)}
                        </Button>
                        <Button type="button" variant="primary" onClick={safeClose}>
                            {t(Lang_TextType.TextType.DecideLater)}
                        </Button>
                    </div>
                </div>
            )}
        >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {offerIds.map(talentId => {
                    const cfg = gcData.getRogueLikeTalentCfg(talentId);
                    if (cfg == null) {
                        return null;
                    }
                    const rarity = cfg.getRarity() as RogueLike_Constants.RarityId;
                    const ownedCount = RogueLike_Utils.getOwnedTalentCount(ownedArray, talentId);
                    const rarityTextClass = _rarityTextClass(rarity);
                    return (
                        <div
                            key={talentId}
                            data-talent-offer-id={talentId}
                            className={cn(
                                "flex flex-col justify-between gap-3 rounded-panel border p-3",
                                _rarityCardClass(rarity),
                            )}
                        >
                            <div className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className={cn("text-xs font-semibold uppercase tracking-wide", rarityTextClass)}>
                                        {t(RogueLike_Utils.getRarityNameTextType(rarity))}
                                    </span>
                                    {ownedCount > 0 && (
                                        <span className="tw-tabular rounded bg-surface-3 px-1.5 py-0.5 font-mono text-xs text-text-secondary">
                                            {RogueLike_Utils.formatOwnedTalentCountText(ownedCount, cfg.getMaxStackCount())}
                                        </span>
                                    )}
                                </div>
                                <h3 className={cn("text-sm font-semibold", rarityTextClass)}>
                                    {RogueLike_Utils.getTalentName(gcData, cfg)}
                                </h3>
                                <p className="whitespace-pre-line break-words text-xs leading-relaxed text-text-secondary">
                                    {RogueLike_Utils.getTalentDesc(gcData, cfg)}
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                data-talent-select-btn={talentId}
                                disabled={isSubmitting}
                                onClick={() => {
                                    if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitByCounts(
                                        playerInTurn.getAdditionalPassiveSkillIdList().length,
                                        playerInTurn.getAdditionalCopSkillIdList().length,
                                        playerInTurn.getAdditionalScopSkillIdList().length,
                                        cfg,
                                    )) {
                                        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.RlwExceedAdditionalCoSkillLimit);
                                        return;
                                    }
                                    void claimTalent(talentId);
                                }}
                            >
                                {t(Lang_TextType.TextType.B0026)}
                            </Button>
                        </div>
                    );
                })}
            </div>
        </WarDialogOverlay>
    );
}
