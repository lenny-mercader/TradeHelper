from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.config import Settings
from app.routers.deps import DAILY, SessionDep, SettingsDep, shared_cache
from app.schemas import CompareRow
from app.services import instruments, metrics
from app.services.memo import ttl_cache
from app.services.performance import load_all

router = APIRouter(tags=["compare"])

MAX_SYMBOLS = 10

ERRORS = {
    "invalid_symbol": "Symbole invalide",
    "unknown_symbol": "Symbole inconnu",
    "source_unavailable": "Source de données indisponible",
}


def _complete(rows: list[CompareRow]) -> bool:
    """A data source failure may be gone on the next try: don't keep such answers."""
    return all(r.error != ERRORS["source_unavailable"] for r in rows)


@ttl_cache(DAILY, keep=_complete)
def _compare(session: Session, settings: Settings, wanted: tuple[str, ...]) -> list[CompareRow]:
    found = load_all(session, settings, list(wanted))
    loaded = [i for i in found if not isinstance(i, str)]
    histories = instruments.eur_histories(session, loaded)

    rows: list[CompareRow] = []
    for symbol, instrument in zip(wanted, found, strict=True):
        if isinstance(instrument, str):
            rows.append(CompareRow(symbol=symbol, error=ERRORS[instrument]))
            continue
        points = histories[instrument.symbol]
        rows.append(
            CompareRow(
                symbol=instrument.symbol,
                name=instrument.name,
                currency=instrument.currency,
                close=points[-1][1] if points else None,  # latest close, in EUR
                **metrics.compute(points),
            )
        )
    return rows


@router.get("/compare")
def compare(
    session: SessionDep,
    settings: SettingsDep,
    response: Response,
    symbols: Annotated[str, Query(description="Comma-separated, e.g. AAPL,MC.PA")],
) -> list[CompareRow]:
    wanted = tuple(dict.fromkeys(s.strip().upper() for s in symbols.split(",") if s.strip()))
    if not wanted or len(wanted) > MAX_SYMBOLS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Give 1 to {MAX_SYMBOLS} symbols")

    rows = _compare(session, settings, wanted)
    if _complete(rows):
        shared_cache(response, DAILY)
    return rows
