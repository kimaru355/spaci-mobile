// Builds site/dist from site/index.template.html and the release APK.
// Usage: node scripts/build-site.mjs
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const apk = 'android/app/build/outputs/apk/release/app-release.apk';
const out = 'site/dist';

// Refuse to publish a stale APK: it must have been built from this version.
const built = JSON.parse(readFileSync('android/app/build/outputs/apk/release/output-metadata.json', 'utf8'))
  .elements[0].versionName;
if (built !== version) {
  console.error(`APK is v${built} but package.json is v${version}. Rebuild the release APK in Android Studio first.`);
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/download`, { recursive: true });
cpSync('site/static', out, { recursive: true });
cpSync(apk, `${out}/download/spaci-${version}.apk`);

const bytes = readFileSync(apk);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const size = `${(statSync(apk).size / 1e6).toFixed(1)} MB`;
const date = new Date().toISOString().slice(0, 10);

const html = readFileSync('site/index.template.html', 'utf8')
  .replaceAll('{{VERSION}}', version)
  .replaceAll('{{SIZE}}', size)
  .replaceAll('{{DATE}}', date)
  .replaceAll('{{SHA256}}', sha256);
writeFileSync(`${out}/index.html`, html);

// Sitemap for search engine submission (Google Search Console, Bing Webmaster).
writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://spaci-mobile.pcstack.top/</loc>
    <lastmod>${date}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`);

// Manifest the app polls to offer in-app updates.
const changelog = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n');
const section = changelog.split(/^## /m).find(s => s.startsWith(`${version}\n`)) ?? '';
const notes = section
  .split('\n')
  .filter(l => l.startsWith('- '))
  .map(l => l.slice(2));
const [major, minor, patch] = version.split('.').map(Number);
const latest = {
  version,
  versionCode: major * 10000 + minor * 100 + patch,
  apkUrl: `https://spaci-mobile.pcstack.top/download/spaci-${version}.apk`,
  sha256,
  size: statSync(apk).size,
  date,
  notes,
};
writeFileSync(`${out}/latest.json`, JSON.stringify(latest, null, 2) + '\n');
console.log(`Built ${out} for v${version}: ${size}, sha256 ${sha256}`);
