import {
    LocalData_IndexedDbAccessor,
    LocalData_Utils,
} from "../internal.ts";

const DEPRECATED_DATABASE_VERSION = 5;

const _accessor = LocalData_IndexedDbAccessor.createIndexedDbAccessor({
    getDatabaseName    : LocalData_Utils.getOldDatabaseName,
    getDatabaseVersion : () => DEPRECATED_DATABASE_VERSION,
    logPrefix          : "Deprecated IndexedDB",
});

export const initDatabase       = _accessor.initDatabase;
export const getConnectionState = _accessor.getConnectionState;
export const resetForTest       = _accessor.resetForTest;
export const Store1             = _accessor.Store1;
export const Store2             = _accessor.Store2;

export type Store1<KeyType extends string | number, ValueType, EncodedValueType> = LocalData_IndexedDbAccessor.IndexedDbStore1<KeyType, ValueType, EncodedValueType>;
export type Store2<ValueType, EncodedValueType> = LocalData_IndexedDbAccessor.IndexedDbStore2<ValueType, EncodedValueType>;
