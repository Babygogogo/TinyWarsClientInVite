import { MessageSquareText, Play } from "lucide-react";
import {
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
} from "../../../internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import type { BwMapSimpleDialogueListOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface MapSimpleDialogueListModalProps {
    readonly openData: BwMapSimpleDialogueListOpenData;
    readonly onClose: () => void;
}

export function MapSimpleDialogueListModal({ openData, onClose }: MapSimpleDialogueListModalProps) {
    const { t, languageType } = useLang();
    const war = openData.war;

    const repeatableList = war.getInstanceWarRule().getMapSimpleDialogueArray();
    const warEventActionIds = war.getWarEventManager().getCalledDialogueActionIdArray();

    const handlePlayRepeatable = (dialogueId: number): void => {
        const dialogueData = repeatableList.find(v => v.getDialogueId() === dialogueId);
        if (dialogueData == null) {
            return;
        }
        void openPanelOrLegacyUnsafe("BwMapSimpleDialoguePanel", {
            war,
            dialogueData,
            callbackOnClose: () => {
                // nothing to do
            },
        });
    };

    const handlePlayWarEvent = (actionId: number): void => {
        const action = war.getWarEventManager().getWarEventAction(actionId);
        const bigAct = action.getWeaBigDialogueSimple();
        if (bigAct != null) {
            void openPanelOrLegacy("BwBigDialoguePanel", {
                war,
                actionData: bigAct,
                callbackOnClose: () => {
                    // nothing to do
                },
            });
            return;
        }
        const smallAct = action.getWeaSmallDialogueSimple();
        if (smallAct != null) {
            void openPanelOrLegacy("BwSmallDialoguePanel", {
                war,
                actionData: smallAct,
                callbackOnClose: () => {
                    // nothing to do
                },
            });
        }
    };

    const isEmpty = (repeatableList.length === 0) && (warEventActionIds.length === 0);

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwMapSimpleDialogueListPanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="md"
            title={t(Lang_TextType.TextType.B1098)}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            {isEmpty ? (
                <EmptyState title={t(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="flex flex-col gap-4">
                    {repeatableList.length > 0 && (
                        <section className="flex flex-col gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                                {t(Lang_TextType.TextType.B1098)}
                            </h3>
                            <div className="flex flex-col gap-1.5">
                                {repeatableList.map((dialogue, index) => {
                                    const dialogueId = dialogue.getDialogueId() ?? index;
                                    const name = Lang_Utils.getLanguageText({
                                        textArray: dialogue.getDialogueNameArray(),
                                        languageType,
                                    }) ?? Lang_Constants.UndefinedError;
                                    return (
                                        <Button
                                            key={dialogueId}
                                            type="button"
                                            variant="secondary"
                                            data-dialogue-repeatable-id={dialogueId}
                                            leftIcon={<MessageSquareText className="size-4 shrink-0 text-accent-gold" aria-hidden="true" />}
                                            rightIcon={<Play className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />}
                                            onClick={() => handlePlayRepeatable(dialogueId)}
                                            className="justify-between whitespace-normal text-left"
                                        >
                                            <span className="min-w-0 flex-1 break-words">{name}</span>
                                        </Button>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {warEventActionIds.length > 0 && (
                        <section className="flex flex-col gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                                {t(Lang_TextType.TextType.B0469)}
                            </h3>
                            <div className="flex flex-col gap-1.5">
                                {warEventActionIds.map(actionId => {
                                    const name = Lang_Utils.getLanguageText({
                                        textArray: war.getWarEventManager().getWarEventAction(actionId).getWeaCommonData()?.getActionNameArray(),
                                        languageType,
                                    }) ?? `A${actionId}`;
                                    return (
                                        <Button
                                            key={actionId}
                                            type="button"
                                            variant="secondary"
                                            data-dialogue-event-id={actionId}
                                            leftIcon={<MessageSquareText className="size-4 shrink-0 text-focus-ring" aria-hidden="true" />}
                                            rightIcon={<Play className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />}
                                            onClick={() => handlePlayWarEvent(actionId)}
                                            className="justify-between whitespace-normal text-left"
                                        >
                                            <span className="min-w-0 flex-1 break-words">{name}</span>
                                        </Button>
                                    );
                                })}
                            </div>
                        </section>
                    )}
                </div>
            )}
        </WarDialogOverlay>
    );
}
