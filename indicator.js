const fs = require('fs');

const files = [
  'index.html',
  'styles.css',
  'app.js',
  'auth.js',
  'chart.js',
  'datafeed.js',
  'pine-script.js',
  'indicator.js',
  'ai-ultra.js',
];

const missing = files.filter((f) => !fs.existsSync(f));
if (missing.length) {
  console.error('File tidak ditemukan di root project:', missing.join(', '));
  process.exit(1);
}

fs.mkdirSync('www', { recursive: true });
files.forEach((f) => fs.copyFileSync(f, 'www/' + f));
console.log('Berhasil menyalin ' + files.length + ' file ke www/');
