'use strict';

const { generateAI } = require('../lib/ai');

module.exports = {
  command: 'ai',
  alias: ['gpt', 'ask', 'chatgpt', 'bing', 'gemini', 'copilot'],
  description: 'Ask AI using free public AI services (no API key)',
  category: 'AI',
  react: '🤖',
  usage: '.ai <question>',

  execute: async (socket, msg, args) => {
    const sender = msg.key.remoteJid;
    const question = args.join(' ').trim();

    if (!question) {
      return socket.sendMessage(sender, {
        text: '*BELTAH-MD AI*\n\nAsk me anything with:\n.ai <your question>\n\nExamples:\n.ai Explain how solar energy works\n.gpt Write a short business plan'
      }, { quoted: msg });
    }

    await socket.sendMessage(sender, { react: { text: '🤔', key: msg.key } });
    let waitMessage;
    try {
      waitMessage = await socket.sendMessage(sender, { text: '🤖 BELTAH-MD AI is thinking...' });
      const result = await generateAI(question);
      const answer = result.text.length > 12000 ? result.text.slice(0, 11950) + '\n\n[Response shortened]' : result.text;
      await socket.sendMessage(sender, {
        text: '*BELTAH-MD AI*\n' + answer + '\n\n_Engine: ' + result.provider + '_'
      }, { quoted: msg });
      await socket.sendMessage(sender, { react: { text: '✅', key: msg.key } });
    } catch (error) {
      console.error('[BELTAH AI COMMAND]', error);
      await socket.sendMessage(sender, {
        text: '❌ *AI is temporarily unavailable.*\n' + String(error.message || 'Please try again shortly.').slice(0, 700)
      }, { quoted: msg });
      await socket.sendMessage(sender, { react: { text: '⚠️', key: msg.key } });
    } finally {
      if (waitMessage?.key) {
        try { await socket.sendMessage(sender, { delete: waitMessage.key }); } catch (_) {}
      }
    }
  }
};
