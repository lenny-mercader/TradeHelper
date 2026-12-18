"""Pro mode: unlocked on the account by a short quiz showing the user knows the risks.

The site shows the questions in the user's language; only the answer ids are checked here.
"""

# Question id -> the right answer id.
PRO_QUIZ = {
    "stop_loss": "not_guaranteed",  # a stop-loss can fill below its threshold on a gap
    "past_performance": "no_guarantee",  # past gains don't promise future ones
    "max_loss": "all_invested",  # without leverage, a stock can lose all the money put in
}


def quiz_passed(answers: dict[str, str]) -> bool:
    return all(answers.get(question) == answer for question, answer in PRO_QUIZ.items())
