'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const ignored = new Set(['node_modules', '.git', 'session', 'data', 'coverage']);
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) walk(path.join(dir, entry.name));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(path.join(dir, entry.name));
    }
  }
}

walk(root);
let failed = 0;
for (const file of files) {
  try {
    new vm.Script(fs.readFileSync(file, 'utf8'), { filename: path.relative(root, file) });
  } catch (error) {
    failed++;
    process.stderr.write('\nFAIL syntax: ' + path.relative(root, file) + '\n' + String(error.stack || error));
  }
}
console.log('\nBELTAH-MD syntax check: ' + (files.length - failed) + '/' + files.length + ' JavaScript files passed.');

const pluginDir = path.join(root, 'plugins');
const pluginFiles = fs.readdirSync(pluginDir).filter(name => name.endsWith('.js') && !name.startsWith('_')).sort();
const registered = new Map();
let loaded = 0;

for (const file of pluginFiles) {
  const fullPath = path.join(pluginDir, file);
  try {
    console.log('Loading plugin: ' + file);
    delete require.cache[require.resolve(fullPath)];
    const plugin = require(fullPath);
    if (!plugin || typeof plugin.execute !== 'function' || typeof plugin.command !== 'string' || !plugin.command.trim()) {
      throw new Error('Plugin must export a command string and execute() function.');
    }
    loaded++;
    const names = new Set([
      plugin.command,
      ...(Array.isArray(plugin.alias) ? plugin.alias : []),
      ...(Array.isArray(plugin.aliases) ? plugin.aliases : []),
      path.basename(file, '.js')
    ]);
    for (const rawName of names) {
      const name = String(rawName || '').trim().toLowerCase().replace(/^\./, '');
      if (!name) continue;
      const previous = registered.get(name);
      if (previous && previous.file !== file) {
        failed++;
        process.stderr.write('\nFAIL command collision: .' + name + ' is claimed by ' + previous.file + ' and ' + file + '.');
      } else {
        registered.set(name, { file, plugin });
      }
    }
  } catch (error) {
    failed++;
    process.stderr.write('\nFAIL plugin load: ' + file + '\n' + String(error.stack || error));
  }
}

console.log('BELTAH-MD plugin load check: ' + loaded + '/' + pluginFiles.length + ' plugins loaded.');
console.log('BELTAH-MD plugin command registry: ' + registered.size + ' unique command names checked.');
if (failed) {
  console.error('\nBELTAH-MD validation failed with ' + failed + ' issue(s).');
  process.exitCode = 1;
} else {
  console.log('BELTAH-MD validation passed.');
}

// A legacy plugin may create timers or keep-alive handles while being required.
// This checker is a one-shot validation process, so close it after all checks.
process.exit(failed ? 1 : 0);
