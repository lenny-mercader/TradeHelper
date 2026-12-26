"""Financial news from RSS feeds, fetched concurrently and cached briefly in-process.

Visitors see the 5 historical sources (one feed each). Signed-in users can build their own
feed from themes x newspapers, plus one feed per stock (Yahoo Finance) and any RSS address.

No article is stored: the free Render instance can restart or sleep, losing the cache, which
just means the next request refetches. Each address is cached and retried independently, so
one slow or broken source never holds up the others.
"""

import asyncio
import datetime as dt
import hashlib
import re
from dataclasses import dataclass
from urllib.parse import quote, urlparse

import httpx

from app.providers.rss import Feed, FeedError, read
from app.schemas import NewsArticle, NewsFeed

CACHE_TTL = dt.timedelta(minutes=15)
FAILURE_TTL = dt.timedelta(minutes=2)  # a source that did not answer is asked again soon
# Fetched and cached once per address; the homepage (5) and the Actualité page (15) slice this.
MAX_CACHED_ARTICLES = 15
MAX_PARALLEL = 12
MAX_PARALLEL_ADDED = 8  # addresses typed by users, over the whole server

THEMES = ("markets", "us", "europe", "asia", "economy", "tech", "finance", "energy", "health", "crypto")


@dataclass(frozen=True)
class Source:
    id: str
    name: str
    site_url: str
    language: str
    # The feed shown to visitors and when no theme is chosen.
    main_feed: str
    # Feed address -> the themes it covers.
    feeds: dict[str, tuple[str, ...]]
    # Among the 5 sources shown to visitors.
    default: bool = False

    @property
    def themes(self) -> list[str]:
        covered = {t for themes in self.feeds.values() for t in themes}
        return [t for t in THEMES if t in covered]


def _cnbc(feed_id: int) -> str:
    return f"https://www.cnbc.com/id/{feed_id}/device/rss/rss.html"


def _dow_jones(name: str) -> str:
    return f"https://feeds.content.dowjones.io/public/rss/{name}"


def _ft(path: str) -> str:
    return f"https://www.ft.com/{path}?format=rss"


# Every address below was checked to serve recent articles (December 2026).
SOURCES = [
    Source(
        "cnbc",
        "CNBC",
        "https://www.cnbc.com",
        "en",
        _cnbc(100003114),
        {
            _cnbc(100003114): ("markets",),
            _cnbc(15837362): ("us",),
            _cnbc(19794221): ("europe",),
            _cnbc(19832390): ("asia",),
            _cnbc(20910258): ("economy",),
            _cnbc(19854910): ("tech",),
            _cnbc(10000664): ("finance",),
            _cnbc(19836768): ("energy",),
            _cnbc(10000108): ("health",),
        },
        default=True,
    ),
    Source(
        "marketwatch",
        "MarketWatch",
        "https://www.marketwatch.com",
        "en",
        "https://www.marketwatch.com/rss/topstories",
        {
            "https://www.marketwatch.com/rss/topstories": ("markets", "us"),
            _dow_jones("mw_bulletins"): ("markets",),
        },
        default=True,
    ),
    Source(
        "wsj",
        "Wall Street Journal",
        "https://www.wsj.com",
        "en",
        # feeds.a.dj.com stopped in January 2025: Dow Jones now serves the same feeds here.
        _dow_jones("RSSMarketsMain"),
        {
            _dow_jones("RSSMarketsMain"): ("markets",),
            _dow_jones("RSSUSnews"): ("us",),
            _dow_jones("RSSWorldNews"): ("europe", "asia"),
            _dow_jones("socialeconomyfeed"): ("economy",),
            _dow_jones("RSSWSJD"): ("tech",),
            _dow_jones("WSJcomUSBusiness"): ("us",),
        },
        default=True,
    ),
    Source(
        "bloomberg",
        "Bloomberg Markets",
        "https://www.bloomberg.com",
        "en",
        "https://feeds.bloomberg.com/markets/news.rss",
        {
            "https://feeds.bloomberg.com/markets/news.rss": ("markets",),
            "https://feeds.bloomberg.com/technology/news.rss": ("tech",),
            "https://feeds.bloomberg.com/economics/news.rss": ("economy",),
            "https://feeds.bloomberg.com/crypto/news.rss": ("crypto",),
        },
        default=True,
    ),
    Source(
        "investing",
        "Investing.com",
        "https://www.investing.com",
        "en",
        "https://www.investing.com/rss/news.rss",
        {
            "https://www.investing.com/rss/news_25.rss": ("markets",),
            "https://www.investing.com/rss/news_14.rss": ("economy",),
            "https://www.investing.com/rss/news_11.rss": ("energy",),
            "https://www.investing.com/rss/news_301.rss": ("crypto",),
        },
        default=True,
    ),
    Source(
        "ft",
        "Financial Times",
        "https://www.ft.com",
        "en",
        "https://www.ft.com/rss/home",
        {
            _ft("markets"): ("markets",),
            _ft("world/us"): ("us",),
            _ft("world/europe"): ("europe",),
            _ft("world/asia-pacific"): ("asia",),
            _ft("global-economy"): ("economy",),
            _ft("energy"): ("energy",),
            _ft("pharmaceuticals"): ("health",),
            _ft("cryptocurrencies"): ("crypto",),
        },
    ),
    Source(
        "seekingalpha",
        "Seeking Alpha",
        "https://seekingalpha.com",
        "en",
        "https://seekingalpha.com/market_currents.xml",
        {"https://seekingalpha.com/market_currents.xml": ("markets", "us")},
    ),
    Source(
        "nikkei",
        "Nikkei Asia",
        "https://asia.nikkei.com",
        "en",
        "https://asia.nikkei.com/rss/feed/nar",
        {"https://asia.nikkei.com/rss/feed/nar": ("asia",)},
    ),
    Source(
        "coindesk",
        "CoinDesk",
        "https://www.coindesk.com",
        "en",
        "https://www.coindesk.com/arc/outboundfeeds/rss/",
        {"https://www.coindesk.com/arc/outboundfeeds/rss/": ("crypto",)},
    ),
    Source(
        "cointelegraph",
        "Cointelegraph",
        "https://cointelegraph.com",
        "en",
        "https://cointelegraph.com/rss",
        {"https://cointelegraph.com/rss": ("crypto",)},
    ),
    Source(
        "lemonde",
        "Le Monde Économie",
        "https://www.lemonde.fr/economie/",
        "fr",
        "https://www.lemonde.fr/economie/rss_full.xml",
        {"https://www.lemonde.fr/economie/rss_full.xml": ("economy", "europe")},
    ),
    Source(
        "lefigaro",
        "Le Figaro Économie",
        "https://www.lefigaro.fr/economie",
        "fr",
        "https://www.lefigaro.fr/rss/figaro_economie.xml",
        {"https://www.lefigaro.fr/rss/figaro_economie.xml": ("economy", "europe")},
    ),
]
SOURCES_BY_ID = {s.id: s for s in SOURCES}


def logo_url(site_url: str) -> str:
    domain = urlparse(site_url).netloc
    return f"https://www.google.com/s2/favicons?domain={domain}&sz=64"


def stock_feed_url(symbol: str) -> str:
    return f"https://feeds.finance.yahoo.com/rss/2.0/headline?s={quote(symbol)}&region=US&lang=en-US"


def custom_feed_id(url: str) -> str:
    return "feed-" + hashlib.sha256(url.encode()).hexdigest()[:12]


# Process-wide cache: {address: (fetched_at, Feed or error code)}. Lost on restart.
_cache: dict[str, tuple[dt.datetime, Feed | str]] = {}
MAX_CACHED_FEEDS = 500  # users add addresses of their own: the oldest leave


def _keep(url: str, at: dt.datetime, feed: Feed | str) -> None:
    _cache.pop(url, None)
    _cache[url] = (at, feed)
    while len(_cache) > MAX_CACHED_FEEDS:
        _cache.pop(next(iter(_cache)))


_added = asyncio.Semaphore(MAX_PARALLEL_ADDED)


async def _refresh(
    client: httpx.AsyncClient, limiter: asyncio.Semaphore, url: str, public_only: bool
) -> Feed | str:
    async with _added if public_only else limiter:
        try:
            return await read(client, url, MAX_CACHED_ARTICLES, public_only=public_only)
        except FeedError as exc:
            return str(exc) or "unavailable"


def _is_stale(hit: tuple[dt.datetime, Feed | str] | None, now: dt.datetime) -> bool:
    return hit is None or now - hit[0] > (CACHE_TTL if isinstance(hit[1], Feed) else FAILURE_TTL)


async def _feeds(urls: set[str], public_only: set[str] = frozenset()) -> dict[str, Feed | str]:
    """Each address's feed (or why it failed), refreshing cache entries older than CACHE_TTL.

    `public_only`: addresses typed by users, fetched with the private-network checks."""
    now = dt.datetime.now(dt.UTC)
    stale = [u for u in urls if _is_stale(_cache.get(u), now)]
    if stale:
        limiter = asyncio.Semaphore(MAX_PARALLEL)
        async with httpx.AsyncClient() as client:
            fresh = await asyncio.gather(
                *(_refresh(client, limiter, u, u in public_only) for u in stale)
            )
        for url, feed in zip(stale, fresh, strict=True):
            previous = _cache.get(url)
            # A transient failure keeps the previous (stale but non-empty) result when one exists.
            if isinstance(feed, str) and previous and isinstance(previous[1], Feed):
                continue
            _keep(url, now, feed)
    return {u: _cache[u][1] if u in _cache else "unavailable" for u in urls}


def _articles(feeds: list[Feed], limit: int) -> list[NewsArticle]:
    """Newest first across several feeds, each article once."""
    seen: set[str] = set()
    merged = []
    for feed in feeds:
        for entry in feed.entries:
            if entry["url"] not in seen:
                seen.add(entry["url"])
                merged.append(entry)
    oldest = dt.datetime.min.replace(tzinfo=dt.UTC)
    merged.sort(key=lambda e: e["published_at"] or oldest, reverse=True)
    return [NewsArticle(**e) for e in merged[:limit]]


def _row(
    id: str,
    name: str,
    site_url: str,
    language: str | None,
    results: list[Feed | str],
    limit: int,
    kind: str,
) -> NewsFeed:
    ok = [r for r in results if isinstance(r, Feed)]
    return NewsFeed(
        id=id,
        name=name,
        site_url=site_url,
        logo_url=logo_url(site_url),
        language=language,
        kind=kind,
        articles=_articles(ok, limit),
        # Only when nothing could be read: one broken theme feed doesn't hide the others.
        error=None if ok else "Source indisponible",
    )


async def get_news(limit: int) -> list[NewsFeed]:
    """The 5 historical sources, as shown to visitors."""
    sources = [s for s in SOURCES if s.default]
    feeds = await _feeds({s.main_feed for s in sources})
    return [
        _row(s.id, s.name, s.site_url, s.language, [feeds[s.main_feed]], limit, "source")
        for s in sources
    ]


def source_feeds(source: Source, themes: list[str]) -> list[str]:
    """The source's addresses for the chosen themes; its main feed when no theme is chosen."""
    if not themes:
        return [source.main_feed]
    return [url for url, covered in source.feeds.items() if set(covered) & set(themes)]


@dataclass
class Choices:
    themes: list[str]
    sources: list[str]
    symbols: list[tuple[str, str | None]]  # (symbol, company name)
    feeds: list[dict]  # {"url", "name", "site_url", "language"}


async def get_personal_news(choices: Choices, limit: int) -> list[NewsFeed]:
    """One row per chosen newspaper (its articles on the chosen themes), then per stock, then
    per added feed. No newspaper chosen means all of them; no theme means their main feed.
    Newspapers with nothing on the chosen themes are left out."""
    sources = [SOURCES_BY_ID[i] for i in choices.sources if i in SOURCES_BY_ID] or SOURCES
    wanted = {s.id: source_feeds(s, choices.themes) for s in sources}
    stock_urls = {symbol: stock_feed_url(symbol) for symbol, _ in choices.symbols}
    custom_urls = {f["url"] for f in choices.feeds}
    feeds = await _feeds(
        {u for urls in wanted.values() for u in urls} | set(stock_urls.values()) | custom_urls,
        public_only=custom_urls,
    )

    rows = [
        _row(s.id, s.name, s.site_url, s.language, [feeds[u] for u in wanted[s.id]], limit, "source")
        for s in sources
        if wanted[s.id]
    ]
    rows += [
        _row(
            f"stock-{symbol}",
            f"{symbol} · {name}" if name else symbol,
            f"https://finance.yahoo.com/quote/{quote(symbol)}",
            "en",
            [feeds[stock_urls[symbol]]],
            limit,
            "stock",
        )
        for symbol, name in choices.symbols
    ]
    rows += [
        _row(
            custom_feed_id(f["url"]),
            f["name"],
            f.get("site_url") or f["url"],
            f.get("language"),
            [feeds[f["url"]]],
            limit,
            "custom",
        )
        for f in choices.feeds
    ]
    return rows


async def inspect_feed(url: str) -> Feed:
    """Read an address typed by a user (public internet only). Raises FeedError."""
    async with _added, httpx.AsyncClient() as client:
        feed = await read(client, url, MAX_CACHED_ARTICLES, public_only=True)
    _keep(url, dt.datetime.now(dt.UTC), feed)
    return feed


_NAME_SUFFIXES = {"inc", "corp", "corporation", "co", "company", "ltd", "plc", "sa", "ag", "nv", "se", "group", "holdings", "class", "the"}
# First words too common to name a company on their own ("Bank of America", "General Motors").
_GENERIC = {"bank", "general", "american", "united", "first", "national", "international", "global", "new", "royal"}


def name_keys(symbol: str, name: str | None) -> list[str]:
    """Words a headline about this stock is expected to contain: its symbol and company name."""
    keys = [symbol.split(".")[0].split("-")[0]]
    if name:
        words = [w for w in re.split(r"[^\w&'-]+", name) if w and w.lower().strip(".") not in _NAME_SUFFIXES]
        if words:
            if words[0].lower() not in _GENERIC:
                keys.append(words[0])  # "Apple", "Nvidia", "Microsoft"
            if len(words) > 1:
                n = 3 if words[1].lower() in ("of", "and", "&") and len(words) > 2 else 2
                keys.append(" ".join(words[:n]))  # "Eli Lilly", "Bank of America"
    return [k for k in keys if len(k) >= 2]


def about(title: str, keys: list[str]) -> bool:
    """Whether a headline names the stock (whole words, any case)."""
    return any(re.search(rf"(?<!\w){re.escape(k)}(?!\w)", title, re.IGNORECASE) for k in keys)


async def get_stock_news(symbol: str, name: str | None, limit: int) -> list[NewsArticle]:
    """Latest headlines that name the stock, from Yahoo Finance's feed for it (which mixes in
    general market news); empty when unavailable."""
    url = stock_feed_url(symbol)
    feed = (await _feeds({url}))[url]
    if not isinstance(feed, Feed):
        return []
    keys = name_keys(symbol, name)
    return [a for a in _articles([feed], MAX_CACHED_ARTICLES) if about(a.title, keys)][:limit]
