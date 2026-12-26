from app.services import calendar


def test_the_users_stocks_are_looked_up_by_user():
    """Their id must only ever be compared to a user id: it once was to a portfolio's."""
    asked = []

    class Session:
        def scalars(self, statement):
            asked.append(statement)
            return []

    assert calendar.user_symbols(Session(), "user_x") == set()
    assert len(asked) == 2
    for statement in asked:
        sql = str(statement.compile(compile_kwargs={"literal_binds": True}))
        assert "user_id = 'user_x'" in sql
        assert sql.count("'user_x'") == 1
