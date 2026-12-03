export class DatabaseQueryBuilder {
  constructor(table, execute) {
    this.table = table;
    this.executeRequest = execute;
    this.operation = 'select';
    this.rows = null;
    this.values = null;
    this.filters = [];
    this.orFilters = [];
    this.notFilters = [];
    this.orders = [];
    this.limitValue = null;
    this.rangeValue = null;
    this.upsertOptions = {};
  }

  select(columns = '*') {
    this.columns = columns;
    return this;
  }

  insert(rows) {
    this.operation = 'insert';
    this.rows = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  upsert(rows, options = {}) {
    this.operation = 'upsert';
    this.rows = Array.isArray(rows) ? rows : [rows];
    this.upsertOptions = options || {};
    return this;
  }

  update(values) {
    this.operation = 'update';
    this.values = values || {};
    return this;
  }

  delete() {
    this.operation = 'delete';
    return this;
  }

  eq(column, value) { return this.addFilter(column, 'eq', value); }
  neq(column, value) { return this.addFilter(column, 'neq', value); }
  gt(column, value) { return this.addFilter(column, 'gt', value); }
  gte(column, value) { return this.addFilter(column, 'gte', value); }
  lt(column, value) { return this.addFilter(column, 'lt', value); }
  lte(column, value) { return this.addFilter(column, 'lte', value); }
  like(column, value) { return this.addFilter(column, 'like', value); }
  ilike(column, value) { return this.addFilter(column, 'ilike', value); }
  is(column, value) { return this.addFilter(column, 'is', value); }
  in(column, value) { return this.addFilter(column, 'in', value); }
  contains(column, value) { return this.addFilter(column, 'contains', value); }

  filter(column, operator, value) {
    return this.addFilter(column, operator, value);
  }

  match(values = {}) {
    Object.entries(values).forEach(([column, value]) => this.eq(column, value));
    return this;
  }

  or(expression) {
    this.orFilters.push(String(expression || ''));
    return this;
  }

  not(column, operator, value) {
    this.notFilters.push({ column, operator, value });
    return this;
  }

  order(column, options = {}) {
    this.orders.push({ column, ascending: options.ascending !== false });
    return this;
  }

  limit(value) {
    this.limitValue = Math.max(0, Number(value) || 0);
    return this;
  }

  range(from, to) {
    this.rangeValue = [Math.max(0, Number(from) || 0), Math.max(0, Number(to) || 0)];
    return this;
  }

  addFilter(column, operator, value) {
    this.filters.push({ column, operator, value });
    return this;
  }

  requestPayload() {
    return {
      table: this.table,
      operation: this.operation,
      rows: this.rows,
      values: this.values,
      filters: this.filters,
      orFilters: this.orFilters,
      notFilters: this.notFilters,
      orders: this.orders,
      limit: this.limitValue,
      range: this.rangeValue,
      upsertOptions: this.upsertOptions,
    };
  }

  execute() {
    return Promise.resolve().then(() => this.executeRequest(this.requestPayload()));
  }

  single() {
    return this.execute().then((result) => {
      if (result.error) return result;
      const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
      if (rows.length !== 1) {
        return { data: null, error: { code: 'ROW_COUNT', message: `Expected one row, received ${rows.length}.` } };
      }
      return { ...result, data: rows[0] };
    });
  }

  maybeSingle() {
    return this.execute().then((result) => {
      if (result.error) return result;
      const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
      if (rows.length > 1) {
        return { data: null, error: { code: 'ROW_COUNT', message: `Expected zero or one row, received ${rows.length}.` } };
      }
      return { ...result, data: rows[0] || null };
    });
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }
}
