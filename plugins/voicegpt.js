'use strict';

const googleTTS = require('google-tts-api');
const { franc } = require('franc');
const { generateAI } = require('../lib/ai');

const LANGUAGES = {
  afr:'af', amh:'am', ara:'ar', ben:'bn', bos:'bs', bul:'bg', cat:'ca',
  cmn:'zh-CN', hrv:'hr', ces:'cs', dan:'da', nld:'nl', eng:'en', epo:'eo',
  est:'et', fil:'fil', fin:'fi', fra:'fr', glg:'gl', kat:'ka', deu:'de',
  ell:'el', guj:'gu', hau:'ha', heb:'he', hin:'hi', hun:'hu', isl:'is',
  ind:'id', ita:'it', jpn:'ja', jav:'jv', kan:'kn', kaz:'kk', khm:'km',
  kor:'ko', lao:'lo', lav:'lv', lit:'lt', mkd:'mk', mal:'ml', mar:'mr',
  msa:'ms', mya:'my', nep:'ne', nor:'no', pol:'pl', por:'pt', pan:'pa',
  ron:'ro', rus:'ru', srp:'sr', sin:'si', slk:'sk', slv:'sl', som:'so',
  spa:'es', swa:'sw', swe:'sv', tam:'ta', tel:'te', tha:'th', tur:'tr',
  ukr:'uk', urd:'ur', uzb:'uz', vie:'vi', wel:'cy', yor:'yo', zul:'zu'
};

module.exports = {
  command: 'voicegpt',
  alias: ['aivoice', 'speakai'],
  description: 'Ask free AI and receive the answer as voice',
  category: 'AI',
  react: '🎙️',
  usage: '.voicegpt <question>',

  execute: async (socket, msg, args) => {
    const sender = msg.key.remoteJid;
    const question = args.join(' ').trim();
    if (!question) {
      return socket.sendMessage(sender, { text: 'Use .voicegpt <question> to get an AI voice answer.' }, { quoted: msg });
    }

    try {
      await socket.sendMessage(sender, { react: { text: '🤔', key: msg.key } });
      const result = await generateAI(question);
      const answer = result.text.slice(0, 4500);
      const language = LANGUAGES[franc(answer)] || 'en';
      const audioParts = googleTTS.getAllAudioUrls(answer, {
        lang: language, slow: false, host: 'https://translate.google.com'
      });
      await socket.sendMessage(sender, { text: '*BELTAH-MD AI VOICE*\n' + answer }, { quoted: msg });
      for (const part of audioParts) {
        await socket.sendMessage(sender, {
          audio: { url: part.url }, mimetype: 'audio/mpeg', ptt: true
        }, { quoted: msg });
      }
      await socket.sendMessage(sender, { react: { text: '✅', key: msg.key } });
    } catch (error) {
      console.error('[BELTAH AI VOICE]', error);
      await socket.sendMessage(sender, {
        text: '❌ AI voice is temporarily unavailable: ' + String(error.message || 'Please try again.').slice(0, 500)
      }, { quoted: msg });
      await socket.sendMessage(sender, { react: { text: '⚠️', key: msg.key } });
    }
  }
};
