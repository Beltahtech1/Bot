require('dotenv').config();

module.exports = {
    LANG: 'en',
    WELCOME: process.env.WELCOME || 'false',
    AUTO_VIEW_STATUS: process.env.AUTO_VIEW_STATUS || 'false',
    AUTO_VOICE: process.env.AUTO_VOICE || 'false',
    AUTO_LIKE_STATUS: process.env.AUTO_LIKE_STATUS || 'false',
    AUTO_RECORDING: process.env.AUTO_RECORDING || 'false',
    AUTO_LIKE_EMOJI: ['💥', '👍', '😍', '💗', '🎈', '🎉', '🥳', '😎', '🚀', '🔥'],
    PREFIX: process.env.PREFIX || '.',
    MAX_RETRIES: 3,
    GROUP_INVITE_LINK: process.env.GROUP_INVITE_LINK || '',
    ADMIN_LIST_PATH: './lib/admin.json',
    RCD_IMAGE_PATH: 'https://files.catbox.moe/9l9k6x.jpg',
    NEWSLETTER_JID: '120363200367779016@newsletter',
    NEWSLETTER_MESSAGE_ID: '428',
    OTP_EXPIRY: 300000,
    OWNER_NUMBER: process.env.OWNER_NUMBER || '',
    CHANNEL_LINK: process.env.CHANNEL_LINK || '',
    GIST_URL: process.env.GIST_URL || ''
};
