# neerajkoul.com

An independent, content-led personal website for Neeraj Koul. Built with Astro, TypeScript, Markdown/MDX and designed for static deployment on Cloudflare Pages.

## Stack

- Astro 5 (static output)
- TypeScript
- Markdown content collection (MDX supported)
- Cloudflare Pages
- XML sitemap, crawler policy, article metadata and JSON-LD structured data
- Optional LLM reading index (`/llms.txt` and `/llms-full.txt`)
- Optional privacy-friendly GoatCounter site-visit counter

## Run locally

Requirements: Node.js 20.3+ (Node 22 LTS recommended) and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Astro.

## Build and preview

```bash
npm run check
npm run build
npm run preview
```

The production site is generated in `dist/`.

## Deploy to Cloudflare Pages

1. Create a GitHub repository and push this project.
2. In Cloudflare, open **Workers & Pages** and create a Pages project connected to that repository.
3. Use these build settings:
   - Framework preset: Astro (or configure manually)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Node.js version: 22 (set `NODE_VERSION=22` if the build environment does not pick it up automatically)
4. Deploy. Cloudflare Pages will build on every push to the production branch.
5. In the Pages project, add `neerajkoul.com` as a custom domain and follow Cloudflare's DNS instructions. Confirm domain ownership and HTTPS provisioning before announcing the site. Ensure the `www` host redirects to the canonical non-www host.

`wrangler.toml` is included for Cloudflare Pages configuration and Wrangler-based workflows.

## Before launch: required personalisation

Update `src/data.ts` before launch:

- `email`: add an address you actively monitor (or leave blank to hide the email CTA).
- `linkedin`: add your exact canonical profile URL (leave blank to omit the link).

Review all biographical and career statements before launch. Keep only details you are comfortable making public and can substantiate. No project case studies are listed until there is enough verified detail to describe them accurately.

## Editorial structure

The site separates two formats:

- **Essays** at `/writing/`: long-form pieces with technical depth, diagrams, code and references.
- **Posts** at `/posts/`: short-form observations and arguments, with filters using the same editorial categories.

Both formats use the same seven categories:

1. Systems & Performance
2. Data & Storage Systems
3. Distributed Systems & Architecture
4. AI Systems & Infrastructure
5. Software Economics
6. Engineering Judgement
7. Engineering Teams & Culture

Older `/notes/` URLs redirect to the corresponding `/posts/` URLs.

## Publishing an essay

Create a Markdown file under `src/content/writing/`, for example `my-next-essay.md`:

```yaml
---
title: "A precise, opinionated title"
description: "A concise description for search and social previews."
pubDate: 2026-12-01
category: "Distributed Systems & Architecture"
readingTime: "8 min read"
featured: false
status: published
tags: [systems, architecture]
---

Your essay begins here.
```

Allowed categories are defined in `src/content.config.ts`. Set `status: draft` to keep a piece out of the public site. Set `featured: true` to make it eligible for the homepage featured list.

## Publishing a post

Add the post metadata to `src/notes.ts` and its paragraph content to `src/notes-content.ts`. Use one of the seven shared categories above. The `/posts/` index and category filters are generated from this metadata.

## Importing posts and LinkedIn articles

The helper `scripts/import-content.py` converts source material into this site's existing content model. It uses only the Python standard library. Run it from the project root:

```bash
# Short post: first paragraph is the title; separate paragraphs with blank lines
python3 scripts/import-content.py post /path/to/post.txt \
  --category "AI Systems & Infrastructure" --date 2026-12-01 --dry-run

# Remove --dry-run to write src/notes.ts and src/notes-content.ts
python3 scripts/import-content.py post /path/to/post.txt \
  --category "AI Systems & Infrastructure" --date 2026-12-01

# Long-form article: try the public LinkedIn URL
python3 scripts/import-content.py article "https://www.linkedin.com/pulse/your-article-slug" \
  --category "AI Systems & Infrastructure" --tags "AI, agents, software" --dry-run

# If LinkedIn blocks anonymous access, save/export the article as HTML instead
python3 scripts/import-content.py article --html-file /path/to/linkedin-article.html \
  --category "AI Systems & Infrastructure" --tags "AI, agents, software"
```

For a text post, put the title in the first non-empty paragraph and separate body paragraphs with blank lines. For articles, the importer tries article JSON-LD and article/main HTML content; LinkedIn may require a saved HTML export if its public page cannot be fetched anonymously. Review imported HTML-derived content before publishing - extraction cannot guarantee every embedded image, caption, link, or code block is preserved. The helper refuses to overwrite an existing slug and supports `--dry-run` to preview changes. Use `--title`, `--slug`, `--date`, `--description`, `--featured`, or `--draft` to override article metadata as needed.

## Content structure

- `src/pages/` - routes and page composition (`/writing/` for essays, `/posts/` for short posts)
- `src/layouts/` - shared document shell, navigation and metadata
- `src/components/` - reusable content components
- `src/content/writing/` - Markdown/MDX essays
- `src/data.ts` - profile, selected experience and writing categories
- `src/styles/global.css` - design tokens, typography, layout and responsive rules
- `public/` - static assets, favicon and response headers
- `src/pages/robots.txt.ts` - generated crawler policy and sitemap declaration
- `src/pages/llms*.txt.ts` - generated machine-readable content indexes

## Search and AI crawler discovery

The site is statically generated, so article text and navigation links are present in the initial HTML rather than requiring a client-side application to render the content.

- `robots.txt` explicitly permits major search and AI crawlers and advertises the sitemap.
- `@astrojs/sitemap` generates `/sitemap-index.xml` at build time.
- Every page has a canonical URL, title, description, Open Graph and Twitter metadata.
- Essay and post pages publish `BlogPosting`, `BreadcrumbList`, `Person` and `WebSite` JSON-LD.
- `/llms.txt` provides a concise, generated index of the site.
- `/llms-full.txt` provides a generated text corpus of published essays and posts.

`llms.txt` is an emerging convention, not a search-engine indexing protocol or ranking signal. It does not replace crawlable HTML, `robots.txt`, the sitemap, or Search Console. Google says its Search systems do not use `llms.txt`; publish it as a convenience for agents that choose to read it, not as an SEO shortcut.

After deployment:

1. Add and verify the domain in [Google Search Console](https://search.google.com/search-console/about).
2. Submit `https://neerajkoul.com/sitemap-index.xml`.
3. Use URL Inspection on the homepage and a few representative essay and post URLs; request indexing where appropriate.
4. Add the domain to [Bing Webmaster Tools](https://www.bing.com/webmasters/about) and submit the same sitemap. This also helps discovery by services that use Bing's index.
5. Check that the deployed `robots.txt`, `sitemap-index.xml`, `llms.txt` and `llms-full.txt` return HTTP 200.

Allowing a crawler in `robots.txt` is permission, not a guarantee that it will crawl, index, cite or train on the content. The explicit crawler rules intentionally allow both search/retrieval and training-related access. In particular, `GPTBot` and `ClaudeBot` are training crawlers. `Google-Extended` is not a separate crawler; it is Google's control token for Gemini training and grounding in non-Search products, and it does not affect Google Search inclusion. If you want search/retrieval without model-training access, disallow `GPTBot`, `ClaudeBot` and `Google-Extended` while keeping `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User` and `Googlebot` allowed. These controls are independent; see the linked operator documentation before changing them.

## Visitor counter (optional)

The footer can display a site-wide visit count using [GoatCounter](https://www.goatcounter.com/). It is disabled until you configure it:

1. Create a GoatCounter site for `neerajkoul.com` and choose a site code.
2. Set the Cloudflare Pages build environment variable `PUBLIC_GOATCOUNTER_CODE` to that code (not the full URL and not an API key).
3. In GoatCounter site settings, enable **Allow adding visitor counts on your website**. This setting is off by default.
4. Redeploy. The footer will show the all-time site visit count; individual article visit counts are collected by GoatCounter as well.

The counter uses GoatCounter's public visit-count display. It reports session-based visits, not a guaranteed count of distinct human beings. Counts can be cached for up to four hours, so they are not a real-time live tally. The tracking script is not loaded at all when the environment variable is absent. The public site code is not a secret; never put a GoatCounter API key in a `PUBLIC_` variable.

## Design principles

- Editorial, restrained and typography-led
- No client-side framework or database for the initial release
- Content-first and statically generated
- Mobile responsive and reduced-motion aware
- No analytics or third-party tracking enabled by default; GoatCounter is opt-in

## Launch checklist

- [ ] Confirm domain registration and DNS access
- [ ] Add a public contact email if desired; the professional profile link is configured
- [ ] Review biography, dates and career descriptions
- [ ] Verify all claims in the essays and case-study outlines
- [ ] Review the contact page and professional profile links
- [ ] Run `npm run check` and `npm run build`
- [ ] Verify robots.txt, sitemap-index.xml, llms.txt and llms-full.txt on the deployed domain
- [ ] Verify domain in Google Search Console and Bing Webmaster Tools; submit sitemap
- [ ] If using GoatCounter, configure `PUBLIC_GOATCOUNTER_CODE` and enable public visitor counts
- [ ] Deploy preview and test mobile, navigation, metadata and sitemap
- [ ] Connect the custom domain and verify HTTPS
