import type { APIRoute } from 'astro';

const crawlerGroups = [
  '*',
  'Googlebot',
  'Googlebot-Image',
  'GoogleOther',
  'Google-Extended',
  'Bingbot',
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Amazonbot',
  'Applebot-Extended',
];

export const GET: APIRoute = ({ site }) => {
  const sitemap = new URL('/sitemap-index.xml', site);
  const rules = crawlerGroups.map((agent) => `User-agent: ${agent}\nAllow: /`).join('\n\n');
  return new Response(`${rules}\n\nSitemap: ${sitemap.href}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
