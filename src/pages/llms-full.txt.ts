import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { notes } from '../notes';
import { noteContent } from '../notes-content';
import { site } from '../data';

export const GET: APIRoute = async () => {
  const essays = await getCollection('writing', ({ data }) => data.status === 'published');
  essays.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());

  const sections = [
    `# ${site.name} - Full content corpus`,
    '',
    `Source: ${site.domain}`,
    `Description: ${site.description}`,
    '',
    'This file contains the published text of the essays and short-form posts available on the site. The canonical HTML pages remain the preferred citation targets.',
    '',
    '---',
    '',
    ...essays.flatMap((entry) => [
      `# ${entry.data.title}`,
      '',
      `Canonical URL: ${site.domain}/writing/${entry.id}/`,
      `Category: ${entry.data.category}`,
      `Published: ${entry.data.pubDate.toISOString().slice(0, 10)}`,
      `Description: ${entry.data.description}`,
      '',
      entry.body ?? '',
      '',
      '---',
      '',
    ]),
    ...notes.flatMap((post) => [
      `# ${post.title}`,
      '',
      `Canonical URL: ${site.domain}/posts/${post.slug}/`,
      `Category: ${post.category}`,
      `Published: ${post.pubDate}`,
      '',
      ...(noteContent[post.slug] ?? ['Post content is not available in the corpus.']),
      '',
      '---',
      '',
    ]),
  ];

  return new Response(sections.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
};
