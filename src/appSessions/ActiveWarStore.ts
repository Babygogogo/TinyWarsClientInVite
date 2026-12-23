import {
    AuxiliaryTypes_ExternalStore,
    type AppSessions_NavigationTypes,
    type BaseWar_Model_War,
} from "../internal.ts";

export type ActiveWarListener = AuxiliaryTypes_ExternalStore.StoreListener<AppSessions_NavigationTypes.ActiveWarSnapshot>;

const _INITIAL_SNAPSHOT: AppSessions_NavigationTypes.ActiveWarSnapshot = Object.freeze({
    activeWar : null,
    revision  : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<AppSessions_NavigationTypes.ActiveWarSnapshot>(_INITIAL_SNAPSHOT);

export function getSnapshot(): AppSessions_NavigationTypes.ActiveWarSnapshot {
    return _store.getSnapshot();
}

export function getActiveWar(): AppSessions_NavigationTypes.ActiveWarEntry | null {
    return _store.getSnapshot().activeWar;
}

export function getWarInstance(): BaseWar_Model_War.War | null {
    return _store.getSnapshot().activeWar?.war ?? null;
}

export function setActiveWar(entry: AppSessions_NavigationTypes.ActiveWarEntry | null): AppSessions_NavigationTypes.ActiveWarSnapshot {
    return _store.update((prev) => {
        if ((prev.activeWar === null) && (entry === null)) {
            return prev;
        }
        if (
            (prev.activeWar !== null)
            && (entry !== null)
            && (prev.activeWar.kind === entry.kind)
            && Object.is(prev.activeWar.war, entry.war)
        ) {
            return prev;
        }

        const frozenEntry = entry === null
            ? null
            : Object.freeze({ ...entry } as AppSessions_NavigationTypes.ActiveWarEntry);

        return Object.freeze({
            activeWar : frozenEntry,
            revision  : prev.revision + 1,
        });
    });
}

export function clearActiveWar(): AppSessions_NavigationTypes.ActiveWarSnapshot {
    return setActiveWar(null);
}

export function subscribe(listener: ActiveWarListener): () => void {
    return _store.subscribe(listener);
}

export function reset(): AppSessions_NavigationTypes.ActiveWarSnapshot {
    return _store.reset(true);
}

export const resetForTest = reset;
