from app.services.news import about, name_keys


def test_keys_are_the_symbol_and_the_company_name():
    assert name_keys("AAPL", "Apple Inc.") == ["AAPL", "Apple"]
    assert name_keys("BAC", "Bank of America Corporation") == ["BAC", "Bank of America"]
    assert name_keys("BRK-B", "Berkshire Hathaway Inc.") == ["BRK", "Berkshire", "Berkshire Hathaway"]


def test_a_headline_must_name_the_stock_as_a_whole_word():
    keys = name_keys("AAPL", "Apple Inc.")
    assert about("Apple's iPhone sales jump", keys)
    assert about("Why AAPL fell today", keys)
    assert not about("Pineapple prices soar", keys)
    assert not about("Lisa Cook and the Fed", keys)
