import { useState, type ReactNode } from "react";
import { HelpCircle, Play } from "lucide-react";
import {
    AuxiliaryTypes_ReplayFilter,
    Cos_Constants,
    Cos_Utils,
    CoSkills_Constants,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Ui_Types_UiCoInfoType,
    type GameConfigs_GameConfig,
} from "../../internal.ts";
import { useGameLanguage } from "../hooks/useGameLanguage.tsx";
import { CoBustImage } from "./GameSprites.tsx";
import { TwBadge, TwButton, TwTabs } from "./primitives.tsx";

function openHelp(text: string, title?: string): void {
    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
        getContent : () => text,
        getTitle   : title ? () => title : undefined,
    });
}

export function ReactCoInfoCard({
    gameConfig,
    coId,
    className = "",
}: {
    gameConfig : GameConfigs_GameConfig.GameConfig;
    coId       : number;
    className? : string;
}): ReactNode {
    useGameLanguage();

    const [infoType, setInfoType] = useState<Ui_Types_UiCoInfoType.UiCoInfoType>(Ui_Types_UiCoInfoType.UiCoInfoType.Basic);

    const coBasicCfg      = gameConfig.getCoBasicCfg(coId);
    const coEnergyType    = gameConfig.getCoEnergyType(coId);
    const coName          = coBasicCfg?.getName() ?? Lang_Constants.UndefinedError;
    const hasPassive      = (coBasicCfg?.getPassiveSkillIds()?.length ?? 0) > 0;
    const hasPower        = (coBasicCfg?.getPowerSkillIds()?.length ?? 0) > 0;
    const hasSuperPower   = (coBasicCfg?.getSuperPowerSkillIds()?.length ?? 0) > 0;

    const handleReplay = (): void => {
        const coCategoryId = coBasicCfg?.getCoCategoryId();
        if (coCategoryId == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0953),
            callback   : () => Helpers_GameFlow.gotoRwReplayListPanel({
                usePreviousFilter    : false,
                usePreviousPageIndex : false,
                filter               : new AuxiliaryTypes_ReplayFilter.ReplayFilter({
                    coCategoryId : coCategoryId,
                }),
            }),
        });
    };

    const selectedSkillType = infoType === Ui_Types_UiCoInfoType.UiCoInfoType.Passive
        ? CoSkills_Constants.SkillTypeId.Passive
        : infoType === Ui_Types_UiCoInfoType.UiCoInfoType.Power
            ? CoSkills_Constants.SkillTypeId.Power
            : infoType === Ui_Types_UiCoInfoType.UiCoInfoType.SuperPower
                ? CoSkills_Constants.SkillTypeId.SuperPower
                : null;

    const renderBasicRows = (): ReactNode => {
        const parameters = coBasicCfg?.getCoEnergyRequirementParams();
        if (coEnergyType === Cos_Constants.EnergyTypeId.Dor) {
            const boardCostPct = coBasicCfg?.getBoardCostPercentage() ?? 0;
            const boardColor   = boardCostPct === 50
                ? "var(--tw-text-primary)"
                : (boardCostPct > 50 ? "var(--tw-warning)" : "var(--tw-success)");
            const multiplier1  = gameConfig.getDorEnergyGainRateForAttacker();
            const multiplier2  = gameConfig.getDorEnergyGainRateForDefender();

            return (
                <div className="space-y-1.5 text-xs">
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1268)}
                        value={Lang_Utils.getCoEnergyTypeName(coEnergyType) ?? Lang_Constants.UndefinedError}
                        onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0817))}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0164)}
                        value={<span style={{ color : boardColor }}>{boardCostPct}%</span>}
                        onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0813))}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0165)}
                        value={String(coBasicCfg?.getZoneRadius() ?? "--")}
                        onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0814))}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0166)}
                        value={(coBasicCfg?.getZoneExpansionEnergyList() || []).join(" / ") || "--"}
                        onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0815))}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1272)}
                        value={coBasicCfg == null ? "--" : String(Cos_Utils.getCoMaxEnergy(coBasicCfg))}
                        onClick={() => {
                            if (multiplier1 === 1 && multiplier2 === 0) {
                                openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0816));
                            } else {
                                openHelp(Lang_Utils.getFormattedText(
                                    Lang_TextType.TextType.F0117,
                                    multiplier1 === 1 ? "" : ` * ${multiplier1}`,
                                    multiplier2 === 1 ? "" : ` * ${multiplier2}`,
                                ));
                            }
                        }}
                    />
                    {parameters?.length && parameters[1] !== 0 ? (
                        <InfoStatRow
                            label={Lang_Utils.getText(Lang_TextType.TextType.B1267)}
                            value={`${parameters[0]}%, ${parameters[1]}`}
                            onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0874))}
                        />
                    ) : null}
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0839)}
                        value={coBasicCfg?.getArtDesigner() || "--"}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0840)}
                        value={coBasicCfg?.getDataDesigner() || "--"}
                    />
                    <div className="pt-1">
                        <TwButton size="sm" variant="secondary" icon={<Play className="h-3.5 w-3.5" />} onClick={handleReplay}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0710)}
                        </TwButton>
                    </div>
                </div>
            );
        }

        if (coEnergyType === Cos_Constants.EnergyTypeId.Trilogy) {
            const param1 = gameConfig.getTrilogyEnergyGainRateForAttacker();
            const param2 = gameConfig.getTrilogyEnergyGainRateForDefender();
            return (
                <div className="space-y-1.5 text-xs">
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1268)}
                        value={Lang_Utils.getCoEnergyTypeName(coEnergyType) ?? Lang_Constants.UndefinedError}
                        onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0817))}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1271)}
                        value={parameters?.length ? `${parameters[0]}%, ${parameters[1]}` : "--"}
                        onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0818))}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1272)}
                        value={coBasicCfg == null ? "--" : String(Cos_Utils.getCoMaxEnergy(coBasicCfg))}
                        onClick={() => openHelp(Lang_Utils.getFormattedText(
                            Lang_TextType.TextType.F0134,
                            param1 === 100 ? "" : ` * ${param1}%`,
                            param2 === 100 ? "" : ` * ${param2}%`,
                        ))}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0839)}
                        value={coBasicCfg?.getArtDesigner() || "--"}
                    />
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0840)}
                        value={coBasicCfg?.getDataDesigner() || "--"}
                    />
                    <div className="pt-1">
                        <TwButton size="sm" variant="secondary" icon={<Play className="h-3.5 w-3.5" />} onClick={handleReplay}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0710)}
                        </TwButton>
                    </div>
                </div>
            );
        }

        return null;
    };

    const renderSkillSection = (skillType: CoSkills_Constants.SkillTypeId): ReactNode => {
        const skillIds   = gameConfig.getCoSkillArray(coId, skillType) ?? [];
        const hasSkill   = skillIds.length > 0;
        const energyCost = skillType === CoSkills_Constants.SkillTypeId.Power
            ? coBasicCfg?.getPowerEnergy()
            : skillType === CoSkills_Constants.SkillTypeId.SuperPower
                ? coBasicCfg?.getSuperPowerEnergy()
                : null;
        const descArray = Lang_Utils.getCoSkillDescArray({
            coId         : coId,
            skillType    : skillType,
            gameConfig   : gameConfig,
            languageType : Lang_Utils.getCurrentLanguageType(),
            isExtra      : false,
        });
        const extraDesc = Lang_Utils.getCoSkillDescArray({
            coId         : coId,
            skillType    : skillType,
            gameConfig   : gameConfig,
            languageType : Lang_Utils.getCurrentLanguageType(),
            isExtra      : true,
        });

        return (
            <div className="space-y-2 text-xs">
                <InfoStatRow
                    label={Lang_Utils.getText(Lang_TextType.TextType.B1273)}
                    value={Lang_Utils.getCoSkillTypeName(skillType) ?? Lang_Constants.UndefinedError}
                    onClick={() => openHelp(Lang_Utils.getText(Lang_TextType.TextType.A0819))}
                />
                {hasSkill && skillType !== CoSkills_Constants.SkillTypeId.Passive && energyCost != null && (
                    <InfoStatRow
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0167)}
                        value={String(energyCost)}
                    />
                )}
                <div className="tw-elevated-surface space-y-1.5 p-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B1215)}
                        </span>
                        {extraDesc && (
                            <button
                                type="button"
                                onClick={() => openHelp(extraDesc.map(v => `- ${v}`).join("\n"), Lang_Utils.getText(Lang_TextType.TextType.B1215))}
                                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium hover:underline"
                                style={{ color : "var(--tw-accent-secondary)" }}
                            >
                                <HelpCircle className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                    <div className="space-y-1 leading-relaxed" style={{ color : "var(--tw-text-secondary)" }}>
                        {(descArray?.length ? descArray : [Lang_Constants.UndefinedError]).map((desc, idx) => (
                            <div key={idx}>- {desc || Lang_Constants.UndefinedError}</div>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className={`flex flex-col gap-3 ${className}`}>
            {/* Portrait + Name Header */}
            <div className="tw-elevated-surface flex items-center gap-4 p-3">
                <div
                    className="flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden border"
                    style={{ borderColor : "var(--tw-border-strong)", backgroundColor : "var(--tw-bg-input)" }}
                >
                    <CoBustImage gameConfig={gameConfig} coId={coId} width={96} height={112} />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <h4 className="truncate text-base font-bold" style={{ color : "var(--tw-text-primary)" }}>
                            {coName}
                        </h4>
                        <TwBadge tone="neutral">#{coId}</TwBadge>
                    </div>
                    <TwTabs
                        activeId={infoType}
                        onSelect={id => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setInfoType(id);
                        }}
                        items={[
                            { id : Ui_Types_UiCoInfoType.UiCoInfoType.Basic,      label : "INFO" },
                            { id : Ui_Types_UiCoInfoType.UiCoInfoType.Passive,    label : <span className={hasPassive ? "" : "opacity-40"}>{Lang_Utils.getText(Lang_TextType.TextType.B0576)}</span> },
                            { id : Ui_Types_UiCoInfoType.UiCoInfoType.Power,      label : <span className={hasPower ? "" : "opacity-40"}>{Lang_Utils.getText(Lang_TextType.TextType.B0577)}</span> },
                            { id : Ui_Types_UiCoInfoType.UiCoInfoType.SuperPower, label : <span className={hasSuperPower ? "" : "opacity-40"}>{Lang_Utils.getText(Lang_TextType.TextType.B0578)}</span> },
                        ]}
                    />
                </div>
            </div>

            {selectedSkillType == null ? renderBasicRows() : renderSkillSection(selectedSkillType)}
        </div>
    );
}

function InfoStatRow({
    label,
    value,
    onClick,
}: {
    label    : string;
    value    : ReactNode;
    onClick? : () => void;
}): ReactNode {
    const content = (
        <>
            <span className="flex items-center gap-1" style={{ color : "var(--tw-text-muted)" }}>
                {label}
                {onClick && <HelpCircle className="h-3 w-3 opacity-65" />}
            </span>
            <span className="font-semibold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>
                {value}
            </span>
        </>
    );

    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                className="tw-elevated-surface flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-left transition hover:brightness-110"
            >
                {content}
            </button>
        );
    }
    return (
        <div className="tw-elevated-surface flex items-center justify-between gap-3 px-3 py-1.5">
            {content}
        </div>
    );
}
