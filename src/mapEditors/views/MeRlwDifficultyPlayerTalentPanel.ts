import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Graphics_Constants,
    Helpers_ImageSource,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    RogueLike_Constants,
    RogueLike_Utils,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Utils_ClientErrorCode,
    type GameConfigs_GameConfig,
    type MapEditor_Models_MeWar,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internal.ts";
import type { RogueLikeTalentCfg } from "../../proto/schema/CommonProto/Config/RogueLikeTalentCfg.ts";
import type { RlwDifficultyRuleData } from "../../proto/schema/CommonProto/Map/RlwDifficultyRuleData.ts";
import type { OwnedTalentData } from "../../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";
import type { TemplateWarRule } from "../../proto/schema/CommonProto/WarRule/TemplateWarRule.ts";

export interface OpenData {
    war            : MapEditor_Models_MeWar.MeWar;
    difficultyRule : RlwDifficultyRuleData;
    onModified?    : () => void;
}

interface AiPlayerOption {
    playerIndex : number;
    coId        : number;
}

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                 : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!              : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupPlayerSwitch!       : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgCoHead!               : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelPlayer!             : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnPreviousPlayer!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNextPlayer!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!                : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelSelectedTitle!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnToggleSelectedListMode!  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoSelectedTalent!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listSelectedTalent!         : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentRenderer>;
    private readonly _listSelectedTalentBrief!    : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForSelectedTalentBriefRenderer>;
    private readonly _btnClearForce!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClearInvalid!            : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelAvailableTitle!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnRarityAll!               : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityCommon!            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityUncommon!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityRare!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityEpic!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityLegendary!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoAvailableTalent!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listAvailableTalent!        : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentRenderer>;
    private readonly _labelStatus!                : Ui_Interfaces_IUiLabel.IUiLabel;

    private _selectedPlayerIndex       : number | null = null;
    private _selectedRarity            : RogueLike_Constants.RarityId | null = null;
    private _isSelectedTalentBriefMode = true;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,                  callback : this.closePanel },
            { ui : this._btnPreviousPlayer,         callback : this._onTouchedBtnPreviousPlayer },
            { ui : this._btnNextPlayer,             callback : this._onTouchedBtnNextPlayer },
            { ui : this._btnToggleSelectedListMode, callback : this._onTouchedBtnToggleSelectedListMode },
            { ui : this._btnClearForce,             callback : this._onTouchedBtnClearForce },
            { ui : this._btnClearInvalid,           callback : this._onTouchedBtnClearInvalid },
            { ui : this._btnRarityAll,              callback : () => this._selectRarity(null) },
            { ui : this._btnRarityCommon,           callback : () => this._selectRarity(RogueLike_Constants.RarityId.Common) },
            { ui : this._btnRarityUncommon,         callback : () => this._selectRarity(RogueLike_Constants.RarityId.Uncommon) },
            { ui : this._btnRarityRare,             callback : () => this._selectRarity(RogueLike_Constants.RarityId.Rare) },
            { ui : this._btnRarityEpic,             callback : () => this._selectRarity(RogueLike_Constants.RarityId.Epic) },
            { ui : this._btnRarityLegendary,        callback : () => this._selectRarity(RogueLike_Constants.RarityId.Legendary) },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listSelectedTalent.setItemRendererClass(TalentRenderer);
        this._listSelectedTalentBrief.setItemRendererClass(SelectedTalentBriefRenderer);
        this._listAvailableTalent.setItemRendererClass(TalentRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._selectedRarity            = null;
        this._isSelectedTalentBriefMode = true;

        const aiPlayers = this._getAiPlayerOptions();
        this._selectedPlayerIndex = aiPlayers[0]?.playerIndex ?? null;
        await this._updateView({
            resetSelectedPosition  : true,
            resetAvailablePosition : true,
        });
    }

    protected override async _onClosed(): Promise<void> {
        this._selectedPlayerIndex = null;
        await Promise.all([
            this._listSelectedTalent.removeAllItems(),
            this._listSelectedTalentBrief.removeAllItems(),
            this._listAvailableTalent.removeAllItems(),
        ]);
        await super._onClosed();
    }

    private _onNotifyLanguageChanged(): void {
        void this._updateView();
    }

    private _getTemplateWarRule(): TemplateWarRule | null {
        const openData = this.getOpenData();
        if (openData == null) {
            return null;
        }
        const ruleId = openData.difficultyRule.getTemplateWarRuleId();
        return openData.war.getTemplateWarRuleArray().find(v => v.getRuleId() === ruleId) ?? null;
    }

    private _getAiPlayerOptions(): AiPlayerOption[] {
        const openData        = this.getOpenData();
        const templateWarRule = this._getTemplateWarRule();
        if ((openData == null) || (templateWarRule == null)) {
            return [];
        }

        const playersCount   = openData.war.getPlayersCountUnneutral();
        const playerRuleList = templateWarRule.getWarRuleCommonData()?.getPlayerRuleList() ?? [];
        const options        : AiPlayerOption[] = [];
        for (let playerIndex = Players_Constants.PlayerIndex.First; playerIndex <= playersCount; ++playerIndex) {
            const aiCoId = playerRuleList.find(v => v.getPlayerIndex() === playerIndex)?.getRlwAiCoId();
            if (aiCoId != null) {
                options.push({ playerIndex : playerIndex, coId : aiCoId });
            }
        }
        return options;
    }

    private _getSelectedAiOption(): AiPlayerOption | null {
        const options = this._getAiPlayerOptions();
        if (options.length <= 0) {
            this._selectedPlayerIndex = null;
            return null;
        }
        const found = options.find(v => v.playerIndex === this._selectedPlayerIndex);
        if (found != null) {
            return found;
        }
        this._selectedPlayerIndex = options[0].playerIndex;
        return options[0];
    }

    private _onTouchedBtnPreviousPlayer(): void {
        const options = this._getAiPlayerOptions();
        if (options.length <= 1) {
            return;
        }
        const currIndex = options.findIndex(v => v.playerIndex === this._selectedPlayerIndex);
        const nextIndex = currIndex <= 0 ? options.length - 1 : currIndex - 1;
        this._selectedPlayerIndex = options[nextIndex].playerIndex;
        void this._updateView({
            resetSelectedPosition  : true,
            resetAvailablePosition : true,
        });
    }

    private _onTouchedBtnNextPlayer(): void {
        const options = this._getAiPlayerOptions();
        if (options.length <= 1) {
            return;
        }
        const currIndex = options.findIndex(v => v.playerIndex === this._selectedPlayerIndex);
        const nextIndex = currIndex < 0 ? 0 : (currIndex + 1) % options.length;
        this._selectedPlayerIndex = options[nextIndex].playerIndex;
        void this._updateView({
            resetSelectedPosition  : true,
            resetAvailablePosition : true,
        });
    }

    private _onTouchedBtnToggleSelectedListMode(): void {
        this._isSelectedTalentBriefMode = !this._isSelectedTalentBriefMode;
        void this._updateSelectedTalentArea(true);
    }

    private _onTouchedBtnClearForce(): void {
        const openData = this.getOpenData();
        const option   = this._getSelectedAiOption();
        if ((openData == null) || (option == null) || (openData.war.getIsReviewingMap())) {
            return;
        }

        if (RogueLike_Utils.clearDifficultyPlayerTalents(openData.difficultyRule, option.playerIndex)) {
            openData.war.setIsMapModified(true);
            openData.onModified?.();
            void this._updateView();
        }
    }

    private _onTouchedBtnClearInvalid(): void {
        const openData = this.getOpenData();
        if ((openData == null) || (openData.war.getIsReviewingMap())) {
            return;
        }

        const changed = RogueLike_Utils.pruneInvalidDifficultyPlayerTalents({
            difficultyRule        : openData.difficultyRule,
            templateWarRule       : this._getTemplateWarRule(),
            playersCountUnneutral : openData.war.getPlayersCountUnneutral(),
            gameConfig            : openData.war.getGcData(),
        });
        if (changed) {
            openData.war.setIsMapModified(true);
            openData.onModified?.();
            void this._updateView();
        }
    }

    private _selectRarity(rarity: RogueLike_Constants.RarityId | null): void {
        this._selectedRarity = rarity;
        void this._updateView({
            resetAvailablePosition : true,
        });
    }

    public setTalentCountForSelectedPlayer(talentId: number, nextCount: number): void {
        const openData = this.getOpenData();
        const option   = this._getSelectedAiOption();
        if ((openData == null) || (option == null) || (openData.war.getIsReviewingMap())) {
            return;
        }

        const gameConfig = openData.war.getGcData();
        const talentCfg  = gameConfig.getRogueLikeTalentCfg(talentId);
        const target     = Math.max(0, Math.floor(nextCount));
        if (target > 0) {
            if ((talentCfg == null) || (!talentCfg.getIsEnabled()) || (talentCfg.getBaseWeight() <= 0)) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20));
                return;
            }

            const coCfg = gameConfig.getCoBasicCfg(option.coId);
            if ((coCfg == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, talentCfg, option.coId, coCfg.getCoEnergyTypeId()))) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22));
                return;
            }

            const maxAllowed = this._getMaxStackForTalent(talentCfg);
            if (target > maxAllowed) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21));
                return;
            }

            const currentOwned = RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(openData.difficultyRule, option.playerIndex);
            if (RogueLike_Utils.hasTalentMutexConflict(gameConfig, currentOwned, talentCfg)) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23));
                return;
            }

            if (this._checkWouldExceedSkillLimitAfterSet(gameConfig, currentOwned, talentCfg, target)) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24));
                return;
            }
        }

        if (RogueLike_Utils.setDifficultyPlayerTalentCount({
            difficultyRule : openData.difficultyRule,
            playerIndex    : option.playerIndex,
            talentId       : talentId,
            count          : target,
        })) {
            openData.war.setIsMapModified(true);
            openData.onModified?.();
            void this._updateView();
        }
    }

    public openInputCountForSelectedPlayer(talentId: number, currentCount: number, maxAllowed: number): void {
        const openData = this.getOpenData();
        if ((openData == null) || (openData.war.getIsReviewingMap())) {
            return;
        }
        const gameConfig = openData.war.getGcData();
        const talentCfg  = gameConfig.getRogueLikeTalentCfg(talentId);
        const title      = talentCfg != null ? RogueLike_Utils.getTalentName(gameConfig, talentCfg) : `#${talentId}`;

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => title,
            currentValue : currentCount,
            minValue     : 0,
            maxValue     : Math.max(currentCount, maxAllowed),
            callback     : value => {
                this.setTalentCountForSelectedPlayer(talentId, value);
            },
        });
    }

    private _getMaxStackForTalent(cfg: RogueLikeTalentCfg): number {
        const cfgMax = cfg.getMaxStackCount();
        return cfgMax > 0
            ? Math.min(cfgMax, RogueLike_Constants.MaxPresetTalentStackCount)
            : RogueLike_Constants.MaxPresetTalentStackCount;
    }

    private _checkWouldExceedSkillLimitAfterSet(
        gameConfig   : GameConfigs_GameConfig.GameConfig,
        currentOwned : readonly OwnedTalentData[],
        targetCfg    : RogueLikeTalentCfg,
        targetCount  : number,
    ): boolean {
        const targetId = targetCfg.getTalentId();
        let passive    = targetCfg.getAdditionalPassiveSkillIdList().length * targetCount;
        let cop        = targetCfg.getAdditionalCopSkillIdList().length * targetCount;
        let scop       = targetCfg.getAdditionalScopSkillIdList().length * targetCount;
        for (const owned of currentOwned) {
            if ((owned.getTalentId() === targetId) || (owned.getCount() <= 0)) {
                continue;
            }
            const cfg = gameConfig.getRogueLikeTalentCfg(owned.getTalentId());
            if (cfg == null) {
                continue;
            }
            passive += cfg.getAdditionalPassiveSkillIdList().length * owned.getCount();
            cop     += cfg.getAdditionalCopSkillIdList().length * owned.getCount();
            scop    += cfg.getAdditionalScopSkillIdList().length * owned.getCount();
        }
        const maxSkills = Players_Constants.AdditionalCoSkillIdList.MaxCount;
        return (passive > maxSkills) || (cop > maxSkills) || (scop > maxSkills);
    }

    private async _updateView(options?: {
        resetSelectedPosition?  : boolean;
        resetAvailablePosition? : boolean;
    }): Promise<void> {
        this._updateStaticTexts();
        this._updatePlayerSwitch();
        this._updateFilterButtons();
        this._updateStatus();
        await this._updateTalentLists(options);
    }

    private _updateStaticTexts(): void {
        const openData   = this.getOpenData();
        const isEditable = (openData != null) && (!openData.war.getIsReviewingMap());
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwAiPresetTalents);
        this._labelSelectedTitle.setLangText(Lang_TextType.TextType.RlwSelectedTalents);
        this._labelAvailableTitle.setLangText(Lang_TextType.TextType.RlwAvailableTalents);
        this._labelNoSelectedTalent.setLangText(Lang_TextType.TextType.None);
        this._labelNoAvailableTalent.setLangText(Lang_TextType.TextType.None);
        this._btnClearForce.setLangText(Lang_TextType.TextType.B0391);
        this._btnClearInvalid.setLangText(Lang_TextType.TextType.RlwClearInvalid);
        this._btnClearInvalid.setIsVisible(isEditable);

        this._btnRarityAll.setLangText(Lang_TextType.TextType.B0120);
        this._btnRarityCommon.setLangText(Lang_TextType.TextType.RlwRarityCommon);
        this._btnRarityUncommon.setLangText(Lang_TextType.TextType.RlwRarityUncommon);
        this._btnRarityRare.setLangText(Lang_TextType.TextType.RlwRarityRare);
        this._btnRarityEpic.setLangText(Lang_TextType.TextType.RlwRarityEpic);
        this._btnRarityLegendary.setLangText(Lang_TextType.TextType.RlwRarityLegendary);
    }

    private _updatePlayerSwitch(): void {
        const openData   = this.getOpenData();
        const isEditable = (openData != null) && (!openData.war.getIsReviewingMap());
        const options    = this._getAiPlayerOptions();
        const option     = this._getSelectedAiOption();
        if ((openData == null) || (option == null)) {
            this._groupPlayerSwitch.setIsVisible(false);
            this._btnClearForce.setIsVisible(false);
            return;
        }

        const gameConfig = openData.war.getGcData();
        const coName     = gameConfig.getCoBasicCfg(option.coId)?.getName() ?? `CO#${option.coId}`;
        this._groupPlayerSwitch.setIsVisible(true);
        this._btnClearForce.setIsVisible(isEditable);
        this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, option.coId) ?? ``);
        this._labelPlayer.setText(`${Lang_Utils.getPlayerForceName(option.playerIndex)} ${coName}`);
        this._btnPreviousPlayer.setIsVisible(options.length > 1);
        this._btnNextPlayer.setIsVisible(options.length > 1);
    }

    private _updateFilterButtons(): void {
        const buttons: [RogueLike_Constants.RarityId | null, Ui_Interfaces_IUiButton.IUiButton][] = [
            [null,                                      this._btnRarityAll],
            [RogueLike_Constants.RarityId.Common,       this._btnRarityCommon],
            [RogueLike_Constants.RarityId.Uncommon,     this._btnRarityUncommon],
            [RogueLike_Constants.RarityId.Rare,         this._btnRarityRare],
            [RogueLike_Constants.RarityId.Epic,         this._btnRarityEpic],
            [RogueLike_Constants.RarityId.Legendary,    this._btnRarityLegendary],
        ];
        for (const [rarity, btn] of buttons) {
            const isSelected = this._selectedRarity === rarity;
            btn.setTextColor(rarity == null ? 0xFFFFFF : RogueLike_Utils.getRarityColor(rarity));
            btn.setTextBold(isSelected);
            btn.setAlpha(isSelected ? 1 : 0.55);
        }
    }

    private _updateStatus(): void {
        const openData        = this.getOpenData();
        const templateWarRule = this._getTemplateWarRule();
        if ((openData == null) || (templateWarRule == null)) {
            this._labelStatus.setText(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_06));
            this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Yellow);
            return;
        }

        const errorCode = RogueLike_Utils.getErrorCodeForDifficultyPlayerTalentArray({
            playerTalentArray     : openData.difficultyRule.getPlayerTalentArray(),
            templateWarRule       : templateWarRule,
            playersCountUnneutral : openData.war.getPlayersCountUnneutral(),
            gameConfig            : openData.war.getGcData(),
        });
        if (errorCode === Utils_ClientErrorCode.ClientErrorCode.NoError) {
            const { forcesCount, totalStacks } = RogueLike_Utils.getDifficultyPlayerTalentCountSummary(openData.difficultyRule);
            this._labelStatus.setText(
                forcesCount > 0
                    ? Lang_Utils.getFormattedText(Lang_TextType.TextType.RlwFormatAiPresetTalentsBrief, forcesCount, totalStacks)
                    : Lang_Utils.getText(Lang_TextType.TextType.A0786),
            );
            this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Green);
        } else {
            this._labelStatus.setText(Lang_Utils.getErrorText(errorCode));
            this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Yellow);
        }
    }

    private _createTalentRendererData({
        talentId,
        cfg,
        count,
        currentOwned,
        coId,
        coEnergyTypeId,
        isEditable,
        gameConfig,
    }: {
        talentId       : number;
        cfg            : RogueLikeTalentCfg | null;
        count          : number;
        currentOwned   : readonly OwnedTalentData[];
        coId           : number;
        coEnergyTypeId : number | null;
        isEditable     : boolean;
        gameConfig     : GameConfigs_GameConfig.GameConfig;
    }): DataForTalentRenderer {
        let hintText   = ``;
        let canAddMore = isEditable;
        let maxAllowed = 0;

        if ((cfg == null) || (!cfg.getIsEnabled()) || (cfg.getBaseWeight() <= 0)) {
            canAddMore = false;
            hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20);
        } else {
            maxAllowed = this._getMaxStackForTalent(cfg);
            if ((coEnergyTypeId == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, cfg, coId, coEnergyTypeId))) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22);
            } else if (count > maxAllowed) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21);
            } else if (RogueLike_Utils.hasTalentMutexConflict(gameConfig, currentOwned, cfg)) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23);
            } else if ((count > 0) && this._checkWouldExceedSkillLimitAfterSet(gameConfig, currentOwned, cfg, count)) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24);
            } else if (count >= maxAllowed) {
                canAddMore = false;
            } else if (this._checkWouldExceedSkillLimitAfterSet(gameConfig, currentOwned, cfg, count + 1)) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24);
            }
        }

        return {
            talentId   : talentId,
            cfg        : cfg,
            count      : count,
            maxAllowed : maxAllowed,
            canAddMore : canAddMore,
            isEditable : isEditable,
            hintText   : hintText,
            gameConfig : gameConfig,
            panel      : this,
        };
    }

    private _compareTalentRendererData(a: DataForTalentRenderer, b: DataForTalentRenderer): number {
        const aRarity = a.cfg?.getRarity() ?? 0;
        const bRarity = b.cfg?.getRarity() ?? 0;
        return (aRarity - bRarity) || (a.talentId - b.talentId);
    }

    private async _updateTalentLists(options?: {
        resetSelectedPosition?  : boolean;
        resetAvailablePosition? : boolean;
    }): Promise<void> {
        await Promise.all([
            this._updateSelectedTalentArea(options?.resetSelectedPosition ?? false),
            this._updateAvailableTalentList(options?.resetAvailablePosition ?? false),
        ]);
    }

    private async _updateSelectedTalentArea(resetPosition: boolean): Promise<void> {
        const isBrief = this._isSelectedTalentBriefMode;
        this._btnToggleSelectedListMode.setLangText(isBrief ? Lang_TextType.TextType.B1187 : Lang_TextType.TextType.B1186);
        this._listSelectedTalent.setIsVisible(!isBrief);
        this._listSelectedTalentBrief.setIsVisible(isBrief);

        const openData = this.getOpenData();
        const option   = this._getSelectedAiOption();
        if ((openData == null) || (option == null)) {
            this._labelNoSelectedTalent.setIsVisible(true);
            await Promise.all([
                this._listSelectedTalent.removeAllItems(),
                this._listSelectedTalentBrief.removeAllItems(),
            ]);
            return;
        }

        const gameConfig   = openData.war.getGcData();
        const isEditable   = !openData.war.getIsReviewingMap();
        const currentOwned = RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(openData.difficultyRule, option.playerIndex);
        const countById    = new Map<number, number>();
        for (const owned of currentOwned) {
            const count = owned.getCount();
            if (count > 0) {
                countById.set(owned.getTalentId(), count);
            }
        }

        const coCfg          = gameConfig.getCoBasicCfg(option.coId);
        const coEnergyTypeId = coCfg?.getCoEnergyTypeId() ?? null;
        const selectedItems  : DataForTalentRenderer[] = [];
        for (const [talentId, count] of countById) {
            selectedItems.push(this._createTalentRendererData({
                talentId       : talentId,
                cfg            : gameConfig.getRogueLikeTalentCfg(talentId) ?? null,
                count          : count,
                currentOwned   : currentOwned,
                coId           : option.coId,
                coEnergyTypeId : coEnergyTypeId,
                isEditable     : isEditable,
                gameConfig     : gameConfig,
            }));
        }
        selectedItems.sort((a, b) => this._compareTalentRendererData(a, b));

        this._labelNoSelectedTalent.setIsVisible(selectedItems.length <= 0);
        if (isBrief) {
            const briefItems: DataForSelectedTalentBriefRenderer[] = selectedItems.map(item => ({
                talentId   : item.talentId,
                cfg        : item.cfg,
                count      : item.count,
                maxAllowed : item.maxAllowed,
                gameConfig : item.gameConfig,
            }));
            await Promise.all([
                this._listSelectedTalent.removeAllItems(),
                this._listSelectedTalentBrief.bindData(briefItems, resetPosition),
            ]);
        } else {
            await Promise.all([
                this._listSelectedTalentBrief.removeAllItems(),
                this._listSelectedTalent.bindData(selectedItems, resetPosition),
            ]);
        }
    }

    private async _updateAvailableTalentList(resetPosition: boolean): Promise<void> {
        const openData = this.getOpenData();
        const option   = this._getSelectedAiOption();
        if ((openData == null) || (option == null)) {
            this._labelNoAvailableTalent.setIsVisible(true);
            await this._listAvailableTalent.removeAllItems();
            return;
        }

        const gameConfig   = openData.war.getGcData();
        const isEditable   = !openData.war.getIsReviewingMap();
        const currentOwned = RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(openData.difficultyRule, option.playerIndex);
        const countById    = new Map<number, number>();
        for (const owned of currentOwned) {
            const count = owned.getCount();
            if (count > 0) {
                countById.set(owned.getTalentId(), count);
            }
        }

        const coCfg          = gameConfig.getCoBasicCfg(option.coId);
        const coEnergyTypeId = coCfg?.getCoEnergyTypeId() ?? null;
        const availableItems : DataForTalentRenderer[] = [];
        for (const cfg of gameConfig.getAllRogueLikeTalentCfgArray()) {
            if ((!cfg.getIsEnabled()) || (cfg.getBaseWeight() <= 0)) {
                continue;
            }
            if ((coEnergyTypeId == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, cfg, option.coId, coEnergyTypeId))) {
                continue;
            }
            if ((this._selectedRarity != null) && (cfg.getRarity() !== this._selectedRarity)) {
                continue;
            }

            const talentId = cfg.getTalentId();
            availableItems.push(this._createTalentRendererData({
                talentId       : talentId,
                cfg            : cfg,
                count          : countById.get(talentId) ?? 0,
                currentOwned   : currentOwned,
                coId           : option.coId,
                coEnergyTypeId : coEnergyTypeId,
                isEditable     : isEditable,
                gameConfig     : gameConfig,
            }));
        }
        availableItems.sort((a, b) => this._compareTalentRendererData(a, b));

        this._labelNoAvailableTalent.setIsVisible(availableItems.length <= 0);
        await this._listAvailableTalent.bindData(availableItems, resetPosition);
    }
}

interface DataForSelectedTalentBriefRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    cfg        : RogueLikeTalentCfg | null;
    count      : number;
    maxAllowed : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}

class SelectedTalentBriefRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForSelectedTalentBriefRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, cfg, count, maxAllowed, gameConfig } = openData;
        if (cfg != null) {
            const rarity        = cfg.getRarity() as RogueLike_Constants.RarityId;
            const maxStackCount = cfg.getMaxStackCount() > 0 ? maxAllowed : 0;
            this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
            this._labelName.setTextColor(RogueLike_Utils.getRarityColor(rarity));
            this._labelOwnedCount.setText(`x ${RogueLike_Utils.formatTalentCountText(count, maxStackCount)}`);
            this._labelOwnedCount.setTextColor(0x69F0AE);
        } else {
            this._labelName.setText(`#${talentId}`);
            this._labelName.setTextColor(Graphics_Constants.ColorValue.Red);
            this._labelOwnedCount.setText(`x ${count}`);
            this._labelOwnedCount.setTextColor(Graphics_Constants.ColorValue.Red);
        }
    }
}

interface DataForTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    cfg        : RogueLikeTalentCfg | null;
    count      : number;
    maxAllowed : number;
    canAddMore : boolean;
    isEditable : boolean;
    hintText   : string;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    panel      : Panel;
}

class TalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForTalentRenderer> {
    private readonly _labelName!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelRarity! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelHint!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnMinus!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelCount!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnPlus!     : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnMinus,   callback : this._onTouchedBtnMinus },
            { ui : this._btnPlus,    callback : this._onTouchedBtnPlus },
            { ui : this._labelCount, callback : this._onTouchedLabelCount },
        ]);

        this._btnMinus.setText(`-`);
        this._btnPlus.setText(`+`);
    }

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, cfg, count, maxAllowed, canAddMore, isEditable, hintText, gameConfig } = openData;
        if (cfg != null) {
            const rarity = cfg.getRarity() as RogueLike_Constants.RarityId;
            const color  = RogueLike_Utils.getRarityColor(rarity);
            this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
            this._labelName.setTextColor(color);
            this._labelRarity.setLangText(RogueLike_Utils.getRarityNameTextType(rarity));
            this._labelRarity.setTextColor(color);
            this._labelDesc.setText(RogueLike_Utils.getTalentDesc(gameConfig, cfg));
        } else {
            this._labelName.setText(`#${talentId}`);
            this._labelName.setTextColor(Graphics_Constants.ColorValue.Red);
            this._labelRarity.setText(`?`);
            this._labelRarity.setTextColor(Graphics_Constants.ColorValue.Red);
            this._labelDesc.setText(``);
        }

        this._labelHint.setText(hintText);
        const maxStackText = (cfg != null) && (cfg.getMaxStackCount() > 0) ? `/${maxAllowed}` : ``;
        this._labelCount.setText(`${count}${maxStackText}`);
        this._labelCount.setTextColor(count > 0 ? Graphics_Constants.ColorValue.Green : Graphics_Constants.ColorValue.Dark);

        const canMinus = isEditable && (count > 0);
        this._btnMinus.setIsVisible(isEditable);
        this._btnMinus.setAlpha(canMinus ? 1 : 0.4);
        this._btnPlus.setIsVisible(isEditable);
        this._btnPlus.setAlpha(canAddMore ? 1 : 0.4);
    }

    private _onTouchedBtnMinus(): void {
        const openData = this.getOpenData();
        if ((openData == null) || (!openData.isEditable) || (openData.count <= 0)) {
            return;
        }
        openData.panel.setTalentCountForSelectedPlayer(openData.talentId, openData.count - 1);
    }

    private _onTouchedBtnPlus(): void {
        const openData = this.getOpenData();
        if ((openData == null) || (!openData.isEditable)) {
            return;
        }
        openData.panel.setTalentCountForSelectedPlayer(openData.talentId, openData.count + 1);
    }

    private _onTouchedLabelCount(): void {
        const openData = this.getOpenData();
        if ((openData == null) || (!openData.isEditable)) {
            return;
        }
        openData.panel.openInputCountForSelectedPlayer(openData.talentId, openData.count, openData.maxAllowed);
    }
}
