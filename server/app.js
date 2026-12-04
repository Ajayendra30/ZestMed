import express from 'express';
import dotenv from 'dotenv';
import apiRoutes from './routes/apiRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Auth-Token');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use(express.json({ limit: '30mb' }));
app.get('/', (_req, res) => res.json({ success: true, status: 'ok', service: 'ZESTMED Express API' }));
app.use('/api', apiRoutes);
app.use('/api', notFoundHandler);
app.use(errorHandler);

export default app;
