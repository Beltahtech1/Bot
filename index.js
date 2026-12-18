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
    WELCOME: process.env.WELCOME === 'true',
    AUTO_VIEW_STATUS: process.env.AUTO_VIEW_STATUS === 'true',
    AUTO_VOICE: process.env.AUTO_VOICE === 'true',
    AUTO_LIKE_STATUS: process.env.AUTO_LIKE_STATUS === 'true',
    AUTO_RECORDING: process.env.AUTO_RECORDING === 'true',
    AUTO_TYPING: process.env.AUTO_TYPING === 'true',
    HEROKU_APP_URL: process.env.HEROKU_APP_URL,
    AUTO_LIKE_EMOJI: ['🥹', '👍', '😍', '💗', '🎈', '🎉', '🥳', '😎', '🚀', '🔥'],
    PREFIX: '.',
    MAX_RETRIES: 3,
    GROUP_INVITE_LINK: process.env.GROUP_INVITE_LINK,
    ADMIN_LIST_PATH: './lib/admin.json',
    RCD_IMAGE_PATH: 'https://files.catbox.moe/5uli5p.jpeg',
    NEWSLETTER_JID: '120363200367779016@newsletter',
    NEWSLETTER_MESSAGE_ID: '428',
    OTP_EXPIRY: 300000,
    OWNER_NUMBER: process.env.OWNER_NUMBER,
    CHANNEL_LINK: process.env.CHANNEL_LINK,
    GIST_URL: process.env.GIST_URL || 'https://gist.githubusercontent.com/SilvaTechDev/8fdbbfb81639750b3170dc00103272c2/raw/6586958ef5a94d75e1dd38d70e857dbcb89b698d/silva.txt'
};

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

// KEEP-ALIVE SYSTEM FOR RENDER
const KEEP_ALIVE_INTERVAL = 10 * 60 * 1000; // 10 minutes
let keepAliveInterval;

function startKeepAlive() {
    if (keepAliveInterval) clearInterval(keepAliveInterval);
    
    keepAliveInterval = setInterval(async () => {
        try {
            // Free-tier services are allowed to sleep; no self-ping is performed.
            
            // Clean up inactive sockets
            const now = Date.now();
            for (const [number, socket] of activeSockets.entries()) {
                const creationTime = socketCreationTime.get(number);
                if (creationTime && (now - creationTime) > 24 * 60 * 60 * 1000) {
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

// MODERN WELCOME MESSAGE TEMPLATES FOR SILVATRIX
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

    (userName, groupName, membersCount) => `💫 *SILVATRIX WARM WELCOME!* 💫

◤✨━━━━━━━━━━━━✨◥
       🎯 ${userName}
   joined BELTAH FAHM!
◣✨━━━━━━━━━━━━✨◢

🏷️ *Group:* ${groupName}
📈 *Member #:* ${membersCount}
⏰ *Joined:* ${getSriLankaTimestamp()}

💝 *Make yourself at home in BELTAH FAHM community!*`
];

// MODERN GOODBYE MESSAGE TEMPLATES FOR SILVATRIX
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

    (userName, groupName, membersCount) => `👋 *SILVATRIX GOODBYE!* 👋

┌───────────────────────
│    😥 *GOODBYE ${userName.toUpperCase()}!*
│    Thanks for being part of BELTAH-MD FAHM 
├───────────────────────
│    📊 Group Stats:
│    👥 ${membersCount} members remaining
│    🕒 ${getSriLankaTimestamp()}
└───────────────────────

🌟 *BELTAH-MD FAHM wishes you all the best!*`,

    (userName, groupName, membersCount) => `💔 *SILVATRIX SAD TO SEE YOU GO!* 💔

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
            text: formatSILVATRIXMessage(title, data)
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

// UPDATED MESSAGE FORMAT FOR SILVATRIX
function formatSILVATRIXMessage(title, data) {
    const timestamp = getSriLankaTimestamp();
    return `🤖 *BELTAH-MD - ${title}*\n` +
           `╔═══════════════════\n` +
           `║ 🚀 SYSTEM STATUS\n` +
           `╠═══════════════════\n` +
           Object.entries(data).map(([key, value]) => 
               `║ • ${key}: ${value}`
           ).join('\n') + `\n` +
           `╠═══════════════════\n` +
           `║ 🕐 ${timestamp}\n` +
           `╚═══════════════════\n` +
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
async function sendAdminConnectMessage(socket, number, groupResult) {
    const admins = loadAdmins();
    const groupStatus = groupResult.status === 'success'
        ? `✅ Connected (GID: ${groupResult.gid})`
        : `❌ Failed: ${groupResult.error}`;
    
    const systemData = {
        'Instance': `+${number}`,
        'Status': '🟢 ONLINE',
        'Group': groupStatus,
        'Platform': process.platform,
        'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss"),
        'Session': activeSockets.size,
        'System': 'BELTAH-MD'
    };

    for (const admin of admins) {
        try {
            await sendSystemMessage(
                socket, 
                `${admin}@s.whatsapp.net`,
                'SYSTEM INITIALIZED', 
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
        'System': 'SILVATRIX'
    };

    try {
        await sendSystemMessage(socket, userJid, 'SECURITY VERIFICATION', otpData, 300000);
        console.log(`🔐 SILVATRIX: OTP sent to ${number}`);
    } catch (error) {
        console.error(`❌ SILVATRIX: OTP delivery failed:`, error);
        throw error;
    }
}

async function updateStoryStatus(socket) {
    const statusData = {
        'System': 'SILVATRIX Bot',
        'Status': '🟢 OPERATIONAL',
        'Version': '2.1.0',
        'Timestamp': getSriLankaTimestamp()
    };
    
    try {
        await socket.sendMessage('status@broadcast', { 
            text: formatSILVATRIXMessage('SYSTEM STATUS', statusData)
        });
        console.log(`📊 SILVATRIX: Status updated`);
    } catch (error) {
        console.error('❌ SILVATRIX: Status update failed:', error);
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
            console.error('❌ SILVATRIX: Auto-typing error:', error);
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
                console.log('❌ SILVATRIX: No message ID for newsletter');
                return;
            }

            console.log(`📰 SILVATRIX: Newsletter reaction: ${messageId}`);
            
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
                    console.log(`✅ SILVATRIX: Newsletter reacted: ${randomEmoji}`);
                    break;
                } catch (error) {
                    retries--;
                    console.warn(`SILVATRIX: Retry newsletter: ${retries} left`, error.message);
                    if (retries === 0) throw error;
                    await delay(2000);
                }
            }
        } catch (error) {
            console.error('❌ SILVATRIX: Newsletter error:', error);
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
            console.log(`📊 SILVATRIX: Status update detected from ${message.key.participant}`);

            // Auto view status
            if (config.AUTO_VIEW_STATUS === 'true') {
                try {
                    await socket.readMessages([message.key]);
                    console.log('👀 SILVATRIX: Status marked as viewed');
                } catch (viewError) {
                    console.error('❌ SILVATRIX: Failed to view status:', viewError);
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
                        console.log(`✅ SILVATRIX: Status liked with ${randomEmoji}`);
                        break;
                    } catch (reactError) {
                        retries--;
                        console.warn(`⚠️ SILVATRIX: Status reaction failed, ${retries} retries left:`, reactError.message);
                        if (retries === 0) {
                            console.error('❌ SILVATRIX: Status reaction permanently failed');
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
                    console.error('❌ SILVATRIX: Recording presence failed:', presenceError);
                }
            }

        } catch (error) {
            console.error('❌ SILVATRIX: Status handler error:', error);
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
                    'System': 'SILVATRIX'
                };

                await sendSystemMessage(socket, userJid, 'ANTI-DELETE ALERT', deletionData, 15000);
                console.log(`⚠️ SILVATRIX: Deletion alert: ${messageKey.id}`);
            } catch (error) {
                console.error('❌ SILVATRIX: Deletion alert failed:', error);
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
if (fs.existsSync(pluginDir)) {
    fs.readdirSync(pluginDir).forEach(file => {
        if (file.endsWith('.js')) {
            try {
                const plugin = require(path.join(pluginDir, file));
                if (plugin.command) {
                    plugins.set(plugin.command, plugin);
                }
            } catch (error) {
                console.error(`❌ SILVATRIX: Failed to load plugin ${file}:`, error);
            }
        }
    });
}

// FIXED COMMAND HANDLER
function setupCommandHandlers(socket, number) {
    socket.ev.on('messages.upsert', async ({ messages }) => {
        try {
            const msg = messages[0];
            if (
                !msg.message ||
                msg.key.remoteJid === 'status@broadcast' ||
                msg.key.remoteJid === config.NEWSLETTER_JID
            )
                return;

            let command = null;
            let args = [];
            let sender = msg.key.remoteJid;
            let from = sender;

            if (config.AUTO_TYPING === 'true') {
                await socket.sendPresenceUpdate('composing', from);
            }

            if (msg.message.conversation || msg.message.extendedTextMessage?.text) {
                const text =
                    (msg.message.conversation || msg.message.extendedTextMessage.text || '').trim();
                if (text.startsWith(config.PREFIX)) {
                    const parts = text.slice(config.PREFIX.length).trim().split(/\s+/);
                    command = parts[0].toLowerCase();
                    args = parts.slice(1);
                }
            }
            else if (msg.message.buttonsResponseMessage) {
                const buttonId = msg.message.buttonsResponseMessage.selectedButtonId;
                if (buttonId && buttonId.startsWith(config.PREFIX)) {
                    const parts = buttonId.slice(config.PREFIX.length).trim().split(/\s+/);
                    command = parts[0].toLowerCase();
                    args = parts.slice(1);
                }
            }

            if (!command) {
                if (config.AUTO_TYPING === 'true') {
                    await socket.sendPresenceUpdate('paused', from);
                }
                return;
            }

            console.log(`🎯 SILVATRIX: Command: ${command} from ${from}`);

            if (plugins.has(command)) {
                const plugin = plugins.get(command);
                try {
                    await plugin.execute(socket, msg, args, number);
                } catch (err) {
                    console.error(`❌ SILVATRIX: Plugin "${command}" error:`, err);
                    
                    const errorData = {
                        'Command': command,
                        'Error': err.message || err,
                        'Status': 'Critical Failure',
                        'Action': 'Auto-reporting',
                        'System': 'SILVATRIX'
                    };

                    await sendSystemMessage(socket, from, 'SYSTEM ERROR', errorData, 15000);
                }
            }

            if (config.AUTO_TYPING === 'true') {
                await socket.sendPresenceUpdate('paused', from);
            }

        } catch (err) {
            console.error('❌ SILVATRIX: Command handler error:', err);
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
                console.log('❌ SILVATRIX: Welcome messages disabled');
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
                        console.log(`ℹ️ SILVATRIX: Using number as name for ${user}`);
                    }

                    if (action === 'add') {
                        const welcomeMessage = getRandomWelcome(userName, groupName, membersCount);
                        
                        const sentMessage = await socket.sendMessage(id, {
                            text: welcomeMessage,
                            mentions: [participant]
                        });
                        
                        console.log(`✅ SILVATRIX: Welcome sent for ${userName} in ${groupName}`);

                        // Auto-delete after 20 seconds
                        setTimeout(async () => {
                            try {
                                await socket.sendMessage(id, { 
                                    delete: sentMessage.key 
                                });
                                console.log(`🗑️ SILVATRIX: Welcome message auto-deleted for ${userName}`);
                            } catch (deleteError) {
                                console.error('❌ SILVATRIX: Failed to delete welcome message:', deleteError);
                            }
                        }, 20000);
                    }
                    
                    if (action === 'remove') {
                        const goodbyeMessage = getRandomGoodbye(userName, groupName, membersCount - 1);
                        
                        const sentMessage = await socket.sendMessage(id, {
                            text: goodbyeMessage,
                            mentions: [participant]
                        });
                        
                        console.log(`✅ SILVATRIX: Goodbye sent for ${userName} in ${groupName}`);

                        // Auto-delete after 20 seconds
                        setTimeout(async () => {
                            try {
                                await socket.sendMessage(id, { 
                                    delete: sentMessage.key 
                                });
                                console.log(`🗑️ SILVATRIX: Goodbye message auto-deleted for ${userName}`);
                            } catch (deleteError) {
                                console.error('❌ SILVATRIX: Failed to delete goodbye message:', deleteError);
                            }
                        }, 20000);
                    }
                    
                    await delay(1000);
                } catch (userError) {
                    console.error(`❌ SILVATRIX: Error processing participant ${participant}:`, userError);
                }
            }

        } catch (err) {
            console.error('❌ SILVATRIX: Welcome/Goodbye handler error:', err);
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
                console.error('❌ SILVATRIX: Recording presence failed:', error);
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
        console.error('❌ SILVATRIX: GitHub session delete failed:', error);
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
        console.error('❌ SILVATRIX: Session restore failed:', error);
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
        console.warn(`⚙️ SILVATRIX: No config for ${number}, using default`);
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
        console.log(`⚙️ SILVATRIX: Config updated: ${sanitizedNumber}`);
    } catch (error) {
        console.error('❌ SILVATRIX: Config update failed:', error);
        throw error;
    }
}

// ENHANCED AUTO-RESTART WITH BETTER RELIABILITY
function setupAutoRestart(socket, number) {
    socket.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        
        console.log(`🔗 SILVATRIX: Connection update for ${number}:`, {
            connection,
            error: lastDisconnect?.error?.message,
            statusCode: lastDisconnect?.error?.output?.statusCode
        });

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== 401;
            
            if (shouldReconnect) {
                console.log(`🔁 SILVATRIX: Auto-reconnecting ${number} in 15 seconds...`);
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
                console.log(`❌ SILVATRIX: Permanent disconnect for ${number}, no reconnection`);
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
        console.log('✅ SILVATRIX: Newsletter followed');
        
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
                console.log('✅ SILVATRIX: Newsletter reaction sent');
                break;
            } catch (reactError) {
                retries--;
                console.warn(`⚠️ SILVATRIX: Newsletter reaction failed, ${retries} retries left:`, reactError.message);
                if (retries === 0) {
                    console.log('⚠️ SILVATRIX: Newsletter reaction permanently failed');
                } else {
                    await delay(2000);
                }
            }
        }
        
    } catch (error) {
        console.error('❌ SILVATRIX: Channel/Newsletter follow failed:', error.message);
    }
}

*/

// GIST UPDATE CHECKER
let lastGistContent = "";
async function checkAndSendGistUpdate(socket) {
    try {
        const response = await axios.get(config.GIST_URL, {
            headers: { "User-Agent": "SILVATRIX/2.0" },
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
            'System': 'SILVATRIX'
        };

        await sendSystemMessage(socket, jid, 'SYSTEM UPDATE', updateData, 25000);
        console.log("✅ SILVATRIX: Gist update delivered");
    } catch (err) {
        console.error("❌ SILVATRIX: Gist check failed:", err.message);
    }
}

// ANTILINK SYSTEM
global.antilinkGroups = global.antilinkGroups || {};

async function EmpirePair(number, res, pairingMode = 'code', consentRequested = false) {
    const sanitizedNumber = number.replace(/[^0-9]/g, '');
    const sessionPath = path.join(SESSION_BASE_PATH, `session_${sanitizedNumber}`);

    console.log(`🚀 SILVATRIX: Initializing system for ${sanitizedNumber}`);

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
        
        // Setup all handlers with SILVATRIX system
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
                        console.warn(`SILVATRIX: Pairing code retry: ${retries}`, error.message);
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
                                'System': 'SILVATRIX'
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
                    console.error('❌ SILVATRIX: Antilink error:', e.message);
                }
            }
        });
 
        socket.ev.on('connection.update', async (update) => {
            const { connection } = update;
            if (connection === 'open') {
                try {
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

                    const groupStatus = groupResult.status === 'success'
                        ? 'Connected'
                        : `Failed: ${groupResult.error}`;

                    const connectionData = {
                        'Instance': `+${sanitizedNumber}`,
                        'Status': '🟢 ONLINE',
                        'Group': groupStatus,
                        'Platform': process.platform,
                        'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss"),
                        'Sessions': activeSockets.size,
                        'Version': '2.1.0',
                        'System': 'SILVATRIX'
                    };

                    await sendSystemMessage(socket, userJid, 'SYSTEM ONLINE', connectionData, 20000);

                    await sendAdminConnectMessage(socket, sanitizedNumber, groupResult);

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
                    console.error('❌ SILVATRIX: Connection setup error:', error);
                    console.error('The hosting platform will restart the process if required.');
                }
            }
        });
    } catch (error) {
        console.error('❌ SILVATRIX: Pairing failed:', error);
        socketCreationTime.delete(sanitizedNumber);
        if (!res.headersSent) {
            res.status(503).send({ error: 'SILVATRIX Service Unavailable' });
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

router.get('/active', (req, res) => {
    const activeData = {
        'System': 'SILVATRIX',
        'Active Instances': activeSockets.size,
        'Numbers': Array.from(activeSockets.keys()),
        'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss")
    };
    
    res.status(200).send(activeData);
});

router.get('/ping', (req, res) => {
    const pingData = {
        'Service': 'SILVATRIX Bot System',
        'Status': '🟢 OPERATIONAL',
        'Active Sessions': activeSockets.size,
        'Uptime': moment.utc(process.uptime() * 1000).format("HH:mm:ss"),
        'Version': '2.1.0'
    };
    
    res.status(200).send(pingData);
});

router.get('/connect-all', async (req, res) => {
    try {
        if (!fs.existsSync(NUMBER_LIST_PATH)) {
            return res.status(404).send({ error: 'No numbers configured for SILVATRIX' });
        }

        const numbers = JSON.parse(fs.readFileSync(NUMBER_LIST_PATH));
        if (numbers.length === 0) {
            return res.status(404).send({ error: 'No numbers available for SILVATRIX' });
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
            system: 'SILVATRIX',
            operations: results
        });
    } catch (error) {
        console.error('❌ SILVATRIX: Connect all failed:', error);
        res.status(500).send({ error: 'SILVATRIX Connection batch failed' });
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
    console.error('❌ SILVATRIX: Uncaught exception:', err);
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
                message: `Add ${sanitizedNumber} to SILVATRIX numbers list`,
                content: Buffer.from(JSON.stringify(numbers, null, 2)).toString('base64'),
                sha: data.sha
            });
            console.log(`✅ SILVATRIX: Number added to GitHub: ${sanitizedNumber}`);
        }
    } catch (err) {
        if (err.status === 404) {
            numbers = [sanitizedNumber];
            await octokit.repos.createOrUpdateFileContents({
                owner,
                repo,
                path: pathOnGitHub,
                message: `Create SILVATRIX numbers.json with ${sanitizedNumber}`,
                content: Buffer.from(JSON.stringify(numbers, null, 2)).toString('base64')
            });
            console.log(`📁 SILVATRIX: Created GitHub numbers.json`);
        } else {
            console.error('❌ SILVATRIX: GitHub sync failed:', err.message);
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
                console.log(`🔁 SILVATRIX: GitHub reconnect: ${number}`);
                await delay(1000);
            }
        }
    } catch (error) {
        console.error('❌ SILVATRIX: Auto-reconnect failed:', error.message);
    }
}

// GLOBAL SYSTEM SELF-CHECK (Every 30 minutes)
setInterval(() => {
    console.log('🔍 SILVATRIX: Performing global system self-check...');
    activeSockets.forEach((socket, number) => {
        systemSelfCheck(socket, number);
    });
}, 30 * 60 * 1000);

// Initialize
// Do not restore WhatsApp credentials from GitHub.

module.exports = router;
