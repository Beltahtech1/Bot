'use strict';

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason
} = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const config = require('./config');

const AUTH_DIR = path.resolve(process.env.SESSION_DIR || process.env.SESSION_BASE_PATH || './session');
const SESSION_PREFIX = 'BELTAH~';
const LEGACY_SESSION_PREFIX = 'BELTAH-MD~';
const LEGACY_SHORT_PREFIX = 'BELTAH-SHORT~';
const commandMap = {};
global.autoSave = false;

function decodeBeltahPayload(sessionId) {
  if (sessionId.startsWith(SESSION_PREFIX)) {
    const encoded = sessionId.slice(SESSION_PREFIX.length);
    try {
      return JSON.parse(zlib.gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8'));
    } catch {
      return null; // A short token uses the same prefix but is not a gzip payload.
    }
  }
  if (sessionId.startsWith(LEGACY_SESSION_PREFIX)) {
    const encoded = sessionId.slice(LEGACY_SESSION_PREFIX.length);
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  }
  return null;
}

function isFullBeltahSession(sessionId) {
  try {
    const payload = decodeBeltahPayload(sessionId);
    return Boolean(payload && payload.format === 'BELTAH-MD-AUTH-V1' && payload.files);
  } catch {
    return false;
  }
}

function importBeltahSession(sessionId) {
  const payload = decodeBeltahPayload(sessionId);
  if (!payload || payload.format !== 'BELTAH-MD-AUTH-V1' || !payload.files || typeof payload.files !== 'object') {
    throw new Error('Unsupported BELTAH-MD session format.');
  }

  const root = path.resolve(AUTH_DIR);
  fs.mkdirSync(root, { recursive: true });
  for (const [relativePath, contents] of Object.entries(payload.files)) {
    if (typeof contents !== 'string' || !relativePath.endsWith('.json')) {
      throw new Error('Invalid authentication file in session bundle.');
    }
    const destination = path.resolve(root, relativePath);
    if (!destination.startsWith(root + path.sep)) {
      throw new Error('Unsafe path in session bundle.');
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, contents, { mode: 0o600 });
  }

  if (!fs.existsSync(path.join(root, 'creds.json'))) {
    throw new Error('Session bundle does not contain creds.json.');
  }
  return true;
}

async function resolveShortSession(sessionId) {
  const prefix = sessionId.startsWith(LEGACY_SHORT_PREFIX) ? LEGACY_SHORT_PREFIX : SESSION_PREFIX;
  const id = sessionId.slice(prefix.length);
  const baseUrl = String(process.env.SESSION_API_URL || '').replace(/\\/+$/, '');
  const apiKey = String(process.env.SESSION_API_KEY || '');
  if (!id || !baseUrl || !apiKey) {
    throw new Error('Short session import requires SESSION_API_URL and SESSION_API_KEY in .env.');
  }

  const response = await fetch(baseUrl + '/api/session/' + encodeURIComponent(id), {
    headers: { Authorization: 'Bearer ' + apiKey },
    signal: AbortSignal.timeout(20000),
    cache: 'no-store'
  });
  const result = await response.json().catch(() => ({}));
  const bundle = result.session;
  if (!response.ok || !bundle || !isFullBeltahSession(bundle)) {
    throw new Error(result.error || 'Short session link is invalid or has expired. Generate a new session.');
  }
  return bundle;
}

function migrateLegacySingleFileSession() {
  const legacyPath = path.resolve(process.env.LEGACY_SESSION_FILE || './session.json');
  const credsPath = path.join(AUTH_DIR, 'creds.json');
  if (fs.existsSync(credsPath) || !fs.existsSync(legacyPath)) return false;

  const legacy = JSON.parse(fs.readFileSync(legacyPath, 'utf8'));
  if (!legacy.creds || typeof legacy.creds !== 'object') {
    throw new Error('Legacy session.json does not contain valid credentials.');
  }

  fs.mkdirSync(path.join(AUTH_DIR, 'keys'), { recursive: true });
  fs.writeFileSync(credsPath, JSON.stringify(legacy.creds), { mode: 0o600 });
  const keys = legacy.keys && typeof legacy.keys === 'object' ? legacy.keys : {};
  for (const [name, value] of Object.entries(keys)) {
    const safeName = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!safeName || safeName === '.' || safeName === '..') continue;
    fs.writeFileSync(path.join(AUTH_DIR, 'keys', safeName + '.json'), JSON.stringify(value), { mode: 0o600 });
  }
  console.log('[BELTAH-MD] Migrated legacy session.json to multi-file auth storage.');
  return true;
}

const contactPath = path.join(__dirname, './lib/contacts.json');
if (!fs.existsSync(contactPath)) fs.writeFileSync(contactPath, '{}');

fs.readdirSync('./plugins').filter(file => file.endsWith('.js')).forEach(file => {
  const plugin = require('./plugins/' + file);
  if (plugin.command) {
    const cmds = Array.isArray(plugin.command) ? plugin.command : [plugin.command];
    cmds.forEach(cmd => { commandMap[cmd] = plugin; });
  }
});

let reconnecting = false;
async function start() {
  fs.mkdirSync(AUTH_DIR, { recursive: true });

  const sessionId = String(process.env.SESSION_ID || '').trim();
  const isShortReference = sessionId.startsWith(LEGACY_SHORT_PREFIX) || (sessionId.startsWith(SESSION_PREFIX) && !isFullBeltahSession(sessionId));
  const isFullBundle = isFullBeltahSession(sessionId) || sessionId.startsWith(LEGACY_SESSION_PREFIX);

  if (isShortReference || isFullBundle) {
    const markerPath = path.join(AUTH_DIR, '.beltah-session-import');
    const digest = crypto.createHash('sha256').update(sessionId).digest('hex');
    const existingMarker = fs.existsSync(markerPath) ? fs.readFileSync(markerPath, 'utf8').trim() : '';
    if (existingMarker !== digest) {
      const bundle = isShortReference ? await resolveShortSession(sessionId) : sessionId;
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      fs.mkdirSync(AUTH_DIR, { recursive: true });
      importBeltahSession(bundle);
      fs.writeFileSync(markerPath, digest, { mode: 0o600 });
      console.log('[BELTAH-MD] Imported BELTAH-MD session bundle.');
    }
  }

  if (!isShortReference && !isFullBundle) migrateLegacySingleFileSession();

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const conn = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  conn.ev.on('creds.update', saveCreds);

  conn.ev.on('messages.upsert', async ({ messages }) => {
    const m = messages[0];
    if (!m?.message || m.key.fromMe) return;

    const sender = m.key.remoteJid;
    const pushName = m.pushName || 'Unknown';
    const body = m.message.conversation || m.message.extendedTextMessage?.text || '';
    if (!body.startsWith(config.PREFIX)) return;

    if (global.autoSave && sender.endsWith('@s.whatsapp.net')) {
      await conn.readMessages([m.key]);
      const contacts = JSON.parse(fs.readFileSync(contactPath, 'utf-8'));
      if (!contacts[sender]) {
        contacts[sender] = pushName;
        fs.writeFileSync(contactPath, JSON.stringify(contacts, null, 2));
        console.log('[BELTAH-MD] Saved contact:', sender, pushName);
      }
    }

    const commandName = body.slice(config.PREFIX.length).trim().split(/\s+/)[0].toLowerCase();
    const args = body.trim().split(/\s+/).slice(1);
    const command = commandMap[commandName];
    if (command) {
      try {
        await command.execute(conn, m, { args });
      } catch (error) {
        console.error('[BELTAH-MD] Command error:', commandName, error);
        await conn.sendMessage(sender, { text: 'Command failed. Please try again.' });
      }
    }
  });

  conn.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection !== 'close') return;
    const code = lastDisconnect?.error?.output?.statusCode;
    if (code === DisconnectReason.loggedOut) {
      console.error('[BELTAH-MD] WhatsApp session logged out. A new session is required.');
      return;
    }
    if (reconnecting) return;
    reconnecting = true;
    setTimeout(() => {
      reconnecting = false;
      start().catch(error => console.error('[BELTAH-MD] Reconnect failed:', error));
    }, 3000);
  });

  return conn;
}

start().catch(error => {
  console.error('[BELTAH-MD] Startup failed:', error);
  process.exitCode = 1;
});
