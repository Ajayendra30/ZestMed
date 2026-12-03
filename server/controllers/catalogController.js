import { getModel } from '../models/index.js';

const packageTables = ['health_packages', 'wellness_packages'];

export const listPackages = (req, res) => {
  const data = packageTables.flatMap((table) => getModel(table).findAll(req.user, {
    filters: req.query.category ? [{ column: 'category', operator: 'eq', value: req.query.category }] : [],
    orders: [{ column: 'created_at', ascending: false }],
    limit: Math.min(500, Math.max(1, Number(req.query.limit) || 250)),
  }).map((row) => ({ ...row, package_source: table })));
  res.json({ success: true, count: data.length, data });
};
