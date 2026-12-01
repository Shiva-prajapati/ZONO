#!/usr/bin/env node
/**
 * Private CLI Maintenance Script: Production Data Backup & Reset.
 * NEVER exposed as a web route.
 *
 * Usage:
 *   node scripts/backup-and-reset.mjs --backup
 *   node scripts/backup-and-reset.mjs --execute-reset-confirmed
 */
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env.local not found');
  }
  const parsed = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      parsed[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }
  return parsed;
}

const TABLES = [
  'message_attachments',
  'messages',
  'conversation_members',
  'conversations',
  'moments',
  'love_notes',
  'special_dates',
  'couple_spaces',
  'push_subscriptions',
  'user_blocks',
  'user_reports',
  'device_sessions',
  'user_settings',
  'profiles',
];

const BUCKETS = ['avatars', 'chat-attachments', 'moments'];

async function listBucketFiles(sb, bucket, prefix = '') {
  const { data, error } = await sb.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error || !data) return [];
  const files = [];
  for (const item of data) {
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) {
      const nested = await listBucketFiles(sb, bucket, fullPath);
      files.push(...nested);
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

async function runBackup(sb) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(process.cwd(), '.zono_backups', stamp);
  fs.mkdirSync(backupDir, { recursive: true });

  const summary = {
    timestamp: new Date().toISOString(),
    authUsersCount: 0,
    tables: {},
    storageFiles: {},
  };

  // 1. Backup auth.users
  const { data: authRes, error: authErr } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (authErr) throw authErr;
  const users = authRes?.users || [];
  summary.authUsersCount = users.length;
  fs.writeFileSync(path.join(backupDir, 'auth_users.json'), JSON.stringify(users, null, 2));

  // 2. Backup all public tables
  for (const table of TABLES) {
    const { data, error } = await sb.from(table).select('*');
    if (error) {
      summary.tables[table] = { status: 'skipped', reason: error.code || error.message };
    } else {
      const rows = data || [];
      summary.tables[table] = { status: 'backed_up', count: rows.length };
      fs.writeFileSync(path.join(backupDir, `${table}.json`), JSON.stringify(rows, null, 2));
    }
  }

  // 3. Backup storage files
  for (const bucket of BUCKETS) {
    const files = await listBucketFiles(sb, bucket);
    summary.storageFiles[bucket] = files;
    if (files.length > 0) {
      const bucketDir = path.join(backupDir, 'storage', bucket);
      fs.mkdirSync(bucketDir, { recursive: true });
      for (const filePath of files) {
        const { data: blob } = await sb.storage.from(bucket).download(filePath);
        if (blob) {
          const outPath = path.join(bucketDir, filePath);
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          const buffer = Buffer.from(await blob.arrayBuffer());
          fs.writeFileSync(outPath, buffer);
        }
      }
    }
  }

  // 4. Backup local .zono_data if present
  const localDataDir = path.join(process.cwd(), '.zono_data');
  if (fs.existsSync(localDataDir)) {
    const outLocal = path.join(backupDir, 'local_zono_data');
    fs.mkdirSync(outLocal, { recursive: true });
    for (const file of fs.readdirSync(localDataDir)) {
      fs.copyFileSync(path.join(localDataDir, file), path.join(outLocal, file));
    }
  }

  fs.writeFileSync(path.join(backupDir, '_summary.json'), JSON.stringify(summary, null, 2));
  console.log('Backup completed at:', backupDir);
  console.log(JSON.stringify(summary, null, 2));
  return { backupDir, summary, users };
}

async function runReset(sb) {
  console.log('Creating pre-reset backup first...');
  const { summary, users } = await runBackup(sb);

  // 1. Delete all storage objects
  for (const bucket of BUCKETS) {
    const files = summary.storageFiles[bucket] || [];
    if (files.length > 0) {
      const { error } = await sb.storage.from(bucket).remove(files);
      console.log(`Cleared bucket ${bucket}:`, error ? error.message : `${files.length} file(s) deleted`);
    } else {
      console.log(`Bucket ${bucket}: already empty`);
    }
  }

  // 2. Delete all rows from tables (child-first order)
  for (const table of TABLES) {
    const pkCol = table === 'user_settings' ? 'user_id' : 'id';
    const { error } = await sb.from(table).delete().not(pkCol, 'is', null);
    if (error) {
      console.log(`Table ${table} delete skipped:`, error.code || error.message);
    } else {
      console.log(`Cleared table ${table}`);
    }
  }

  // 3. Delete all auth.users (invalidates all sessions & refresh tokens)
  for (const u of users) {
    const { error } = await sb.auth.admin.deleteUser(u.id);
    if (error) {
      console.error(`Failed deleting auth user ${u.id}:`, error.message);
    } else {
      console.log(`Deleted auth user: ${u.id} (${u.user_metadata?.username || u.email})`);
    }
  }

  // 4. Reset local .zono_data
  const localDataDir = path.join(process.cwd(), '.zono_data');
  if (fs.existsSync(localDataDir)) {
    for (const f of ['conversations.json', 'messages.json']) {
      const p = path.join(localDataDir, f);
      if (fs.existsSync(p)) {
        fs.writeFileSync(p, '[]', 'utf8');
      }
    }
    console.log('Cleared local .zono_data cache');
  }

  console.log('PRODUCTION DATA RESET COMPLETE.');
}

async function main() {
  const args = process.argv.slice(2);
  const doBackup = args.includes('--backup');
  const doReset = args.includes('--execute-reset-confirmed');

  if (!doBackup && !doReset) {
    console.error('Refusing to run without --backup or --execute-reset-confirmed flag.');
    process.exit(1);
  }

  const env = loadEnv();
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (doReset) {
    await runReset(sb);
  } else {
    await runBackup(sb);
  }
}

main().catch((err) => {
  console.error('Fatal maintenance error:', err);
  process.exit(1);
});
