import {
  executeSqliteQuery,
  SQLITE_TABLES,
  sqliteDatabase,
  sqliteDatabasePath,
} from '../sqliteStore.js';

// Reuse the existing connection and path configuration. This module never
// opens a second database handle or resets the SQLite file.
export const database = sqliteDatabase;
export { executeSqliteQuery, SQLITE_TABLES, sqliteDatabasePath };
