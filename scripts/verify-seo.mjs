import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../dist/', import.meta.url).pathname;
const required = ['robots.txt', 'sitemap-index.xml', 'llms.txt', 'llms-full.txt'];
const failures = [];

for (const file of required) {
  if (!existsSync(join(root, file))) failures.push(`Missing dist/${file}`);
}

if (existsSync(join(root, 'robots.txt'))) {
  const robots = readFileSync(join(root, 'robots.txt'), 'utf8');
  for (const token of ['Googlebot', 'OAI-SearchBot', 'GPTBot', 'ClaudeBot', 'PerplexityBot', 'Sitemap: https://neerajkoul.com/sitemap-index.xml']) {
    if (!robots.includes(token)) failures.push(`robots.txt is missing ${token}`);
  }
}

if (existsSync(join(root, 'sitemap-index.xml'))) {
  const sitemap = readFileSync(join(root, 'sitemap-index.xml'), 'utf8');
  if (!sitemap.includes('sitemap')) failures.push('sitemap-index.xml does not look like a sitemap index');
  if (sitemap.includes('llms-full.txt') || sitemap.includes('robots.txt')) failures.push('Non-HTML machine files should not appear in the sitemap');
}

const htmlFiles = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith('.html')) htmlFiles.push(path);
  }
}
if (existsSync(root)) walk(root);
if (!htmlFiles.length) failures.push('No generated HTML files found');

for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8');
  const relative = file.slice(root.length);
  // Astro may emit redirect fallback HTML for legacy routes; those are not canonical content pages.
  if (/<meta[^>]+http-equiv=[\"']refresh[\"']/i.test(html)) continue;
  if (!/<title>[^<]+<\/title>/i.test(html)) failures.push(`${relative}: missing title`);
  if (!/<meta\s+name="description"\s+content="[^"]+"/i.test(html)) failures.push(`${relative}: missing meta description`);
  if (!/<link\s+rel="canonical"\s+href="https:\/\/neerajkoul\.com\//i.test(html)) failures.push(`${relative}: missing canonical URL`);
  if (!/application\/ld\+json/i.test(html)) failures.push(`${relative}: missing JSON-LD`);
  if (!/<meta\s+name="robots"\s+content="index, follow/i.test(html)) failures.push(`${relative}: missing index/follow robots meta`);
}

if (failures.length) {
  console.error('SEO verification failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log(`SEO verification passed for ${htmlFiles.length} generated HTML pages.`);
