"""RSS reading and the news choices (no database, no network: fake HTTP transport)."""

import asyncio
import datetime as dt
import ipaddress

import httpx
import pytest

from app.providers import rss
from app.services import news

RSS = """<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>Example News</title><link>https://example.com/</link><language>fr-FR</language>
  <item><title>Good</title><link>https://example.com/a</link>
    <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate></item>
  <item><title>Script</title><link>javascript:alert(1)</link></item>
  <item><title>Data</title><link>data:text/html,hi</link></item>
  <item><title></title><link>https://example.com/untitled</link></item>
  <item><title>Old</title><link>https://example.com/b</link>
    <pubDate>Sun, 13 Dec 2026 10:00:00 GMT</pubDate></item>
</channel></rss>"""


def run(coro):
    return asyncio.run(coro)


def answer(content: bytes) -> httpx.Response:
    """As from the network: to be read piece by piece."""
    return httpx.Response(200, stream=httpx.ByteStream(content))


def client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def fake_dns(monkeypatch, table: dict[str, str]):
    """Resolve host names from `table` instead of the network, with the real IP checks."""

    async def check(url: httpx.URL) -> str:
        if not ipaddress.ip_address(table[url.host]).is_global:
            raise rss.UnsafeUrlError("private_address")
        return table[url.host]

    monkeypatch.setattr(rss, "_check_public", check)


# --- addresses ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        "ftp://example.com/feed",
        "file:///etc/passwd",
        "https://user:pass@example.com/feed",
        "https://example.com:8080/feed",
        "not a url",
        "https:///nohost",
    ],
)
def test_addresses_that_are_not_plain_web_addresses_are_refused(url):
    with pytest.raises(rss.UnsafeUrlError, match="invalid_url"):
        rss.check_address(url)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://10.0.0.5/feed",
        "http://169.254.169.254/latest/meta-data/",
        "http://192.168.1.1/",
        "http://[::1]/",
        "http://0.0.0.0/",
        "http://224.0.0.1/",
        "http://[64:ff9b::7f00:1]/",
        "http://[2002:7f00:1::]/",
    ],
)
def test_private_ip_addresses_are_refused(url):
    with pytest.raises(rss.UnsafeUrlError, match="private_address"):
        rss.check_address(url)


def test_a_host_name_resolving_to_this_machine_is_refused():
    with pytest.raises(rss.UnsafeUrlError, match="private_address"):
        run(rss._check_public(httpx.URL("http://localhost/feed")))


def test_public_addresses_pass_the_shape_check():
    assert rss.check_address("https://example.com/rss").host == "example.com"
    assert rss.check_address("http://8.8.8.8/rss").host == "8.8.8.8"


# --- reading --------------------------------------------------------------------------------


def test_reading_keeps_web_links_only_and_gives_name_site_and_language():
    feed = run(
        rss.read(client(lambda r: answer(RSS.encode())), "https://example.com/rss", 10)
    )
    assert feed.title == "Example News"
    assert feed.link == "https://example.com/"
    assert feed.language == "fr"
    assert [e["title"] for e in feed.entries] == ["Good", "Old"]


def test_a_redirect_to_a_private_address_is_refused(monkeypatch):
    fake_dns(monkeypatch, {"news.example": "93.184.216.34", "inside.example": "10.1.2.3"})

    def handler(request):
        if request.headers["host"] == "news.example":
            return httpx.Response(302, headers={"location": "http://inside.example/secret"})
        return answer(RSS.encode())

    with pytest.raises(rss.UnsafeUrlError):
        run(rss.read(client(handler), "https://news.example/rss", 10, public_only=True))


def test_a_redirect_to_a_public_address_is_followed(monkeypatch):
    fake_dns(monkeypatch, {"old.example": "93.184.216.34", "new.example": "93.184.216.35"})

    def handler(request):
        if request.headers["host"] == "old.example":
            return httpx.Response(301, headers={"location": "https://new.example/rss"})
        return answer(RSS.encode())

    feed = run(rss.read(client(handler), "https://old.example/rss", 10, public_only=True))
    assert len(feed.entries) == 2


def test_the_connection_goes_to_the_address_that_was_checked(monkeypatch):
    """A name answering a public address, then a private one, must not lead inside."""
    answers = iter(["93.184.216.34", "127.0.0.1"])
    asked = []

    async def resolve(self, host, port, **_):
        return [(2, 1, 6, "", (next(answers), port))]

    monkeypatch.setattr(asyncio.BaseEventLoop, "getaddrinfo", resolve)

    def handler(request):
        asked.append(request)
        return answer(RSS.encode())

    run(rss.read(client(handler), "https://rebind.example/rss", 10, public_only=True))
    assert [r.url.host for r in asked] == ["93.184.216.34"]
    assert asked[0].headers["host"] == "rebind.example"
    assert asked[0].extensions["sni_hostname"] == "rebind.example"  # the certificate is checked for it


def test_a_feed_sent_drop_by_drop_is_given_up(monkeypatch):
    monkeypatch.setattr(rss, "TOTAL_TIMEOUT_S", 0.05)

    async def handler(request):
        await asyncio.sleep(5)
        return answer(RSS.encode())

    with pytest.raises(rss.FeedError, match="too_slow"):
        run(rss.read(client(handler), "https://example.com/slow", 10))


def test_endless_redirects_stop():
    def handler(request):
        return httpx.Response(302, headers={"location": str(request.url)})

    with pytest.raises(rss.FeedError, match="too_many_redirects"):
        run(rss.read(client(handler), "https://example.com/loop", 10))


def test_a_huge_answer_is_cut_off():
    def handler(request):
        return answer(b"x" * (rss.MAX_BYTES + 1))

    with pytest.raises(rss.FeedError, match="too_large"):
        run(rss.read(client(handler), "https://example.com/big", 10))


def test_a_page_that_is_not_a_feed_is_an_error():
    def handler(request):
        return answer(b"<html><body>Hello</body></html>")

    with pytest.raises(rss.FeedError):
        run(rss.read(client(handler), "https://example.com/", 10))


# --- choosing -------------------------------------------------------------------------------


def test_every_source_has_its_main_feed_and_known_themes():
    assert sum(s.default for s in news.SOURCES) == 5
    for source in news.SOURCES:
        assert set(source.themes) <= set(news.THEMES)
        assert source.themes, source.id


def test_a_newspaper_gives_its_feeds_for_the_chosen_themes_or_its_main_feed():
    cnbc = news.SOURCES_BY_ID["cnbc"]
    assert news.source_feeds(cnbc, []) == [cnbc.main_feed]
    assert len(news.source_feeds(cnbc, ["tech", "energy"])) == 2
    assert news.source_feeds(news.SOURCES_BY_ID["coindesk"], ["tech"]) == []


def test_articles_of_several_feeds_are_merged_newest_first_without_duplicates():
    def entry(url, day):
        return {
            "title": url,
            "url": url,
            "published_at": dt.datetime(2026, 12, day, tzinfo=dt.UTC) if day else None,
            "image_url": None,
        }

    a = rss.Feed("A", None, "en", [entry("x", 10), entry("y", 12)])
    b = rss.Feed("B", None, "en", [entry("y", 12), entry("z", 11), entry("undated", None)])
    assert [x.url for x in news._articles([a, b], 10)] == ["y", "z", "x", "undated"]
    assert len(news._articles([a, b], 2)) == 2


def test_personal_rows_come_in_order_newspapers_stocks_then_added_feeds(monkeypatch):
    async def fake_feeds(urls, public_only=frozenset()):
        return {u: "unavailable" if "broken" in u else rss.Feed(None, None, "en", []) for u in urls}

    monkeypatch.setattr(news, "_feeds", fake_feeds)
    choices = news.Choices(
        themes=["crypto"],
        sources=["cnbc", "coindesk", "bloomberg"],
        symbols=[("AAPL", "Apple Inc."), ("MC.PA", None)],
        feeds=[{"url": "https://broken.example/rss", "name": "Mine", "site_url": None, "language": None}],
    )
    rows = run(news.get_personal_news(choices, 15))
    # CNBC has no crypto feed: left out.
    assert [r.id for r in rows] == [
        "coindesk",
        "bloomberg",
        "stock-AAPL",
        "stock-MC.PA",
        news.custom_feed_id("https://broken.example/rss"),
    ]
    assert rows[2].name == "AAPL · Apple Inc."
    assert [r.kind for r in rows] == ["source", "source", "stock", "stock", "custom"]
    assert rows[-1].error and rows[0].error is None
