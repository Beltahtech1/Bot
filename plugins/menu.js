const config = require('../config');

const MENU_SESSIONS = new Map();
const SESSION_TTL = 5 * 60 * 1000;
const CATEGORY_LABELS = {
    extra: 'Extra', downloads: 'Downloads', download: 'Downloads',
    search: 'Search', main: 'Main', group: 'Group', user: 'User',
    ai: 'AI', convert: 'Convert', admin: 'Admin', owner: 'Owner',
    fun: 'Fun', media: 'Media', tools: 'Tools', info: 'Info'
};
const CATEGORY_ORDER = ['extra', 'downloads', 'search', 'main', 'group', 'user', 'ai', 'convert', 'admin', 'owner', 'fun', 'media', 'tools', 'info'];

function getCommandRegistry() {
    const registry = global.BELTAH_COMMANDS;
    if (registry instanceof Map) return [...registry.entries()];
    return [];
}

function getCategories() {
    const grouped = new Map();
    for (const [key, plugin] of getCommandRegistry()) {
        if (!plugin || !plugin.command) continue;
        let category = String(plugin.category || 'extra').trim().toLowerCase().replace(/[-\s]/g, '');
        if (['misc', 'utility', 'utilities', 'extra'].includes(category)) category = 'extra';
        if (['download', 'downloader', 'downloads'].includes(category)) category = 'downloads';
        if (!grouped.has(category)) grouped.set(category, new Map());
        grouped.get(category).set(String(plugin.command).toLowerCase(), plugin);
    }
    return [...grouped.entries()]
        .map(([key, commands]) => ({
            key,
            label: CATEGORY_LABELS[key] || key.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            commands: [...commands.values()].sort((a, b) =>
                String(a.command).localeCompare(String(b.command))
            )
        }))
        .filter(item => item.commands.length)
        .sort((a, b) => {
            const ai = CATEGORY_ORDER.indexOf(a.key);
            const bi = CATEGORY_ORDER.indexOf(b.key);
            return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.label.localeCompare(b.label);
        });
}

function rememberMenu(chat, categories) {
    MENU_SESSIONS.set(chat, { categories, createdAt: Date.now() });
}

function formatHeader(title, lines) {
    return [
        `╭─〘 *${title}* 〙`,
        ...lines.map(line => `┃❍ ${line}`),
        '╰──────────⊷',
        '>  © Powered By Beltah Tech Team'
    ].join('\n');
}

async function sendMainMenu(socket, msg) {
    const chat = msg.key.remoteJid;
    const categories = getCategories();
    if (!categories.length) {
        return socket.sendMessage(chat, { text: 'No command categories are currently available.' }, { quoted: msg });
    }

    rememberMenu(chat, categories);
    const lines = categories.map((item, index) => `${index + 1}. ${item.label} (${item.commands.length})`);
    const header = formatHeader('BELTAH-MD COMMAND MENU', [
        `User: ${msg.pushName || 'there'}`,
        `Prefix: ${config.PREFIX}`,
        ...lines,
        '',
        'Reply with a section number to view its commands.',
        `Example: 1`
    ]);

    await socket.sendMessage(chat, { text: header }, { quoted: msg });
}

async function handleNumber(socket, msg, rawNumber) {
    const chat = msg.key.remoteJid;
    const session = MENU_SESSIONS.get(chat);
    if (!session || Date.now() - session.createdAt > SESSION_TTL) {
        MENU_SESSIONS.delete(chat);
        return false;
    }

    const selected = Number(rawNumber);
    if (!Number.isInteger(selected) || selected < 1 || selected > session.categories.length) {
        return false;
    }

    const category = session.categories[selected - 1];
    const lines = category.commands.map(plugin => {
        const command = String(plugin.command || '').replace(/^\./, '').toLowerCase();
        const description = String(plugin.description || plugin.desc || '').trim();
        return `${config.PREFIX}${command}${description ? ` — ${description}` : ''}`;
    });

    MENU_SESSIONS.delete(chat);
    const text = formatHeader(`${category.label.toUpperCase()} COMMANDS`, [
        ...lines,
        '',
        `Use: ${config.PREFIX}command`,
        `Type ${config.PREFIX}menu to return to the sections.`
    ]);
    await socket.sendMessage(chat, { text }, { quoted: msg });
    return true;
}

module.exports = {
    command: 'menu',
    alias: ['commands', 'list', 'allmenu'],
    description: 'Show numbered command categories and their commands.',
    category: 'main',
    react: '📖',
    rememberMenu,
    handleNumber,
    execute: async (socket, msg) => sendMainMenu(socket, msg)
};
