'use strict';

// Small local JSON store. No embedded GitHub credentials or remote database token.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const COMMANDS_FILE = path.join(DATA_DIR, 'commands.json');

const defaults = {
  LANG: 'EN',
  ANTI_BAD: [],
  MAX_SIZE: 100,
  ONLY_GROUP: false,
  ANTI_LINK: [],
  ANTI_BOT: [],
  ALIVE: 'default',
  FOOTER: 'BELTAH-MD',
  LOGO: 'https://files.catbox.moe/9l9k6x.jpg'
};

function ensureStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(SETTINGS_FILE)) writeJson(SETTINGS_FILE, defaults);
  if (!fs.existsSync(COMMANDS_FILE)) writeJson(COMMANDS_FILE, []);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return fallback; }
}
function writeJson(file, value) {
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value, null, 2));
  fs.renameSync(temp, file);
}
function readSettings() {
  ensureStore();
  return { ...defaults, ...readJson(SETTINGS_FILE, {}) };
}
function writeSettings(settings) {
  ensureStore();
  writeJson(SETTINGS_FILE, settings);
  return true;
}

async function updateCMDStore(messageId, commandId) {
  ensureStore();
  const items = readJson(COMMANDS_FILE, []);
  const entry = { [String(messageId)]: commandId };
  const index = items.findIndex(item => Object.prototype.hasOwnProperty.call(item, String(messageId)));
  if (index >= 0) items[index] = entry;
  else items.push(entry);
  writeJson(COMMANDS_FILE, items);
  return true;
}
async function isbtnID(messageId) {
  return (await getCMDStore(messageId)) !== undefined;
}
async function getCMDStore(messageId) {
  ensureStore();
  const item = readJson(COMMANDS_FILE, []).find(row =>
    Object.prototype.hasOwnProperty.call(row, String(messageId)));
  return item ? item[String(messageId)] : undefined;
}
function getCmdForCmdId(map, commandId) {
  const found = Array.isArray(map) ? map.find(item => item.cmdId === commandId) : null;
  return found ? found.cmd : null;
}
async function connectdb() { ensureStore(); return true; }
async function input(setting, value) {
  const settings = readSettings();
  if (!Object.prototype.hasOwnProperty.call(defaults, setting)) return false;
  settings[setting] = value;
  return writeSettings(settings);
}
async function get(setting) {
  const settings = readSettings();
  return Object.prototype.hasOwnProperty.call(settings, setting) ? settings[setting] : undefined;
}
async function updb() { return readSettings(); }
async function updfb() { return writeSettings({ ...defaults }); }

ensureStore();
module.exports = { updateCMDStore, isbtnID, getCMDStore, getCmdForCmdId, connectdb, input, get, updb, updfb };
