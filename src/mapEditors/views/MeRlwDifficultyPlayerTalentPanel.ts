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
    Sounds_Constants,
    Sounds_SoundPlayer,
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
    private readonly _imgMask!               : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!            : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupPlayerSwitch!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgCoHead!             : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelPlayer!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnPreviousPlayer!     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNextPlayer!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClearForce!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!              : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _btnRarityAll!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityCommon!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityUncommon!     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityRare!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityEpic!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityLegendary!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnToggleOnlySelected! : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClearInvalid!       : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelNoTalent!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listTalent!            : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentRenderer>;
    private readonly _labelStatus!           : Ui_Interfaces_IUiLabel.IUiLabel;

    private _selectedPlayerIndex : number | null = null;
    private _selectedRarity      : RogueLike_Constants.RarityId | null = null;
    private _isOnlySelected      = false;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,              callback : this.closePanel },
            { ui : this._btnPreviousPlayer,     callback : this._onTouchedBtnPreviousPlayer },
            { ui : this._btnNextPlayer,         callback : this._onTouchedBtnNextPlayer },
            { ui : this._btnClearForce,         callback : this._onTouchedBtnClearForce },
            { ui : this._btnClearInvalid,       callback : this._onTouchedBtnClearInvalid },
            { ui : this._btnToggleOnlySelected, callback : this._onTouchedBtnToggleOnlySelected },
            { ui : this._btnRarityAll,          callback : () => this._selectRarity(null) },
            { ui : this._btnRarityCommon,       callback : () => this._selectRarity(RogueLike_Constants.RarityId.Common) },
            { ui : this._btnRarityUncommon,     callback : () => this._selectRarity(RogueLike_Constants.RarityId.Uncommon) },
            { ui : this._btnRarityRare,         callback : () => this._selectRarity(RogueLike_Constants.RarityId.Rare) },
            { ui : this._btnRarityEpic,         callback : () => this._selectRarity(RogueLike_Constants.RarityId.Epic) },
            { ui : this._btnRarityLegendary,    callback : () => this._selectRarity(RogueLike_Constants.RarityId.Legendary) },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listTalent.setItemRendererClass(TalentRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._selectedRarity = null;
        this._isOnlySelected = false;

        const aiPlayers = this._getAiPlayerOptions();
        this._selectedPlayerIndex = aiPlayers[0]?.playerIndex ?? null;
        await this._updateView();
    }

    protected override async _onClosed(): Promise<void> {
        this._selectedPlayerIndex = null;
        await this._listTalent.removeAllItems();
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
                options.push({ playerIndex, coId : aiCoId });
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
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void this._updateView();
    }

    private _onTouchedBtnNextPlayer(): void {
        const options = this._getAiPlayerOptions();
        if (options.length <= 1) {
            return;
        }
        const currIndex = options.findIndex(v => v.playerIndex === this._selectedPlayerIndex);
        const nextIndex = currIndex < 0 ? 0 : (currIndex + 1) % options.length;
        this._selectedPlayerIndex = options[nextIndex].playerIndex;
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void this._updateView();
    }

    private _onTouchedBtnClearForce(): void {
        const openData = this.getOpenData();
        const option   = this._getSelectedAiOption();
        if ((openData == null) || (option == null) || (openData.war.getIsReviewingMap())) {
            return;
        }

        if (RogueLike_Utils.clearDifficultyPlayerTalents(openData.difficultyRule, option.playerIndex)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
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
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            openData.war.setIsMapModified(true);
            openData.onModified?.();
            void this._updateView();
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        }
    }

    private _onTouchedBtnToggleOnlySelected(): void {
        this._isOnlySelected = !this._isOnlySelected;
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void this._updateView();
    }

    private _selectRarity(rarity: RogueLike_Constants.RarityId | null): void {
        this._selectedRarity = rarity;
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void this._updateView();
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
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20));
                return;
            }

            const coCfg = gameConfig.getCoBasicCfg(option.coId);
            if ((coCfg == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, talentCfg, option.coId, coCfg.getCoEnergyTypeId()))) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22));
                return;
            }

            const maxAllowed = this._getMaxStackForTalent(talentCfg);
            if (target > maxAllowed) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21));
                return;
            }

            const currentOwned = RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(openData.difficultyRule, option.playerIndex);
            if (RogueLike_Utils.hasTalentMutexConflict(gameConfig, currentOwned, talentCfg)) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23));
                return;
            }

            if (this._checkWouldExceedSkillLimitAfterSet(gameConfig, currentOwned, talentCfg, target)) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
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
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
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

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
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
        currentOwned : readonly { getTalentId(): number; getCount(): number }[],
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

    private async _updateView(): Promise<void> {
        this._updateStaticTexts();
        this._updatePlayerSwitch();
        this._updateFilterButtons();
        this._updateStatus();
        await this._updateTalentList();
    }

    private _updateStaticTexts(): void {
        const openData   = this.getOpenData();
        const isEditable = (openData != null) && (!openData.war.getIsReviewingMap());
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwAiPresetTalents);
        this._labelNoTalent.setLangText(Lang_TextType.TextType.None);
        this._btnClearForce.setLangText(Lang_TextType.TextType.RlwClearCurrentForce);
        this._btnClearInvalid.setLangText(Lang_TextType.TextType.RlwClearInvalid);
        this._btnToggleOnlySelected.setLangText(Lang_TextType.TextType.RlwOnlySelected);
        this._btnClearForce.setIsVisible(isEditable);
        this._btnClearInvalid.setIsVisible(isEditable);

        this._btnRarityAll.setLangText(Lang_TextType.TextType.B0366);
        this._btnRarityCommon.setLangText(Lang_TextType.TextType.RlwRarityCommon);
        this._btnRarityUncommon.setLangText(Lang_TextType.TextType.RlwRarityUncommon);
        this._btnRarityRare.setLangText(Lang_TextType.TextType.RlwRarityRare);
        this._btnRarityEpic.setLangText(Lang_TextType.TextType.RlwRarityEpic);
        this._btnRarityLegendary.setLangText(Lang_TextType.TextType.RlwRarityLegendary);
    }

    private _updatePlayerSwitch(): void {
        const openData = this.getOpenData();
        const options  = this._getAiPlayerOptions();
        const option   = this._getSelectedAiOption();
        if ((openData == null) || (option == null)) {
            this._groupPlayerSwitch.setIsVisible(false);
            this._btnClearForce.setIsVisible(false);
            return;
        }

        const gameConfig = openData.war.getGcData();
        const coName     = gameConfig.getCoBasicCfg(option.coId)?.getName() ?? `CO#${option.coId}`;
        this._groupPlayerSwitch.setIsVisible(true);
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
            btn.setTextBold(isSelected);
            btn.setTextColor(isSelected ? Graphics_Constants.ColorValue.Yellow : Graphics_Constants.ColorValue.White);
        }

        this._btnToggleOnlySelected.setTextBold(this._isOnlySelected);
        this._btnToggleOnlySelected.setTextColor(this._isOnlySelected ? Graphics_Constants.ColorValue.Yellow : Graphics_Constants.ColorValue.White);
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

    private async _updateTalentList(): Promise<void> {
        const openData = this.getOpenData();
        const option   = this._getSelectedAiOption();
        if ((openData == null) || (option == null)) {
            this._labelNoTalent.setIsVisible(true);
            await this._listTalent.removeAllItems();
            return;
        }

        const gameConfig     = openData.war.getGcData();
        const isEditable     = !openData.war.getIsReviewingMap();
        const currentOwned   = RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(openData.difficultyRule, option.playerIndex);
        const countById      = new Map<number, number>();
        for (const owned of currentOwned) {
            countById.set(owned.getTalentId(), owned.getCount());
        }

        const coCfg          = gameConfig.getCoBasicCfg(option.coId);
        const coEnergyTypeId = coCfg?.getCoEnergyTypeId() ?? null;
        const candidateMap   = new Map<number, RogueLikeTalentCfg | null>();
        for (const cfg of gameConfig.getAllRogueLikeTalentCfgArray()) {
            if (cfg.getIsEnabled() && (cfg.getBaseWeight() > 0)) {
                candidateMap.set(cfg.getTalentId(), cfg);
            }
        }
        for (const talentId of countById.keys()) {
            if (!candidateMap.has(talentId)) {
                candidateMap.set(talentId, gameConfig.getRogueLikeTalentCfg(talentId) ?? null);
            }
        }

        const items: DataForTalentRenderer[] = [];
        for (const [talentId, cfg] of candidateMap) {
            const count = countById.get(talentId) ?? 0;
            if ((this._isOnlySelected) && (count <= 0)) {
                continue;
            }
            if ((this._selectedRarity != null) && (cfg != null) && (cfg.getRarity() !== this._selectedRarity)) {
                continue;
            }
            if ((this._selectedRarity != null) && (cfg == null)) {
                continue;
            }

            let hintText   = ``;
            let canAddMore = isEditable;
            let maxAllowed = 0;

            if ((cfg == null) || (!cfg.getIsEnabled()) || (cfg.getBaseWeight() <= 0)) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20);
            } else {
                maxAllowed = this._getMaxStackForTalent(cfg);
                if ((coEnergyTypeId == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, cfg, option.coId, coEnergyTypeId))) {
                    canAddMore = false;
                    hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22);
                } else if (RogueLike_Utils.hasTalentMutexConflict(gameConfig, currentOwned, cfg)) {
                    canAddMore = false;
                    hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23);
                } else if (count >= maxAllowed) {
                    canAddMore = false;
                } else if (this._checkWouldExceedSkillLimitAfterSet(gameConfig, currentOwned, cfg, count + 1)) {
                    canAddMore = false;
                    hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24);
                }
            }

            // Default view hides incompatible unselected talents to keep the list focused on valid choices.
            if ((count <= 0) && (!this._isOnlySelected) && (cfg != null) && (coEnergyTypeId != null) &&
                (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, cfg, option.coId, coEnergyTypeId))
            ) {
                continue;
            }

            items.push({
                talentId   : talentId,
                cfg        : cfg,
                count      : count,
                maxAllowed : maxAllowed,
                canAddMore : canAddMore,
                isEditable : isEditable,
                hintText   : hintText,
                gameConfig : gameConfig,
                panel      : this,
            });
        }

        items.sort((a, b) => {
            const aSelected = a.count > 0 ? 0 : 1;
            const bSelected = b.count > 0 ? 0 : 1;
            if (aSelected !== bSelected) {
                return aSelected - bSelected;
            }
            const aRarity = a.cfg?.getRarity() ?? 0;
            const bRarity = b.cfg?.getRarity() ?? 0;
            return (aRarity - bRarity) || (a.talentId - b.talentId);
        });

        this._labelNoTalent.setIsVisible(items.length <= 0);
        await this._listTalent.bindData(items);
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
