import {
    reactWarDialogsBridge,
    type ReactWarDialogsController,
} from "../../bridge/ReactWarDialogsBridge.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { BoardTransformModal } from "./BoardTransformModal.tsx";
import { BuffListModal } from "./BuffListModal.tsx";
import { CustomCounterListModal } from "./CustomCounterListModal.tsx";
import { DamageCalculatorModal } from "./DamageCalculatorModal.tsx";
import { MapSimpleDialogueListModal } from "./MapSimpleDialogueListModal.tsx";
import { MarkGridModal } from "./MarkGridModal.tsx";
import { ReplayPauseTimeModal } from "./ReplayPauseTimeModal.tsx";
import { ReplayProgressModal } from "./ReplayProgressModal.tsx";
import { TalentDrawModal } from "./TalentDrawModal.tsx";
import { TaskObjectiveModal } from "./TaskObjectiveModal.tsx";
import { TileDetailModal } from "./TileDetailModal.tsx";
import { TileStatisticsModal } from "./TileStatisticsModal.tsx";
import { UnitDetailModal } from "./UnitDetailModal.tsx";
import { UnitListModal } from "./UnitListModal.tsx";
import { UnitStatisticsModal } from "./UnitStatisticsModal.tsx";
import { WarAdvancedMenuModal } from "./WarAdvancedMenuModal.tsx";
import { WarExtraInfoModal } from "./WarExtraInfoModal.tsx";
import { WarInfoModal } from "./WarInfoModal.tsx";
import { WarMenuModal } from "./WarMenuModal.tsx";

export interface WarDialogsOverlayHostProps {
    readonly controller?: ReactWarDialogsController;
}

export function WarDialogsOverlayHost({
    controller = reactWarDialogsBridge,
}: WarDialogsOverlayHostProps) {
    const snapshot = useExternalStoreSelector(controller, s => s);

    return (
        <>
            {snapshot.warMenu != null && (
                <WarMenuModal
                    key={`war-menu-${snapshot.warMenu.revision}`}
                    entry={snapshot.warMenu}
                    onClose={() => controller.closeWarMenu(false)}
                />
            )}
            {snapshot.warAdvancedMenu != null && (
                <WarAdvancedMenuModal
                    key={`war-adv-menu-${snapshot.warAdvancedMenu.revision}`}
                    entry={snapshot.warAdvancedMenu}
                    onClose={() => controller.closeWarAdvancedMenu(false)}
                />
            )}
            {snapshot.replayProgress != null && (
                <ReplayProgressModal
                    key={`replay-progress-${snapshot.replayProgress.revision}`}
                    openData={snapshot.replayProgress.openData}
                    onClose={() => controller.closeReplayProgress(false)}
                />
            )}
            {snapshot.pauseTime != null && (
                <ReplayPauseTimeModal
                    key={`pause-time-${snapshot.pauseTime.revision}`}
                    openData={snapshot.pauseTime.openData}
                    onClose={() => controller.closePauseTime(false)}
                />
            )}
            {snapshot.warInfo != null && (
                <WarInfoModal
                    key={`war-info-${snapshot.warInfo.revision}`}
                    openData={snapshot.warInfo.openData}
                    onClose={() => controller.closeWarInfo(false)}
                />
            )}
            {snapshot.warExtraInfo != null && (
                <WarExtraInfoModal
                    key={`war-extra-info-${snapshot.warExtraInfo.revision}`}
                    openData={snapshot.warExtraInfo.openData}
                    onClose={() => controller.closeWarExtraInfo(false)}
                />
            )}
            {snapshot.tileDetail != null && (
                <TileDetailModal
                    key={`tile-detail-${snapshot.tileDetail.revision}`}
                    openData={snapshot.tileDetail.openData}
                    onClose={() => controller.closeTileDetail(false)}
                />
            )}
            {snapshot.tileBuffList != null && (
                <BuffListModal
                    key={`tile-buff-${snapshot.tileBuffList.revision}`}
                    kind="tile"
                    tile={snapshot.tileBuffList.openData.tile}
                    canModify={snapshot.tileBuffList.openData.canModify}
                    onClose={() => controller.closeTileBuffList(false)}
                />
            )}
            {snapshot.unitDetail != null && (
                <UnitDetailModal
                    key={`unit-detail-${snapshot.unitDetail.revision}`}
                    openData={snapshot.unitDetail.openData}
                    onClose={() => controller.closeUnitDetail(false)}
                />
            )}
            {snapshot.unitBuffList != null && (
                <BuffListModal
                    key={`unit-buff-${snapshot.unitBuffList.revision}`}
                    kind="unit"
                    unit={snapshot.unitBuffList.openData.unit}
                    canModify={snapshot.unitBuffList.openData.canModify}
                    onClose={() => controller.closeUnitBuffList(false)}
                />
            )}
            {snapshot.unitList != null && (
                <UnitListModal
                    key={`unit-list-${snapshot.unitList.revision}`}
                    openData={snapshot.unitList.openData}
                    onClose={() => controller.closeUnitList(false)}
                />
            )}
            {snapshot.tileStatistics != null && (
                <TileStatisticsModal
                    key={`tile-stats-${snapshot.tileStatistics.revision}`}
                    openData={snapshot.tileStatistics.openData}
                    onClose={() => controller.closeTileStatistics(false)}
                />
            )}
            {snapshot.unitStatistics != null && (
                <UnitStatisticsModal
                    key={`unit-stats-${snapshot.unitStatistics.revision}`}
                    openData={snapshot.unitStatistics.openData}
                    onClose={() => controller.closeUnitStatistics(false)}
                />
            )}
            {snapshot.taskObjective != null && (
                <TaskObjectiveModal
                    key={`task-objective-${snapshot.taskObjective.revision}`}
                    openData={snapshot.taskObjective.openData}
                    onClose={() => controller.closeTaskObjective(false)}
                />
            )}
            {snapshot.customCounterList != null && (
                <CustomCounterListModal
                    key={`custom-counter-${snapshot.customCounterList.revision}`}
                    openData={snapshot.customCounterList.openData}
                    onClose={() => controller.closeCustomCounterList(false)}
                />
            )}
            {snapshot.mapSimpleDialogueList != null && (
                <MapSimpleDialogueListModal
                    key={`dialogue-list-${snapshot.mapSimpleDialogueList.revision}`}
                    openData={snapshot.mapSimpleDialogueList.openData}
                    onClose={() => controller.closeMapSimpleDialogueList(false)}
                />
            )}
            {snapshot.damageCalculator != null && (
                <DamageCalculatorModal
                    key={`damage-calc-${snapshot.damageCalculator.revision}`}
                    openData={snapshot.damageCalculator.openData}
                    onClose={() => controller.closeDamageCalculator(false)}
                />
            )}
            {snapshot.boardTransform != null && (
                <BoardTransformModal
                    key={`board-transform-${snapshot.boardTransform.revision}`}
                    openData={snapshot.boardTransform.openData}
                    onClose={() => controller.closeBoardTransform(false)}
                />
            )}
            {snapshot.markGrid != null && (
                <MarkGridModal
                    key={`mark-grid-${snapshot.markGrid.revision}`}
                    openData={snapshot.markGrid.openData}
                    onClose={() => controller.closeMarkGrid(false)}
                />
            )}
            {snapshot.talentDraw != null && (
                <TalentDrawModal
                    key={`talent-draw-${snapshot.talentDraw.revision}`}
                    openData={snapshot.talentDraw.openData}
                    onClose={() => controller.closeTalentDraw(false)}
                />
            )}
        </>
    );
}
