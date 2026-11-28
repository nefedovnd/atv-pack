import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const config = read('config.json'), apps = read('data/apps.json'), releases = read('data/releases.json');
const ids = new Set();
for (const app of apps) {
  assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(app.id) && !ids.has(app.id), 'Invalid/duplicate ID: '+app.id);
  ids.add(app.id);
  assert(config.categories[app.category], 'Unknown category: '+app.category);
  assert(app.name && app.description, 'Missing card fields: '+app.id);
  for (const channel of Object.values(releases[app.id] || {})) {
    assert(Array.isArray(channel), 'Invalid channel: '+app.id);
    for (const release of channel) {
      if (release.url) assert(new URL(release.url).protocol === 'https:', 'Invalid release URL: '+app.id);
      if (release.size != null) assert(Number.isFinite(release.size) && release.size > 0, 'Invalid size: '+app.id);
    }
  }
}

const root = path.resolve('dist'), base = new URL(config.url);
const files = fs.readdirSync(root, {recursive:true}).filter(f=>fs.statSync(path.join(root,f)).isFile());
assert(files.includes('index.html'), 'Missing home page');
assert(files.includes(path.join('assets','qr.png')) || files.includes('assets/qr.png'), 'Missing QR');
for (const f of files) {
  assert(f === '.nojekyll' || !/(?:^|[/\\])\.|\.(?:apk|env|pem|key)$/i.test(f), 'Unexpected deployment file: '+f);
  if (!f.endsWith('.html')) continue;
  const html = fs.readFileSync(path.join(root,f),'utf8');
  const page = new URL(f.split(path.sep).join('/'),base);
  for (const [,link] of html.matchAll(/\b(?:src|href)=["']([^"']*)["']/gi)) {
    const url = new URL(link.replaceAll('&amp;','&'),page);
    assert(url.protocol==='https:' || url.protocol==='data:', 'Insecure URL in '+f+': '+link);
    if (url.origin!==base.origin) continue;
    assert(url.pathname.startsWith(base.pathname),'Link outside Pages project: '+link);
    let target = path.join(root,decodeURIComponent(url.pathname.slice(base.pathname.length)));
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target=path.join(target,'index.html');
    assert(fs.existsSync(target),'Broken link in '+f+': '+link);
  }
}
console.log('Verified '+ids.size+' apps and '+files.length+' deployment files');
