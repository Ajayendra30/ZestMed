import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { randomUUID } from 'node:crypto';
import { sqliteDatabase, sqliteDatabasePath } from '../server/sqliteStore.js';

const prompt = createInterface({ input: stdin, output: stdout });
const phoneDigits = (value) => String(value || '').replace(/\D/g, '').slice(-10);

try {
  const roleInput = (await prompt.question('Staff role (admin/lab): ')).trim().toLowerCase();
  if (!['admin', 'lab'].includes(roleInput)) throw new Error('Choose admin or lab.');
  const name = (await prompt.question('Staff member name: ')).trim();
  const phone = phoneDigits(await prompt.question('Registered 10-digit mobile number: '));
  if (!name) throw new Error('Name is required.');
  if (!/^[6-9]\d{9}$/.test(phone)) throw new Error('Enter a valid 10-digit Indian mobile number.');

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const row = roleInput === 'admin'
    ? { id, full_name: name, name, phone, role: 'Admin', status: 'Active', created_at: createdAt }
    : { id, employee_id: `LAB-${id.slice(0, 8).toUpperCase()}`, full_name: name, name, phone, role: 'Lab Executive', status: 'Active', created_at: createdAt };
  const table = roleInput === 'admin' ? 'profiles' : 'lab_executives';
  sqliteDatabase.prepare(`INSERT INTO "${table}" (record_id, data_json) VALUES (?, ?)`).run(id, JSON.stringify(row));
  console.log(`${roleInput === 'admin' ? 'Admin' : 'Lab Executive'} account provisioned in ${sqliteDatabasePath}.`);
  console.log('Sign-in requires an OTP sent through the configured delivery provider (or printed by the local development server).');
} finally {
  prompt.close();
  sqliteDatabase.close();
}
