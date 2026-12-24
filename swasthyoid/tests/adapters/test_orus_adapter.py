"""The Orus-OCR adapter (capture/adapters/orus.py) without Orus or its weights: the real adapter class runs against the fake
runner that speaks the same JSON protocol. The process handling is the PaddleOCR adapter's and is tested there; these tests
cover what is Orus's own. They say nothing about recognition quality (docs/OCR_ORUS.md). Synthetic data only."""
import json
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

from swasthyoid.capture import ocr
from swasthyoid.capture.adapters import orus
from swasthyoid.devtools import orus_prepare
from swasthyoid.tests.adapters import fake_paddleocr

DOC = [{"page_number": 1, "image": b"synthetic-image-1", "media_type": "image/png"}]
ADAPTERS = Path(orus.__file__).parent


def fake(mode="ok"):
    return orus.Orus([sys.executable, str(fake_paddleocr.RUNNER)], page_seconds=20, extra_env={"FAKE_PADDLEOCR_MODE": mode})


def test_a_reading_passes_the_contract_and_names_the_pinned_model():
    adapter = fake()
    identity = ocr.validate_identity(adapter.identity())
    assert identity["engine_id"] == "orus-ocr" and identity["test_only"] is True
    assert identity["model_version"] == f"orus-ocr-0.1@{orus.REVISION}"
    got = ocr.validate_result(adapter.read(DOC), 1, identity)
    assert got["pages"][0]["items"][0]["confidence"] == 0.97 and len(got["pages"][0]["items"][0]["position"]) == 4


@pytest.mark.parametrize("mode, code", [("crash", "engine_error"), ("undecodable", "engine_error"), ("garbage", "malformed_output")])
def test_a_failed_runner_fails_the_attempt_with_a_code_only(mode, code):
    with pytest.raises(ocr.AdapterError) as failure:
        fake(mode).read(DOC)
    assert str(failure.value) == code


@pytest.fixture
def folder(tmp_path, monkeypatch):
    root = tmp_path / "orus"
    root.mkdir()
    for name in orus.MODEL_FILES:
        (root / name).write_bytes(b"synthetic weights " + name.encode())
    monkeypatch.setenv("ORUS_PYTHON", sys.executable)
    monkeypatch.setenv("ORUS_MODEL_DIR", str(root))
    monkeypatch.setenv("OCR_ADAPTER", orus.REF)
    monkeypatch.delenv("OCR_ADAPTERS_APPROVED", raising=False)
    return root


def test_the_factory_starts_the_isolated_runner_on_the_checked_folder(folder):
    command = orus.orus_ocr().command
    assert command[1:3] == ["-I", str(orus.RUNNER)] and command[-1] == str(folder.resolve())


def test_the_factory_refuses_missing_settings_and_missing_model_files(folder, monkeypatch):
    (folder / "orus_rec.onnx").unlink()
    with pytest.raises(ocr.AdapterError) as failure:
        orus.orus_ocr()
    assert failure.value.code == "engine_unavailable"
    monkeypatch.delenv("ORUS_MODEL_DIR")
    with pytest.raises(ocr.AdapterError):
        orus.orus_ocr()


def test_with_an_approved_entry_a_file_added_later_is_refused(folder, tmp_path, monkeypatch):
    done = subprocess.run([sys.executable, "-m", "swasthyoid.capture.adapters.orus", str(folder)], capture_output=True,
                          text=True, timeout=60)
    approved = tmp_path / "approved.json"
    approved.write_text(done.stdout, encoding="utf-8")
    assert json.loads(done.stdout)["adapters"][0]["artifacts"] == sorted(orus.MODEL_FILES)
    monkeypatch.setenv("OCR_ADAPTERS_APPROVED", str(approved))
    assert orus.orus_ocr().identity()["engine_id"] == "orus-ocr"
    (folder / "added.bin").write_bytes(b"x")
    with pytest.raises(ocr.AdapterError) as failure:
        orus.orus_ocr()
    assert failure.value.code == "model_integrity_failed"


def test_the_real_runner_without_its_environment_exits_non_zero_with_no_output(tmp_path):
    done = subprocess.run([sys.executable, "-I", str(orus.RUNNER), "--model", str(tmp_path)], input='{"pages": []}',
                          capture_output=True, text=True, timeout=60)
    assert done.returncode != 0 and done.stdout == "" and done.stderr == ""


def test_the_weights_download_is_pinned_and_refuses_a_changed_file_and_a_used_folder(tmp_path, monkeypatch):
    assert orus.REVISION in orus_prepare.REPOSITORY and set(orus.MODEL_FILES) < set(orus_prepare.FILES)

    class Changed:
        def __enter__(self): return self
        def __exit__(self, *_): return False
        def read(self): return b"not the approved weights"
    monkeypatch.setattr(orus_prepare.urllib.request, "urlopen", lambda *_a, **_k: Changed())
    with pytest.raises(SystemExit):
        orus_prepare.main(["--out", str(tmp_path / "new")])
    assert list((tmp_path / "new").iterdir()) == []
    (tmp_path / "used").mkdir()
    (tmp_path / "used" / "x").write_text("x")
    with pytest.raises(SystemExit):
        orus_prepare.main(["--out", str(tmp_path / "used")])


def test_the_licences_travel_with_the_code_and_the_packages_stay_out_of_the_project():
    notice = (ADAPTERS / "orus_LICENSE.txt").read_text(encoding="utf-8")
    assert "Copyright (c) 2026 Mahir Hami Abrar" in notice and "NON-COMMERCIAL" in notice and "Attachment A" in notice
    project = tomllib.loads((ADAPTERS.parents[2] / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    assert not any(name in str(project).lower() for name in ("onnxruntime", "indra", "opencv"))


def test_a_wide_empty_stretch_gets_the_space_the_model_left_out_and_nothing_else_changes():
    from swasthyoid.capture.adapters.orus_runner import spaced
    read = "১+০+০১৪ দিন"
    at = [0, 4, 8, 11, 15, 28, 32, 34, 38, 39, 41]  # 13 steps between ০ and ১৪
    assert spaced(read, read, at) == "১+০+০ ১৪ দিন"
    assert spaced("১+০+০১৪ দিণ", read, at) == "১+০+০ ১৪ দিণ"  # the language model changed a letter: the gap is still found
    assert spaced("১+০+০ ১৪ দিন", read, at) == "১+০+০ ১৪ দিন"  # it had put the space itself
    assert spaced("500 mg", "500 mg", [0, 3, 6, 9, 21, 24]) == "500 mg"  # the gap already has its space
    assert spaced("", "", []) == ""
