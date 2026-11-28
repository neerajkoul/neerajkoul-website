import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const writing = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/writing' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    category: z.enum([
      'The Physics of Computing',
      'Distributed Systems',
      'The Economics of Software',
      'AI Infrastructure',
      'Engineering Judgement',
      'Engineering Organisations',
    ]),
    readingTime: z.string().optional(),
    featured: z.boolean().default(false),
    status: z.enum(['published', 'draft']).default('published'),
    tags: z.array(z.string()).default([]),
    cover: z.string().optional(),
    sourceUrl: z.string().nullable().optional(),
    sourceImages: z.array(z.string()).default([]),
  }),
});

export const collections = { writing };
