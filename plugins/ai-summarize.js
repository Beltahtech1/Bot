'use strict';

const pdfParse = require('pdf-parse');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { generateAI } = require('../lib/ai');

module.exports = {
  command: 'aisummary',
  alias: ['summary', 'summarize', 'pdfsummary'],
  description: 'Summarize a replied-to PDF or TXT document with free AI',
  category: 'AI',
  react: '📄',

  execute: async (socket, msg) => {
    const sender = msg.key.remoteJid;
    const context = msg.message?.extendedTextMessage?.contextInfo
      || msg.message?.imageMessage?.contextInfo
      || msg.message?.documentMessage?.contextInfo;
    const doc = context?.quotedMessage?.documentMessage;

    if (!doc) {
      return socket.sendMessage(sender, {
        text: 'Reply to a PDF or TXT document with .aisummary to summarize it.'
      }, { quoted: msg });
    }

    try {
      const stream = await downloadContentFromMessage(doc, 'document');
      let buffer = Buffer.alloc(0);
      for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);

      let content = '';
      if (doc.mimetype === 'application/pdf' || (doc.fileName || '').toLowerCase().endsWith('.pdf')) {
        const parsed = await pdfParse(buffer);
        content = parsed.text || '';
      } else if (doc.mimetype === 'text/plain' || (doc.fileName || '').toLowerCase().endsWith('.txt')) {
        content = buffer.toString('utf8');
      } else {
        return socket.sendMessage(sender, { text: 'Only PDF and TXT documents are supported.' }, { quoted: msg });
      }

      if (!content.trim()) {
        return socket.sendMessage(sender, { text: 'I could not extract readable text from that document.' }, { quoted: msg });
      }

      const result = await generateAI(content.slice(0, 14000), {
        systemPrompt: 'Summarize the supplied document accurately. Use clear headings and bullet points. Do not invent details.'
      });
      await socket.sendMessage(sender, {
        text: '*BELTAH-MD DOCUMENT SUMMARY*\n\n' + result.text.slice(0, 12000) + '\n\n_Engine: ' + result.provider + '_'
      }, { quoted: msg });
    } catch (error) {
      console.error('[BELTAH AI SUMMARY]', error);
      await socket.sendMessage(sender, {
        text: '❌ Could not summarize this document: ' + String(error.message || 'AI service unavailable').slice(0, 500)
      }, { quoted: msg });
    }
  }
};
