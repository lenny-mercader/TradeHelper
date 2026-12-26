import datetime as dt
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

PRICE = Numeric(18, 6)


class Base(DeclarativeBase):
    pass


class Instrument(Base):
    """Any stock/ETF the app knows: the US catalog (Massive) plus whatever was opened via Yahoo.

    `symbol` uses Yahoo's format everywhere (AAPL, BRK-B, MC.PA, 7203.T).
    `currency` is the major unit (GBP, not GBp): prices are normalised when stored.
    """

    __tablename__ = "instruments"

    symbol: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str | None] = mapped_column(String(256))
    exchange: Mapped[str | None] = mapped_column(String(64))
    currency: Mapped[str | None] = mapped_column(String(8))
    type: Mapped[str | None] = mapped_column(String(16))
    # Listed in the Massive US catalog (covered by the daily grouped snapshot).
    is_us: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    history_loaded_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # Last day an update was attempted (at most one provider call per day per symbol).
    # Non-null means the instrument has been opened at least once: the nightly job keeps it fresh.
    history_checked_on: Mapped[dt.date | None] = mapped_column(Date)
    # Curated Yahoo fields for the stock page's profile tabs (see providers/yahoo.PROFILE_FIELDS).
    # Loaded once and never auto-refreshed (fundamentals change slowly; see services/instruments).
    profile: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    profile_loaded_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # Next earnings and dividend dates (Yahoo), fetched by the daily job: see services/calendar.
    calendar: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    calendar_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # Country of the company (English names, like Yahoo profiles): its listing's for stocks outside
    # the US (world job), its home listing's for a US depositary receipt matched to one.
    country: Mapped[str | None] = mapped_column(String(64))
    # A US depositary receipt (ADRC) whose company the world job lists on its home exchange: that
    # listing. The catalogue and the maps then show the company once, on its home exchange.
    home_symbol: Mapped[str | None] = mapped_column(String(32), index=True)


class WatchlistItem(Base):
    """One symbol in one user's watchlist. `user_id` is the Clerk user id (no local user table)."""

    __tablename__ = "watchlist_items"

    user_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    symbol: Mapped[str] = mapped_column(
        String(32), ForeignKey("instruments.symbol", ondelete="CASCADE"), primary_key=True
    )
    added_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # Capped at 5 per user (enforced in app code, see routers/watchlist.py).
    favorite: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    favorited_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class NewsPreference(Base):
    """What one user reads on the news page. `user_id` is the Clerk user id.

    Lists in JSON (small, always read and written whole): theme ids, newspaper ids, stock
    symbols, and added feeds as {url, name, site_url, language}. Limits are in routers/news.py.
    """

    __tablename__ = "news_preferences"

    user_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    themes: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    sources: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    symbols: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    feeds: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default="[]")
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


MONEY = Numeric(18, 2)


class UserSettings(Base):
    """What belongs to the account rather than to one portfolio. `user_id` is the Clerk user id."""

    __tablename__ = "user_settings"

    user_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    # Pro mode, unlocked once the user has passed the awareness quiz (services/profile.py).
    pro_unlocked: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Where triggered price alerts are e-mailed (the Clerk account's primary address, copied when
    # the user opts in); null: no e-mail.
    alert_email: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Portfolio(Base):
    """One of a user's paper-trading portfolios (fictitious money, EUR)."""

    __tablename__ = "portfolios"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("user_settings.user_id", ondelete="CASCADE"), index=True
    )
    # Null for the one everybody starts with: the site words it in the user's language.
    name: Mapped[str | None] = mapped_column(String(60))
    initial_cash: Mapped[Decimal] = mapped_column(MONEY)
    # Settled cash: pending buy orders don't reduce it, they reserve part of it (Order.reserved).
    cash: Mapped[Decimal] = mapped_column(MONEY)
    # Creation or last reset: performance and the value chart start that day.
    started_on: Mapped[dt.date] = mapped_column(Date)
    # Open to the user's AI assistants (mcp_server.py): they see it and trade in it.
    mcp: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Order(Base):
    """A paper-trading order. Prices are in the instrument's currency, amounts in EUR.

    Only sessions strictly after `placed_on` can fill it (no trading on a price already known).
    `ref_open` is the stored open of the fill day at fill time: if a split later rescales the
    split-adjusted history, comparing it with the new open of that day gives the split ratio.
    (The open, not the close: the stored bar of a session in progress has a provisional close.)
    """

    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    portfolio_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("portfolios.id", ondelete="CASCADE"), index=True
    )
    symbol: Mapped[str] = mapped_column(String(32), ForeignKey("instruments.symbol"))
    side: Mapped[str] = mapped_column(String(5))  # buy | sell | short | cover (short selling, pro)
    type: Mapped[str] = mapped_column(String(8))  # market | limit | stop (stop: sell only)
    # Whole shares for stocks; up to 8 decimals for cryptocurrencies (see services/trading).
    quantity: Mapped[Decimal] = mapped_column(Numeric(24, 8))
    # Limit price (limit orders) or trigger price (stop orders); null for market orders.
    price: Mapped[Decimal | None] = mapped_column(PRICE)
    status: Mapped[str] = mapped_column(String(10), index=True)  # pending|filled|cancelled|rejected
    placed_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    placed_on: Mapped[dt.date] = mapped_column(Date)
    # Buy orders: cash set aside while pending (estimated cost in EUR).
    reserved: Mapped[Decimal | None] = mapped_column(MONEY)
    filled_on: Mapped[dt.date | None] = mapped_column(Date)
    fill_price: Mapped[Decimal | None] = mapped_column(PRICE)
    # Total amount in EUR at the fill day's exchange rate.
    fill_amount: Mapped[Decimal | None] = mapped_column(MONEY)
    ref_open: Mapped[Decimal | None] = mapped_column(PRICE)
    closed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # Simulated brokerage fee in EUR, paid on top of a buy and out of a sell (null before fees).
    fee: Mapped[Decimal | None] = mapped_column(MONEY)
    # Why the trader placed it, in their own words: their trading journal.
    note: Mapped[str | None] = mapped_column(String(280))
    # Why it was rejected (or cancelled by the system), shown to the user.
    reason: Mapped[str | None] = mapped_column(String(160))
    # A buy's exits, in the instrument's currency: once it fills they become two sells (a stop
    # and a limit) with `parent_id` set, and the first of them to fill cancels the other.
    stop_loss: Mapped[Decimal | None] = mapped_column(PRICE)
    take_profit: Mapped[Decimal | None] = mapped_column(PRICE)
    parent_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("orders.id", ondelete="CASCADE"))


class DailyPrice(Base):
    """End-of-day bar in the instrument's currency, split-adjusted (not dividend-adjusted).

    Yahoo only serves split-adjusted closes, so a split triggers a full reload of the history.
    """

    __tablename__ = "daily_prices"

    symbol: Mapped[str] = mapped_column(String(32), primary_key=True)
    date: Mapped[dt.date] = mapped_column(Date, primary_key=True)
    open: Mapped[Decimal] = mapped_column(PRICE)
    high: Mapped[Decimal] = mapped_column(PRICE)
    low: Mapped[Decimal] = mapped_column(PRICE)
    close: Mapped[Decimal] = mapped_column(PRICE)
    volume: Mapped[int] = mapped_column(BigInteger)


class UsSnapshot(Base):
    """Latest end-of-day bar of every US ticker (one Massive grouped call), replaced daily."""

    __tablename__ = "us_snapshot"

    symbol: Mapped[str] = mapped_column(String(32), primary_key=True)
    date: Mapped[dt.date] = mapped_column(Date)
    open: Mapped[Decimal] = mapped_column(PRICE)
    high: Mapped[Decimal] = mapped_column(PRICE)
    low: Mapped[Decimal] = mapped_column(PRICE)
    close: Mapped[Decimal] = mapped_column(PRICE)
    volume: Mapped[int] = mapped_column(BigInteger)
    prev_close: Mapped[Decimal | None] = mapped_column(PRICE)
    # Split executed since the previous session: close vs prev_close is meaningless.
    split: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Trades that day (Massive's `n`), shown on the stock page; US only, null elsewhere.
    transactions: Mapped[int | None] = mapped_column(BigInteger)
    # Written during the session from Yahoo (intraday job): replaced by Massive's final bar at night.
    live: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # The last finished session, kept while the next one trades (shown to those who prefer closes).
    settled_date: Mapped[dt.date | None] = mapped_column(Date)
    settled_close: Mapped[Decimal | None] = mapped_column(PRICE)
    settled_prev_close: Mapped[Decimal | None] = mapped_column(PRICE)
    settled_volume: Mapped[int | None] = mapped_column(BigInteger)


class WorldSnapshot(Base):
    """Latest session of each stock outside the US (Yahoo screener), replaced by the world job.

    Prices in the instrument's currency (major unit), market cap too.
    """

    __tablename__ = "world_snapshot"

    symbol: Mapped[str] = mapped_column(
        String(32), ForeignKey("instruments.symbol", ondelete="CASCADE"), primary_key=True
    )
    date: Mapped[dt.date] = mapped_column(Date)
    close: Mapped[Decimal] = mapped_column(PRICE)
    prev_close: Mapped[Decimal | None] = mapped_column(PRICE)
    volume: Mapped[int | None] = mapped_column(BigInteger)
    # The last finished session, kept while the next one trades (shown to those who prefer closes).
    settled_date: Mapped[dt.date | None] = mapped_column(Date)
    settled_close: Mapped[Decimal | None] = mapped_column(PRICE)
    settled_prev_close: Mapped[Decimal | None] = mapped_column(PRICE)
    settled_volume: Mapped[int | None] = mapped_column(BigInteger)
    market_cap: Mapped[Decimal | None] = mapped_column(Numeric(24, 2))


class CryptoSnapshot(Base):
    """Last complete UTC day of each large cryptocurrency (Yahoo), replaced by the crypto job.

    Prices and market cap in US dollars (the instruments are the -USD pairs).
    """

    __tablename__ = "crypto_snapshot"

    symbol: Mapped[str] = mapped_column(
        String(32), ForeignKey("instruments.symbol", ondelete="CASCADE"), primary_key=True
    )
    date: Mapped[dt.date] = mapped_column(Date)
    close: Mapped[Decimal] = mapped_column(PRICE)
    prev_close: Mapped[Decimal | None] = mapped_column(PRICE)
    volume: Mapped[int | None] = mapped_column(BigInteger)
    market_cap: Mapped[Decimal | None] = mapped_column(Numeric(24, 2))
    rank: Mapped[int] = mapped_column(Integer)  # by market cap, 1 = largest


class EtfSnapshot(Base):
    """Last finished session of each ETF on the European and US exchanges (services/etf.py).

    Prices in the instrument's currency (major unit).
    """

    __tablename__ = "etf_snapshot"

    symbol: Mapped[str] = mapped_column(
        String(32), ForeignKey("instruments.symbol", ondelete="CASCADE"), primary_key=True
    )
    exchange: Mapped[str] = mapped_column(String(8), index=True)  # Yahoo's code: PAR, GER, PCX...
    date: Mapped[dt.date] = mapped_column(Date)
    close: Mapped[Decimal] = mapped_column(PRICE)
    prev_close: Mapped[Decimal | None] = mapped_column(PRICE)
    turnover_eur: Mapped[float | None] = mapped_column(Float)  # traded on a usual day (3-month average)
    expense_ratio: Mapped[float | None] = mapped_column(Float)  # % a year
    dividend_yield: Mapped[float | None] = mapped_column(Float)  # %
    change_1y: Mapped[float | None] = mapped_column(Float)  # %
    # Multiplies or inverts the daily move of its index (told from its name).
    leveraged: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())


class FxRate(Base):
    """Units of `currency` for 1 EUR on `date` (ECB reference rate, Yahoo as fallback)."""

    __tablename__ = "fx_rates"

    currency: Mapped[str] = mapped_column(String(8), primary_key=True)
    date: Mapped[dt.date] = mapped_column(Date, primary_key=True)
    rate: Mapped[Decimal] = mapped_column(Numeric(20, 8))


class PriceAlert(Base):
    """Pro mode: tell the user when a stock's price goes above or below a level (in its currency).

    Checked against the daily highs and lows since it was set, and today's delayed price
    (services/alerts.py). `triggered_on` is the day it was reached; it then stays triggered.
    """

    __tablename__ = "price_alerts"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True)
    symbol: Mapped[str] = mapped_column(
        String(32), ForeignKey("instruments.symbol", ondelete="CASCADE")
    )
    direction: Mapped[str] = mapped_column(String(5))  # above | below
    price: Mapped[Decimal] = mapped_column(PRICE)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    created_on: Mapped[dt.date] = mapped_column(Date)
    triggered_on: Mapped[dt.date | None] = mapped_column(Date)
    # When the triggered alert was e-mailed (null: not sent, or e-mail not enabled then).
    notified_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class Account(Base):
    """A real brokerage account the user follows (the orders are placed at their broker)."""

    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True)
    kind: Mapped[str] = mapped_column(String(6))  # pea | cto | crypto
    name: Mapped[str] = mapped_column(String(60))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RealTrade(Base):
    """One operation in a real account, typed in or imported from a broker's export.

    Amounts are in EUR as the broker charged them; `price` is per share in `price_currency`.
    """

    __tablename__ = "real_trades"
    __table_args__ = (UniqueConstraint("account_id", "external_id", name="uq_real_trades_external"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    account_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("accounts.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True)
    symbol: Mapped[str] = mapped_column(String(32), ForeignKey("instruments.symbol"))
    kind: Mapped[str] = mapped_column(String(8))  # buy | sell | dividend | bonus
    traded_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    quantity: Mapped[Decimal] = mapped_column(Numeric(24, 10))  # fractions: brokers sell 0.0157 share
    price: Mapped[Decimal | None] = mapped_column(PRICE)
    price_currency: Mapped[str | None] = mapped_column(String(3))
    amount: Mapped[Decimal] = mapped_column(MONEY)  # EUR, without fees and taxes, always >= 0
    fee: Mapped[Decimal] = mapped_column(MONEY, default=0)
    tax: Mapped[Decimal] = mapped_column(MONEY, default=0)
    # The plan of a buy, in the stock's currency: where it is cut, where profits are taken.
    stop: Mapped[Decimal | None] = mapped_column(PRICE)
    target: Mapped[Decimal | None] = mapped_column(PRICE)
    note: Mapped[str | None] = mapped_column(String(280))
    source: Mapped[str] = mapped_column(String(16), default="manual")  # manual | traderepublic
    # The broker's id of the operation: importing the same file twice adds nothing.
    external_id: Mapped[str | None] = mapped_column(String(64))
