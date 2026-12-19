"""Offline tests for the book facts collector: no request leaves the machine."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "goodreads_snapshot"))

import update_book_facts as facts


def _page(state: dict[str, object]) -> str:
    data = json.dumps({"props": {"pageProps": {"apolloState": state}}})
    return f'<html><script id="__NEXT_DATA__" type="application/json">{data}</script></html>'


STATE: dict[str, object] = {
    "Book:a": {
        "title": "The Daughter of Time",
        "work": {"__ref": "Work:w"},
        "primaryContributorEdge": {"node": {"__ref": "Contributor:c"}},
        "details": {
            "numPages": 206,
            "publicationTime": 817632000000,
            "language": {"name": "English"},
        },
        "bookGenres": [
            {"genre": {"name": g}} for g in ["Mystery", "Fiction", "a", "b", "c", "d", "e"]
        ],
    },
    "Work:w": {
        "details": {"publicationTime": -599587200000},
        "stats": {"averageRating": 3.88, "ratingsCount": 41401},
    },
    "Contributor:c": {"name": "Josephine Tey"},
}


class ParseBookPageTest(unittest.TestCase):
    def test_reads_the_facts_from_the_embedded_data(self) -> None:
        book = facts.parse_book_page(_page(STATE))
        self.assertEqual(book["title"], "The Daughter of Time")
        self.assertEqual(book["author"], "Josephine Tey")
        self.assertEqual(book["pages"], 206)
        # the work's first publication, not this edition's
        self.assertEqual(book["published"], 1951)
        self.assertEqual(book["language"], "English")
        self.assertEqual(len(book["genres"]), facts.MAX_GENRES)
        self.assertEqual(book["averageRating"], 3.88)
        self.assertEqual(book["ratingsCount"], 41401)

    def test_missing_numbers_become_none(self) -> None:
        state: dict[str, object] = {"Book:a": {"title": "Bare"}}
        book = facts.parse_book_page(_page(state))
        self.assertIsNone(book["pages"])
        self.assertIsNone(book["published"])
        self.assertIsNone(book["averageRating"])
        self.assertEqual(book["genres"], [])

    def test_a_page_without_data_is_an_error(self) -> None:
        with self.assertRaises(facts.FactsError):
            facts.parse_book_page("<html></html>")


if __name__ == "__main__":
    unittest.main()
