// Simple Express server with per-item AES-GCM encryption for keys (Option B)
const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { Pool } = require('pg');
const crypto = require('crypto');
const axios = require('axios');

const ADMIN_TOKEN = process.env.BACKEND_ADMIN_TOKEN;
const ENC_KEY = process.env.ENCRYPTION_KEY; // server secret, used to derive per-item keys

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

function requireAdmin(req, res, next) {
  if (!ADMIN_TOKEN) return res.status(500).json({ error: 'Server admin token not configured' });
  const token = req.header('x-admin-token') || req.header('authorization');
  const clean = token && token.replace(/^Bearer\s+/i, '');
  if (clean === ADMIN_TOKEN) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}

// Database setup
const DATABASE_URL = process.env.DATABASE_URL; // NeonDB connection string
let pool;
if (!DATABASE_URL) {
  console.warn('DATABASE_URL not set. NeonDB features are disabled.');
} else {
  pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
}

// --- Encryption helpers (Option B) ---
const DERIVED_KEY_LEN = 32; // 256-bit
const NONCE_LEN = 12; // AES-GCM recommended 96-bit nonce

function deriveKey(masterSecret, salt) {
  return crypto.scryptSync(Buffer.from(masterSecret, 'utf8'), salt, DERIVED_KEY_LEN);
}

function encryptValue(plaintext) {
  if (!ENC_KEY) throw new Error('ENCRYPTION_KEY not configured');
  const salt = crypto.randomBytes(16);
  const key = deriveKey(ENC_KEY, salt);
  const nonce = crypto.randomBytes(NONCE_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const ct = Buffer.concat([cipher.update(Buffer.from(String(plaintext), 'utf8')), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ct: Buffer.concat([ct, tag]), salt, nonce };
}

function decryptValue(ct, salt, nonce) {
  if (!ct) return '';
  if (!ENC_KEY) throw new Error('ENCRYPTION_KEY not configured');
  const key = deriveKey(ENC_KEY, salt);
  const tag = ct.slice(ct.length - 16);
  const enc = ct.slice(0, ct.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(enc), decipher.final()]);
  return pt.toString('utf8');
}

async function ensureSchema() {
  if (!pool) return;
  await pool.query(`
    create extension if not exists pgcrypto;
    create table if not exists keys (
      id serial primary key,
      -- Legacy pgcrypto columns (may be null once migrated)
      "VITE_EMAILJS_SERVICE_ID" bytea,
      "VITE_EMAILJS_TEMPLATE_ID" bytea,
      "VITE_EMAILJS_PUBLIC_KEY" bytea,
      -- New Option B columns (AES-GCM with per-item salt)
      "VITE_EMAILJS_SERVICE_ID_CT" bytea,
      "VITE_EMAILJS_SERVICE_ID_SALT" bytea,
      "VITE_EMAILJS_SERVICE_ID_NONCE" bytea,
      "VITE_EMAILJS_TEMPLATE_ID_CT" bytea,
      "VITE_EMAILJS_TEMPLATE_ID_SALT" bytea,
      "VITE_EMAILJS_TEMPLATE_ID_NONCE" bytea,
      "VITE_EMAILJS_PUBLIC_KEY_CT" bytea,
      "VITE_EMAILJS_PUBLIC_KEY_SALT" bytea,
      "VITE_EMAILJS_PUBLIC_KEY_NONCE" bytea,
      enc_version int not null default 2,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_SERVICE_ID_CT') then
        alter table keys add column "VITE_EMAILJS_SERVICE_ID_CT" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_SERVICE_ID_SALT') then
        alter table keys add column "VITE_EMAILJS_SERVICE_ID_SALT" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_SERVICE_ID_NONCE') then
        alter table keys add column "VITE_EMAILJS_SERVICE_ID_NONCE" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_TEMPLATE_ID_CT') then
        alter table keys add column "VITE_EMAILJS_TEMPLATE_ID_CT" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_TEMPLATE_ID_SALT') then
        alter table keys add column "VITE_EMAILJS_TEMPLATE_ID_SALT" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_TEMPLATE_ID_NONCE') then
        alter table keys add column "VITE_EMAILJS_TEMPLATE_ID_NONCE" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_PUBLIC_KEY_CT') then
        alter table keys add column "VITE_EMAILJS_PUBLIC_KEY_CT" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_PUBLIC_KEY_SALT') then
        alter table keys add column "VITE_EMAILJS_PUBLIC_KEY_SALT" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='VITE_EMAILJS_PUBLIC_KEY_NONCE') then
        alter table keys add column "VITE_EMAILJS_PUBLIC_KEY_NONCE" bytea;
      end if;
      if not exists (select 1 from information_schema.columns where table_name='keys' and column_name='enc_version') then
        alter table keys add column enc_version int not null default 2;
      end if;
    end $$;
    create or replace function set_updated_at()
    returns trigger as $$
    begin
      new.updated_at = now();
      return new;
    end; $$ language plpgsql;
    do $$ begin
      if not exists (
        select 1 from pg_trigger where tgname = 'keys_set_updated_at'
      ) then
        create trigger keys_set_updated_at
        before update on keys
        for each row execute function set_updated_at();
      end if;
    end $$;
  `);
}

async function seedDefaultKeys() {
  if (!pool) return;
  const { rows } = await pool.query('select id from keys limit 1');
  if (!rows.length) {
    if (!ENC_KEY) {
      console.warn('ENCRYPTION_KEY not set. Skipping seed of keys.');
      return;
    }
    const e1 = encryptValue('');
    const e2 = encryptValue('');
    const e3 = encryptValue('');
    await pool.query(
      `insert into keys (
        "VITE_EMAILJS_SERVICE_ID_CT", "VITE_EMAILJS_SERVICE_ID_SALT", "VITE_EMAILJS_SERVICE_ID_NONCE",
        "VITE_EMAILJS_TEMPLATE_ID_CT", "VITE_EMAILJS_TEMPLATE_ID_SALT", "VITE_EMAILJS_TEMPLATE_ID_NONCE",
        "VITE_EMAILJS_PUBLIC_KEY_CT", "VITE_EMAILJS_PUBLIC_KEY_SALT", "VITE_EMAILJS_PUBLIC_KEY_NONCE",
        enc_version
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,2)`,
      [e1.ct, e1.salt, e1.nonce, e2.ct, e2.salt, e2.nonce, e3.ct, e3.salt, e3.nonce]
    );
  }
}

async function migratePgcryptoToAesGcm() {
  if (!pool) return;
  if (!ENC_KEY) {
    console.warn('ENCRYPTION_KEY not set. Skipping migration from pgcrypto to AES-GCM.');
    return;
  }
  const { rows } = await pool.query(`select id from keys limit 1`);
  if (!rows.length) return;
  const row = rows[0];

  async function getColumnType(col) {
    const r = await pool.query(
      `select data_type from information_schema.columns where table_name='keys' and column_name=$1`,
      [col]
    );
    return r.rows[0]?.data_type || null;
  }

  async function migrateField(oldColName, ctCol, saltCol, nonceCol) {
    const present = await pool.query(
      `select ("${ctCol}" is not null) and ("${saltCol}" is not null) and ("${nonceCol}" is not null) as has from keys where id=$1`,
      [row.id]
    );
    if (present.rows[0] && present.rows[0].has) return;

    let plain = '';
    try {
      const dtype = await getColumnType(oldColName);
      if (dtype === 'bytea') {
        const hasLegacy = await pool.query(`select ("${oldColName}" is not null) as h from keys where id=$1`, [row.id]);
        if (hasLegacy.rows[0]?.h) {
          const r = await pool.query(
            `select coalesce(pgp_sym_decrypt("${oldColName}", $1)::text, '') as v from keys where id=$2`,
            [ENC_KEY, row.id]
          );
          plain = r.rows[0]?.v || '';
        }
      } else {
        // Unknown/unsupported legacy type; skip decrypt to avoid errors
      }
    } catch (err) {
      console.warn(`Skipping legacy decrypt for ${oldColName}:`, err.message);
      plain = '';
    }

    const enc = encryptValue(plain);
    await pool.query(
      `update keys set "${ctCol}"=$1, "${saltCol}"=$2, "${nonceCol}"=$3, enc_version=2 where id=$4`,
      [enc.ct, enc.salt, enc.nonce, row.id]
    );
  }

  await migrateField('VITE_EMAILJS_SERVICE_ID', 'VITE_EMAILJS_SERVICE_ID_CT', 'VITE_EMAILJS_SERVICE_ID_SALT', 'VITE_EMAILJS_SERVICE_ID_NONCE');
  await migrateField('VITE_EMAILJS_TEMPLATE_ID', 'VITE_EMAILJS_TEMPLATE_ID_CT', 'VITE_EMAILJS_TEMPLATE_ID_SALT', 'VITE_EMAILJS_TEMPLATE_ID_NONCE');
  await migrateField('VITE_EMAILJS_PUBLIC_KEY', 'VITE_EMAILJS_PUBLIC_KEY_CT', 'VITE_EMAILJS_PUBLIC_KEY_SALT', 'VITE_EMAILJS_PUBLIC_KEY_NONCE');

  try {
    await pool.query(
      `update keys set "VITE_EMAILJS_SERVICE_ID"=null, "VITE_EMAILJS_TEMPLATE_ID"=null, "VITE_EMAILJS_PUBLIC_KEY"=null where id=$1`,
      [row.id]
    );
  } catch (e) {
    console.warn('Could not null legacy columns:', e.message);
  }
}

ensureSchema()
  .then(seedDefaultKeys)
  .then(migratePgcryptoToAesGcm)
  .catch((e) => console.error('DB init error', e));

const ALLOWED_KEYS = [
  'VITE_EMAILJS_SERVICE_ID',
  'VITE_EMAILJS_TEMPLATE_ID',
  'VITE_EMAILJS_PUBLIC_KEY',
];

function columnsFor(key) {
  return { ct: `${key}_CT`, salt: `${key}_SALT`, nonce: `${key}_NONCE` };
}

// Routes
app.get('/api/keys', requireAdmin, async (_req, res) => {
  try {
    if (!pool) return res.status(503).json({ error: 'Database not configured' });
    if (!ENC_KEY) return res.status(500).json({ error: 'ENCRYPTION_KEY not configured' });
    const { rows } = await pool.query(`select 
      "VITE_EMAILJS_SERVICE_ID_CT" as s_ct, "VITE_EMAILJS_SERVICE_ID_SALT" as s_salt, "VITE_EMAILJS_SERVICE_ID_NONCE" as s_nonce,
      "VITE_EMAILJS_TEMPLATE_ID_CT" as t_ct, "VITE_EMAILJS_TEMPLATE_ID_SALT" as t_salt, "VITE_EMAILJS_TEMPLATE_ID_NONCE" as t_nonce,
      "VITE_EMAILJS_PUBLIC_KEY_CT" as p_ct, "VITE_EMAILJS_PUBLIC_KEY_SALT" as p_salt, "VITE_EMAILJS_PUBLIC_KEY_NONCE" as p_nonce,
      updated_at
      from keys limit 1`);
    const row = rows[0];
    if (!row) return res.json({});
    const out = {
      VITE_EMAILJS_SERVICE_ID: decryptValue(row.s_ct, row.s_salt, row.s_nonce),
      VITE_EMAILJS_TEMPLATE_ID: decryptValue(row.t_ct, row.t_salt, row.t_nonce),
      VITE_EMAILJS_PUBLIC_KEY: decryptValue(row.p_ct, row.p_salt, row.p_nonce),
      updated_at: row.updated_at,
    };
    res.json(out);
  } catch (e) {
    console.error('GET /api/keys error', e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get one by name
app.get('/api/keys/:key_name', requireAdmin, async (req, res) => {
  try {
    if (!pool) return res.status(503).json({ error: 'Database not configured' });
    if (!ENC_KEY) return res.status(500).json({ error: 'ENCRYPTION_KEY not configured' });
    const key = req.params.key_name;
    if (!ALLOWED_KEYS.includes(key)) return res.status(400).json({ error: 'Unknown key name' });
    const { ct, salt, nonce } = columnsFor(key);
    const q = `select "${ct}" as ct, "${salt}" as salt, "${nonce}" as nonce, updated_at from keys limit 1`;
    const { rows } = await pool.query(q);
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const r = rows[0];
    const value = decryptValue(r.ct, r.salt, r.nonce);
    res.json({ key_name: key, key_value: value, updated_at: r.updated_at });
  } catch (e) {
    console.error('GET /api/keys/:key_name error', e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Upsert one by name
app.put('/api/keys/:key_name', requireAdmin, async (req, res) => {
  try {
    if (!pool) return res.status(503).json({ error: 'Database not configured' });
    if (!ENC_KEY) return res.status(500).json({ error: 'ENCRYPTION_KEY not configured' });
    const key = req.params.key_name;
    const { key_value } = req.body;
    if (!ALLOWED_KEYS.includes(key)) {
      return res.status(400).json({ error: 'Unknown key name' });
    }
    const exist = await pool.query('select id from keys limit 1');
    if (!exist.rows.length) {
      const e1 = encryptValue('');
      const e2 = encryptValue('');
      const e3 = encryptValue('');
      await pool.query(
        `insert into keys (
          "VITE_EMAILJS_SERVICE_ID_CT", "VITE_EMAILJS_SERVICE_ID_SALT", "VITE_EMAILJS_SERVICE_ID_NONCE",
          "VITE_EMAILJS_TEMPLATE_ID_CT", "VITE_EMAILJS_TEMPLATE_ID_SALT", "VITE_EMAILJS_TEMPLATE_ID_NONCE",
          "VITE_EMAILJS_PUBLIC_KEY_CT", "VITE_EMAILJS_PUBLIC_KEY_SALT", "VITE_EMAILJS_PUBLIC_KEY_NONCE",
          enc_version
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,2)`,
        [e1.ct, e1.salt, e1.nonce, e2.ct, e2.salt, e2.nonce, e3.ct, e3.salt, e3.nonce]
      );
    }
    const enc = encryptValue(key_value || '');
    const { ct, salt, nonce } = columnsFor(key);
    await pool.query(
      `update keys set "${ct}"=$1, "${salt}"=$2, "${nonce}"=$3 where id = (select id from keys limit 1)`,
      [enc.ct, enc.salt, enc.nonce]
    );
    res.json({ key_name: key, updated_at: new Date().toISOString() });
  } catch (e) {
    console.error('PUT /api/keys/:key_name error', e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Public contact endpoint: uses server-side EmailJS send with decrypted keys
app.post('/api/contact', async (req, res) => {
  try {
    if (!pool) return res.status(503).json({ error: 'Database not configured' });
    if (!ENC_KEY) return res.status(500).json({ error: 'ENCRYPTION_KEY not configured' });

    const { name, email, message } = req.body || {};
    if (!name || !email || !message) {
      return res.status(400).json({ error: 'name, email, and message are required' });
    }

    // Read encrypted keys
    const { rows } = await pool.query(`select 
      "VITE_EMAILJS_SERVICE_ID_CT" as s_ct, "VITE_EMAILJS_SERVICE_ID_SALT" as s_salt, "VITE_EMAILJS_SERVICE_ID_NONCE" as s_nonce,
      "VITE_EMAILJS_TEMPLATE_ID_CT" as t_ct, "VITE_EMAILJS_TEMPLATE_ID_SALT" as t_salt, "VITE_EMAILJS_TEMPLATE_ID_NONCE" as t_nonce,
      "VITE_EMAILJS_PUBLIC_KEY_CT" as p_ct, "VITE_EMAILJS_PUBLIC_KEY_SALT" as p_salt, "VITE_EMAILJS_PUBLIC_KEY_NONCE" as p_nonce
      from keys limit 1`);
    if (!rows.length) return res.status(500).json({ error: 'EmailJS keys not initialized' });
    const row = rows[0];
    const serviceId = decryptValue(row.s_ct, row.s_salt, row.s_nonce);
    const templateId = decryptValue(row.t_ct, row.t_salt, row.t_nonce);
    const publicKey = decryptValue(row.p_ct, row.p_salt, row.p_nonce);

    if (!serviceId || !templateId || !publicKey) {
      return res.status(500).json({ error: 'EmailJS keys are missing' });
    }

    // Send via EmailJS REST API
    await axios.post('https://api.emailjs.com/api/v1.0/email/send', {
      service_id: serviceId,
      template_id: templateId,
      user_id: publicKey,
      template_params: {
        from_name: name,
        from_email: email,
        message,
      },
    });

    const debug_key_last4 = publicKey.slice(-4);
    return res.json({ ok: true, debug_key_last4 });
  } catch (e) {
    console.error('POST /api/contact error', e?.response?.data || e.message);
    return res.status(502).json({ error: 'Failed to send message' });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.get('/', (_req, res) => {
  res.send('Backend is running. Use /api/health or /api/keys.');
});

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});
