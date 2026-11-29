// Public surface of the data layer. The UI imports from here, never from dexie.
export { getDb, openDb, systemDeps, type Deps, type TalaKitaDB } from './db.ts';
export * from './settings.ts';
export * from './products.ts';
export * from './orders.ts';
export * from './backup.ts';
export * from './dayCloses.ts';
export * from './hooks.ts';
export * from './phoneSyncs.ts';
