import type {
    AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_ReplayFilter,
} from "../internal.ts";

export interface ReplayListOpenData {
    filter                  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_ReplayFilter.ReplayFilter>;
    usePreviousFilter       : boolean;
    usePreviousPageIndex    : boolean;
}
