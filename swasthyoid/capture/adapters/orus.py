"""OCR adapter for Orus-OCR 0.1: Bangla, English and mixed text, printed and handwritten, on the server's own CPU.

Implements the provider-independent adapter contract (capture/ocr.py, interface version 0, test mode only). Named in
OCR_ADAPTER_PRESCRIPTION as swasthyoid.capture.adapters.orus:orus_ocr: it reads prescriptions, and not lab reports, whose printed
figures it misread where PaddleOCR did not (docs/OCR_ORUS.md). No page leaves the server and there is no quota, so it is the
first reader (DECISIONS Q5b); its text is put into fields by capture/structuring.py.

LICENCE: code and weights are MIT (Non-Commercial), and the line detector comes from Indra OCR under a modified OpenRAIL-M.
Fine for this non-commercial demonstration, NOT for a commercial product: orus_LICENSE.txt and docs/OCR_ORUS.md.

Same runner protocol, isolation and fail-closed handling as the PaddleOCR adapter, whose process code is reused here: a
separate Python environment, `-I`, an allowlisted environment, stderr discarded, codes only. The confidence is the
recogniser's own mean character probability; it says how sure the OCR is of the letters, never that a dose is right.
"""
import os
import sys
from pathlib import Path

from swasthyoid.capture import ocr
from swasthyoid.capture.adapters import paddleocr_adapter as shared
from swasthyoid.capture.ocr import AdapterError

ENGINE_ID = "orus-ocr"
ADAPTER_VERSION = "orus-1"
RUNNER = Path(__file__).with_name("orus_runner.py")
REF = "swasthyoid.capture.adapters.orus:orus_ocr"
REVISION = "61c1d7dd5a320a62adfc5d22ac9ee45a351b1f05"  # huggingface.co/mhabrar/Orus-OCR-V0
MODEL_FILES = ("det.onnx", "orus_lm.npz", "orus_pic.onnx", "orus_rec.onnx")
PAGE_SECONDS = 60.0  # measured 1.2 to 1.5 s a page on a laptop CPU (2026-12-24); the rest is room for a slow, shared server


class Orus(shared.PaddleOcr):
    """Adapter contract version 0. `command` starts the runner (an interpreter of the separate environment, `-I`, the runner
    path and its model directory)."""

    def __init__(self, command, revision=REVISION, page_seconds=PAGE_SECONDS, extra_env=None):
        super().__init__(command, revision, revision, "orus-ocr-0.1", "indra-det", page_seconds, extra_env)

    def identity(self):
        return {"engine_id": ENGINE_ID, "interface_versions": [0], "test_only": True,
                "model_version": f"{self.recognizer_name}@{self.revision}", "adapter_version": ADAPTER_VERSION}


def orus_ocr():
    """The factory: ORUS_PYTHON (an interpreter of the separate environment) and ORUS_MODEL_DIR (the
    folder devtools/orus_prepare.py made). When OCR_ADAPTERS_APPROVED has an entry for this adapter, it must cover every file there."""
    python = shared._env_path("ORUS_PYTHON", directory=False)
    directory = shared._env_path("ORUS_MODEL_DIR", directory=True)
    if Path(directory).is_symlink():
        raise AdapterError("model_integrity_failed")
    directory = str(Path(directory).resolve())
    if not all(os.path.isfile(os.path.join(directory, name)) for name in MODEL_FILES):
        raise AdapterError("engine_unavailable")
    entry = ocr.load_allowlist().get(REF)
    if entry is not None:
        shared.check_linkage(entry, directory, directory)
    return Orus([python, "-I", str(RUNNER), "--model", directory])


def main(argv=None):
    """Print the approved-list entry for the model folder: python -m swasthyoid.capture.adapters.orus DIR. Read-only."""
    import argparse
    import json
    parser = argparse.ArgumentParser(prog="python -m swasthyoid.capture.adapters.orus")
    parser.add_argument("directory")
    directory = parser.parse_args(argv).directory
    try:
        print(json.dumps({"adapters": [shared.build_allowlist_entry(REF, directory, directory, directory)]}, indent=2))
    except AdapterError as failure:
        print(f"code={failure.code}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
