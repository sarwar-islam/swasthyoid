"""W4 deployment files: the CSP pins the one inline script by hash, so the script and both configs must agree."""
import base64
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]


def test_csp_hash_matches_the_prerender_script():
    src = (ROOT / "web/scripts/prerender.mjs").read_text(encoding="utf-8")
    script = re.search(r"const before = `<script>(.*?)</script>`", src).group(1)
    pin = "sha256-" + base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    assert pin in (ROOT / "deploy/nginx.conf").read_text(encoding="utf-8")
    for name in ("web/vercel.json", "deploy/vercel.json"):
        vercel = json.loads((ROOT / name).read_text(encoding="utf-8"))
        assert any(pin in h["value"] for rule in vercel["headers"] for h in rule["headers"]), name


def test_the_web_proxy_proves_itself_to_the_api():
    """api/main.py believes the visitor's address only with this header; the value itself stays in the host's settings."""
    for name in ("web/vercel.json", "deploy/vercel.json"):
        route = json.loads((ROOT / name).read_text(encoding="utf-8"))["routes"][0]
        assert route["src"] == "^/api/(.*)$" and route["dest"].endswith("/api/$1")
        assert route["transforms"][0] == {"type": "request.headers", "op": "set", "target": {"key": "x-proxy-secret"},
                                          "args": "$PROXY_SECRET", "env": ["PROXY_SECRET"]}


def test_the_demo_proxy_hides_the_backend_host():
    """Audit M-12: the Space's own headers (its address and replica) are not passed on to visitors."""
    route = json.loads((ROOT / "web/vercel.json").read_text(encoding="utf-8"))["routes"][0]
    dropped = {t["target"]["key"] for t in route["transforms"] if t["type"] == "response.headers" and t["op"] == "delete"}
    assert dropped == {"link", "x-proxied-host", "x-proxied-path", "x-proxied-replica"}


def test_no_secret_values_in_the_example_env():
    for line in (ROOT / "deploy/.env.example").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#") and line.split("=")[0].endswith(("KEY", "SECRET", "PASSWORD")):
            assert line.endswith("="), line


def test_every_web_route_is_served_by_the_hosts():
    """A path the hosts do not list gets the 404 page, so a new top-level route must be added to all three files."""
    app = (ROOT / "web/src/App.tsx").read_text(encoding="utf-8")
    routes = set(re.findall(r'<Route path="/([a-z-]+)', app))
    assert {"patient", "doctor"} <= routes
    for name in ("web/vercel.json", "deploy/vercel.json", "deploy/web.conf"):
        portals, pages = [set(names.split("|")) for names in re.findall(r"\(([a-z-]+(?:\|[a-z-]+)+)\)", (ROOT / name).read_text(encoding="utf-8"))]
        assert portals | pages == routes and pages == {"bn", "en", "privacy", "terms", "demo"}, name  # app.html is kept out of search, the pages are not


def test_code_the_space_runs_never_imports_the_tests():
    # deploy/hf-space/push.py leaves tests/ out, so such an import fails only on the Space (the seed did, 2026-12-15)
    package = pathlib.Path(__file__).resolve().parents[1]
    found = [str(path.relative_to(package)) for path in package.rglob("*.py") if "tests" not in path.relative_to(package).parts
             and re.search(r"^\s*(from swasthyoid\.tests\b|import swasthyoid\.tests\b|from swasthyoid import tests\b)",
                       path.read_text(encoding="utf-8"), re.M)]
    assert found == []


def test_on_the_space_the_workers_start_only_after_the_api_has_applied_the_schema():
    # 2026-12-16: the API applied the schema (DDL) while the safety worker held a row lock: deadlock, the API never started
    main = (ROOT / "deploy/hf-space/app.py").read_text(encoding="utf-8").split("def main():")[1]
    after_api_start = main.split("target=uvicorn.run")[1]  # the Space path: the API thread is started here
    assert after_api_start.index("wait_healthy(") < after_api_start.index("start_workers(")
    assert "keep(" not in main.split("import gradio as gr")[0]  # nothing starts a worker before the API is up


def test_the_space_reads_prescriptions_with_orus_and_without_it_as_before(monkeypatch, tmp_path):
    import importlib.util
    import subprocess
    import sys
    monkeypatch.setenv("SPACE_DATA", str(tmp_path))
    monkeypatch.setattr(sys, "path", list(sys.path))  # app.py adds the root for itself
    spec = importlib.util.spec_from_file_location("space_app", ROOT / "deploy/hf-space/app.py")
    app = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(app)
    broken, kept = "", []

    def run(command, **_):
        if broken and any(broken in part for part in command):
            raise subprocess.CalledProcessError(1, "synthetic")
        return subprocess.CompletedProcess(command, 0, json.dumps({"adapters": [{"ref": command[2]}]}).encode())

    monkeypatch.setattr(app.subprocess, "run", run)
    monkeypatch.setattr(app, "keep", lambda name, module, **settings: kept.append(
        (settings["OCR_ADAPTER"].split(":")[1], settings.get("OCR_ADAPTER_PRESCRIPTION", ":-").split(":")[1],
         len(json.loads(pathlib.Path(settings["OCR_ADAPTERS_APPROVED"]).read_text(encoding="utf-8"))["adapters"]))))
    (tmp_path / "models").mkdir()
    for broken in ("", "indra_ocr", "orus_prepare", "paddleocr_adapter"):  # noqa: B007 (read by run)
        app.extract_worker()
    assert kept == [("paddleocr_en", "orus_ocr", 2), ("paddleocr_en", "-", 1), ("paddleocr_en", "-", 1)]  # the last: nothing starts
    needed = (ROOT / "deploy/hf-space/requirements.txt").read_text(encoding="utf-8").splitlines()
    assert {"onnxruntime>=1.32.0,<2", "indra-ocr==1.1.2"} <= set(needed)
