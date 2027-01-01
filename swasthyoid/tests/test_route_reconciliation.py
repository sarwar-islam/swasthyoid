"""B8a: every FastAPI route against the web mock, from the app's own OpenAPI specification. A new route on either side
must be explained (devtools/routes.py) and docs/ROUTES.md regenerated."""
from swasthyoid.devtools import routes


def test_every_route_difference_is_known_and_explained():
    server, mock = routes.server_routes(), routes.mock_routes()
    assert mock - server == set(routes.UNBUILT)
    assert server - mock == set(routes.SERVER_ONLY)
    assert ("GET", "/health") in server & mock
    assert len(server) == len(mock) == 141  # staff passwords: +1 admin reset, -2 login codes; P8: +2 triage, +3 reminders; patient passwords: +4; account page: +3; profile edit: +1; cloud-AI switch: +1; health worker vitals and triage: +3; medicines: +2, near names +1; own entries: +4, new number: +1; no email: -4; same content, shared ingredient, lab tests: +4; appointments: +9; AI chat: +2; symptoms, own history: +4, FHIR file: +1; the staff's second step: +6; account deletion: +3; told allergies: +1; phone reminders: +7, dispatch: +1; the ZIP export: +1; first-aid cards: +2; vaccination dates: +1; dependents: +4; own reminders: +1


def test_the_route_report_is_current():
    assert routes.REPORT.read_text(encoding="utf-8") == routes.report(), "run: python -m swasthyoid.devtools.routes"


def test_the_mock_parser_reads_list_built_routes():
    src = 'x ...(["approve", "decline"] as const).map((verb): [Method, string, Handler] => ["POST", `/a/{id}/${verb}`, ' \
          '(r) => 1]) ["GET", "/b/{id}", (r) => 1] ...(["/v", "/v/{id}/c"] as const).map((path): X => ["POST", path, y])'
    assert routes.mock_routes(src) == {("POST", "/a/{}/approve"), ("POST", "/a/{}/decline"), ("GET", "/b/{}"),
                                       ("POST", "/v"), ("POST", "/v/{}/c")}
