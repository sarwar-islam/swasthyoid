"""ONE-TIME weights download for the Orus-OCR adapter: python -m swasthyoid.devtools.orus_prepare --out DIR. Needs the
network; run by the owner or by the demo server's start script, never by the application, its workers or CI.

Fetches the four model files and the licence of Orus-OCR 0.1 at one pinned revision and refuses any file whose
SHA-256 is not the one recorded here, so a changed upstream file is never used. Refuses a folder that already holds files.
"""
import argparse
import hashlib
import sys
import urllib.request
from pathlib import Path

REPOSITORY = "https://huggingface.co/mhabrar/Orus-OCR-V0/resolve/61c1d7dd5a320a62adfc5d22ac9ee45a351b1f05/"
FILES = {
    "det.onnx": "f2bd4cba23e9c328cf7ec824634e423e191a2c6aacbbf35c62bd79dd70f62f59",
    "orus_lm.npz": "3a6a705201f64e3712785f9cb3d41c9007003846be77c948b2be51908967e255",
    "orus_pic.onnx": "53da6a4bcc2047e10fd79eb23df792e24dcb90bc434e6a5d668e840d32660d75",
    "orus_rec.onnx": "971cc3580dce8d71ba531d9eb89e1e6f04b498b7e09e6fe08ddd3cd5bac85263",
    "LICENSE": "b44584a2fcac4c74fc7fe804d03bceca9e08e8f637c92ce77516c34eb1923cd6",
}


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m swasthyoid.devtools.orus_prepare")
    parser.add_argument("--out", required=True)
    out = Path(parser.parse_args(argv).out).resolve()
    if out.exists() and any(out.iterdir()):
        raise SystemExit("the output directory is not empty; refusing to overwrite or mix")
    out.mkdir(parents=True, exist_ok=True)
    for name, expected in FILES.items():
        with urllib.request.urlopen(REPOSITORY + name, timeout=120) as reply:
            data = reply.read()
        if hashlib.sha256(data).hexdigest() != expected:
            raise SystemExit(f"{name} is not the approved file; nothing was kept of it")
        (out / name).write_bytes(data)
    print(f"prepared {len(FILES)} files in {out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
