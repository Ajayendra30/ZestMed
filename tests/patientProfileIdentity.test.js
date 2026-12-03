import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDir = mkdtempSync(join(tmpdir(), 'zestmed-profile-identity-'));
process.env.SQLITE_DATABASE_PATH = join(testDir, 'profile.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDir, 'uploads');

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { sqliteServerClient } = await import('../server/sqliteClient.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDir, { recursive: true, force: true });
});

test('patient profile stores and updates Age, Gender, Blood Group, and Emergency Contact in SQLite', async () => {
  const phone = '9527272727';

  const { data: inserted, error: insertError } = await sqliteServerClient
    .from('profiles')
    .insert([{
      phone,
      full_name: 'Watson',
      uhid: 'ZM-PAT-2727',
      age: null,
      gender: null,
      blood_group: 'B+',
      emergency_contact: '656478941',
    }])
    .select()
    .single();

  assert.equal(insertError, null);
  assert.equal(inserted.full_name, 'Watson');
  assert.equal(inserted.age, null);
  assert.equal(inserted.gender, null);

  const { data: updated, error: updateError } = await sqliteServerClient
    .from('profiles')
    .update({
      age: 29,
      gender: 'Male',
      blood_group: 'B+',
      emergency_contact: '9864012345',
    })
    .eq('id', inserted.id)
    .select()
    .single();

  assert.equal(updateError, null);
  assert.equal(updated.age, 29);
  assert.equal(updated.gender, 'Male');
  assert.equal(updated.blood_group, 'B+');
  assert.equal(updated.emergency_contact, '9864012345');

  const { data: fetched, error: fetchError } = await sqliteServerClient
    .from('profiles')
    .select('*')
    .eq('phone', phone)
    .maybeSingle();

  assert.equal(fetchError, null);
  assert.equal(fetched.age, 29);
  assert.equal(fetched.gender, 'Male');
  assert.equal(fetched.uhid, 'ZM-PAT-2727');
});
