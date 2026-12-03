import { DatabaseQueryBuilder } from '../src/lib/queryBuilder.js';
import { executeSqliteQuery } from './sqliteStore.js';

export const sqliteServerClient = Object.freeze({
  from(table) {
    return new DatabaseQueryBuilder(table, (payload) => executeSqliteQuery(payload, null, { trusted: true }));
  },
});
