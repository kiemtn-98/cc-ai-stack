from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from app.events import access


def test_rt14_holds_the_stream_of_an_account_only_while_its_token_is_good(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    good = {"a-token": 7}
    monkeypatch.setattr(access, "user_id_of", good.get)
    request = SimpleNamespace(headers={"authorization": "Bearer a-token"}, cookies={})
    session = Mock()
    who = access.subscriber(request, SimpleNamespace(id=7), session)  # type: ignore[arg-type]
    assert (who.account, who.limit, who.valid()) == ("7", 5, True)
    # The connection of the pool is given back before the stream starts.
    session.close.assert_called_once()
    good.clear()
    assert not who.valid()
