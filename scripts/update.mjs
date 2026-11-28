import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const data = fileURLToPath(new URL('../data/', import.meta.url));
const read = (name, fallback) => {
  const file = path.join(data, name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
};
const channels = ['stable', 'beta', 'prerelease'];
const empty = () => ({ stable: [], beta: [], prerelease: [] });
const apps = read('apps.json');
const releases = read('releases.json', {});
const log = read('changelog.json', []);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atv-pack-'));
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

async function request(url, options = {}) {
  if (new URL(url).protocol !== 'https:') throw Error('HTTPS required');
  const headers = { 'User-Agent': 'ATV-PACK', ...options.headers };
  if (new URL(url).hostname === 'api.github.com' && token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(url, { ...options, headers, signal: AbortSignal.timeout(150000) });
  if ((!response.ok && response.status !== 304) || new URL(response.url).protocol !== 'https:') {
    throw Error('HTTP ' + response.status + ' at ' + new URL(url).pathname);
  }
  return response;
}
async function api(resource) {
  return (await request('https://api.github.com/repos/' + resource)).json();
}

async function probe(row) {
  const response = await request(row.url, { headers: { Range: 'bytes=0-7' } });
  const reader = response.body.getReader();
  let bytes = Buffer.alloc(0);
  try {
    while (bytes.length < 4) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes = Buffer.concat([bytes, value]);
    }
  } finally { await reader.cancel(); }
  if (bytes.subarray(0, 4).toString('hex') !== '504b0304') throw Error('APK header missing: ' + row.url);
  const total = response.status === 206 ? response.headers.get('content-range')?.split('/')[1] : response.headers.get('content-length');
  if (Number(total) > 0 && row.size && row.size !== Number(total)) throw Error('Size mismatch: ' + row.url);
  return { ...row, size: row.size || Number(total) || null };
}

function sdkTool() {
  if (process.env.AAPT) return process.env.AAPT;
  const root = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (root && fs.existsSync(path.join(root, 'build-tools'))) {
    const dirs = fs.readdirSync(path.join(root, 'build-tools')).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
    for (const dir of dirs) {
      const exe = path.join(root, 'build-tools', dir, process.platform === 'win32' ? 'aapt.exe' : 'aapt');
      if (fs.existsSync(exe)) return exe;
    }
  }
  return 'aapt';
}

async function inspect(url, expectedPackage, cached) {
  const headers = cached?.etag ? { 'If-None-Match': cached.etag } : {};
  const response = await request(url, { headers });
  if (response.status===304 && cached) return cached;
  const file = path.join(tmp, 'inspect.apk');
  const hash = createHash('sha256');
  const hashStream = new Transform({ transform(chunk, _, callback) { hash.update(chunk); callback(null, chunk); } });
  await pipeline(Readable.fromWeb(response.body), hashStream, fs.createWriteStream(file));
  const output = execFileSync(sdkTool(), ['dump','badging',file], { encoding:'utf8', maxBuffer:8*1024*1024 });
  const pkg = output.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m);
  if (!pkg || (expectedPackage && pkg[1] !== expectedPackage)) throw Error('Unexpected Android package');
  const abis = [...(output.match(/^native-code: (.+)$/m)?.[1] || '').matchAll(/'([^']+)'/g)].map(m=>m[1]);
  return { url, packageName:pkg[1], versionCode:Number(pkg[2]), version:pkg[3], minSdk:Number(output.match(/^sdkVersion:'(\d+)'/m)?.[1]) || null,
    arch:abis.length ? abis.join(' / ') : 'Universal', size:fs.statSync(file).size, sha256:hash.digest('hex'), etag:response.headers.get('etag'),
    date:response.headers.get('last-modified') ? new Date(response.headers.get('last-modified')).toISOString() : null };
}

function candidates(release, rules) {
  const groups = new Map();
  for (const asset of release.assets) {
    if (!asset.size || asset.state !== 'uploaded') continue;
    for (const rule of rules) {
      const match = new RegExp(rule.pattern).exec(asset.name);
      if (!match) continue;
      const g = match.groups || {};
      const label = rule.channel || g.label;
      const channel = label === 'beta' ? 'beta' : release.prerelease ? 'prerelease' : 'stable';
      const arch = g.arch?.toLowerCase()==='universal' ? 'Universal' : g.arch || rule.arch || null;
      const group = groups.get(channel) || [];
      if (group.some(row=>row.arch === arch)) throw Error('Ambiguous assets in ' + release.tag_name);
      group.push({ version:g.version || release.tag_name.replace(/^v(?=\d)/,''), date:release.published_at, page:release.html_url,
        url:asset.browser_download_url, arch, size:asset.size, sha256:asset.digest?.match(/^sha256:([a-f0-9]{64})$/)?.[1] || null });
      groups.set(channel, group);
      break;
    }
  }
  return groups;
}

async function github(source) {
  const result = empty(), counts = {}, perPage=50;
  // Fetch enough pages to find sparse stable releases and their predecessor.
  for (let page=1; ; page++) {
    const batch = await api(source.repository+'/releases?per_page='+perPage+'&page='+page);
    for (const release of batch.filter(r=>!r.draft && r.tag_name !== 'latest').sort((a,b)=>b.published_at.localeCompare(a.published_at))) {
      for (const [channel, rows] of candidates(release, source.rules)) {
        if ((counts[channel] || 0) >= 2) continue;
        result[channel].push(...rows);
        counts[channel]=(counts[channel] || 0)+1;
      }
    }
    if (batch.length < perPage || (counts.stable >= 2 && (counts.beta >= 2 || counts.prerelease >= 2))) break;
  }
  return result;
}

async function collect(app, previous) {
  const source = app.source, fresh = empty();
  if (source.type === 'github') {
    const result = await github(source);
    for (const channel of channels) {
      for (const row of result[channel]) {
        if (row.arch) continue;
        const cached = previous[channel].find(old=>row.sha256 && old.sha256===row.sha256 && old.packageName);
        const metadata = cached || await inspect(row.url, app.packageName);
        if (row.sha256 && metadata.sha256 !== row.sha256) throw Error('GitHub APK digest mismatch');
        Object.assign(row,{arch:metadata.arch, minSdk:metadata.minSdk, packageName:metadata.packageName, versionCode:metadata.versionCode});
      }
    }
    return result;
  }
  if (source.type === 'hosted') {
    const release = await api(source.repository+'/releases/tags/'+encodeURIComponent(app.release.tag));
    const asset = release.assets.find(a=>a.name===source.file);
    if (release.draft || !asset || asset.digest !== 'sha256:'+app.apk.sha256 || asset.size !== app.apk.size) throw Error('Hosted digest mismatch');
    fresh.stable.push({ version:app.apk.version, date:release.published_at, url:asset.browser_download_url, page:release.html_url,
      size:asset.size, arch:app.apk.nativeAbis.length ? app.apk.nativeAbis.join(' / ') : 'Universal', sha256:app.apk.sha256, minSdk:app.apk.minSdk });
  } else if (source.kind === 'seena') {
    const manifest = await (await request(source.manifest)).json();
    if (!/^\d+(\.\d+){1,4}$/.test(manifest.version)) throw Error('Invalid Seena manifest');
    for (const arch of ['Universal','arm64-v8a','armeabi-v7a','x86_64']) {
      const file='Seena-'+manifest.version+(arch==='Universal'?'':'-'+arch)+'.apk';
      const url=new URL(file,source.manifest).href;
      const meta=await request(url,{method:'HEAD'});
      const date=meta.headers.get('last-modified');
      fresh.stable.push({version:manifest.version, date:date?new Date(date).toISOString():null, url, arch,
        size:Number(meta.headers.get('content-length'))||null, minSdk:24});
    }
  } else if (source.kind === 'github-file') {
    const [commit] = await api(source.repository+'/commits?per_page=1&sha='+encodeURIComponent(source.branch)+'&path='+encodeURIComponent(source.path));
    if (!commit) throw Error('Missing APK commit');
    const url='https://raw.githubusercontent.com/'+source.repository+'/'+commit.sha+'/'+source.path;
    const row=previous.stable.find(r=>r.url===url) || await inspect(url, app.packageName || previous.stable[0]?.packageName);
    fresh.stable.push({...row, date:commit.commit.committer.date});
  } else if (source.kind==='apk') {
    fresh.stable.push(await inspect(source.url, app.packageName || previous.stable[0]?.packageName, previous.stable[0]));
  } else if(!['store','downloadPage','homepage'].includes(source.kind)) throw Error('Unknown source for '+app.id);
  return fresh;
}

try {
  for (const app of apps) {
    const previous = releases[app.id] || empty();
    releases[app.id]=previous;
    try {
      const result=await collect(app,previous);
      const next=empty(), events=[];
      for(const channel of channels) {
        const rows=await Promise.all(result[channel].map(probe));
        if(!rows.length){next[channel]=previous[channel];continue;}
        const first=rows[0];
        // Preserve older immutable release links. A moving download URL can only represent one build.
        const urls=new Set(rows.map(r=>r.url));
        const updatedVariants=new Set(rows.map(r=>JSON.stringify([r.version,r.arch])));
        next[channel]=[...rows,...previous[channel].filter(r=>!urls.has(r.url)&&!updatedVariants.has(JSON.stringify([r.version,r.arch])))];
        if (previous[channel][0]?.version!==first.version || (first.sha256 && previous[channel][0]?.sha256!==first.sha256))
          events.push({ appId:app.id,channel,version:first.version,date:new Date().toISOString(),url:first.page||first.url });
      }
      releases[app.id]=next;
      log.unshift(...events);
      console.log(app.id, ...channels.map(c=>c+'='+next[c].length));
    } catch(e) {
      console.error('::warning::'+app.id+': '+e.message+'; keeping last verified snapshot');
      if (app.source.kind!=='store' && !previous.stable.length) process.exitCode=1;
    }
  }
  for(const [name,value] of [['releases.json',releases],['changelog.json',log]]) {
    const target=path.join(data,name);
    fs.writeFileSync(target+'.tmp',JSON.stringify(value,null,2)+'\n');
    fs.renameSync(target+'.tmp',target);
  }
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
