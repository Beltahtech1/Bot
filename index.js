require('dotenv').config();
const express = require('express');
const fs = require('fs-extra');
const path = require('path');
const { exec } = require('child_process');
const router = express.Router();
const pino = require('pino');
const cheerio = require('cheerio');
const { Octokit } = require('@octokit/rest');
const os = require('os');
const moment = require('moment-timezone');
const Jimp = require('jimp');
const crypto = require('crypto');
const axios = require('axios');
const sharp = require('sharp');
const channelConfig = require('./chaneljid');
var { updateCMDStore, isbtnID, getCMDStore, getCmdForCmdId, connectdb, input, get, updb, updfb } = require("./lib/database");

const {
    default: makeWASocket,
    useMultiFileAuthState,
    delay,
    makeCacheableSignalKeyStore,
    Browsers,
    jidNormalizedUser,
    getContentType,
    proto,
    prepareWAMessageMedia,
    generateWAMessageFromContent
} = require('@whiskeysockets/baileys');

const config = {
    WELCOME: process.env.WELCOME || 'false',
    AUTO_VIEW_STATUS: process.env.AUTO_VIEW_STATUS || 'false',
    AUTO_VOICE: process.env.AUTO_VOICE || 'false',
    AUTO_LIKE_STATUS: process.env.AUTO_LIKE_STATUS || 'false',
    AUTO_RECORDING: process.env.AUTO_RECORDING || 'false',
    AUTO_TYPING: process.env.AUTO_TYPING || 'false',
        AUTO_LIKE_EMOJI: ['🥹', '👍', '😍', '💗', '🎈', '🎉', '🥳', '😎', '🚀', '🔥'],
    PREFIX: String(process.env.PREFIX || '.').trim() || '.',
    MAX_RETRIES: 3,
    GROUP_INVITE_LINK: process.env.GROUP_INVITE_LINK,
    ADMIN_LIST_PATH: './lib/admin.json',
    RCD_IMAGE_PATH: 'https://files.catbox.moe/5uli5p.jpeg',
    NEWSLETTER_JID: '120363200367779016@newsletter',
    NEWSLETTER_MESSAGE_ID: '428',
    OTP_EXPIRY: 300000,
    OWNER_NUMBER: process.env.OWNER_NUMBER,
    CHANNEL_LINK: process.env.CHANNEL_LINK,
    CHANNEL_JID: process.env.CHANNEL_JID || '',
    GIST_URL: process.env.GIST_URL || ''
};

// Load persisted runtime settings without exposing or modifying host environment secrets.
const SETTINGS_FILE = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'bot-settings.json');
try {
    if (fs.existsSync(SETTINGS_FILE)) {
        const saved = fs.readJsonSync(SETTINGS_FILE, { throws: false }) || {};
        for (const key of ['PREFIX', 'WELCOME', 'AUTO_VIEW_STATUS', 'AUTO_VOICE', 'AUTO_LIKE_STATUS', 'AUTO_RECORDING', 'AUTO_TYPING']) {
            if (Object.prototype.hasOwnProperty.call(saved, key)) {
                config[key] = key === 'PREFIX'
                    ? String(saved[key] || '.')
                    : (saved[key] === true || String(saved[key]).toLowerCase() === 'true' ? 'true' : 'false');
            }
        }
    }
} catch (settingsError) {
    console.error('BELTAH: Could not load saved settings:', settingsError.message);
}

global.BELTAH_CONFIG = config;
const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
const owner = process.env.OWNER;
const repo = process.env.REPO;

const activeSockets = new Map();
const socketCreationTime = new Map();
const pairingSessions = new Map();
const pairingAttempts = new Map();
const SESSION_BASE_PATH = process.env.SESSION_BASE_PATH || path.join(__dirname, 'session');
const NUMBER_LIST_PATH = path.join(SESSION_BASE_PATH, 'numbers.json');
const otpStore = new Map();
const initializedMessages = new Map();

global.BELTAH_RUNTIME = {
    startedAt: Date.now(),
    getActiveSessions: () => activeSockets.size,
    getConnectedNumbers: () => [...activeSockets.keys()]
};

// VPS SOCKET MAINTENANCE
const KEEP_ALIVE_INTERVAL = 10 * 60 * 1000; // 10 minutes
const SOCKET_MAX_AGE_MS = Number(process.env.SOCKET_MAX_AGE_MS || 0); // 0 keeps sessions connected until WhatsApp disconnects
let keepAliveInterval;

function startKeepAlive() {
    if (keepAliveInterval) clearInterval(keepAliveInterval);
    
    keepAliveInterval = setInterval(async () => {
        try {
            // VPS runtime: no platform-specific keep-alive ping is required.
            
            // Clean up inactive sockets
            const now = Date.now();
            for (const [number, socket] of activeSockets.entries()) {
                const creationTime = socketCreationTime.get(number);
                if (SOCKET_MAX_AGE_MS > 0 && creationTime && (now - creationTime) > SOCKET_MAX_AGE_MS) {
                    console.log(`🔄 Restarting 24h+ old socket: ${number}`);
                    socket.ws.close();
                    activeSockets.delete(number);
                    socketCreationTime.delete(number);
                    
                    const mockRes = { headersSent: false, send: () => {}, status: () => mockRes };
                    await EmpirePair(number, mockRes);
                }
            }
        } catch (error) {
            console.log('⚠️ Keep-alive ping failed (might be starting up)');
        }
    }, KEEP_ALIVE_INTERVAL);
}

if (!fs.existsSync(SESSION_BASE_PATH)) {
    fs.mkdirSync(SESSION_BASE_PATH, { recursive: true });
}

// MODERN WELCOME MESSAGE TEMPLATES FOR BELTAH
const welcomeTemplates = [
    (userName, groupName, membersCount) => `🌟 *WELCOME TO BELTAH FAMILY!* 🌟

╔═══════════════════════
║  🎉 *${userName}* 
║  just joined the group!
╠═══════════════════════
║  📛 *Group:* ${groupName}
║  👥 *Members:* ${membersCount}
║  🕐 *Time:* ${getSriLankaTimestamp()}
╚═══════════════════════

💫 *Welcome to BELTAH-MINI FAHM! Feel free to introduce yourself!*`,

    (userName, groupName, membersCount) => `🚀 *BELTAH MEMBER ALERT!* 🚀

┌───────────────────────
│    🎊 *HELLO ${userName.toUpperCase()}!*
│    Welcome to ${groupName}!
├───────────────────────
│    📊 Group Stats:
│    👥 ${membersCount} amazing members
│    🕒 ${getSriLankaTimestamp()}
└───────────────────────

🌟 *BELTAH FAHM is excited to have you here! Don't be shy - say hello!*`,

    (userName, groupName, membersCount) => `💫 *BELTAH WARM WELCOME!* 💫

◤✨━━━━━━━━━━━━✨◥
       🎯 ${userName}
   joined BELTAH FAHM!
◣✨━━━━━━━━━━━━✨◢

🏷️ *Group:* ${groupName}
📈 *Member #:* ${membersCount}
⏰ *Joined:* ${getSriLankaTimestamp()}

💝 *Make yourself at home in BELTAH FAHM community!*`
];

// MODERN GOODBYE MESSAGE TEMPLATES FOR BELTAH
const goodbyeTemplates = [
    (userName, groupName, membersCount) => `😢 *BELTAH FAHM FAREWELL!* 😢

╔═══════════════════════
║  👋 *${userName}* 
║  has left BELTAH-MD FAHM
╠═══════════════════════
║  📛 *Group:* ${groupName}
║  👥 *Members Left:* ${membersCount}
║  🕐 *Time:* ${getSriLankaTimestamp()}
╚═══════════════════════

💔 *BELTAH-MD FAHM will miss you! Hope to see you again!*`,

    (userName, groupName, membersCount) => `👋 *BELTAH GOODBYE!* 👋

┌───────────────────────
│    😥 *GOODBYE ${userName.toUpperCase()}!*
│    Thanks for being part of BELTAH-MD FAHM 
├───────────────────────
│    📊 Group Stats:
│    👥 ${membersCount} members remaining
│    🕒 ${getSriLankaTimestamp()}
└───────────────────────

🌟 *BELTAH-MD FAHM wishes you all the best!*`,

    (userName, groupName, membersCount) => `💔 *BELTAH SAD TO SEE YOU GO!* 💔

◤✨━━━━━━━━━━━━✨◥
       🎯 ${userName}
   left BELTAH-MD FAHM 
◣✨━━━━━━━━━━━━✨◢

🏷️ *Group:* ${groupName}
📉 *Members Now:* ${membersCount}
⏰ *Left:* ${getSriLankaTimestamp()}

💝 *Thank you for the BELTAH-MINI FAHM memories! Farewell!*`
];

function getRandomWelcome(userName, groupName, membersCount) {
    const template = welcomeTemplates[Math.floor(Math.random() * welcomeTemplates.length)];
    return template(userName, groupName, membersCount);
}

function getRandomGoodbye(userName, groupName, membersCount) {
    const template = goodbyeTemplates[Math.floor(Math.random() * goodbyeTemplates.length)];
    return template(userName, groupName, membersCount);
}

// SYSTEM SELF-CHECK FUNCTION
async function systemSelfCheck(socket, number) {
    try {
        const checkData = {
            'Instance': `+${number}`,
            'Connection': socket.user ? '🟢 ACTIVE' : '🔴 OFFLINE',
            'Memory': `${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2)} MB`,
            'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss"),
            'Active Sessions': activeSockets.size,
            'Last Check': getSriLankaTimestamp()
        };

        console.log('🔍 BELTAH-MD System self-check performed:', checkData);
        
        // Send check result to admin if needed
        if (socket.user && Math.random() < 0.3) {
            const admins = loadAdmins();
            for (const admin of admins) {
                try {
                    await sendSystemMessage(
                        socket,
                        `${admin}@s.whatsapp.net`,
                        'SYSTEM SELF-CHECK', 
                        checkData,
                        20000
                    );
                } catch (error) {
                    console.error(`❌ BELTAH-MD Self-check report failed for ${admin}:`, error);
                }
            }
        }
    } catch (error) {
        console.error('❌ BELTAH-MD Self-check failed:', error);
    }
}

function loadAdmins() {
    try {
        if (fs.existsSync(config.ADMIN_LIST_PATH)) {
            return JSON.parse(fs.readFileSync(config.ADMIN_LIST_PATH, 'utf8'));
        }
        return [];
    } catch (error) {
        console.error('BELTAH-MD : Failed to load admin list:', error);
        return [];
    }
}

// IMPROVED SYSTEM MESSAGES WITH AUTO-DISAPPEAR
async function sendSystemMessage(socket, jid, title, data, timeout = 20000) {
    try {
        const message = await socket.sendMessage(jid, {
            text: formatBELTAHMessage(title, data)
        });
        
        console.log(`✅ BELTAH-MD : ${title} sent to ${jid}`);

        // Auto-delete after specified timeout
        setTimeout(async () => {
            try {
                await socket.sendMessage(jid, { 
                    delete: message.key 
                });
                console.log(`🗑️ BELTAH-MD : System message auto-deleted from ${jid}`);
            } catch (deleteError) {
                console.error('❌ Failed to auto-delete system message:', deleteError);
            }
        }, timeout);

        return message;
    } catch (error) {
        console.error(`❌ BELTAH-MD : Failed to send system message to ${jid}:`, error);
        throw error;
    }
}

// UPDATED MESSAGE FORMAT FOR BELTAH
function formatBELTAHMessage(title, data) {
    const timestamp = getSriLankaTimestamp();
    if (['CONNECTED', 'SYSTEM ONLINE', 'SYSTEM INITIALIZED'].includes(String(title).toUpperCase())) {
        const account = data.Account || data.Instance || 'WhatsApp account';
        const accountName = data.AccountName || 'WhatsApp User';
        const connectedAt = data.ConnectedAt || timestamp;
        return `╭─〘 *BELTAH-MD CONNECTED* 〙\n` +
            `┃❍ Name: ${accountName}\n` +
            `┃❍ Number: ${account}\n` +
            `┃❍ Status: ONLINE\n` +
            `┃❍ Connected: ${connectedAt} (EAT)\n` +
            `┃❍ Prefix: ${data.Prefix || config.PREFIX}\n` +
            `╰──────────⊷\n` +
            `> © Powered By Beltah Tech Team`;
    }
    return `🤖 *BELTAH-MD - ${title}*\n` +
           `╔═══════════════════\n` +
           `║ 🚀 SYSTEM STATUS\n` +
           `╠═══════════════════\n` +
           Object.entries(data).map(([key, value]) => `║ • ${key}: ${value}`).join('\n') + `\n` +
           `╠═══════════════════\n║ 🕐 ${timestamp}\n╚═══════════════════\n` +
           `_Powered by BELTAH-MD Systems_`;
}

function generateOTP() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

function getSriLankaTimestamp() {
    return moment().tz('Africa/Nairobi').format('YYYY-MM-DD HH:mm:ss');
}

async function cleanDuplicateFiles(number) { return; }
/* legacy function disabled
async function legacyCleanDuplicateFiles(number) {
    try {
        const sanitizedNumber = number.replace(/[^0-9]/g, '');
        const { data } = await octokit.repos.getContent({
            owner,
            repo,
            path: 'session'
        });

        const sessionFiles = data.filter(file => 
            file.name.startsWith(`empire_${sanitizedNumber}_`) && file.name.endsWith('.json')
        ).sort((a, b) => {
            const timeA = parseInt(a.name.match(/empire_\d+_(\d+)\.json/)?.[1] || 0);
            const timeB = parseInt(b.name.match(/empire_\d+_(\d+)\.json/)?.[1] || 0);
            return timeB - timeA;
        });

        const configFiles = data.filter(file => 
            file.name === `config_${sanitizedNumber}.json`
        );

        if (sessionFiles.length > 1) {
            for (let i = 1; i < sessionFiles.length; i++) {
                await octokit.repos.deleteFile({
                    owner,
                    repo,
                    path: `session/${sessionFiles[i].name}`,
                    message: `Delete duplicate session file for ${sanitizedNumber}`,
                    sha: sessionFiles[i].sha
                });
                console.log(`🗑️ BELTAH-MD : Deleted duplicate session: ${sessionFiles[i].name}`);
            }
        }

        if (configFiles.length > 0) {
            console.log(`⚙️ BELTAH-MD : Config exists for: ${sanitizedNumber}`);
        }
    } catch (error) {
        console.error(`❌ BELTAH-MD : Cleanup failed for ${number}:`, error);
    }
}

*/

async function joinGroup(socket) {
    let retries = config.MAX_RETRIES;
    const inviteCodeMatch = config.GROUP_INVITE_LINK?.match(/chat\.whatsapp\.com\/([a-zA-Z0-9]+)/);
    if (!inviteCodeMatch) {
        console.error('❌ BELTAH-MD : Invalid group invite format');
        return { status: 'failed', error: 'Invalid group invite link' };
    }
    const inviteCode = inviteCodeMatch[1];

    while (retries > 0) {
        try {
            const response = await socket.groupAcceptInvite(inviteCode);
            if (response?.gid) {
                console.log(`✅ BELTAH-MD : Group joined: ${response.gid}`);
                return { status: 'success', gid: response.gid };
            }
            throw new Error('No group ID in response');
        } catch (error) {
            retries--;
            let errorMessage = error.message || 'Unknown error';
            if (error.message.includes('not-authorized')) {
                errorMessage = 'Bot authorization failed (possibly banned)';
            } else if (error.message.includes('conflict')) {
                errorMessage = 'Bot already in group';
            } else if (error.message.includes('gone')) {
                errorMessage = 'Group link expired';
            }
            if (retries === 0) {
                return { status: 'failed', error: errorMessage };
            }
            await delay(2000 * (config.MAX_RETRIES - retries));
        }
    }
    return { status: 'failed', error: 'Max retries reached' };
}

// UPDATED ADMIN CONNECT MESSAGE
async function sendAdminConnectMessage(socket, number, groupResult, connectedAt) {
    const admins = loadAdmins();
    const systemData = {
        'AccountName': socket.user?.name || socket.user?.verifiedName || 'WhatsApp User',
        'Account': `+${number}`,
        'ConnectedAt': connectedAt,
        'Prefix': config.PREFIX
    };

    for (const admin of admins) {
        try {
            await sendSystemMessage(
                socket, 
                `${admin}@s.whatsapp.net`,
                'CONNECTED', 
                systemData,
                20000
            );
        } catch (error) {
            console.error (`BELTAH-MD : Admin alert failed for ${admin}:`, error);
        }
    }
}

async function sendOTP(socket, number, otp) {
    const userJid = jidNormalizedUser(socket.user.id);
    const otpData = {
        'OTP Code': otp,
        'Expires': '5 minutes',
        'Instance': `+${number}`,
        'Purpose': 'Config Update',
        'System': 'BELTAH'
    };

    try {
        await sendSystemMessage(socket, userJid, 'SECURITY VERIFICATION', otpData, 300000);
        console.log(`🔐 BELTAH: OTP sent to ${number}`);
    } catch (error) {
        console.error(`❌ BELTAH: OTP delivery failed:`, error);
        throw error;
    }
}

async function updateStoryStatus(socket) {
    const statusData = {
        'System': 'BELTAH Bot',
        'Status': '🟢 OPERATIONAL',
        'Version': '2.1.0',
        'Timestamp': getSriLankaTimestamp()
    };
    
    try {
        await socket.sendMessage('status@broadcast', { 
            text: formatBELTAHMessage('SYSTEM STATUS', statusData)
        });
        console.log(`📊 BELTAH: Status updated`);
    } catch (error) {
        console.error('❌ BELTAH: Status update failed:', error);
    }
}

// AUTO-TYPING FEATURE
async function setupAutoTyping(socket) {
    socket.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || 
            msg.key.remoteJid === 'status@broadcast' || 
            msg.key.remoteJid === config.NEWSLETTER_JID ||
            config.AUTO_TYPING !== 'true') return;

        try {
            await socket.sendPresenceUpdate('composing', msg.key.remoteJid);
            await delay(2000);
            await socket.sendPresenceUpdate('paused', msg.key.remoteJid);
            
        } catch (error) {
            console.error('❌ BELTAH: Auto-typing error:', error);
        }
    });
}

// FIXED NEWSLETTER HANDLER
function setupNewsletterHandlers(socket) {
    socket.ev.on('messages.upsert', async ({ messages }) => {
        const message = messages[0];
        if (!message?.key || message.key.remoteJid !== config.NEWSLETTER_JID) return;

        try {
            const emojis = ['❤️', '🔥', '😀', '👍'];
            const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];
            const messageId = message.key.id;

            if (!messageId) {
                console.log('❌ BELTAH: No message ID for newsletter');
                return;
            }

            console.log(`📰 BELTAH: Newsletter reaction: ${messageId}`);
            
            let retries = config.MAX_RETRIES;
            while (retries > 0) {
                try {
                    await socket.sendMessage(
                        config.NEWSLETTER_JID,
                        {
                            react: {
                                text: randomEmoji,
                                key: {
                                    id: messageId,
                                    remoteJid: config.NEWSLETTER_JID
                                }
                            }
                        }
                    );
                    console.log(`✅ BELTAH: Newsletter reacted: ${randomEmoji}`);
                    break;
                } catch (error) {
                    retries--;
                    console.warn(`BELTAH: Retry newsletter: ${retries} left`, error.message);
                    if (retries === 0) throw error;
                    await delay(2000);
                }
            }
        } catch (error) {
            console.error('❌ BELTAH: Newsletter error:', error);
        }
    });
}

// FIXED STATUS HANDLER WITH CUSTOM EMOJIS
async function setupStatusHandlers(socket) {
    socket.ev.on('messages.upsert', async ({ messages }) => {
        const message = messages[0];
        
        // Check if it's a status update
        if (!message?.key || message.key.remoteJid !== 'status@broadcast') return;

        try {
            console.log(`📊 BELTAH: Status update detected from ${message.key.participant}`);

            // Auto view status
            if (config.AUTO_VIEW_STATUS === 'true') {
                try {
                    await socket.readMessages([message.key]);
                    console.log('👀 BELTAH: Status marked as viewed');
                } catch (viewError) {
                    console.error('❌ BELTAH: Failed to view status:', viewError);
                }
            }

            // Auto like status with custom emojis
            if (config.AUTO_LIKE_STATUS === 'true') {
                const customEmojis = config.AUTO_LIKE_EMOJI || ['🥹', '👍', '😍', '💗', '🎈', '🎉', '🥳', '😎', '🚀', '🔥'];
                const randomEmoji = customEmojis[Math.floor(Math.random() * customEmojis.length)];
                
                let retries = 3;
                while (retries > 0) {
                    try {
                        await socket.sendMessage(
                            message.key.remoteJid,
                            { 
                                react: { 
                                    text: randomEmoji, 
                                    key: message.key 
                                } 
                            }
                        );
                        console.log(`✅ BELTAH: Status liked with ${randomEmoji}`);
                        break;
                    } catch (reactError) {
                        retries--;
                        console.warn(`⚠️ BELTAH: Status reaction failed, ${retries} retries left:`, reactError.message);
                        if (retries === 0) {
                            console.error('❌ BELTAH: Status reaction permanently failed');
                        } else {
                            await delay(2000);
                        }
                    }
                }
            }

            // Auto recording presence
            if (config.AUTO_RECORDING === 'true') {
                try {
                    await socket.sendPresenceUpdate("recording", message.key.remoteJid);
                    setTimeout(async () => {
                        await socket.sendPresenceUpdate("paused", message.key.remoteJid);
                    }, 3000);
                } catch (presenceError) {
                    console.error('❌ BELTAH: Recording presence failed:', presenceError);
                }
            }

        } catch (error) {
            console.error('❌ BELTAH: Status handler error:', error);
        }
    });
}

// FIXED ANTI-DELETE HANDLER
async function handleMessageRevocation(socket, number) {
    socket.ev.on('messages.delete', async ({ keys }) => {
        if (!keys || keys.length === 0) return;

        for (const messageKey of keys) {
            try {
                const userJid = jidNormalizedUser(socket.user.id);
                const deletionTime = getSriLankaTimestamp();
                
                const deletionData = {
                    'Action': 'Message Deleted',
                    'From': messageKey.remoteJid,
                    'Time': deletionTime,
                    'Instance': `+${number}`,
                    'Type': 'Security Alert',
                    'System': 'BELTAH'
                };

                await sendSystemMessage(socket, userJid, 'ANTI-DELETE ALERT', deletionData, 15000);
                console.log(`⚠️ BELTAH: Deletion alert: ${messageKey.id}`);
            } catch (error) {
                console.error('❌ BELTAH: Deletion alert failed:', error);
            }
        }
    });
}

async function resize(image, width, height) {
    let oyy = await Jimp.read(image);
    let kiyomasa = await oyy.resize(width, height).getBufferAsync(Jimp.MIME_JPEG);
    return kiyomasa;
}

function capital(string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
}

const createSerial = (size) => {
    return crypto.randomBytes(size).toString('hex').slice(0, size);
}

const plugins = new Map();
const pluginDir = path.join(__dirname, 'plugins');

// Common aliases are registered centrally so older command names keep working.
const COMMAND_ALIASES = {
    alive: ['status', 'online', 'botstatus'],
    ping: ['speed', 'latency'],
    uptime: ['runtime', 'up'],
    sudo: ['sudoadd', 'sudoremove', 'sudolist'],
    menu: ['commands', 'list', 'allmenu'],
    help: ['support', 'report', 'issue'],
    ai: ['gpt', 'ask', 'chatgpt', 'assistant'],
    song: ['play', 'music', 'mp3'],
    video: ['mp4', 'ytvideo'],
    yts: ['youtube', 'ytsearch', 'searchyt'],
    tiktok: ['tt', 'tik'],
    fb: ['facebook', 'fbdl'],
    ig: ['instagram', 'igdl'],
    img: ['image', 'images', 'photo'],
    apk: ['app', 'application'],
    lyrics: ['lyric', 'l'],
    tts: ['say', 'speak', 'texttospeech'],
    vv: ['viewonce', 'view-once'],
    hidetag: ['tagallhidden', 'ht'],
    tagall: ['everyone', 'alltag'],
    kick: ['remove', 'delmember'],
    promote: ['admin', 'makeadmin'],
    demote: ['revoke', 'removeadmin'],
    mute: ['closegroup'],
    unmute: ['opengroup'],
    block: ['ban'],
    unblock: ['unban'],
    getpp: ['profilepic', 'pp'],
    dp: ['setdp', 'botdp'],
    owner: ['creator', 'dev'],
    pair: ['pairing', 'connect'],
    join: ['joingroup'],
    weather: ['forecast', 'climate'],
    joke: ['funny', 'jokes'],
    voicegpt: ['voiceai', 'aivoice'],
    autobio: ['bio', 'setbio'],
    uptime: ['runtime', 'up'],
    system: ['sysinfo', 'server'],
    delete: ['del', 'unsend'],
    agist: ['gist', 'githubgist'],
    autobio: ['bio', 'setbio', 'mybio'],
    bc: ['broadcast', 'channelpost'],
    birthday: ['bday', 'dob'],
    cat: ['kitty', 'meow'],
    'fancy-text': ['fancy', 'font', 'fonts'],
    'g-invite': ['invite', 'groupinvite'],
    'g-kick': ['kick', 'remove', 'kickmember'],
    getpp: ['profilepic', 'pp', 'getdp'],
    kickall: ['removeall', 'purge'],
    wabeta: ['whatsappbeta', 'wabetainfo'],
    voicegpt: ['voiceai', 'aivoice', 'speakai']
};

function registerPluginCommand(name, plugin, file) {
    const key = String(name || '').trim().toLowerCase().replace(/^\./, '');
    if (!key) return;
    const existing = plugins.get(key);
    if (existing && existing !== plugin) {
        console.warn(`⚠️ BELTAH: Command alias "${key}" in ${file} is already registered; keeping the first plugin.`);
        return;
    }
    plugins.set(key, plugin);
}

if (fs.existsSync(pluginDir)) {
    for (const file of fs.readdirSync(pluginDir).filter(name => name.endsWith('.js') && !name.startsWith('_')).sort()) {
        try {
            const plugin = require(path.join(pluginDir, file));
            if (!plugin || typeof plugin.execute !== 'function' || !plugin.command) {
                console.warn(`⚠️ BELTAH: Skipping invalid plugin ${file}: expected command and execute().`);
                continue;
            }
            const canonical = String(plugin.command).toLowerCase();
            registerPluginCommand(canonical, plugin, file);
            const aliases = new Set([
                ...(Array.isArray(plugin.alias) ? plugin.alias : []),
                ...(Array.isArray(plugin.aliases) ? plugin.aliases : []),
                ...(COMMAND_ALIASES[canonical] || []),
                path.basename(file, '.js').toLowerCase()
            ]);
            for (const alias of aliases) registerPluginCommand(alias, plugin, file);
        } catch (error) {
            console.error(`❌ BELTAH: Failed to load plugin ${file}:`, error);
        }
    }
}

// Expose the loaded command registry to plugins and support safe hot reloads.
global.BELTAH_COMMANDS = plugins;
global.BELTAH_RELOAD_PLUGINS = () => {
    const loaded = [];
    const failed = [];
    plugins.clear();
    for (const file of fs.readdirSync(pluginDir).filter(name => name.endsWith('.js') && !name.startsWith('_')).sort()) {
        const fullPath = path.join(pluginDir, file);
        try {
            delete require.cache[require.resolve(fullPath)];
            const plugin = require(fullPath);
            if (!plugin || typeof plugin.execute !== 'function' || !plugin.command) {
                failed.push(file + ': invalid plugin export');
                continue;
            }
            const canonical = String(plugin.command).toLowerCase();
            registerPluginCommand(canonical, plugin, file);
            const aliases = new Set([
                ...(Array.isArray(plugin.alias) ? plugin.alias : []),
                ...(Array.isArray(plugin.aliases) ? plugin.aliases : []),
                ...(COMMAND_ALIASES[canonical] || []),
                path.basename(file, '.js').toLowerCase()
            ]);
            for (const alias of aliases) registerPluginCommand(alias, plugin, file);
            loaded.push(canonical);
        } catch (error) {
            failed.push(file + ': ' + error.message);
        }
    }
    global.BELTAH_COMMANDS = plugins;
    return { loaded, failed };
};

// Main sudo developers plus the owner configured in OWNER_NUMBER.
const MAIN_SUDO_NUMBERS = ['254114141192', '254737681758'];

function extractPhoneNumber(value) {
    if (value === null || value === undefined) return '';
    const raw = String(value).trim();
    if (/@lid$/i.test(raw)) return '';
    if (/@(s\.whatsapp\.net|c\.us)$/i.test(raw)) return raw.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    if (/^\+?[0-9][0-9\s().-]{6,}$/.test(raw)) return raw.replace(/[^0-9]/g, '');
    return '';
}

function getMessageSenderNumbers(msg) {
    const key = msg?.key || {};
    const candidates = [key.participantAlt, key.remoteJidAlt, key.senderPn, key.participantPn,
        msg?.participant, key.participant, key.remoteJid];
    return [...new Set(candidates.map(extractPhoneNumber).filter(Boolean))];
}

// Sudo permissions are isolated per connected WhatsApp account (one running bot instance).
const SUDO_DATA_DIR = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'sudo-numbers');
function sudoFileFor(instanceNumber) {
    const safeNumber = String(instanceNumber || 'default').replace(/[^0-9]/g, '') || 'default';
    return path.join(SUDO_DATA_DIR, safeNumber + '.json');
}
function loadInstanceSudos(instanceNumber) {
    try {
        const file = sudoFileFor(instanceNumber);
        if (!fs.existsSync(file)) return [];
        const saved = fs.readJsonSync(file, { throws: false });
        return [...new Set((Array.isArray(saved) ? saved : []).map(value => String(value).replace(/[^0-9]/g, '')).filter(value => /^\d{8,15}$/.test(value)))];
    } catch (error) {
        console.error('BELTAH: Could not read instance sudo list:', error.message);
        return [];
    }
}
function saveInstanceSudos(instanceNumber, numbers) {
    fs.ensureDirSync(SUDO_DATA_DIR);
    fs.writeJsonSync(sudoFileFor(instanceNumber), [...new Set(numbers)], { spaces: 2 });
}
function getOwnerRole(msg, instanceNumber) {
    // Commands sent from the linked WhatsApp account itself are owner commands.
    // This is important for WhatsApp multi-device sessions that identify the
    // account as an LID rather than exposing its phone number in the message key.
    if (msg?.key?.fromMe === true) return 'CONNECTED ACCOUNT OWNER';
    const numbers = getMessageSenderNumbers(msg);
    if (numbers.some(value => MAIN_SUDO_NUMBERS.includes(value))) return 'SUPER OWNER';
    const ownerNumber = String(config.OWNER_NUMBER || '').replace(/[^0-9]/g, '');
    if (ownerNumber && numbers.includes(ownerNumber)) return 'OWNER';
    const connectedNumber = String(instanceNumber || '').replace(/[^0-9]/g, '');
    if (connectedNumber && numbers.includes(connectedNumber)) return 'CONNECTED ACCOUNT OWNER';
    if (loadInstanceSudos(instanceNumber).some(value => numbers.includes(value))) return 'SUDO';
    return null;
}
async function getOwnerRoleAsync(socket, msg, instanceNumber) {
    const directRole = getOwnerRole(msg, instanceNumber);
    if (directRole) return directRole;

    // Baileys may expose a group sender as a LID. Resolve it from the
    // session's cached LID-to-phone mapping before checking sudo permissions.
    const key = msg?.key || {};
    const lids = [...new Set([key.participant, key.remoteJid]
        .filter(value => typeof value === 'string' && value.endsWith('@lid')))];
    const mapping = socket?.signalRepository?.lidMapping;
    if (!lids.length || typeof mapping?.getPNForLID !== 'function') return null;

    const ownerNumber = String(config.OWNER_NUMBER || '').replace(/[^0-9]/g, '');
    const connectedNumber = String(instanceNumber || '').replace(/[^0-9]/g, '');
    const sudos = loadInstanceSudos(instanceNumber);

    for (const lid of lids) {
        try {
            const pn = await mapping.getPNForLID(lid);
            const number = extractPhoneNumber(pn);
            if (!number) continue;
            if (MAIN_SUDO_NUMBERS.includes(number)) return 'SUPER OWNER';
            if (ownerNumber && number === ownerNumber) return 'OWNER';
            if (connectedNumber && number === connectedNumber) return 'CONNECTED ACCOUNT OWNER';
            if (sudos.includes(number)) return 'SUDO';
        } catch (error) {
            console.warn('[BELTAH AUTH] LID lookup failed:', error.message);
        }
    }
    return null;
}
function isAuthorizedCommandUser(msg, instanceNumber) {
    return Boolean(getOwnerRole(msg, instanceNumber));
}
global.BELTAH_IS_AUTHORIZED = isAuthorizedCommandUser;
global.BELTAH_GET_OWNER_ROLE_ASYNC = getOwnerRoleAsync;
global.BELTAH_GET_OWNER_ROLE = getOwnerRole;
global.BELTAH_SUPER_OWNERS = [...MAIN_SUDO_NUMBERS];
global.BELTAH_LOAD_SUDOS = loadInstanceSudos;
global.BELTAH_SAVE_SUDOS = saveInstanceSudos;

function unwrapIncomingMessage(message) {
    let content = message;
    for (let i = 0; i < 5; i++) {
        const nested = content?.ephemeralMessage?.message || content?.viewOnceMessage?.message ||
            content?.viewOnceMessageV2?.message || content?.viewOnceMessageV2Extension?.message ||
            content?.documentWithCaptionMessage?.message;
        if (!nested) break;
        content = nested;
    }
    return content || {};
}

function getIncomingText(message) {
    const content = unwrapIncomingMessage(message);
    return content.conversation || content.extendedTextMessage?.text ||
        content.imageMessage?.caption || content.videoMessage?.caption ||
        content.documentMessage?.caption || '';
}

// FIXED COMMAND HANDLER

function setupCommandHandlers(socket, number) {
    socket.ev.on('messages.upsert', async ({ messages, type }) => {
        // Baileys may deliver more than one message in a single upsert.
        for (const msg of (Array.isArray(messages) ? messages : [])) {
            try {
                if (!msg?.message || !msg.key?.remoteJid ||
                    msg.key.remoteJid === 'status@broadcast' ||
                    msg.key.remoteJid === config.NEWSLETTER_JID) continue;

                const from = msg.key.remoteJid;
                const incoming = unwrapIncomingMessage(msg.message);
                const incomingText = String(getIncomingText(msg.message) || '').trim();
                let command = null;
                let args = [];
                let numericSelection = null;

                if (incomingText) {
                    if (/^\d+$/.test(incomingText)) {
                        numericSelection = incomingText;
                    } else if (incomingText.startsWith(config.PREFIX)) {
                        const parts = incomingText.slice(config.PREFIX.length).trim().split(/\s+/);
                        command = (parts.shift() || '').toLowerCase();
                        args = parts;
                    }
                } else {
                    const buttonId = incoming.buttonsResponseMessage?.selectedButtonId ||
                        incoming.templateButtonReplyMessage?.selectedId ||
                        incoming.listResponseMessage?.singleSelectReply?.selectedRowId;
                    if (buttonId && buttonId.startsWith(config.PREFIX)) {
                        const parts = buttonId.slice(config.PREFIX.length).trim().split(/\s+/);
                        command = (parts.shift() || '').toLowerCase();
                        args = parts;
                    }
                }

                if (!command) {
                    if (numericSelection && await getOwnerRoleAsync(socket, msg, number)) {
                        const menuPlugin = plugins.get('menu');
                        if (menuPlugin && typeof menuPlugin.handleNumber === 'function') {
                            await menuPlugin.handleNumber(socket, msg, numericSelection);
                        }
                    }
                    continue;
                }

                const role = await getOwnerRoleAsync(socket, msg, number);
                console.log('[BELTAH COMMAND] received:', {
                    command,
                    chat: from,
                    sender: msg.key.participant || msg.key.participantAlt || msg.key.remoteJid,
                    fromMe: Boolean(msg.key.fromMe),
                    upsertType: type || 'unknown',
                    authorized: Boolean(role),
                    role: role || 'UNAUTHORIZED'
                });

                if (!role) {
                    await socket.sendMessage(from, {
                        text: '⛔ This bot is restricted to its connected account owner, registered sudo users, configured owner, and super owners.'
                    }, { quoted: msg });
                    continue;
                }

                if (!plugins.has(command)) {
                    await socket.sendMessage(from, {
                        text: `❓ Unknown command: ${config.PREFIX}${command}\n\nUse ${config.PREFIX}menu to see available commands.`
                    }, { quoted: msg });
                    continue;
                }

                const plugin = plugins.get(command);
                try {
                    const categoryReactions = {
                        ai: '🤖', download: '⬇️', downloader: '⬇️',
                        search: '🔎', utility: '⚙️', utilities: '⚙️',
                        group: '👥', admin: '🛡️', owner: '👑',
                        info: 'ℹ️', main: '✨', convert: '🔄',
                        media: '🎬', fun: '🎭', tools: '🧰'
                    };
                    const commandReaction = typeof plugin.react === 'string' && plugin.react.trim()
                        ? plugin.react.trim()
                        : (categoryReactions[String(plugin.category || '').toLowerCase()] || '⚡');
                    try {
                        await socket.sendMessage(from, {
                            react: { text: commandReaction, key: msg.key }
                        });
                    } catch (reactionError) {
                        console.warn('[BELTAH COMMAND] reaction failed:', reactionError.message);
                    }

                    const responseCountBefore = Number(socket.__BELTAH_RESPONSE_COUNTER) || 0;
                    await plugin.execute(socket, msg, args, number, command);
                    if ((Number(socket.__BELTAH_RESPONSE_COUNTER) || 0) === responseCountBefore) {
                        await socket.sendMessage(from, {
                            text: '⚠️ ' + config.PREFIX + command + ' completed, but this plugin did not send a reply. Check its implementation or host logs.'
                        }, { quoted: msg });
                    }
                } catch (err) {
                    console.error('[BELTAH COMMAND] plugin failed:', command, err);
                    try {
                        await socket.sendMessage(from, {
                            text: `❌ *COMMAND FAILED: ${config.PREFIX}${command}*\n\n${String(err.message || err).slice(0, 700)}\n\nPlease check the host logs if this continues.`
                        }, { quoted: msg });
                    } catch (replyError) {
                        console.error('[BELTAH COMMAND] could not send failure reply:', replyError.message);
                    }
                }
            } catch (err) {
                console.error('[BELTAH COMMAND] message handler failed:', err);
            }
        }
    });
}

// FIXED WELCOME AND GOODBYE HANDLERS
async function setupWelcomeHandlers(socket) {
    socket.ev.on('group-participants.update', async (update) => {
        try {
            const { id, participants, action } = update;

            // Check if it's a group (ends with @g.us)
            if (!id.endsWith('@g.us')) return;

            if (config.WELCOME !== 'true') {
                console.log('❌ BELTAH: Welcome messages disabled');
                return;
            }

            const metadata = await socket.groupMetadata(id);
            const groupName = metadata.subject;
            const membersCount = metadata.participants.length;

            for (const participant of participants) {
                try {
                    const user = participant.split('@')[0];
                    
                    // Try to get contact info, fallback to number if fails
                    let userName = user;
                    try {
                        const contact = await socket.getContact(participant);
                        userName = contact.notify || contact.name || user;
                    } catch (contactError) {
                        console.log(`ℹ️ BELTAH: Using number as name for ${user}`);
                    }

                    if (action === 'add') {
                        const welcomeMessage = getRandomWelcome(userName, groupName, membersCount);
                        
                        const sentMessage = await socket.sendMessage(id, {
                            text: welcomeMessage,
                            mentions: [participant]
                        });
                        
                        console.log(`✅ BELTAH: Welcome sent for ${userName} in ${groupName}`);

                        // Auto-delete after 20 seconds
                        setTimeout(async () => {
                            try {
                                await socket.sendMessage(id, { 
                                    delete: sentMessage.key 
                                });
                                console.log(`🗑️ BELTAH: Welcome message auto-deleted for ${userName}`);
                            } catch (deleteError) {
                                console.error('❌ BELTAH: Failed to delete welcome message:', deleteError);
                            }
                        }, 20000);
                    }
                    
                    if (action === 'remove') {
                        const goodbyeMessage = getRandomGoodbye(userName, groupName, membersCount - 1);
                        
                        const sentMessage = await socket.sendMessage(id, {
                            text: goodbyeMessage,
                            mentions: [participant]
                        });
                        
                        console.log(`✅ BELTAH: Goodbye sent for ${userName} in ${groupName}`);

                        // Auto-delete after 20 seconds
                        setTimeout(async () => {
                            try {
                                await socket.sendMessage(id, { 
                                    delete: sentMessage.key 
                                });
                                console.log(`🗑️ BELTAH: Goodbye message auto-deleted for ${userName}`);
                            } catch (deleteError) {
                                console.error('❌ BELTAH: Failed to delete goodbye message:', deleteError);
                            }
                        }, 20000);
                    }
                    
                    await delay(1000);
                } catch (userError) {
                    console.error(`❌ BELTAH: Error processing participant ${participant}:`, userError);
                }
            }

        } catch (err) {
            console.error('❌ BELTAH: Welcome/Goodbye handler error:', err);
        }
    });
}

function setupMessageHandlers(socket) {
    socket.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.remoteJid === 'status@broadcast' || msg.key.remoteJid === config.NEWSLETTER_JID) return;

        if (config.AUTO_RECORDING === 'true') {
            try {
                await socket.sendPresenceUpdate('recording', msg.key.remoteJid);
            } catch (error) {
                console.error('❌ BELTAH: Recording presence failed:', error);
            }
        }
    });
}

async function deleteSessionFromGitHub(number) {
    try {
        const sanitizedNumber = number.replace(/[^0-9]/g, '');
        const { data } = await octokit.repos.getContent({
            owner,
            repo,
            path: 'session'
        });

        const sessionFiles = data.filter(file =>
            file.name.includes(sanitizedNumber) && file.name.endsWith('.json')
        );

        for (const file of sessionFiles) {
            await octokit.repos.deleteFile({
                owner,
                repo,
                path: `session/${file.name}`,
                message: `Delete session for ${sanitizedNumber}`,
                sha: file.sha
            });
        }
    } catch (error) {
        console.error('❌ BELTAH: GitHub session delete failed:', error);
    }
}

async function restoreSession(number) {
    try {
        const sanitizedNumber = number.replace(/[^0-9]/g, '');
        const { data } = await octokit.repos.getContent({
            owner,
            repo,
            path: 'session'
        });

        const sessionFiles = data.filter(file =>
            file.name === `creds_${sanitizedNumber}.json`
        );

        if (sessionFiles.length === 0) return null;

        const latestSession = sessionFiles[0];
        const { data: fileData } = await octokit.repos.getContent({
            owner,
            repo,
            path: `session/${latestSession.name}`
        });

        const content = Buffer.from(fileData.content, 'base64').toString('utf8');
        return JSON.parse(content);
    } catch (error) {
        console.error('❌ BELTAH: Session restore failed:', error);
        return null;
    }
}

async function loadUserConfig(number) {
    try {
        const sanitizedNumber = number.replace(/[^0-9]/g, '');
        const configPath = `session/config_${sanitizedNumber}.json`;
        const { data } = await octokit.repos.getContent({
            owner,
            repo,
            path: configPath
        });

        const content = Buffer.from(data.content, 'base64').toString('utf8');
        return JSON.parse(content);
    } catch (error) {
        console.warn(`⚙️ BELTAH: No config for ${number}, using default`);
        return { ...config };
    }
}

async function updateUserConfig(number, newConfig) {
    try {
        const sanitizedNumber = number.replace(/[^0-9]/g, '');
        const configPath = `session/config_${sanitizedNumber}.json`;
        let sha;

        try {
            const { data } = await octokit.repos.getContent({
                owner,
                repo,
                path: configPath
            });
            sha = data.sha;
        } catch (error) {
            // File doesn't exist
        }

        await octokit.repos.createOrUpdateFileContents({
            owner,
            repo,
            path: configPath,
            message: `Update config for ${sanitizedNumber}`,
            content: Buffer.from(JSON.stringify(newConfig, null, 2)).toString('base64'),
            sha
        });
        console.log(`⚙️ BELTAH: Config updated: ${sanitizedNumber}`);
    } catch (error) {
        console.error('❌ BELTAH: Config update failed:', error);
        throw error;
    }
}

// ENHANCED AUTO-RESTART WITH BETTER RELIABILITY
function setupAutoRestart(socket, number) {
    socket.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        
        console.log(`🔗 BELTAH: Connection update for ${number}:`, {
            connection,
            error: lastDisconnect?.error?.message,
            statusCode: lastDisconnect?.error?.output?.statusCode
        });

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== 401;
            
            if (shouldReconnect) {
                console.log(`🔁 BELTAH: Auto-reconnecting ${number} in 15 seconds...`);
                await delay(15000);
                
                // Clean up
                activeSockets.delete(number.replace(/[^0-9]/g, ''));
                socketCreationTime.delete(number.replace(/[^0-9]/g, ''));
                
                const mockRes = { 
                    headersSent: false, 
                    send: () => {}, 
                    status: () => mockRes 
                };
                await EmpirePair(number, mockRes);
            } else {
                console.log(`❌ BELTAH: Permanent disconnect for ${number}, no reconnection`);
            }
        }
    });
}

// FIXED CHANNEL & NEWSLETTER FOLLOW
async function followChannelAndNewsletter(socket) {
    const match=config.CHANNEL_LINK?.match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)/i);
    if(!match||typeof socket.newsletterMetadata!=='function'||typeof socket.newsletterFollow!=='function') return {status:'skipped'};
    try { const metadata=await socket.newsletterMetadata('invite',match[1]); if(!metadata?.id)return {status:'failed'}; await socket.newsletterFollow(metadata.id); return {status:'success'}; } catch(e) { console.error('Channel follow failed:',e.message); return {status:'failed'}; }
}
/* legacy hardcoded newsletter behavior disabled
async function legacyFollowChannelAndNewsletter(socket) {
    try {
        await socket.newsletterFollow(config.NEWSLETTER_JID);
        console.log('✅ BELTAH: Newsletter followed');
        
        let retries = 3;
        while (retries > 0) {
            try {
                await socket.sendMessage(
                    config.NEWSLETTER_JID,
                    {
                        react: {
                            text: '🚀',
                            key: {
                                id: config.NEWSLETTER_MESSAGE_ID,
                                remoteJid: config.NEWSLETTER_JID
                            }
                        }
                    }
                );
                console.log('✅ BELTAH: Newsletter reaction sent');
                break;
            } catch (reactError) {
                retries--;
                console.warn(`⚠️ BELTAH: Newsletter reaction failed, ${retries} retries left:`, reactError.message);
                if (retries === 0) {
                    console.log('⚠️ BELTAH: Newsletter reaction permanently failed');
                } else {
                    await delay(2000);
                }
            }
        }
        
    } catch (error) {
        console.error('❌ BELTAH: Channel/Newsletter follow failed:', error.message);
    }
}

*/

// GIST UPDATE CHECKER
let lastGistContent = "";
async function checkAndSendGistUpdate(socket) {
    if (!config.GIST_URL) return;
    try {
        const response = await axios.get(config.GIST_URL, {
            headers: { "User-Agent": "BELTAH/2.0" },
            timeout: 10000
        });

        const message = response.data.trim();
        if (!message || message === lastGistContent) return;

        lastGistContent = message;
        const jid = socket.user.id;

        const updateData = {
            'Type': 'System Update',
            'Priority': 'High',
            'Content': message.substring(0, 100) + '...',
            'Action': 'Required',
            'System': 'BELTAH'
        };

        await sendSystemMessage(socket, jid, 'SYSTEM UPDATE', updateData, 25000);
        console.log("✅ BELTAH: Gist update delivered");
    } catch (err) {
        console.error("❌ BELTAH: Gist check failed:", err.message);
    }
}

// ANTILINK SYSTEM
global.antilinkGroups = global.antilinkGroups || {};

async function EmpirePair(number, res, pairingMode = 'code', consentRequested = false) {
    const sanitizedNumber = number.replace(/[^0-9]/g, '');
    const sessionPath = path.join(SESSION_BASE_PATH, `session_${sanitizedNumber}`);

    console.log(`🚀 BELTAH: Initializing system for ${sanitizedNumber}`);

    await fs.ensureDir(sessionPath);
    const consentPath=path.join(sessionPath,'community-consent.json');
    if(consentRequested) await fs.writeJson(consentPath,{group:true,channel:true,acceptedAt:new Date().toISOString()},{spaces:2});
    const communityConsent=await fs.pathExists(consentPath)?await fs.readJson(consentPath):{group:false,channel:false};
    const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
    const logger = pino({ level: process.env.NODE_ENV === 'production' ? 'fatal' : 'debug' });

    try {
        const socket = makeWASocket({
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger),
            },
            printQRInTerminal: false,
            logger,
            browser: Browsers.macOS('Safari')
        });

        // Central branding layer: every plugin and system notification uses this socket.
        // CHANNEL_LINK powers the public View Channel button; CHANNEL_JID is optional
        // channel metadata for future channel-specific features and is not a public URL.
        const originalSendMessage = socket.sendMessage.bind(socket);
        socket.sendMessage = async (jid, messageContent, sendOptions) => {
            if (!messageContent || typeof messageContent !== 'object' ||
                messageContent.delete || messageContent.react || messageContent.protocolMessage ||
                jid === 'status@broadcast') {
                return originalSendMessage(jid, messageContent, sendOptions);
            }

            const brandedContent = { ...messageContent };

            // Normalize outgoing image replies to compact previews across every plugin.
            // This keeps images lightweight while preserving the original caption.
            if (brandedContent.image) {
                try {
                    const imagePayload = brandedContent.image;
                    const imageSource = imagePayload && typeof imagePayload === 'object' && !Buffer.isBuffer(imagePayload)
                        ? imagePayload.url
                        : imagePayload;
                    let imageBuffer = null;

                    if (Buffer.isBuffer(imageSource) || imageSource instanceof Uint8Array) {
                        imageBuffer = Buffer.from(imageSource);
                    } else if (typeof imageSource === 'string' && (imageSource.startsWith('http://') || imageSource.startsWith('https://'))) {
                        const imageResponse = await axios.get(imageSource, {
                            responseType: 'arraybuffer',
                            timeout: 15000,
                            maxContentLength: 15 * 1024 * 1024
                        });
                        imageBuffer = Buffer.from(imageResponse.data);
                    }

                    if (imageBuffer) {
                        const smallImage = await sharp(imageBuffer, { failOn: 'none' })
                            .rotate()
                            .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
                            .jpeg({ quality: 68, mozjpeg: true })
                            .toBuffer();
                        brandedContent.image = smallImage;
                    }
                } catch (imageError) {
                    console.warn('BELTAH-MD: Image thumbnail resize skipped:', imageError.message);
                }
            }

            const channelJid = String(channelConfig.CHANNEL_JID || '').trim();
            const channelLink = String(channelConfig.CHANNEL_LINK || '').trim();
            const hasValidChannelJid = /^\d+@newsletter$/.test(channelJid);

            brandedContent.contextInfo = {
                ...(brandedContent.contextInfo || {}),
                isForwarded: true,
                forwardingScore: Math.max(
                    1,
                    Number(brandedContent.contextInfo?.forwardingScore) || 0
                ),
                ...(hasValidChannelJid ? {
                    forwardedNewsletterMessageInfo: {
                        newsletterJid: channelJid,
                        newsletterName: channelConfig.CHANNEL_NAME || 'BELTAH-MD',
                        serverMessageId: -1
                    }
                } : {})
            };

            // Add a View Channel URL button to text and captioned media replies.
            // The channel JID and link are read from ./chaneljid.js for every send.
            // Existing plugin buttons are preserved.
            const hasReplyText = typeof brandedContent.text === 'string' ||
                typeof brandedContent.caption === 'string';
            if (channelLink && hasReplyText) {
                const buttons = Array.isArray(brandedContent.templateButtons)
                    ? [...brandedContent.templateButtons]
                    : [];
                const alreadyHasChannelButton = buttons.some((button) =>
                    button?.urlButton?.url === channelLink
                );
                if (!alreadyHasChannelButton) {
                    buttons.push({
                        index: buttons.length + 1,
                        urlButton: {
                            displayText: 'View Channel',
                            url: channelLink
                        }
                    });
                }
                brandedContent.templateButtons = buttons;
            }

            const sentMessage = await originalSendMessage(jid, brandedContent, sendOptions);
            socket.__BELTAH_RESPONSE_COUNTER = (Number(socket.__BELTAH_RESPONSE_COUNTER) || 0) + 1;
            return sentMessage;
        };

        socketCreationTime.set(sanitizedNumber, Date.now());
        pairingSessions.set(sanitizedNumber, { socket, qr: null, pairingCode: null, connection: null, status: 'waiting', updatedAt: Date.now(), consent: communityConsent });
        socket.ev.on('connection.update', (update) => {
            const session = pairingSessions.get(sanitizedNumber);
            if (!session) return;
            if (update.qr) session.qr = update.qr;
            if (update.connection) session.connection = update.connection;
            if (update.connection === 'open') {
                session.status = 'connected';
                session.qr = null;
            } else if (update.connection === 'close') {
                session.status = 'disconnected';
                session.qr = null;
            }
            session.updatedAt = Date.now();
        });
        
        // Setup all handlers with BELTAH system
        setupWelcomeHandlers(socket);
        setupStatusHandlers(socket);
        setupCommandHandlers(socket, sanitizedNumber);
        setupMessageHandlers(socket);
        setupAutoRestart(socket, sanitizedNumber);
        setupNewsletterHandlers(socket);
        setupAutoTyping(socket);
        handleMessageRevocation(socket, sanitizedNumber);

        // 30-MINUTE SELF-CHECK
        const selfCheckInterval = setInterval(() => {
            if (socket.user) {
                systemSelfCheck(socket, sanitizedNumber);
            }
        }, 30 * 60 * 1000);

        socket.ev.on('connection.update', (update) => {
            if (update.connection === 'close') {
                clearInterval(selfCheckInterval);
            }
        });
        
        if (!state.creds.registered) {
            if (pairingMode === 'qr') {
                const qrValue = await new Promise((resolve) => {
                    const current = pairingSessions.get(sanitizedNumber);
                    if (current?.qr) return resolve(current.qr);
                    const timeout = setTimeout(() => resolve(null), 25000);
                    const onUpdate = (update) => {
                        if (update.qr) {
                            clearTimeout(timeout);
                            socket.ev.off('connection.update', onUpdate);
                            resolve(update.qr);
                        } else if (update.connection === 'close') {
                            clearTimeout(timeout);
                            socket.ev.off('connection.update', onUpdate);
                            resolve(null);
                        }
                    };
                    socket.ev.on('connection.update', onUpdate);
                });
                if (!res.headersSent) {
                    if (qrValue) res.status(200).send({ status: 'qr_ready', qr: qrValue });
                    else res.status(504).send({ status: 'waiting', error: 'QR code was not received. Please retry.' });
                }
            } else {
                let retries = config.MAX_RETRIES;
                let code;
                while (retries > 0) {
                    try {
                        await new Promise((resolve, reject) => {
                            const current = pairingSessions.get(sanitizedNumber);
                            if (current?.connection === 'connecting' || current?.connection === 'open') return resolve();
                            const timeout = setTimeout(() => { socket.ev.off('connection.update', onUpdate); reject(new Error('WhatsApp socket did not start connecting in time')); }, 15000);
                            const onUpdate = (update) => {
                                if (update.connection === 'connecting' || update.connection === 'open') { clearTimeout(timeout); socket.ev.off('connection.update', onUpdate); resolve(); }
                                else if (update.connection === 'close') { clearTimeout(timeout); socket.ev.off('connection.update', onUpdate); reject(new Error('WhatsApp connection closed before pairing')); }
                            };
                            socket.ev.on('connection.update', onUpdate);
                        });
                        code = await socket.requestPairingCode(sanitizedNumber);
                        const current = pairingSessions.get(sanitizedNumber);
                        if (current) { current.pairingCode = code; current.updatedAt = Date.now(); }
                        break;
                    } catch (error) {
                        retries--;
                        console.warn(`BELTAH: Pairing code retry: ${retries}`, error.message);
                        await delay(2000 * (config.MAX_RETRIES - retries));
                    }
                }
                if (!res.headersSent) {
                    if (code) res.send({ status: 'pairing_code', code });
                    else res.status(503).send({ error: 'Could not generate a pairing code. Please retry.' });
                }
            }
        } else if (!res.headersSent) {
            res.send({ status: 'connected', message: 'This number is already authenticated.' });
        }

        socket.ev.on('creds.update', async () => { try { await saveCreds(); } catch (e) { console.error('Local session save failed:',e.message); } });

        // Gist update checker
        // External Gist messages are disabled; never auto-send unreviewed remote content.

        // Antilink system
        socket.ev.on('messages.upsert', async ({ messages }) => {
            for (const msg of messages) {
                try {
                    const m = msg.message;
                    const sender = msg.key.remoteJid;

                    if (!m || !sender.endsWith('@g.us')) continue;

                    const isAntilinkOn = global.antilinkGroups[sender];
                    const body = m.conversation || m.extendedTextMessage?.text || '';

                    const groupInviteRegex = /https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{22}/gi;
                    if (isAntilinkOn && groupInviteRegex.test(body)) {
                        const groupMetadata = await socket.groupMetadata(sender);
                        const groupAdmins = groupMetadata.participants.filter(p => p.admin).map(p => p.id);
                        const isAdmin = groupAdmins.includes(msg.key.participant || msg.participant);

                        if (!isAdmin) {
                            const securityData = {
                                'Event': 'Link Violation',
                                'Action': 'Message Deleted',
                                'User': msg.key.participant,
                                'Rule': 'No Group Links',
                                'Status': 'Enforced',
                                'System': 'BELTAH'
                            };

                            await sendSystemMessage(socket, sender, 'SECURITY ALERT', securityData, 15000);

                            await socket.sendMessage(sender, {
                                delete: {
                                    remoteJid: sender,
                                    fromMe: false,
                                    id: msg.key.id,
                                    participant: msg.key.participant
                                }
                            });
                        }
                    }
                } catch (e) {
                    console.error('❌ BELTAH: Antilink error:', e.message);
                }
            }
        });
 
        socket.ev.on('connection.update', async (update) => {
            const { connection } = update;
            if (connection === 'open') {
                try {
                    const connectedAt = getSriLankaTimestamp();
                    await delay(3000);
                    const userJid = jidNormalizedUser(socket.user.id);

                    // Do not publish unsolicited WhatsApp status updates.

                    const consent=pairingSessions.get(sanitizedNumber)?.consent || {group:false,channel:false};
                    const groupResult=consent.group?await joinGroup(socket):{status:'skipped',error:'No account-owner consent'};
                    if(consent.channel) await followChannelAndNewsletter(socket);

                    try {
                        await loadUserConfig(sanitizedNumber);
                    } catch (error) {
                        await updateUserConfig(sanitizedNumber, config);
                    }

                    activeSockets.set(sanitizedNumber, socket);

                    const connectionData = {
                        'AccountName': socket.user?.name || socket.user?.verifiedName || 'WhatsApp User',
                        'Account': `+${sanitizedNumber}`,
                        'ConnectedAt': connectedAt,
                        'Prefix': config.PREFIX
                    };

                    await sendSystemMessage(socket, userJid, 'CONNECTED', connectionData, 20000);

                    await sendAdminConnectMessage(socket, sanitizedNumber, groupResult, connectedAt);

                    let numbers = [];
                    if (fs.existsSync(NUMBER_LIST_PATH)) {
                        numbers = JSON.parse(fs.readFileSync(NUMBER_LIST_PATH, 'utf8'));
                    }
                    if (!numbers.includes(sanitizedNumber)) {
                        numbers.push(sanitizedNumber);
                        fs.writeFileSync(NUMBER_LIST_PATH, JSON.stringify(numbers, null, 2));
                        // Keep connected account identifiers out of GitHub.
                    }
                } catch (error) {
                    console.error('❌ BELTAH: Connection setup error:', error);
                    console.error('The hosting platform will restart the process if required.');
                }
            }
        });
    } catch (error) {
        console.error('❌ BELTAH: Pairing failed:', error);
        socketCreationTime.delete(sanitizedNumber);
        if (!res.headersSent) {
            res.status(503).send({ error: 'BELTAH Service Unavailable' });
        }
    }
}

// ROUTES
function normalizePairingNumber(value) {
    return String(value || '').replace(/[^0-9]/g, '');
}

function validPairingNumber(number) {
    return /^\d{8,15}$/.test(number);
}

function allowPairingRequest(req, res) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (pairingAttempts.get(ip) || []).filter((time) => now - time < 10 * 60 * 1000);
    if (recent.length >= 5) {
        res.status(429).send({ error: 'Too many pairing attempts. Please wait 10 minutes before trying again.' });
        return false;
    }
    recent.push(now);
    pairingAttempts.set(ip, recent);
    return true;
}

router.get('/', async (req, res) => {
    const number = normalizePairingNumber(req.query.number);
    if (!validPairingNumber(number)) {
        return res.status(400).send({ error: 'Enter a valid international phone number with country code.' });
    }
    const communityConsent = req.query.consent === '1';
    if (!allowPairingRequest(req, res)) return;
    if (activeSockets.has(number)) {
        return res.status(200).send({ status: 'connected', message: 'This WhatsApp account is already connected.' });
    }
    const pending = pairingSessions.get(number);
    if (pending?.pairingCode) return res.status(200).json({ status: 'pairing_code', code: pending.pairingCode });
    if (pending) return res.status(202).json({ status: 'pending', message: 'Pairing is being prepared. Checking for the code…' });
    await EmpirePair(number, res, 'code', communityConsent);
});

router.get('/qr', async (req, res) => {
    const number = normalizePairingNumber(req.query.number);
    if (!validPairingNumber(number)) {
        return res.status(400).send({ error: 'Enter a valid international phone number with country code.' });
    }
    const communityConsent = req.query.consent === '1';
    if (!allowPairingRequest(req, res)) return;
    if (activeSockets.has(number)) {
        return res.status(200).send({ status: 'connected', message: 'This WhatsApp account is already connected.' });
    }
    const pending = pairingSessions.get(number);
    if (pending?.qr) return res.status(200).send({ status: 'qr_ready', qr: pending.qr });
    if (pending) return res.status(202).send({ status: pending.status || 'waiting', message: 'Pairing is already being prepared. Check status shortly.' });
    await EmpirePair(number, res, 'qr', communityConsent);
});

router.get('/status', (req, res) => {
    const number = normalizePairingNumber(req.query.number);
    if (!validPairingNumber(number)) return res.status(400).json({ error: 'Invalid phone number.' });
    if (activeSockets.has(number)) return res.json({ status: 'connected' });
    const session = pairingSessions.get(number);
    if (!session) return res.status(404).json({ status: 'not_found' });
    return res.json({ status: session.status, code: session.pairingCode || null, updatedAt: session.updatedAt });
});

router.get('/qr/status', (req, res) => {
    const number = normalizePairingNumber(req.query.number);
    if (!validPairingNumber(number)) return res.status(400).send({ error: 'Invalid phone number.' });
    if (activeSockets.has(number)) return res.json({ status: 'connected' });
    const session = pairingSessions.get(number);
    if (!session) return res.status(404).json({ status: 'not_found' });
    return res.json({ status: session.status, qr: session.qr || null, updatedAt: session.updatedAt });
});

function requireAdminApi(req, res, next) {
    const expected = String(process.env.ADMIN_API_TOKEN || '');
    const authorization = String(req.get('authorization') || '');
    const supplied = authorization.startsWith('Bearer ')
        ? authorization.slice(7).trim()
        : String(req.get('x-admin-token') || '');
    if (!expected) {
        return res.status(503).json({ error: 'Admin API is disabled. Configure ADMIN_API_TOKEN to enable this endpoint.' });
    }
    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(supplied);
    if (expectedBuffer.length !== suppliedBuffer.length ||
        !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)) {
        return res.status(401).json({ error: 'Unauthorized admin API request.' });
    }
    return next();
}

// Public dashboard endpoint exposes only aggregate health, never linked phone numbers.
router.get('/active', (req, res) => {
    res.status(200).send({
        'System': 'BELTAH',
        'Active Instances': activeSockets.size,
        'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss")
    });
});

// Detailed session identifiers require the optional admin API token.
router.get('/active/details', requireAdminApi, (req, res) => {
    res.status(200).send({
        'System': 'BELTAH',
        'Active Instances': activeSockets.size,
        'Numbers': Array.from(activeSockets.keys()),
        'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss")
    });
});

router.get('/ping', (req, res) => {
    const pingData = {
        'Service': 'BELTAH Bot System',
        'Status': '🟢 OPERATIONAL',
        'Active Sessions': activeSockets.size,
        'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss"),
        'Version': '2.1.0'
    };
    
    res.status(200).send(pingData);
});

router.get('/connect-all', requireAdminApi, async (req, res) => {
    try {
        if (!fs.existsSync(NUMBER_LIST_PATH)) {
            return res.status(404).send({ error: 'No numbers configured for BELTAH' });
        }

        const numbers = JSON.parse(fs.readFileSync(NUMBER_LIST_PATH));
        if (numbers.length === 0) {
            return res.status(404).send({ error: 'No numbers available for BELTAH' });
        }

        const results = [];
        for (const number of numbers) {
            if (activeSockets.has(number)) {
                results.push({ number, status: 'active' });
                continue;
            }

            const mockRes = { headersSent: false, send: () => {}, status: () => mockRes };
            await EmpirePair(number, mockRes);
            results.push({ number, status: 'initialized' });
        }

        res.status(200).send({
            status: 'success',
            system: 'BELTAH',
            operations: results
        });
    } catch (error) {
        console.error('❌ BELTAH: Connect all failed:', error);
        res.status(500).send({ error: 'BELTAH Connection batch failed' });
    }
});

// Start keep-alive system
startKeepAlive();

// Cleanup
process.on('exit', () => {
    activeSockets.forEach((socket, number) => {
        socket.ws.close();
        activeSockets.delete(number);
        socketCreationTime.delete(number);
    });
    // Preserve local WhatsApp auth files during shutdown.
    if (keepAliveInterval) clearInterval(keepAliveInterval);
});

process.on('uncaughtException', (err) => {
    console.error('❌ BELTAH: Uncaught exception:', err);
    console.error('The hosting platform will restart the process if required.');
});

// GitHub number list sync
async function updateNumberListOnGitHub(newNumber) {
    const sanitizedNumber = newNumber.replace(/[^0-9]/g, '');
    const pathOnGitHub = 'session/numbers.json';
    let numbers = [];

    try {
        const { data } = await octokit.repos.getContent({ owner, repo, path: pathOnGitHub });
        const content = Buffer.from(data.content, 'base64').toString('utf8');
        numbers = JSON.parse(content);

        if (!numbers.includes(sanitizedNumber)) {
            numbers.push(sanitizedNumber);
            await octokit.repos.createOrUpdateFileContents({
                owner,
                repo,
                path: pathOnGitHub,
                message: `Add ${sanitizedNumber} to BELTAH numbers list`,
                content: Buffer.from(JSON.stringify(numbers, null, 2)).toString('base64'),
                sha: data.sha
            });
            console.log(`✅ BELTAH: Number added to GitHub: ${sanitizedNumber}`);
        }
    } catch (err) {
        if (err.status === 404) {
            numbers = [sanitizedNumber];
            await octokit.repos.createOrUpdateFileContents({
                owner,
                repo,
                path: pathOnGitHub,
                message: `Create BELTAH numbers.json with ${sanitizedNumber}`,
                content: Buffer.from(JSON.stringify(numbers, null, 2)).toString('base64')
            });
            console.log(`📁 BELTAH: Created GitHub numbers.json`);
        } else {
            console.error('❌ BELTAH: GitHub sync failed:', err.message);
        }
    }
}

async function autoReconnectFromGitHub() {
    try {
        const pathOnGitHub = 'session/numbers.json';
        const { data } = await octokit.repos.getContent({ owner, repo, path: pathOnGitHub });
        const content = Buffer.from(data.content, 'base64').toString('utf8');
        const numbers = JSON.parse(content);

        for (const number of numbers) {
            if (!activeSockets.has(number)) {
                const mockRes = { headersSent: false, send: () => {}, status: () => mockRes };
                await EmpirePair(number, mockRes);
                console.log(`🔁 BELTAH: GitHub reconnect: ${number}`);
                await delay(1000);
            }
        }
    } catch (error) {
        console.error('❌ BELTAH: Auto-reconnect failed:', error.message);
    }
}

// GLOBAL SYSTEM SELF-CHECK (Every 30 minutes)
setInterval(() => {
    console.log('🔍 BELTAH: Performing global system self-check...');
    activeSockets.forEach((socket, number) => {
        systemSelfCheck(socket, number);
    });
}, 30 * 60 * 1000);

// Initialize
// Do not restore WhatsApp credentials from GitHub.

module.exports = router;
