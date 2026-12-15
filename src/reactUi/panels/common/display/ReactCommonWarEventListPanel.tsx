import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FileText, HelpCircle, ListTree } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    WarEvents_Actions_Utils_Common,
    WarEvents_Conditions_Utils_Common,
    WarEvents_Constants,
    type Common_View_CommonWarEventListPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { ConditionIdAndFlags } from "../../../../proto/schema/CommonProto/WarEvent/ConditionIdAndFlags.ts";
import type { NodeIdAndFlags } from "../../../../proto/schema/CommonProto/WarEvent/NodeIdAndFlags.ts";
import type { WarEventFullData } from "../../../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton, TwEmptyState } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../../hooks/useNotify.tsx";

let _isShowDetail = false;

interface WarEventDetailItem {
    descType             : WarEvents_Constants.DescType;
    prefixArray          : string[];
    eventId              : number;
    actionId?            : number;
    actionIndex?         : number;
    conditionIdAndFlags? : ConditionIdAndFlags;
    parentNodeIdAndFlags?: NodeIdAndFlags;
    nodeId?              : NodeIdAndFlags;
}

function generateNodeDataArray({
    fullData,
    eventId,
    parentNodeId,
    nodeIdAndFlags,
    prefixArray,
}: {
    fullData       : WarEventFullData;
    eventId        : number;
    parentNodeId   : NodeIdAndFlags | null;
    nodeIdAndFlags : NodeIdAndFlags;
    prefixArray    : string[];
}): WarEventDetailItem[] {
    const items: WarEventDetailItem[] = [{
        descType             : WarEvents_Constants.DescType.ConditionNode,
        prefixArray,
        eventId,
        parentNodeIdAndFlags : parentNodeId ?? void 0,
        nodeId               : nodeIdAndFlags,
    }];

    const node = fullData.getConditionNodeArray().find(v => v.getNodeId() === nodeIdAndFlags.getNodeId());
    if (node == null) {
        return items;
    }

    for (const conditionIdAndFlags of node.getConditionIdAndFlagsArray()) {
        items.push({
            descType             : WarEvents_Constants.DescType.Condition,
            prefixArray          : prefixArray.concat(`${conditionIdAndFlags.getIsNegated() ? "! " : ""}C${conditionIdAndFlags.getConditionId()}`),
            eventId,
            parentNodeIdAndFlags : nodeIdAndFlags,
            conditionIdAndFlags,
        });
    }

    for (const subNodeIdAndFlags of node.getSubNodeIdAndFlagsArray()) {
        items.push(...generateNodeDataArray({
            fullData,
            eventId,
            parentNodeId   : nodeIdAndFlags,
            nodeIdAndFlags : subNodeIdAndFlags,
            prefixArray    : prefixArray.concat(`${subNodeIdAndFlags.getIsNegated() ? "! " : ""}N${subNodeIdAndFlags.getNodeId()}`),
        }));
    }

    return items;
}

function generateEventDetailItems(fullData: WarEventFullData, eventId: number): WarEventDetailItem[] {
    const prefixArray = [`E${eventId}`];
    const items: WarEventDetailItem[] = [{
        descType    : WarEvents_Constants.DescType.EventName,
        prefixArray,
        eventId,
    }];

    const warEvent = fullData.getEventArray()?.find(v => v.getEventId() === eventId);
    if (warEvent == null) {
        return items;
    }

    items.push(
        {
            descType : WarEvents_Constants.DescType.EventMaxCallCountInPlayerTurn,
            prefixArray,
            eventId,
        },
        {
            descType : WarEvents_Constants.DescType.EventMaxCallCountTotal,
            prefixArray,
            eventId,
        },
    );

    for (const rootNodeAndActions of warEvent.getRootNodeAndActionsArray()) {
        const nodeIdAndFlags = rootNodeAndActions.getNodeIdAndFlags();
        if (nodeIdAndFlags != null) {
            items.push(...generateNodeDataArray({
                fullData,
                eventId,
                parentNodeId   : null,
                nodeIdAndFlags,
                prefixArray    : prefixArray.concat(`${nodeIdAndFlags.getIsNegated() ? "! " : ""}N${nodeIdAndFlags.getNodeId()}`),
            }));
        }

        let actionIndex = 0;
        for (const actionId of rootNodeAndActions.getActionIdArray()) {
            items.push({
                descType    : WarEvents_Constants.DescType.Action,
                prefixArray : prefixArray.concat(`A${actionId}`),
                eventId,
                actionId,
                actionIndex : actionIndex++,
            });
        }
    }

    return items;
}

function formatDetailItem(
    item       : WarEventDetailItem,
    fullData   : WarEventFullData,
    gameConfig : GameConfigs_GameConfig.GameConfig,
    isDetail   : boolean,
): { badge: string; desc: string; isUnknown?: boolean } {
    const badge = item.prefixArray[item.prefixArray.length - 1];
    switch (item.descType) {
        case WarEvents_Constants.DescType.EventName: {
            const event = Helpers_Misc.getExisted(fullData.getEventArray().find(v => v.getEventId() === item.eventId));
            return {
                badge,
                desc : `${Lang_Utils.getLanguageText({ textArray : event.getEventNameArray() }) ?? ""}`,
            };
        }
        case WarEvents_Constants.DescType.EventMaxCallCountInPlayerTurn: {
            const event = Helpers_Misc.getExisted(fullData.getEventArray().find(v => v.getEventId() === item.eventId));
            const maxCall = `${Lang_Utils.getText(Lang_TextType.TextType.B0476)}: ${event.getMaxCallCountInPlayerTurn()}`;
            const trigger = `${Lang_Utils.getText(Lang_TextType.TextType.B1400)}: ${Lang_Utils.getTextForYesOrNo(event.getCanBeTriggeredRightAfterAnyEvent())}`;
            return {
                badge,
                desc : `${maxCall}, ${trigger}`,
            };
        }
        case WarEvents_Constants.DescType.EventMaxCallCountTotal: {
            const event = Helpers_Misc.getExisted(fullData.getEventArray().find(v => v.getEventId() === item.eventId));
            return {
                badge,
                desc : `${Lang_Utils.getText(Lang_TextType.TextType.B0477)}: ${event.getMaxCallCountTotal()}`,
            };
        }
        case WarEvents_Constants.DescType.ConditionNode: {
            const nodeId = item.nodeId?.getNodeId();
            const node = Helpers_Misc.getExisted(fullData.getConditionNodeArray().find(v => v.getNodeId() === nodeId));
            const fallbackDesc = Lang_Utils.getWarEventConditionNodeDesc(node.getIsNeedAnd(), node.getIsNeedFalse());
            return {
                badge,
                desc : isDetail
                    ? fallbackDesc
                    : (Lang_Utils.getLanguageText({ textArray : node.getNodeNameArray() }) ?? fallbackDesc),
            };
        }
        case WarEvents_Constants.DescType.Condition: {
            const conditionId = Helpers_Misc.getExisted(item.conditionIdAndFlags?.getConditionId());
            const condition = Helpers_Misc.getExisted(
                fullData.getConditionArray().find(v => v.getWecCommonData()?.getConditionId() === conditionId),
            );
            const desc = isDetail
                ? WarEvents_Conditions_Utils_Common.getDetailedDescForCondition(condition, gameConfig)
                : (
                    Lang_Utils.getLanguageText({ textArray : condition.getWecCommonData()?.getConditionNameArray() })
                    ?? WarEvents_Conditions_Utils_Common.getBriefDescForCondition(condition, gameConfig)
                );
            return {
                badge,
                desc : desc ?? Lang_Constants.UndefinedError,
            };
        }
        case WarEvents_Constants.DescType.Action: {
            const action = Helpers_Misc.getExisted(
                fullData.getActionArray().find(v => v.getWeaCommonData()?.getActionId() === item.actionId),
            );
            const desc = isDetail
                ? WarEvents_Actions_Utils_Common.getDetailDescForAction(action, gameConfig)
                : (
                    Lang_Utils.getLanguageText({ textArray : action.getWeaCommonData()?.getActionNameArray() })
                    ?? WarEvents_Actions_Utils_Common.getBriefDescForAction(action, gameConfig)
                );
            return {
                badge,
                desc : desc ?? Lang_Constants.UndefinedError,
            };
        }
        default: {
            return {
                badge,
                desc      : Lang_Utils.getText(Lang_TextType.TextType.A0166),
                isUnknown : true,
            };
        }
    }
}

export function ReactCommonWarEventListPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonWarEventListPanel.OpenData>;
    openData : Common_View_CommonWarEventListPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [isShowDetail, setIsShowDetail] = useState(_isShowDetail);
    const [revision, setRevision] = useState(0);
    const [selectedEventId, setSelectedEventId] = useState<number | null>(null);

    const sortedEventIds = useMemo(() => {
        if (!openData) {
            return [];
        }
        return (openData.warEventFullData.getEventArray() ?? [])
            .map(v => v.getEventId())
            .sort((a, b) => a - b);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openData, revision]);

    useEffect(() => {
        if (!openData) {
            setSelectedEventId(null);
            return;
        }
        setSelectedEventId(prev => (prev != null && sortedEventIds.includes(prev)) ? prev : (sortedEventIds[0] ?? null));
    }, [openData, sortedEventIds]);

    useNotify("WarEventFullDataChanged", () => {
        if (openData) {
            setRevision(r => r + 1);
        }
    });

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const detailItems = useMemo(() => {
        if (!openData || selectedEventId == null) {
            return [];
        }
        return generateEventDetailItems(openData.warEventFullData, selectedEventId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openData, selectedEventId, revision]);

    if (!openData) {
        return null;
    }

    const handleToggleDetail = (showDetail: boolean): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        _isShowDetail = showDetail;
        setIsShowDetail(showDetail);
        FloatText.showLang(showDetail ? Lang_TextType.TextType.A0845 : Lang_TextType.TextType.A0844);
    };

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0461)}
            icon={<ListTree className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            leftPaneClassName="w-full lg:w-[24%]"
            onClose={handleClose}
            headerRight={(
                <div className="flex items-center gap-1.5">
                    {!isShowDetail ? (
                        <TwButton variant="secondary" size="sm" onClick={() => handleToggleDetail(true)}>
                            <FileText className="mr-1 inline h-3.5 w-3.5" />
                            {Lang_Utils.getText(Lang_TextType.TextType.B0823)}
                        </TwButton>
                    ) : (
                        <TwButton variant="secondary" size="sm" onClick={() => handleToggleDetail(false)}>
                            <FileText className="mr-1 inline h-3.5 w-3.5" />
                            {Lang_Utils.getText(Lang_TextType.TextType.B0824)}
                        </TwButton>
                    )}
                    <TwButton
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0793),
                            });
                        }}
                    >
                        <HelpCircle className="h-4 w-4" />
                    </TwButton>
                </div>
            )}
            leftPane={(
                <div className="flex flex-col gap-1 overflow-y-auto pr-1" style={{ maxHeight : "56vh" }}>
                    {sortedEventIds.map(eventId => {
                        const isSelected = eventId === selectedEventId;
                        return (
                            <button
                                key={eventId}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedEventId(eventId);
                                }}
                                className="rounded-lg border px-2.5 py-1.5 text-left font-mono text-xs transition-colors"
                                style={{
                                    backgroundColor : isSelected ? "rgba(56, 189, 248, 0.16)" : "rgba(15, 23, 42, 0.55)",
                                    borderColor     : isSelected ? "rgba(56, 189, 248, 0.75)" : "rgba(148, 163, 184, 0.2)",
                                    color           : "var(--tw-text-primary)",
                                }}
                            >
                                {`E${eventId}`}
                            </button>
                        );
                    })}
                </div>
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0146)}
                </TwButton>
            )}
        >
            <div className="flex flex-col gap-1.5 overflow-y-auto pr-1" style={{ maxHeight : "56vh" }}>
                {detailItems.length === 0 ? (
                    <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.A0821)} />
                ) : (
                    detailItems.map((item, idx) => {
                        const { badge, desc, isUnknown } = formatDetailItem(
                            item,
                            openData.warEventFullData,
                            openData.gameConfig,
                            isShowDetail,
                        );
                        const indentPx = Math.max(0, item.prefixArray.length - 1) * 16;
                        return (
                            <div
                                key={`${item.descType}-${idx}`}
                                className="flex items-start gap-2 rounded-md border px-2 py-1.5"
                                style={{
                                    marginLeft      : `${indentPx}px`,
                                    backgroundColor : "rgba(15, 23, 42, 0.45)",
                                    borderColor     : "rgba(148, 163, 184, 0.16)",
                                }}
                            >
                                <span
                                    className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
                                    style={{
                                        backgroundColor : "rgba(56, 189, 248, 0.18)",
                                        color           : "var(--tw-accent-primary)",
                                    }}
                                >
                                    {badge}
                                </span>
                                <span
                                    className="text-xs leading-relaxed"
                                    style={{ color : isUnknown ? "#facc15" : "var(--tw-text-primary)" }}
                                >
                                    {desc}
                                </span>
                            </div>
                        );
                    })
                )}
            </div>
        </TwModalPage>
    );
}
