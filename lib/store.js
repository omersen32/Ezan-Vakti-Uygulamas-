'use strict';

const fs = require('fs');
const path = require('path');

// Ayarlar ve önbellek için küçük JSON dosya deposu (atomik yazım).
class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
  }

  file(name) {
    return path.join(this.dir, String(name).replace(/[^\w.-]/g, '_') + '.json');
  }

  read(name, fallback = null) {
    try {
      return JSON.parse(fs.readFileSync(this.file(name), 'utf8'));
    } catch {
      return fallback;
    }
  }

  write(name, data) {
    const f = this.file(name);
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, f);
  }
}

module.exports = { Store };
