import { useEffect, useState, type ReactNode } from "react";
import { Users } from "lucide-react";
import {
    Cos_Constants,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonShowSelectedCoCategoryIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { CoEyeImage } from "../../../components/GameSprites.tsx";
import { ReactCoInfoCard } from "../../../components/ReactCoInfoCard.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwBadge, TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonShowSelectedCoCategoryIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowSelectedCoCategoryIdPanel.OpenData>;
    openData : Common_View_CommonShowSelectedCoCategoryIdPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [previewCatId, setPreviewCatId] = useState<number>(Cos_Constants.CategoryId.Empty);

    useEffect(() => {
        if (openData) {
            setPreviewCatId(Cos_Constants.CategoryId.Empty);
        }
    }, [openData]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const gcData    = openData.gameConfig;
    const dict      = openData.selectedCoCategoryIdDict;
    const sortCats  = (ids: number[]): number[] => ids.concat().sort((id1, id2) => {
        const co1  = gcData.getCoIdByCategoryId(id1);
        const co2  = gcData.getCoIdByCategoryId(id2);
        const cfg1 = co1 == null ? null : gcData.getCoBasicCfg(co1);
        const cfg2 = co2 == null ? null : gcData.getCoBasicCfg(co2);
        const f1   = cfg1?.getForce() ?? 0;
        const f2   = cfg2?.getForce() ?? 0;
        if (f1 !== f2) {
            return f1 - f2;
        }
        return (cfg1?.getName() ?? "").localeCompare(cfg2?.getName() ?? "");
    });

    const playerSections: Array<{ title : string; catIds : number[] }> = [];
    const selectedAllSet = new Set<number>();
    for (let pIdx = Players_Constants.PlayerIndex.First; pIdx <= Players_Constants.PlayerIndex.Max; ++pIdx) {
        const arr = dict.get(pIdx);
        if (arr == null) {
            break;
        }
        for (const c of arr) {
            selectedAllSet.add(c);
        }
        playerSections.push({
            title  : `P${pIdx}: ${arr.length}`,
            catIds : sortCats(arr),
        });
    }

    const remainingCats = sortCats(openData.availableCoCategoryIdArray.filter(id => !selectedAllSet.has(id)));
    const previewCoId   = gcData.getEnabledCoIdByCategoryId(previewCatId)
        ?? gcData.getCoIdByCategoryId(previewCatId)
        ?? Cos_Constants.CoId.Empty;

    const renderSection = (title: string, catIds: number[], key: string): ReactNode => (
        <div key={key} className="space-y-1.5">
            <TwBadge tone="neutral">{title}</TwBadge>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {catIds.map(catId => {
                    const coId     = gcData.getCoIdByCategoryId(catId) ?? Cos_Constants.CoId.Empty;
                    const name     = gcData.getCoCategoryCfg(catId)?.getName() ?? Lang_Constants.UndefinedError;
                    const active   = catId === previewCatId;
                    return (
                        <button
                            key={catId}
                            type="button"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setPreviewCatId(catId);
                            }}
                            className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                            style={{ background : active ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                        >
                            <div
                                className="tw-chamfer-control-inner flex items-center gap-2 px-2 py-1.5"
                                style={{ backgroundColor : active ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                            >
                                <CoEyeImage gameConfig={gcData} coId={coId} width={40} height={18} />
                                <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                    {name}
                                </span>
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(openData.isBan ? Lang_TextType.TextType.B0403 : Lang_TextType.TextType.B1346)}
            icon={<Users className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            leftPaneClassName="w-full lg:w-[46%]"
            onClose={handleClose}
            leftPane={(
                <div className="space-y-4">
                    {playerSections.map(s => renderSection(s.title, s.catIds, s.title))}
                    {renderSection(`${Lang_Utils.getText(Lang_TextType.TextType.B1347)}: ${remainingCats.length}`, remainingCats, "remaining")}
                </div>
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <ReactCoInfoCard gameConfig={gcData} coId={previewCoId} />
        </TwModalPage>
    );
}
