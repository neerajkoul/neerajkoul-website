#!/usr/bin/env python3
"""Import a text post or LinkedIn article into this Astro site's content model.

No third-party Python packages are required. LinkedIn may block anonymous fetches;
when that happens, save/export the article as HTML and pass the HTML file instead.
"""
from __future__ import annotations

import argparse
import datetime as dt
import difflib
import html
import json
import re
import sys
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
NOTES = ROOT / "src/notes.ts"
NOTE_CONTENT = ROOT / "src/notes-content.ts"
WRITING = ROOT / "src/content/writing"
CATEGORIES = [
    "Systems & Performance",
    "Data & Storage Systems",
    "Distributed Systems & Architecture",
    "AI Systems & Infrastructure",
    "Software Economics",
    "Engineering Judgement",
    "Engineering Teams & Culture",
]


def slugify(value: str) -> str:
    value = value.lower().replace("&", " and ")
    value = re.sub(r"['’]", "", value)
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-")


def yaml_quote(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def clean_text(value: str) -> str:
    value = html.unescape(value).replace("\xa0", " ")
    value = re.sub(r"[ \t]+", " ", value)
    return value.strip()


def paragraphs_from_text(raw: str) -> tuple[str, list[str]]:
    raw = raw.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not raw:
        raise ValueError("The text file is empty")
    chunks = [re.sub(r"\n{3,}", "\n\n", p).strip() for p in re.split(r"\n\s*\n", raw)]
    chunks = [p for p in chunks if p]
    title = chunks.pop(0).lstrip("# ").strip()
    if not title:
        raise ValueError("The first non-empty line/block must be the post title")
    return title, chunks


class ArticleHTMLParser(HTMLParser):
    """Small dependency-free extractor for article-like HTML exports."""
    BLOCKS = {"p", "h1", "h2", "h3", "h4", "li", "blockquote", "pre"}
    SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "aside"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.skip_depth = 0
        self.scope_depth = 0
        self.in_scope = False
        self.blocks: list[str] = []
        self.current: list[str] = []
        self.current_tag: str | None = None
        self.current_depth = 0
        self.depth = 0
        self.found_article = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_d = dict(attrs)
        self.depth += 1
        if tag in self.SKIP:
            self.skip_depth += 1
            return
        if tag in {"article", "main"} and not self.in_scope:
            self.in_scope = True
            self.scope_depth = self.depth
            self.found_article = True
        if self.skip_depth or not self.in_scope:
            return
        if tag in self.BLOCKS:
            if self.current:
                self._flush()
            self.current_tag = tag
            self.current_depth = self.depth
        elif tag == "br" and self.current:
            self.current.append("\n")
        elif tag == "a" and self.current:
            href = attrs_d.get("href") or ""
            self.current.append("\x00A:" + href + "\x00")

    def handle_endtag(self, tag: str) -> None:
        if tag == "a" and self.current:
            self.current.append("\x00/A\x00")
        if tag in self.SKIP and self.skip_depth:
            self.skip_depth -= 1
        if self.skip_depth == 0 and self.in_scope and tag in self.BLOCKS and self.current_tag == tag:
            self._flush()
        if self.in_scope and self.depth == self.scope_depth and tag in {"article", "main"}:
            self.in_scope = False
        self.depth = max(0, self.depth - 1)

    def handle_data(self, data: str) -> None:
        if self.in_scope and not self.skip_depth and self.current_tag:
            self.current.append(data)

    def _flush(self) -> None:
        text = "".join(self.current)
        text = re.sub(r"\x00A:([^\x00]*)\x00(.*?)\x00/A\x00", lambda m: "[" + m.group(2) + "](" + m.group(1) + ")" if m.group(1).startswith(("http://", "https://")) else m.group(2), text)
        text = clean_text(text)
        if text:
            tag = self.current_tag or "p"
            if tag.startswith("h") and len(tag) == 2:
                text = "#" * max(2, int(tag[1])) + " " + text
            elif tag == "li":
                text = "- " + text
            elif tag == "blockquote":
                text = "> " + text
            elif tag == "pre":
                text = "```text\n" + text + "\n```"
            self.blocks.append(text)
        self.current = []
        self.current_tag = None


def walk_jsonld(obj: Any):
    if isinstance(obj, dict):
        yield obj
        for value in obj.values():
            yield from walk_jsonld(value)
    elif isinstance(obj, list):
        for value in obj:
            yield from walk_jsonld(value)


def extract_html(source: str) -> tuple[str | None, str | None, str | None, list[str]]:
    title = description = body = None
    # Extract JSON-LD article metadata/body first; it is often more reliable than page chrome.
    scripts = re.findall(r"<script[^>]+type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>", source, re.I | re.S)
    for script in scripts:
        try:
            data = json.loads(html.unescape(script))
        except Exception:
            continue
        for item in walk_jsonld(data):
            typ = item.get("@type", [])
            if isinstance(typ, str):
                typ = [typ]
            if any(t in {"Article", "NewsArticle", "BlogPosting", "SocialMediaPosting"} for t in typ):
                title = title or item.get("headline") or item.get("name")
                description = description or item.get("description")
                body = body or item.get("articleBody")
    if body:
        blocks = [clean_text(p) for p in re.split(r"\n\s*\n|(?<=[.!?])\s{2,}", body) if clean_text(p)]
        return title, description, body, blocks

    parser = ArticleHTMLParser()
    parser.feed(source)
    blocks = parser.blocks
    # A few LinkedIn export variants lack <article>/<main>; retry against body content.
    if not blocks:
        fallback = re.sub(r"<(script|style|nav|footer|header|aside)\b[^>]*>.*?</\1>", " ", source, flags=re.I | re.S)
        parser = ArticleHTMLParser()
        parser.in_scope = True
        parser.scope_depth = -1
        parser.feed(fallback)
        blocks = parser.blocks
    mt = re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)', source, re.I)
    md = re.search(r'<meta[^>]+property=["\']og:description["\'][^>]+content=["\']([^"\']+)', source, re.I)
    title = title or (html.unescape(mt.group(1)) if mt else None)
    description = description or (html.unescape(md.group(1)) if md else None)
    if not title:
        mt = re.search(r"<title[^>]*>(.*?)</title>", source, re.I | re.S)
        title = clean_text(re.sub(r"<[^>]+>", "", mt.group(1))) if mt else None
    return title, description, body, blocks


def fetch_url(url: str) -> str:
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (compatible; AstroContentImporter/1.0)",
        "Accept": "text/html,application/xhtml+xml",
    })
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            if response.status != 200:
                raise ValueError(f"LinkedIn returned HTTP {response.status}")
            return response.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError) as exc:
        raise ValueError(
            "Could not fetch the article URL. LinkedIn may require a login or block automated access. "
            "Save/export the article as HTML and rerun with --html-file. Original error: " + str(exc)
        ) from exc


def reading_time(blocks: list[str]) -> str:
    words = sum(len(re.findall(r"\b\w+\b", b)) for b in blocks)
    return f"{max(1, (words + 219) // 220)} min read"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="kind", required=True)
    post = sub.add_parser("post", help="Import a plain-text short post")
    post.add_argument("text_file", type=Path)
    article = sub.add_parser("article", help="Import a LinkedIn article URL or saved HTML")
    article.add_argument("url", nargs="?", help="Public LinkedIn article URL")
    article.add_argument("--html-file", type=Path, help="Saved LinkedIn article HTML export")
    for p in (post, article):
        p.add_argument("--title", help="Override title")
        p.add_argument("--category", choices=CATEGORIES, default="AI Systems & Infrastructure")
        p.add_argument("--date", default=dt.date.today().isoformat(), help="Publication date YYYY-MM-DD")
        p.add_argument("--slug", help="Override generated slug")
        p.add_argument("--dry-run", action="store_true", help="Print changes without writing files")
    article.add_argument("--description", help="Override generated description")
    article.add_argument("--tags", default="", help="Comma-separated tags")
    article.add_argument("--featured", action="store_true")
    article.add_argument("--draft", action="store_true")
    return parser.parse_args()


def write_or_diff(path: Path, old: str, new: str, dry_run: bool) -> None:
    if old == new:
        return
    if dry_run:
        sys.stdout.writelines(difflib.unified_diff(old.splitlines(True), new.splitlines(True), fromfile=str(path), tofile=str(path)))
    else:
        path.write_text(new, encoding="utf-8")
        print(f"Updated {path.relative_to(ROOT)}")


def import_post(args: argparse.Namespace) -> None:
    title, blocks = paragraphs_from_text(args.text_file.read_text(encoding="utf-8-sig"))
    title = args.title or title
    slug = args.slug or slugify(title)
    if not slug:
        raise ValueError("Could not create a URL slug")
    notes_old = NOTES.read_text(encoding="utf-8")
    content_old = NOTE_CONTENT.read_text(encoding="utf-8")
    if re.search(r"slug:\s*['\"]" + re.escape(slug) + r"['\"]", notes_old) or re.search(r"['\"]" + re.escape(slug) + r"['\"]\s*:", content_old):
        raise ValueError(f"Slug '{slug}' already exists. Choose another --slug; existing content was not changed.")
    meta = f'  {{ title: {json.dumps(title, ensure_ascii=False)}, category: {json.dumps(args.category, ensure_ascii=False)}, slug: {json.dumps(slug)}, pubDate: {json.dumps(args.date)} }},\n'
    notes_new = notes_old.replace("export const notes = [\n", "export const notes = [\n" + meta, 1)
    if notes_new == notes_old:
        raise ValueError("Could not find 'export const notes = [' in src/notes.ts")
    entries = "\n".join("    " + json.dumps(p, ensure_ascii=False) + "," for p in blocks)
    content_entry = f"  {json.dumps(slug)}: [\n{entries}\n  ],\n"
    close = content_old.rfind("};")
    if close < 0:
        raise ValueError("Could not find the end of noteContent in src/notes-content.ts")
    prefix = content_old[:close].rstrip()
    if prefix.endswith("]"):
        prefix += ","
    content_new = prefix + "\n" + content_entry + content_old[close:]
    write_or_diff(NOTES, notes_old, notes_new, args.dry_run)
    write_or_diff(NOTE_CONTENT, content_old, content_new, args.dry_run)
    print(f"Post: {title}\nSlug: {slug}\nURL: https://neerajkoul.com/posts/{slug}/")


def import_article(args: argparse.Namespace) -> None:
    if bool(args.url) == bool(args.html_file):
        raise ValueError("Provide exactly one LinkedIn URL or --html-file")
    source = args.html_file.read_text(encoding="utf-8", errors="replace") if args.html_file else fetch_url(args.url)
    title, extracted_description, _body, blocks = extract_html(source)
    title = args.title or title
    if not title:
        raise ValueError("Could not extract the article title. Supply --title.")
    if not blocks:
        raise ValueError("Could not extract article content. Use a saved HTML export or supply cleaner source HTML.")
    if blocks and blocks[0].lstrip("# ").strip().casefold() == title.casefold():
        blocks = blocks[1:]
    if not blocks:
        raise ValueError("The page contained a title but no article body")
    slug = args.slug or slugify(title)
    target = WRITING / f"{slug}.md"
    if target.exists():
        raise ValueError(f"{target.relative_to(ROOT)} already exists. Existing content was not changed.")
    description = args.description or extracted_description or next((b for b in blocks if not b.startswith("#")), title)
    description = clean_text(description)[:220]
    tags = [x.strip() for x in args.tags.split(",") if x.strip()]
    body = "\n\n".join(blocks).strip()
    frontmatter = (
        "---\n"
        f"title: {yaml_quote(title)}\n"
        f"description: {yaml_quote(description)}\n"
        f"pubDate: {args.date}\n"
        f"category: {yaml_quote(args.category)}\n"
        f"readingTime: {yaml_quote(reading_time(blocks))}\n"
        f"featured: {'true' if args.featured else 'false'}\n"
        f"status: {'draft' if args.draft else 'published'}\n"
        f"tags: [{', '.join(yaml_quote(t) for t in tags)}]\n"
        "---\n\n"
    )
    new = frontmatter + body + "\n"
    if args.dry_run:
        print("".join(difflib.unified_diff([], new.splitlines(True), fromfile="/dev/null", tofile=str(target))))
    else:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(new, encoding="utf-8")
        print(f"Created {target.relative_to(ROOT)}")
    print(f"Article: {title}\nSlug: {slug}\nURL: https://neerajkoul.com/writing/{slug}/")
    if args.url:
        print("Source URL:", args.url)


def main() -> int:
    args = parse_args()
    try:
        dt.date.fromisoformat(args.date)
        if args.kind == "post":
            import_post(args)
        else:
            import_article(args)
    except (OSError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
