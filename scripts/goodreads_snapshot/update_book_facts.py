#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Collect public facts about every book in the Goodreads snapshot, for the reading charts.

For each book in astro/src/data/site-content/goodreads-snapshot.json this reads the book's
public Goodreads page (no sign-in, no key) and keeps: page count, year first published,
author, edition language, genres, and the average rating with its count. The result goes to
astro/src/data/book-facts.json, keyed by Goodreads book id.

Books already in the facts file are kept as they are, so a re-run only fetches new books
(use --refresh to fetch every book again). The file is written only once every fetch is
done; a book whose page cannot be read is reported and left out, not fatal.

Your own star ratings sit behind a Goodreads sign-in, so they are not collected here.

Goodreads answers many plain requests with an empty challenge page (HTTP 202) that only a
browser passes. When that happens, save the pages with a browser and pass --pages-dir: a
book whose <id>.html is in that folder is read from there instead of fetched.

Progress and errors go to stderr. Exit status: 0 updated, 1 failed (file untouched),
2 usage error, 130 interrupted.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path
from typing import TypedDict

# Every number on the site is written in Latin digits, whatever the language (a Bangla or Urdu
# title's "২" or "۲" becomes "2"), so the site's font needs no other digits.
LATIN_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹০১২৩৪৫৬৭৮৯", "0123456789" * 3)

REPO_ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT_PATH = REPO_ROOT / "astro/src/data/site-content/goodreads-snapshot.json"
FACTS_PATH = REPO_ROOT / "astro/src/data/book-facts.json"
BOOK_URL = "https://www.goodreads.com/book/show/{book_id}"
# Goodreads turns away more requests from clients that do not look like a browser.
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
    ),
    "Accept": "text/html",
    "Accept-Language": "en",
}
MAX_GENRES = 6
HTTP_ACCEPTED = 202
RETRY_WAITS_SECONDS = (5, 15, 45)

_NEXT_DATA = re.compile(
    r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', re.DOTALL
)
_BOOK_ID = re.compile(r"^(\d+)-")


class BookFacts(TypedDict):
    """What the charts need about one book."""

    title: str
    author: str
    pages: int | None
    published: int | None
    language: str
    genres: list[str]
    averageRating: float | None
    ratingsCount: int


class FactsError(Exception):
    """A failure that leaves the facts file untouched."""


def _log(message: str) -> None:
    """Progress and errors go to stderr; stdout stays free for data."""
    sys.stderr.write(f"[book-facts] {message}\n")


def _year(milliseconds: object) -> int | None:
    if not isinstance(milliseconds, int | float):
        return None
    return datetime.fromtimestamp(milliseconds / 1000, tz=UTC).year


def _dict(value: object) -> dict[str, object]:
    if not isinstance(value, dict):
        return {}
    return {str(key): item for key, item in value.items()}


def _list(value: object) -> list[object]:
    return list(value) if isinstance(value, list) else []


def _int_or_none(value: object) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def parse_book_page(page_html: str) -> BookFacts:
    """Read the facts out of a Goodreads book page's embedded data."""
    match = _NEXT_DATA.search(page_html)
    if match is None:
        message = "page has no embedded book data"
        raise FactsError(message)
    state = _dict(_dict(_dict(json.loads(match.group(1))).get("props")).get("pageProps"))
    apollo = _dict(state.get("apolloState"))

    book: dict[str, object] = {}
    for key, value in apollo.items():
        entry = _dict(value)
        if key.startswith("Book:") and entry.get("title"):
            book = entry
            break
    if not book:
        message = "page has no book entry"
        raise FactsError(message)

    work = _dict(apollo.get(str(_dict(book.get("work")).get("__ref", ""))))
    details = _dict(book.get("details"))
    work_details = _dict(work.get("details"))
    stats = _dict(work.get("stats"))

    contributor = _dict(book.get("primaryContributorEdge"))
    author_entry = _dict(apollo.get(str(_dict(contributor.get("node")).get("__ref", ""))))

    genres = [
        str(_dict(_dict(item).get("genre")).get("name", ""))
        for item in _list(book.get("bookGenres"))
    ]
    pages = details.get("numPages")
    average = stats.get("averageRating")
    count = stats.get("ratingsCount")

    return BookFacts(
        title=str(book.get("title", "")),
        author=str(author_entry.get("name", "")),
        pages=pages if isinstance(pages, int) and pages > 0 else None,
        published=_year(work_details.get("publicationTime"))
        or _year(details.get("publicationTime")),
        language=str(_dict(details.get("language")).get("name") or ""),
        genres=[genre for genre in genres if genre][:MAX_GENRES],
        averageRating=float(average) if isinstance(average, int | float) and average else None,
        ratingsCount=count if isinstance(count, int) else 0,
    )


def _fetch_once(book_id: str, timeout_seconds: int) -> str:
    request = urllib.request.Request(  # noqa: S310 - a fixed https Goodreads URL
        BOOK_URL.format(book_id=book_id), headers=HEADERS
    )
    with urllib.request.urlopen(request, timeout=timeout_seconds) as response:  # noqa: S310
        # Goodreads turns some requests away with an empty 202 ("try again later").
        if response.status == HTTP_ACCEPTED:
            return ""
        body = response.read()
        return body.decode("utf-8", errors="replace") if isinstance(body, bytes) else ""


def _fetch(book_id: str, timeout_seconds: int) -> str:
    """Fetch a book page, waiting and trying again while Goodreads turns it away."""
    for wait in RETRY_WAITS_SECONDS:
        page = _fetch_once(book_id, timeout_seconds)
        if _NEXT_DATA.search(page):
            return page
        time.sleep(wait)
    return _fetch_once(book_id, timeout_seconds)


def _book_ids() -> list[str]:
    snapshot = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    ids: list[str] = []
    for book in _list(_dict(snapshot).get("books")):
        match = _BOOK_ID.match(str(_dict(book).get("imageFileName", "")))
        if match and match.group(1) not in ids:
            ids.append(match.group(1))
    return ids


def _load_existing() -> dict[str, BookFacts]:
    if not FACTS_PATH.exists():
        return {}
    data = _dict(json.loads(FACTS_PATH.read_text(encoding="utf-8")))
    known: dict[str, BookFacts] = {}
    for key, value in _dict(data.get("books")).items():
        entry = _dict(value)
        average = entry.get("averageRating")
        known[key] = BookFacts(
            title=str(entry.get("title", "")),
            author=str(entry.get("author", "")),
            pages=_int_or_none(entry.get("pages")),
            published=_int_or_none(entry.get("published")),
            language=str(entry.get("language", "")),
            genres=[str(genre) for genre in _list(entry.get("genres"))],
            averageRating=float(average) if isinstance(average, int | float) else None,
            ratingsCount=_int_or_none(entry.get("ratingsCount")) or 0,
        )
    return known


def _write(books: dict[str, BookFacts]) -> None:
    payload = {"generatedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"), "books": books}
    text = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").translate(LATIN_DIGITS)
    with tempfile.NamedTemporaryFile(
        "w", encoding="utf-8", dir=FACTS_PATH.parent, delete=False, suffix=".tmp"
    ) as handle:
        handle.write(text)
    Path(handle.name).replace(FACTS_PATH)


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("--refresh", action="store_true", help="fetch every book again")
    parser.add_argument(
        "--delay-seconds", type=float, default=6.0, help="pause between requests (default 6)"
    )
    parser.add_argument("--timeout-seconds", type=int, default=20, help="per request (default 20)")
    parser.add_argument("--limit", type=int, default=0, help="fetch at most this many (0: all)")
    parser.add_argument(
        "--pages-dir",
        type=Path,
        help="read <book id>.html from this folder when it is there, instead of fetching",
    )
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    """Fetch the missing books' facts and write the facts file."""
    args = _parse_args(argv)
    try:
        ids = _book_ids()
        existing = {} if args.refresh else _load_existing()
    except (OSError, ValueError) as exc:
        _log(f"failed to read the snapshot or facts file: {exc}")
        return 1

    missing = [book_id for book_id in ids if book_id not in existing]
    if args.limit > 0:
        missing = missing[: args.limit]
    _log(f"{len(ids)} books, {len(existing)} known, fetching {len(missing)}")

    fetched: dict[str, BookFacts] = {}
    failed: list[str] = []
    for index, book_id in enumerate(missing, start=1):
        saved = args.pages_dir / f"{book_id}.html" if args.pages_dir else None
        try:
            if saved is not None and saved.exists():
                fetched[book_id] = parse_book_page(saved.read_text(encoding="utf-8"))
                continue
            fetched[book_id] = parse_book_page(_fetch(book_id, args.timeout_seconds))
            time.sleep(args.delay_seconds)
        except (OSError, urllib.error.URLError, TimeoutError, ValueError, FactsError) as exc:
            failed.append(book_id)
            _log(f"{book_id}: {exc}")
        finally:
            if index % 25 == 0:
                _log(f"{index}/{len(missing)}")

    books = {
        book_id: fetched.get(book_id) or existing[book_id]
        for book_id in ids
        if book_id in fetched or book_id in existing
    }
    try:
        _write(books)
    except OSError as exc:
        _log(f"failed to write {FACTS_PATH}: {exc}")
        return 1
    _log(f"wrote {len(books)} books to {FACTS_PATH.relative_to(REPO_ROOT)}")
    if failed:
        _log(f"{len(failed)} could not be read: {', '.join(failed)}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except KeyboardInterrupt:
        sys.exit(130)
