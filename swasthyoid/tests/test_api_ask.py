"""The AI chat over HTTP: off until the patient says yes, audited before anything leaves, limited, nothing kept. A fake model."""
import pytest

from swasthyoid.api import ask as api_ask
from swasthyoid.capture import cloud_ai
from swasthyoid.capture.gemini import ProviderError
from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b5 import b5  # noqa: F401
from swasthyoid.tests.test_api_entries import SHOT
from swasthyoid.tests.test_api_m1 import V1, api, people  # noqa: F401
from swasthyoid.tests.test_cloud_ai import waits  # noqa: F401


@pytest.fixture
def model(waits, monkeypatch):  # noqa: F811
    """Fake models for questions, asked in turn; `model.turns` is what they answer, `model.asked` what they were sent."""
    class Model:
        turns, asked, names = [], [], []
    m = Model()
    m.turns, m.asked, m.names = [], [], ["fake-1"]

    def read(pages, prompt, limit):
        m.asked.append((pages, prompt, limit))
        turn = m.turns.pop(0)
        if isinstance(turn, Exception):
            raise turn
        return turn, "fake-1"

    def make(name):
        def ai(*_):
            raise AssertionError("not used here")
        ai.read, ai.model = read, name
        return ai
    monkeypatch.setattr(cloud_ai, "PROVIDERS", {"openrouter": lambda: None})
    monkeypatch.setattr(cloud_ai, "CHAT_PROVIDERS", {"openrouter": lambda: [make(name) for name in m.names]})
    return m


def ask(api, who, question="SYNTH what vaccine is written?", **more):  # noqa: F811
    return api.http.post(f"{V1}/me/ask", headers=who, json={"question": question, "language": "en", **more})


def turn(api, who, on=True):  # noqa: F811
    return api.http.put(f"{V1}/me/ai-chat", headers=who, json={"opt_in": on})


def audited(api, action):  # noqa: F811
    return api.conn.execute("SELECT count(*) FROM audit_logs WHERE action = %s", [action]).fetchone()[0]


def test_nothing_is_sent_until_the_patient_turns_it_on(api, b5, model):  # noqa: F811
    assert ask(api, b5.patient).json()["code"] == "ai_chat_off" and model.asked == []
    me = turn(api, b5.patient).json()
    assert (me["ai_chat_opt_in"], me["cloud_ai_opt_in"]) == (True, False)  # the photos are another choice
    empty = ask(api, b5.patient).json()
    assert empty == {"kind": "none", "parts": None, "sources": [], "left_out": 0} and model.asked == []  # an empty record has nothing to send

    shot = api.http.post(f"{V1}/vaccinations", headers=b5.patient, json=SHOT).json()
    model.turns = [{"kind": "record", "answer": "Written: {e1.name_as_written}, {e1.date}."}]
    got = ask(api, b5.patient)
    assert got.status_code == 200, got.text
    assert got.json() == {"kind": "record", "sources": [shot["event_id"]], "left_out": 0, "parts": [
        "Written: ", {"event_id": shot["event_id"], "field": "name_as_written", "value": "SYNTH-VACCINE-1"}, ", ",
        {"event_id": shot["event_id"], "field": "date", "value": "2021-08"}, "."]}
    [(pages, sent, limit)] = model.asked
    assert pages == [] and limit <= 45 and "SYNTH Clinic" not in sent and str(b5.patient_id) not in sent
    assert audited(api, "cloud_ai.chat_opt_in") == 1 and audited(api, "cloud_ai.ask") == 1
    seen = api.http.get(f"{V1}/me/access-history", headers=b5.patient).json()
    assert any(h["action"] == "cloud_ai.ask" and h["actor_id"] is None for h in seen)
    kept = str(api.conn.execute("SELECT action, reason, resource_type FROM audit_logs").fetchall()
               + api.conn.execute("SELECT provider, model, outcome FROM cloud_ai_calls").fetchall()
               + api.conn.execute("SELECT response FROM idempotency_keys").fetchall())
    assert "what vaccine" not in kept and "Written:" not in kept and "'fake-1', 'ok'" in kept
    assert turn(api, b5.patient, False).json()["ai_chat_opt_in"] is False
    assert ask(api, b5.patient).json()["code"] == "ai_chat_off"


def test_a_bad_wording_shows_only_the_entries_and_a_failure_shows_nothing(api, b5, model, caplog):  # noqa: F811
    turn(api, b5.patient)
    shot = api.http.post(f"{V1}/vaccinations", headers=b5.patient, json=SHOT).json()
    model.turns = [{"kind": "record", "answer": "{e1.name_as_written} is safe, SYNTH-SECRET"}]
    assert ask(api, b5.patient).json() == {"kind": "record", "parts": None, "sources": [shot["event_id"]], "left_out": 0}
    model.turns = [ProviderError("status_429")]
    r = ask(api, b5.patient)
    assert (r.status_code, r.json()["code"]) == (503, "ai_unavailable")
    assert ask(api, b5.patient).status_code == 503 and len(model.asked) == 2  # resting: not asked again at once
    assert "SYNTH-SECRET" not in caplog.text and "vaccine" not in caplog.text


def test_the_daily_limits_and_the_length(api, b5, model, monkeypatch):  # noqa: F811
    turn(api, b5.patient)
    api.http.post(f"{V1}/vaccinations", headers=b5.patient, json=SHOT)
    monkeypatch.setattr(api_ask, "PER_PATIENT_A_DAY", 1)
    model.turns = [{"kind": "none"}] * 3
    assert ask(api, b5.patient).status_code == 200
    r = ask(api, b5.patient)
    assert (r.status_code, r.json()["code"]) == (429, "ai_limit_reached")
    monkeypatch.setattr(api_ask, "PER_PATIENT_A_DAY", 9)
    monkeypatch.setattr(api_ask, "ALL_A_DAY", 1)
    assert ask(api, b5.patient).status_code == 429
    for bad in ({"question": " "}, {"question": "x" * 301}, {"previous": ["a"] * 4}, {"language": "fr"}):
        assert ask(api, b5.patient, **bad).status_code == 422
    assert len(model.asked) == 1


def test_every_model_asked_is_audited_and_counts_for_the_server_but_the_question_counts_once(api, b5, model, monkeypatch):  # noqa: F811
    turn(api, b5.patient)
    api.http.post(f"{V1}/vaccinations", headers=b5.patient, json=SHOT)
    monkeypatch.setattr(api_ask, "PER_PATIENT_A_DAY", 2)
    monkeypatch.setattr(api_ask, "ALL_A_DAY", 3)
    model.names, model.turns = ["fake-1", "fake-2"], [ProviderError("status_429"), {"kind": "none"}, {"kind": "none"}]
    assert ask(api, b5.patient).json()["kind"] == "none" and len(model.asked) == 2  # the first is busy, the second answers
    assert (audited(api, "cloud_ai.ask"), audited(api, "cloud_ai.ask_next")) == (1, 1)
    assert ask(api, b5.patient).status_code == 200  # the patient's second question, the server's third request
    monkeypatch.setattr(api_ask, "PER_PATIENT_A_DAY", 9)
    assert ask(api, b5.patient).json()["code"] == "ai_limit_reached" and len(model.asked) == 3


def test_only_a_patient_and_only_with_a_provider(api, b5, model, monkeypatch):  # noqa: F811
    for who in (b5.doctor, b5.verifier, b5.admin):
        assert ask(api, who).status_code == 403 and turn(api, who).status_code == 403
    turn(api, b5.patient)
    monkeypatch.setattr(cloud_ai, "CHAT_PROVIDERS", {})
    assert turn(api, b5.patient).json()["code"] == "cloud_ai_unavailable"
    assert ask(api, b5.patient).json()["code"] == "ai_unavailable"
    assert turn(api, b5.patient, False).status_code == 200
