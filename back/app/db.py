from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings


@lru_cache
def get_engine() -> Engine:
    return create_engine(
        get_settings().sqlalchemy_url,
        pool_pre_ping=True,
        hide_parameters=True,  # an error message must not quote what the users stored
        # As many as the requests answered at once (40 threads), or nearly; past that, a quick
        # refusal rather than half a minute of silence.
        pool_size=10,
        max_overflow=20,
        pool_timeout=10,
    )


def get_session() -> Iterator[Session]:
    with sessionmaker(get_engine(), expire_on_commit=False)() as session:
        yield session
