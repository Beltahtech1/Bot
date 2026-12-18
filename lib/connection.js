'use strict';

const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 8000;
const ROOT = path.resolve(__dirname, '..');

require('events').EventEmitter.defaultMaxListeners = 100;

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Bot API routes.
const botRoutes = require('../index');
app.use('/code', botRoutes);

// Keep the existing pairing and dashboard pages when present.
app.get('/pair', (req, res) => {
  res.sendFile(path.join(__dirname, 'pair.html'), (error) => {
    if (error && !res.headersSent) res.status(404).send('Pairing page not found.');
  });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'pair.html'), (error) => {
    if (error && !res.headersSent) {
      res.status(200).type('text').send('BELTAH-MD is running. Bot API: /code/ping');
    }
  });
});

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'main.html'));
});

app.get('/ping', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'BELTAH-MD' });
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'BELTAH-MD', uptime: Math.floor(process.uptime()) });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('[BELTAH-MD] HTTP server listening on port ' + PORT);
});

module.exports = app;
