// Public surface of the data layer. The UI imports from here, never from dexie.
export { LOCAL_ONLY_TABLES, SYNCED_TABLES, getDb, hasCloud, openDb, systemDeps, type Deps, type TalaKitaDB } from './db.ts';
export * from './settings.ts';
export * from './products.ts';
export * from './orders.ts';
export * from './backup.ts';
export * from './dayCloses.ts';
export * from './hooks.ts';
export * from './phoneSyncs.ts';
export * from './syncSupport.ts';
export * from './seed.ts';
export * from './businesses.ts';
export * from './payments.ts';
