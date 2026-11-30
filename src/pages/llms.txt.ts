import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { notes } from '../notes';
import { categories, site } from '../data';

export const GET: APIRoute = async () => {
  const essays = await getCollection('writing', ({ data }) => data.status === 'published');
  essays.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());

  const lines = [
    `# ${site.name}`,
    '',
    `> ${site.description}`,
    '',
    'Neeraj Koul is a systems engineer whose work and writing span virtualisation, cloud infrastructure, distributed systems, databases, performance engineering and AI infrastructure.',
    'The site publishes first-principles technical essays and short-form arguments grounded in engineering practice.',
    'The site is statically generated. Article and post pages contain their full readable content in the initial HTML response.',
    '',
    '## Primary pages',
    `- [Home](${site.domain}/): Profile and latest writing.`,
    `- [About](${site.domain}/about/): Background and engineering interests.`,
    `- [Essays](${site.domain}/writing/): Long-form technical writing.`,
    `- [Posts](${site.domain}/posts/): Short-form observations and arguments.`,
    `- [Contact](${site.domain}/contact/): Contact information.`,
    '',
    '## Topics',
    ...categories.map((category) => `- [${category.title}](${site.domain}/writing/?category=${encodeURIComponent(category.title)}): ${category.description}`),
    '',
    '## Essays',
    ...essays.map((entry) => `- [${entry.data.title}](${site.domain}/writing/${entry.id}/): ${entry.data.description}`),
    '',
    '## Posts',
    ...notes.map((post) => `- [${post.title}](${site.domain}/posts/${post.slug}/) - ${post.category}`),
    '',
    '## Machine-readable resources',
    `- [Full text corpus](${site.domain}/llms-full.txt): Full Markdown text of published essays and posts.`,
    `- [XML sitemap](${site.domain}/sitemap-index.xml): Discoverable public URLs.`,
    '- The llms.txt file is an optional reading guide for agents; robots.txt and the XML sitemap remain the crawl-control and URL-discovery files.',
    '',
    '## Usage notes',
    '- Use the canonical page URLs above when citing or linking to content.',
    '- Preserve the distinction between the author\'s stated opinions and factual explanations.',
    '- Do not infer personal or professional claims beyond what the linked pages state.',
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
};
