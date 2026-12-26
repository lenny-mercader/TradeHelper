"""RSS/Atom fetch (feedparser handles both formats and malformed XML).

Most financial news sites reject requests with no identifying User-Agent (curl's default gets a
plain 403). This is a normal RSS reader, not a browser impersonation, so the header names the app
honestly instead of spoofing a browser.

Feeds added by users are fetched with `public_only=True`: the server must not be usable to reach
addresses that are not on the public internet (localhost, the cloud provider's private network,
metadata services...). Every hop of a redirect is checked again, and the connection goes to the very
address that was checked: a name that changes its answer in between leads nowhere.
"""

import asyncio
import datetime as dt
import io
import ipaddress
import re
import socket
import threading
import zlib
from dataclasses import dataclass, field

import feedparser
import httpx

USER_AGENT = "TradeHelper-RSS-Reader/1.0 (+https://trade-helper-rho.vercel.app)"
TIMEOUT_S = 10
TOTAL_TIMEOUT_S = 25  # redirects included: a feed sent drop by drop must not hold on for ever
MAX_BYTES = 3_000_000  # larger than any real feed: stops a huge or endless download
MAX_REDIRECTS = 3
# What is kept of a text: a feed may put megabytes in a title, and hundreds of feeds are kept.
MAX_TITLE = 300
MAX_LINK = 2000
_NAT64 = ipaddress.ip_network("64:ff9b::/96")


class FeedError(Exception):
    """The feed could not be fetched or contained no readable entries."""


class UnsafeUrlError(FeedError):
    """The address is not an http(s) address on the public internet."""


@dataclass
class Feed:
    title: str | None
    # The site the feed belongs to (its <link>), when it gives one.
    link: str | None
    language: str | None
    entries: list[dict] = field(default_factory=list)


def is_web_url(url: str | None) -> bool:
    """http(s) only: a feed could hand us javascript: or data: links."""
    if not url or len(url) > MAX_LINK:
        return False
    try:
        parsed = httpx.URL(url)
    except httpx.InvalidURL:
        return False
    return parsed.scheme in ("http", "https") and bool(parsed.host)


def _is_public(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if not ip.is_global or ip.is_multicast:
        return False
    # IPv6 addresses that carry an IPv4 one, which a gateway would lead to.
    if isinstance(ip, ipaddress.IPv6Address):
        return ip not in _NAT64 and ip.sixtofour is None and ip.teredo is None
    return True


def check_address(url: str) -> httpx.URL:
    """Shape checks that need no network: http(s), a host name, the default ports, no login."""
    try:
        parsed = httpx.URL(url)
    except httpx.InvalidURL:
        raise UnsafeUrlError("invalid_url") from None
    if parsed.scheme not in ("http", "https") or not parsed.host:
        raise UnsafeUrlError("invalid_url")
    if parsed.userinfo or parsed.port not in (None, 80, 443):
        raise UnsafeUrlError("invalid_url")
    try:
        ip = ipaddress.ip_address(parsed.host)
    except ValueError:
        return parsed  # a host name: resolved and checked before connecting
    if not _is_public(ip):
        raise UnsafeUrlError("private_address")
    return parsed


async def _check_public(url: httpx.URL) -> str:
    """The address to connect to, once every one the name gives is known to be public."""
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(url.host, url.port or 443, type=socket.SOCK_STREAM)
    except OSError:
        raise FeedError("unknown_host") from None
    found = [ipaddress.ip_address(str(info[4][0]).split("%")[0]) for info in infos]
    if not found or not all(_is_public(ip) for ip in found):
        raise UnsafeUrlError("private_address")
    return str(min(found, key=lambda ip: ip.version))  # IPv4 first: not every host has IPv6


async def _body(response: httpx.Response) -> bytes:
    """The content, decompressed here: a few kilobytes can expand to gigabytes, so the size is limited
    while decompressing, not after."""
    encoding = response.headers.get("content-encoding", "identity").strip().lower()
    if encoding not in ("identity", "", "gzip", "x-gzip", "deflate"):
        raise FeedError("unknown_encoding")
    unzip = None if encoding in ("identity", "") else zlib.decompressobj(wbits=47)  # gzip or zlib
    body = bytearray()
    async for chunk in response.aiter_raw():
        try:
            body += unzip.decompress(chunk, MAX_BYTES + 1 - len(body)) if unzip else chunk
        except zlib.error:
            raise FeedError("unreadable") from None
        if len(body) > MAX_BYTES:
            raise FeedError("too_large")
    return bytes(body)


async def _download(client: httpx.AsyncClient, url: str, public_only: bool) -> bytes:
    current = check_address(url) if public_only else httpx.URL(url)
    for _ in range(MAX_REDIRECTS + 1):
        target, headers, extensions = current, {"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"}, {}
        if public_only:
            # The name still goes in the Host header and in the certificate check.
            target = current.copy_with(host=await _check_public(current))
            headers["Host"] = current.netloc.decode("ascii")
            extensions["sni_hostname"] = current.raw_host.decode("ascii")
            # Connections are pooled by address: never one opened for another name there.
            headers["Connection"] = "close"
        try:
            async with client.stream(
                "GET",
                target,
                headers=headers,
                extensions=extensions,
                timeout=TIMEOUT_S,
                follow_redirects=False,
            ) as response:
                if response.is_redirect and "location" in response.headers:
                    following = current.join(response.headers["location"])
                    current = check_address(str(following)) if public_only else following
                    continue
                response.raise_for_status()
                return await _body(response)
        except httpx.HTTPError as exc:
            raise FeedError(f"{type(exc).__name__}") from None
    raise FeedError("too_many_redirects")


def _text(value: str | None, most: int) -> str | None:
    text = (value or "").strip()
    return (text if len(text) <= most else text[: most - 1].rstrip() + "…") or None


def _entry_image(entry: feedparser.FeedParserDict) -> str | None:
    media = entry.get("media_content") or entry.get("media_thumbnail")
    if media and media[0].get("url"):
        return media[0]["url"]
    for enc in entry.get("links", []):
        if enc.get("rel") == "enclosure" and str(enc.get("type", "")).startswith("image/"):
            return enc.get("href")
    return None


def _entry_date(entry: feedparser.FeedParserDict) -> dt.datetime | None:
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if not parsed:
        return None
    return dt.datetime(*parsed[:6], tzinfo=dt.UTC)


_ITEM_END = re.compile(rb"</(?:\w+:)?(?:item|entry)\s*>", re.IGNORECASE)
_parsing = threading.Lock()


def _first_items(content: bytes, most: int) -> bytes:
    """The feed without the items past the first `most`: nobody reads them, and parsing thousands takes
    seconds."""
    ends = [m.end() for m in _ITEM_END.finditer(content)]
    return content if len(ends) <= most else content[: ends[most - 1]] + content[ends[-1] :]


def _parse(content: bytes, most: int) -> feedparser.FeedParserDict:
    """Always handed over as a file object: given bytes, feedparser first tries to open the file of that
    name, so a feed made of a path would have the server read its own files. Descriptions are not
    used: cleaning their HTML is what costs. One feed at a time, to leave the processor to the pages."""
    with _parsing:
        return feedparser.parse(
            io.BytesIO(_first_items(content, most)), sanitize_html=False, resolve_relative_uris=False
        )


async def read(
    client: httpx.AsyncClient, url: str, limit: int, *, public_only: bool = False
) -> Feed:
    """The feed's title, site and language, and up to `limit` entries: title, url,
    published_at (UTC or None), image_url (or None). Links that are not http(s) are dropped."""
    try:
        async with asyncio.timeout(TOTAL_TIMEOUT_S):
            content = await _download(client, url, public_only)
    except TimeoutError:
        raise FeedError("too_slow") from None
    parsed = await asyncio.to_thread(_parse, content, 3 * limit)  # the rest of the site goes on
    if parsed.bozo and not parsed.entries:
        raise FeedError("flux illisible")
    if not parsed.entries:
        raise FeedError("flux vide")

    entries = []
    for e in parsed.entries:
        title, link = _text(e.get("title"), MAX_TITLE) or "", e.get("link", "")
        if not title or not is_web_url(link):
            continue
        image = _entry_image(e)
        entries.append(
            {
                "title": title,
                "url": link,
                "published_at": _entry_date(e),
                "image_url": image if is_web_url(image) else None,
            }
        )
        if len(entries) == limit:
            break

    meta = parsed.get("feed", {})
    link = meta.get("link")
    language = (meta.get("language") or "").split("-")[0].lower()[:8] or None
    return Feed(
        title=_text(meta.get("title"), MAX_TITLE),
        link=link if is_web_url(link) else None,
        language=language,
        entries=entries,
    )


async def fetch(client: httpx.AsyncClient, url: str, limit: int) -> list[dict]:
    """Entries only, for the built-in sources."""
    return (await read(client, url, limit)).entries
