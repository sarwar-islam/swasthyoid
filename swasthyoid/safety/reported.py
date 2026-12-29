"""Allergies the patient told of, against the medicines on their verified papers (3.1; owner request 2026-12-26). A class of its own,
always "patient-reported, not verified": it is never mixed with the engine's alerts, has no severity and says nothing about what to do.

Matching is by known names only: an ingredient or an unambiguous brand of the drug catalog (drugmatch.match_row, exact normalised
words, no similarity), or a term of an approved allergy rule, which is where the clinical reviewer puts other spellings, Bangla ones
too. The two share an ingredient, or they do not. What cannot be matched is said to be "not checked", in every case:
  not_checked  nothing in the text is a known name, or there is no catalog
  match        a medicine on a verified paper has an ingredient of it
  no_match     the known names were compared and none fits; never "safe". `partly` when other words of the text were not known
and medicines whose own ingredients are not known are listed, since nothing was compared with them.

run_due (the safety worker, which has the catalog) checks every patient marked `due`: after an allergy is written or corrected, after a
prescription is confirmed, after an allergy rule is approved, and when the catalog is another one. A result holds event ids and
codes only. While `due` is set the answer says that it is still being checked.
"""
import logging
import re

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from swasthyoid.core import notification
from swasthyoid.safety import engine

log = logging.getLogger(__name__)
_BETWEEN = re.compile(r"[,;/+&\n।]|\s(?:and|or|ও|এবং|আর|বা)\s", re.I)  # several allergies written in one line
RETRY = "1 minute"


def _known(part, rules, catalog):
    """(ingredients, True when some words of this part are not a known name)."""
    found, words, used = set(), engine._words(part), set()
    for m in engine.drugmatch.match_row(part, catalog)["matches"]:
        parts, _ = engine.ingredients(m["phrase"], catalog)
        if parts:
            found |= parts
            used |= set(engine._words(m["phrase"]))
    for _, rule_type, _, d in rules:
        for term in d["allergen_terms"] if rule_type == "allergy" else ():
            if engine._mentions(part, term):
                found |= d["ingredients"]
                used |= set(engine._words(term))
    return found, any(w not in used for w in words)


def evaluate(rules, medicines, allergies, catalog):
    """rules: from engine.load_rules. medicines, allergies: [(event id, text as written)]. Pure and in a fixed order."""
    known, unknown = {}, []
    for eid, text in medicines:
        parts = engine.ingredients(text, catalog)[0] if catalog is not None else None
        if parts is None:
            unknown.append(str(eid))
        else:
            known[str(eid)] = parts
    out = {}
    for eid, text in allergies:
        ingredients, rest = set(), False
        for part in filter(str.strip, _BETWEEN.split(text)) if catalog is not None else ():
            found, more = _known(part, rules, catalog)
            ingredients |= found
            rest = rest or more
        hits = sorted(m for m, parts in known.items() if parts & ingredients)
        out[str(eid)] = {"status": "match" if hits else "no_match" if ingredients else "not_checked",
                         "partly": bool(ingredients) and rest, "medicines": hits}
    return {"allergies": out, "unchecked_medicines": sorted(unknown), "reason": None if catalog is not None else "catalog_unavailable"}


_ALLERGIES = ("SELECT id, payload->>'history_text' AS text, payload->>'since_text' AS since FROM events e WHERE patient_id = %s "
              "AND event_type = 'own_history' AND payload->>'history_kind' = 'allergy' "
              "AND NOT EXISTS (SELECT 1 FROM events n WHERE n.supersedes = e.id) ORDER BY recorded_at, id")
_MEDICINES = ("SELECT id, coalesce(payload->>'name_as_written', '') AS text FROM events e WHERE patient_id = %s "
              "AND event_type = 'medication' AND verification_status = 'document_verified' "
              "AND NOT EXISTS (SELECT 1 FROM events n WHERE n.supersedes = e.id) ORDER BY id")


def mark_due(conn, patient_id=None):
    """Check this patient again; with none given, everyone who told of an allergy. Call it in the transaction of the change."""
    conn.execute("INSERT INTO reported_allergy_checks (patient_id) SELECT DISTINCT patient_id FROM events WHERE event_type = 'own_history' "
                 "AND payload->>'history_kind' = 'allergy' AND (%s::uuid IS NULL OR patient_id = %s) "
                 "ON CONFLICT (patient_id) DO UPDATE SET due = true, next_attempt_at = clock_timestamp()", [patient_id, patient_id])


def start(conn, catalog):
    """When the worker starts: whoever was never checked, or was checked with another catalog."""
    version = catalog.version if catalog is not None else None
    conn.execute("INSERT INTO reported_allergy_checks (patient_id) SELECT DISTINCT patient_id FROM events WHERE event_type = 'own_history' "
                 "AND payload->>'history_kind' = 'allergy' ON CONFLICT DO NOTHING")
    conn.execute("UPDATE reported_allergy_checks SET due = true, next_attempt_at = clock_timestamp() "
                 "WHERE NOT due AND catalog_version IS DISTINCT FROM %s", [version])


def _run_one(conn, catalog):
    with conn.transaction():
        row = conn.cursor(row_factory=dict_row).execute(
            "SELECT patient_id, result FROM reported_allergy_checks WHERE due AND next_attempt_at <= clock_timestamp() "
            "ORDER BY next_attempt_at, patient_id LIMIT 1 FOR UPDATE SKIP LOCKED").fetchone()
        if row is None:
            return False
        who = row["patient_id"]
        try:
            with conn.transaction():
                rules = engine.load_rules(conn.cursor(row_factory=dict_row).execute(
                    "SELECT id, rule_type, severity, definition FROM rules WHERE status = 'approved' AND rule_type = 'allergy'").fetchall())
                texts = lambda sql: [(r[0], r[1] or "") for r in conn.execute(sql, [who]).fetchall()]  # noqa: E731
                result = evaluate(rules, texts(_MEDICINES), texts(_ALLERGIES), catalog)
                pairs = lambda r: {(a, m) for a, v in (r or {}).get("allergies", {}).items() for m in v["medicines"]}  # noqa: E731
                if pairs(result) - pairs(row["result"]):  # said once for each new match, not at every check
                    notification.enqueue(conn, recipient_id=who, template_id="REPORTED_ALLERGY_PLACEHOLDER", payload={})
                conn.execute("UPDATE reported_allergy_checks SET due = false, result = %s, catalog_version = %s, checked_at = clock_timestamp() "
                             "WHERE patient_id = %s", [Jsonb(result), catalog.version if catalog is not None else None, who])
        except Exception as e:  # a rule that does not fit, or an infrastructure failure: still due, so still shown as not checked
            log.warning("a reported-allergy check failed: %s", type(e).__name__)
            conn.execute(f"UPDATE reported_allergy_checks SET next_attempt_at = clock_timestamp() + interval '{RETRY}' WHERE patient_id = %s", [who])
        return True


def run_due(conn, catalog, limit=100):
    done = 0
    while done < limit and _run_one(conn, catalog):
        done += 1
    return done


def read(conn, patient_id, named=True):
    """What is shown: every allergy told of now, each with its own state. One that the last check did not see is `not_checked` and
    `checking`; never left out. Texts only when `named` (a doctor needs the `timeline` category for them)."""
    row = conn.cursor(row_factory=dict_row).execute("SELECT due, result, checked_at FROM reported_allergy_checks WHERE patient_id = %s",
                                                    [patient_id]).fetchone() or {"due": True, "result": None, "checked_at": None}
    result = row["result"] or {"allergies": {}, "unchecked_medicines": [], "reason": None}
    names = {str(i): text for i, text in conn.execute(_MEDICINES, [patient_id]).fetchall()}
    shown = lambda ids: [{"event_id": i, "name_as_written": names[i] if named else None} for i in ids if i in names]  # noqa: E731
    out = []
    for a in conn.cursor(row_factory=dict_row).execute(_ALLERGIES, [patient_id]).fetchall():
        got = result["allergies"].get(str(a["id"])) or {"status": "not_checked", "partly": False, "medicines": []}
        out.append({"event_id": a["id"], "text": a["text"] if named else None, "since_text": a["since"] if named else None,
                    "status": got["status"], "partly": got["partly"], "medicines": shown(got["medicines"])})
    return {"verified": False, "checking": bool(row["due"] and out), "checked_at": row["checked_at"], "reason": result["reason"], "allergies": out,
            "unchecked_medicines": shown(result["unchecked_medicines"]) if out else []}
