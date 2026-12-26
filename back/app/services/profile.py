"""The account's settings, and pro mode: unlocked by a short quiz showing the user knows the risks.

The site shows the questions in the user's language; only the answer ids are checked here.
"""

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import UserSettings

# Question id -> the right answer id.
PRO_QUIZ = {
    "stop_loss": "not_guaranteed",  # a stop-loss can fill below its threshold on a gap
    "past_performance": "no_guarantee",  # past gains don't promise future ones
    "max_loss": "all_invested",  # without leverage, a stock can lose all the money put in
}


def user_settings(session: Session, user_id: str, *, lock: bool = False) -> UserSettings:
    """The user's settings, created on first use. `lock` holds the row until commit."""
    stmt = select(UserSettings).where(UserSettings.user_id == user_id)
    if lock:
        stmt = stmt.with_for_update()
    settings = session.scalar(stmt)
    if settings is None:
        # ON CONFLICT: two first requests of the same user at once must not both fail.
        session.execute(
            insert(UserSettings).values(user_id=user_id).on_conflict_do_nothing(index_elements=["user_id"])
        )
        settings = session.scalar(stmt)
        assert settings is not None
    return settings

def quiz_passed(answers: dict[str, str]) -> bool:
    return all(answers.get(question) == answer for question, answer in PRO_QUIZ.items())
