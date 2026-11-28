# neerajkoul.com

An independent, content-led personal website for Neeraj Koul. Built with Astro, TypeScript, Markdown/MDX and designed for static deployment on Cloudflare Pages.

## Stack

- Astro 5 (static output)
- TypeScript
- Markdown content collection (MDX supported)
- Cloudflare Pages
- Sitemap and basic Person structured data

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
5. In the Pages project, add `neerajkoul.com` as a custom domain and follow Cloudflare's DNS instructions. Confirm domain ownership and HTTPS provisioning before announcing the site.

`wrangler.toml` is included for Cloudflare Pages configuration and Wrangler-based workflows.

## Before launch: required personalisation

Update `src/data.ts` before launch:

- `email`: add an address you actively monitor (or leave blank to hide the email CTA).
- `linkedin`: add your exact canonical profile URL (leave blank to omit the link).

Review all biographical and career statements, particularly the descriptions of individual contributions. Keep only details you are comfortable making public and can substantiate. The engineering case studies are intentionally labelled as outlines until their technical details and outcomes are verified for publication.

## Publishing an essay

Create a Markdown file under `src/content/writing/`, for example `my-next-essay.md`:

```yaml
---
title: "A precise, opinionated title"
description: "A concise description for search and social previews."
pubDate: 2026-12-01
category: "Distributed Systems"
readingTime: "8 min read"
featured: false
status: published
tags: [systems, architecture]
---

Your essay begins here.
```

Allowed categories are defined in `src/content.config.ts`. Set `status: draft` to keep a piece out of the public site. Set `featured: true` to make it eligible for the homepage featured list.

## Content structure

- `src/pages/` - routes and page composition
- `src/layouts/` - shared document shell, navigation and metadata
- `src/components/` - reusable content components
- `src/content/writing/` - Markdown/MDX essays
- `src/data.ts` - profile, career outline, categories and case-study index
- `src/styles/global.css` - design tokens, typography, layout and responsive rules
- `public/` - static assets, favicon and robots.txt

## Design principles

- Editorial, restrained and typography-led
- No client-side framework or database for the initial release
- Content-first and statically generated
- Mobile responsive and reduced-motion aware
- No analytics or third-party tracking enabled by default

## Launch checklist

- [ ] Confirm domain registration and DNS access
- [ ] Replace placeholder email and LinkedIn URL
- [ ] Review biography, dates and career descriptions
- [ ] Verify all claims in the essays and case-study outlines
- [ ] Add a real contact route and professional profile links
- [ ] Run `npm run check` and `npm run build`
- [ ] Deploy preview and test mobile, navigation, metadata and sitemap
- [ ] Connect the custom domain and verify HTTPS
