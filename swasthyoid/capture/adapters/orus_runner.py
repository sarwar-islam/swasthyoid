"""Runner for the Orus-OCR adapter (orus.py). Executed as a SCRIPT by an interpreter of a SEPARATE environment that has the
packages of orus_requirements.txt, started with `-I`; never imported by the application. docs/OCR_ORUS.md has the setup.

The page pipeline (deskew, line detector, picture filter, line recognizer, language-model rescoring of unsure lines) follows
orus/ocr.py and orus/ocr_pic.py of Orus-OCR 0.1, Copyright (c) 2026 Mahir Hami Abrar, MIT License (Non-Commercial): the full
notice is in orus_LICENSE.txt. Changed here: ONNX Runtime only (no PyTorch), the alphabet read from the model file, no
handwritten flag, a sideways page is turned, and the lines go out with their corners for the adapter to order.

Protocol: JSON on stdin {"pages": [{"page_number": n, "image": base64}]}; JSON on stdout
{"pages": [{"page_number": n, "status": "ok" | "undecodable", "lines": [{"text", "score", "poly"}]}]}.
Nothing is downloaded. On any failure the process exits non-zero with no output, so no text or message can leak.
"""
import argparse
import base64
import json
import os
import sys

MIN_SCORE = 0.35   # Orus drops a line below this
LM_GATE = (0.3, 0.9)   # lines this unsure are rescored with the character language model
LONG_SIDE = 1024
SURE = 0.8   # Orus's own advice: check a line below this
WIDE = 10    # steps between two letters (a line is always 32 px high): letters of a word came up to 7, separate words from 11 on


def spaced(text, letters, at):
    """`text` with a space put where the picture has a wide empty stretch and the model wrote none ("1+0+014 days" for
    1+0+1 and, far to its right, 4 days). Only spaces are added, never a letter. letters, at: what was read step by step and
    the step of each; `text` can differ from it after the language model's rescoring."""
    import difflib
    gaps = {i for i, (a, b) in enumerate(zip(at, at[1:])) if b - a >= WIDE and letters[i] != " " and letters[i + 1] != " "}
    out, done = [], 0
    for block in difflib.SequenceMatcher(None, letters, text, autojunk=False).get_matching_blocks():
        for k in range(block.size - 1):  # both letters beside the gap must be in the text
            if block.a + k in gaps:
                out.append(text[done:block.b + k + 1])
                done = block.b + k + 1
    return " ".join([*out, text[done:]])


class Orus:
    def __init__(self, directory, threads):
        import onnxruntime
        from indra_ocr.lm import NgramLM

        def session(name):
            options = onnxruntime.SessionOptions()
            options.intra_op_num_threads, options.inter_op_num_threads = threads, 1
            return onnxruntime.InferenceSession(os.path.join(directory, name), options, providers=["CPUExecutionProvider"])

        self.det, self.pic, self.rec = session("det.onnx"), session("orus_pic.onnx"), session("orus_rec.onnx")
        meta = self.rec.get_modelmeta().custom_metadata_map
        self.chars, self.height = json.loads(meta["vocab"]), json.loads(meta["cfg"]).get("height", 32)
        self.lm = NgramLM(os.path.join(directory, "orus_lm.npz"))

    def _pictures(self, gray):
        """Boxes of photos and charts: text inside them is not part of the page."""
        import cv2
        import numpy as np
        scale = 384 / max(gray.shape)
        small = cv2.resize(gray, (max(1, round(gray.shape[1] * scale)), max(1, round(gray.shape[0] * scale))),
                           interpolation=cv2.INTER_AREA)
        x = np.zeros((384, 384), np.float32)
        x[:small.shape[0], :small.shape[1]] = 1.0 - small.astype(np.float32) / 255.0
        mask = (self.pic.run(None, {"x": x[None, None]})[0][0, 0] > 0).astype(np.uint8)
        count, _, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
        f = 8 / scale
        return [(x0 * f, y0 * f, (x0 + w) * f, (y0 + h) * f) for x0, y0, w, h, area in stats[1:count]
                if area * f * f >= 0.01 * gray.size]

    def _boxes(self, gray):
        import numpy as np
        from indra_ocr.det_post import decode, page_to_input

        def detect(long_side):
            x, scale = page_to_input(gray, long_side)
            return decode(self.det.run(None, {"x": x[None, None]})[0][0][:3]), scale

        boxes, scale = detect(LONG_SIDE)
        if not len(boxes):
            return boxes
        median = float(np.median(boxes[:, 3] - boxes[:, 1]))
        if median < 12 and len(boxes) >= 8:  # tiny text: once more, larger
            larger = int(min(2048, LONG_SIDE * 16 / max(median, 1))) // 32 * 32
            if larger > LONG_SIDE:
                boxes, scale = detect(larger)
        boxes[:, :4] /= scale
        boxes[:, [0, 2]] = boxes[:, [0, 2]].clip(0, gray.shape[1])
        boxes[:, [1, 3]] = boxes[:, [1, 3]].clip(0, gray.shape[0])
        inside = [any(p[0] < (b[0] + b[2]) / 2 < p[2] and p[1] < (b[1] + b[3]) / 2 < p[3] for p in self._pictures(gray))
                  for b in boxes]
        return boxes[~np.array(inside, bool)]

    def _read(self, crops):
        """(text, confidence) per line crop: greedy CTC, an unsure line rescored with the language model."""
        import numpy as np
        from indra_ocr.lm import beam_search
        from indra_ocr.rec_preproc import pad_batch, width_batches
        out = [("", 0.0)] * len(crops)
        for part in width_batches([c.shape[1] for c in crops], 64, max_area=64 * 1024):
            x, widths = pad_batch([crops[i] for i in part])
            logits, lengths = self.rec.run(["logits", "lengths"], {"x": x, "widths": widths})
            top = logits.max(-1, keepdims=True)
            logp = logits - top - np.log(np.exp(logits - top).sum(-1, keepdims=True))
            for k, i in enumerate(part):
                lp = logp[k, :int(lengths[k])]
                ids = lp.argmax(-1)
                keep = (ids != 0) & np.concatenate([[True], ids[1:] != ids[:-1]])
                score = float(np.exp(lp.max(-1))[keep].mean()) if keep.any() else 0.0
                picked = ids[keep]
                if LM_GATE[0] <= score < LM_GATE[1]:
                    best = np.argsort(-lp, -1)[:, :8]
                    picked, _ = beam_search(lp[:, 0], np.take_along_axis(lp, best, -1), best, self.lm, 0.3, 1.0, 8)
                text, letters = ("".join(self.chars[c - 1] for c in some) for some in (picked, ids[keep]))
                out[i] = (spaced(text, letters, np.flatnonzero(keep).tolist()), score)
        return out

    def _lines(self, gray):
        import cv2
        from indra_ocr.pipeline import DESKEW_MIN, estimate_skew, preview, rotate_page
        from indra_ocr.rec_preproc import crop_line
        angle = estimate_skew(preview(gray))
        angle = angle if abs(angle) >= DESKEW_MIN else 0
        level = rotate_page(gray, angle) if angle else gray
        boxes = self._boxes(level)
        if not len(boxes):
            return []
        read = self._read([crop_line(level, b[:4], height=self.height, window=3) for b in boxes])
        # the corners go back onto the photo as it was given, so a page can show where a line was read
        back = cv2.getRotationMatrix2D((gray.shape[1] / 2, gray.shape[0] / 2), -angle, 1.0)
        return [{"text": text, "score": score,
                 "poly": [(back @ [x, y, 1.0]).tolist() for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]}
                for (x0, y0, x1, y1), (text, score) in zip(boxes[:, :4].astype(float).tolist(), read)
                if score >= MIN_SCORE and text.strip()]

    def page(self, image):
        """The page's lines. A page that reads badly may be a photo lying on its side or upside down: the other three
        ways round are tried, and the one with the most letters read with confidence is kept."""
        import cv2
        import numpy as np
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        height, width = gray.shape

        def sure(lines):
            return sum(len(line["text"]) for line in lines if line["score"] >= SURE)

        best = self._lines(gray)
        if sure(best) >= 0.5 * sum(len(line["text"]) for line in best) and sure(best) >= 20:
            return best
        turned_back = {1: lambda x, y: [width - y, x], 2: lambda x, y: [width - x, height - y], 3: lambda x, y: [y, height - x]}
        for quarter, back in turned_back.items():
            lines = self._lines(np.ascontiguousarray(np.rot90(gray, quarter)))
            if sure(lines) > sure(best):
                best = [{**line, "poly": [back(x, y) for x, y in line["poly"]]} for line in lines]
        return best


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args()
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    request = json.loads(sys.stdin.read())
    real_stdout, sys.stdout = sys.stdout, sys.stderr  # the libraries may print: keep stdout for the protocol

    import cv2
    import numpy as np
    engine, pages = Orus(args.model, args.threads), []
    for page in request["pages"]:
        data = np.frombuffer(base64.b64decode(page["image"]), dtype=np.uint8)
        image = cv2.imdecode(data, cv2.IMREAD_COLOR) if data.size else None  # applies a phone photo's EXIF turn
        pages.append({"page_number": page["page_number"], "status": "undecodable" if image is None else "ok",
                      "lines": [] if image is None else engine.page(image)})
    real_stdout.write(json.dumps({"pages": pages}))
    real_stdout.flush()


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        if os.environ.get("ORUS_DEBUG") == "1":  # by hand on a synthetic page only; the adapter never sets it
            raise
        os._exit(1)  # no traceback, no message: they could carry page text or paths
