'use strict';

const axios = require('axios');

const PROVIDERS = [
  {
    name: 'Pollinations',
    url: 'https://text.pollinations.ai/openai',
    model: process.env.BELTAH_AI_MODEL || 'openai-fast'
  },
  {
    name: 'FreeAI',
    url: 'https://api.freeapikeyllm.com/v1/chat/completions',
    model: 'free-ai'
  }
];

const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS || 45000);

async function generateAI(prompt, options = {}) {
  const question = String(prompt || '').trim();
  if (!question) throw new Error('Please enter a question for AI.');
  if (question.length > 16000) throw new Error('Your request is too long. Keep it below 16,000 characters.');

  const messages = [];
  if (options.systemPrompt) messages.push({ role: 'system', content: String(options.systemPrompt).slice(0, 3000) });
  messages.push({ role: 'user', content: question });

  const failures = [];
  for (const provider of PROVIDERS) {
    try {
      const response = await axios.post(provider.url, {
        model: provider.model,
        messages,
        temperature: 0.7,
        max_tokens: 1800
      }, {
        timeout: TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        validateStatus: status => status >= 200 && status < 300
      });

      const data = response.data;
      const answer = data?.choices?.[0]?.message?.content
        || data?.choices?.[0]?.text
        || data?.reply
        || data?.response
        || data?.text;

      if (typeof answer === 'string' && answer.trim()) {
        return { text: answer.trim(), provider: provider.name, model: provider.model };
      }
      throw new Error('Provider returned an empty or unsupported response.');
    } catch (error) {
      const status = error.response?.status;
      const detail = error.response?.data?.error?.message
        || error.response?.data?.message
        || error.message
        || 'Unknown error';
      failures.push(provider.name + (status ? ' HTTP ' + status : '') + ': ' + String(detail).slice(0, 180));
      console.error('[BELTAH AI] ' + provider.name + ' failed:', status || '', detail);
    }
  }

  throw new Error('Free AI services are temporarily unavailable. ' + failures.join(' | '));
}

module.exports = { generateAI };
