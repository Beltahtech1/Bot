const path = require('path');

module.exports = {
  apps: [{
    name: 'beltah-md',
    script: './lib/connection.js',
    cwd: __dirname,
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    watch: false,
    max_memory_restart: '700M',
    kill_timeout: 10000,
    listen_timeout: 15000,
    env: {
      NODE_ENV: 'production',
      PORT: '8000',
      SESSION_BASE_PATH: path.join(__dirname, 'session'),
      DATA_DIR: path.join(__dirname, 'data')
    }
  }]
};
