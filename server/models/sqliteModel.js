import { executeSqliteQuery } from '../config/database.js';
import { ApiError } from '../utils/apiError.js';

const resultOrThrow = (result) => {
  if (!result || result.error) {
    const error = result?.error || {};
    const status = error.code === 'AUTHENTICATION_REQUIRED' ? 401
      : error.code === 'FORBIDDEN' ? 403
        : error.code === '23505' ? 409 : 400;
    throw new ApiError(status, error.message || 'SQLite request failed.', error.code || 'SQLITE_ERROR');
  }
  return result;
};

export class SQLiteModel {
  constructor(table) {
    this.table = table;
  }

  query(spec, user = null, trusted = false) {
    return resultOrThrow(executeSqliteQuery({ table: this.table, ...spec }, user, { trusted }));
  }

  findAll(user = null, options = {}) {
    return this.query({ operation: 'select', filters: options.filters || [], notFilters: options.notFilters || [], orFilters: options.orFilters || [], orders: options.orders || [], limit: options.limit ?? null, range: options.range ?? null }, user).data;
  }

  findBy(field, value, user = null) {
    const rows = this.findAll(user, { filters: [{ column: field, operator: 'eq', value }], limit: 1 });
    return rows[0] || null;
  }

  create(row, user = null, trusted = false) {
    const rows = this.query({ operation: 'insert', rows: [row] }, user, trusted).data || [];
    return rows[0] || null;
  }

  upsert(row, user = null, onConflict = 'id', trusted = false) {
    const rows = this.query({ operation: 'upsert', rows: [row], upsertOptions: { onConflict } }, user, trusted).data || [];
    return rows[0] || null;
  }

  update(filters, values, user = null, trusted = false) {
    return this.query({ operation: 'update', filters, values }, user, trusted).data || [];
  }

  delete(filters, user = null, trusted = false) {
    return this.query({ operation: 'delete', filters }, user, trusted).data || [];
  }
}
