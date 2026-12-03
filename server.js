import dotenv from 'dotenv';
import app from './server/app.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const port = Number(process.env.PORT || 5000);
const server = app.listen(port, () => {
  console.log(`[ZESTMED Express API] Listening on http://localhost:${port}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
