"""Feeds come from anywhere (users add their own addresses): what a hostile one can send."""

import asyncio
import datetime as dt
import gzip

import httpx
import pytest

from app.providers import rss
from app.services import news


def _item(title: str = "Title", n: int = 0) -> str:
    return f"<item><title>{title}</title><link>https://example.com/{n}</link></item>"


def _feed(items: str, title: str = "Feed") -> bytes:
    return f"<rss><channel><title>{title}</title>{items}</channel></rss>".encode()


def _read(content: bytes, limit: int = 15, **headers: str) -> rss.Feed:
    async def go() -> rss.Feed:
        transport = httpx.MockTransport(
            lambda _: httpx.Response(200, headers=headers, stream=httpx.ByteStream(content))
        )
        async with httpx.AsyncClient(transport=transport) as client:
            return await rss.read(client, "https://example.com/feed", limit)

    return asyncio.run(go())


def test_a_feed_made_of_a_path_does_not_open_that_file(tmp_path):
    private = tmp_path / "private.xml"
    private.write_bytes(_feed(_item("a line of a private file")))
    with pytest.raises(rss.FeedError):
        _read(str(private).encode())


def test_a_small_answer_cannot_expand_without_end():
    bomb = gzip.compress(b"<rss>" + b" " * (20 * rss.MAX_BYTES))
    assert len(bomb) < 100_000
    with pytest.raises(rss.FeedError, match="too_large"):
        _read(bomb, **{"content-encoding": "gzip"})


def test_compressed_feeds_are_read_and_unknown_encodings_refused():
    assert _read(gzip.compress(_feed(_item("Zipped"))), **{"content-encoding": "gzip"}).entries[0]["title"] == "Zipped"
    with pytest.raises(rss.FeedError):
        _read(_feed(_item()), **{"content-encoding": "br"})


def test_only_short_texts_are_kept():
    feed = _read(_feed(_item("A" * 100_000), title="B" * 100_000))
    assert len(feed.title) == len(feed.entries[0]["title"]) == rss.MAX_TITLE


def test_the_items_nobody_reads_are_not_parsed():
    content = _feed("".join(_item(f"T{n}", n) for n in range(1000)))
    kept = rss._first_items(content, 30)
    assert kept.count(b"<item>") == 30 and kept.endswith(b"</channel></rss>")
    assert [e["title"] for e in _read(content).entries] == [f"T{n}" for n in range(15)]


def test_a_source_that_failed_is_asked_again_soon():
    now = dt.datetime(2026, 12, 26, 12, tzinfo=dt.UTC)
    before = now - dt.timedelta(minutes=5)
    assert news._is_stale(None, now)
    assert news._is_stale((before, "unavailable"), now)
    assert not news._is_stale((before, rss.Feed(None, None, None)), now)
