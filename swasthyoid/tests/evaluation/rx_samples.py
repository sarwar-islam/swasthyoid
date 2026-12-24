"""Draws the made-up prescriptions the reading is measured on (DECISIONS Q5b). Every name, medicine and place is invented and
every text below was typed by hand: the expected answers come from here, never from an AI's reading.

    python -m swasthyoid.tests.evaluation.rx_samples DIR [--browser PATH]

Ten papers (3 Bangla, 3 English, 4 mixed), each in print and in two handwriting-LIKE font styles, and eight of them again as poor
photos; then three held-out papers in three other styles, on which no rule was tuned: 47 images. Fonts drawn by a browser are far more regular than a doctor's hand, so the scores are an upper bound: they
compare readers with each other and say nothing about real handwriting. Needs a Chromium browser and, for the fonts, the internet
(Google Fonts, OFL). DIR gets NAME.jpg and NAME.json (the format of reading_eval.load_cases); it must not be committed.
"""
import argparse
import html
import io
import json
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

from swasthyoid.tests.evaluation.reading_eval import _item, _med

EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"


def _paper(doctor, place, date, symptoms, exam, tests, meds, advice, back, diagnosis=""):
    return dict(doctor=doctor, place=place, date=date, symptoms=symptoms, exam=exam, tests=tests, meds=meds, advice=advice,
                back=back, diagnosis=diagnosis)


def _m(name, frequency, duration="", food="", dose=""):
    return dict(name=name, dose=dose, frequency=frequency, duration=duration, food_instruction=food)


# The digits 3/8, 7/9, 1/7 and ৩/৬, ৪/৮, ৭/৯, ১/৯ are on purpose: they are the ones readers mix up.
PAPERS = {
    "bn1": _paper("ডা. নমুনা চিকিৎসক", "পরীক্ষা ক্লিনিক", "১২/১১/২০২৬", ["জ্বর ৩ দিন", "কাশি"], "রক্তচাপ ১৩০/৮৫", ["রক্ত পরীক্ষা"],
                  [_m("ট্যাব. নমুনাসিন ৫০০", "১+০+১", "৭ দিন", "খাবারের পরে"), _m("ক্যাপ. বানানোল ২০", "১+০+০", "১৪ দিন", "খাবারের আগে"),
                   _m("সিরাপ কল্পনাফ ১০০", "দিনে ৩ বার", "৫ দিন", dose="২ চামচ")], "বেশি করে পানি খাবেন", "৭ দিন পর আবার দেখাবেন"),
    "bn2": _paper("ডা. উদাহরণ খাতুন", "অনুশীলন হাসপাতাল", "০৮/০৯/২০২৬", ["মাথা ব্যথা", "ঘুম কম"], "ওজন ৬৮ কেজি", ["প্রস্রাব পরীক্ষা", "বুকের এক্সরে"],
                  [_m("ট্যাব. পরীক্ষামল ৪", "০+০+১", "৯ দিন", "খাবারের পরে"), _m("ট্যাব. ধারণাজিন ৮", "১+১+১", "৬ দিন", "খাবারের আগে")],
                  "নিয়মিত হাঁটবেন", "১৪ দিন পর আবার আসবেন"),
    "bn3": _paper("ডা. কাল্পনিক রহমান", "নমুনা চেম্বার", "২৭/১০/২০২৬", ["পেটে ব্যথা ২ দিন"], "নাড়ি ৭৮", ["রক্তে শর্করা"],
                  [_m("ক্যাপ. মনগড়াজল ৪০", "১+০+১", "১ মাস", "খাবারের আগে"), _m("ট্যাব. নমুনাসিন ২৫০", "১+০+১", "৩ দিন", "খাবারের পরে"),
                   _m("ট্যাব. সাজানোপ্রিন ৭৫", "০+১+০", "চলবে", "খাবারের পরে")], "ঝাল খাবার খাবেন না", "১ মাস পর আবার দেখাবেন"),
    "en1": _paper("Dr. Sample Physician", "Practice Clinic", "12/11/2026", ["Fever 3 days", "Cough"], "BP 130/85", ["CBC", "RBS"],
                  [_m("Tab. Synthol 500 mg", "1+0+1", "7 days", "after meal"), _m("Cap. Madeupine 20 mg", "1+0+0", "14 days", "before meal"),
                   _m("Syp. Fictocof 100 ml", "3 times daily", "5 days", dose="2 tsp")], "Drink plenty of water", "Review after 7 days"),
    "en2": _paper("Dr. Example Doctor", "Trial Hospital", "08/09/2026", ["Headache", "Poor sleep"], "Weight 68 kg", ["Urine R/E", "ECG"],
                  [_m("Tab. Testamol 4 mg", "0+0+1", "9 days", "after meal"), _m("Tab. Inventril 8 mg", "1+1+1", "6 days", "before meal")],
                  "Walk every day", "Review after 14 days"),
    "en3": _paper("Dr. Placeholder Khan", "Mock Chamber", "27/10/2026", ["Abdominal pain 2 days"], "Pulse 78", ["USG of abdomen", "Serum creatinine"],
                  [_m("Cap. Unrealzole 40 mg", "1+0+1", "1 month", "before meal"), _m("Tab. Synthol 250 mg", "1+0+1", "3 days", "after meal"),
                   _m("Tab. Imagiprin 75 mg", "0+1+0", "continue", "after meal")], "Avoid spicy food", "Review after 1 month"),
    "mx1": _paper("Dr. Sample Physician", "নমুনা ক্লিনিক", "১২/১১/২০২৬", ["জ্বর ৩ দিন", "কাশি"], "BP 130/85", ["CBC", "RBS"],
                  [_m("Tab. Synthol 500 mg", "১+০+১", "৭ দিন", "খাবারের পরে"), _m("Cap. Madeupine 20 mg", "১+০+০", "১৪ দিন", "খাবারের আগে"),
                   _m("Syp. Fictocof 100 ml", "দিনে ৩ বার", "৫ দিন", dose="২ চামচ")], "বেশি করে পানি খাবেন", "৭ দিন পর আবার দেখাবেন"),
    "mx2": _paper("Dr. Example Doctor", "অনুশীলন হাসপাতাল", "০৮/০৯/২০২৬", ["মাথা ব্যথা"], "Weight 68 kg", ["ECG", "Urine R/E"],
                  [_m("Tab. Testamol 4 mg", "০+০+১", "৯ দিন", "খাবারের পরে"), _m("Tab. Inventril 8 mg", "১+১+১", "৬ দিন", "খাবারের আগে"),
                   _m("Inj. Mockicin 80 mg", "১+০+১", "৩ দিন")], "নিয়মিত হাঁটবেন", "১৪ দিন পর আবার আসবেন", "Migraine (?)"),
    "mx3": _paper("ডা. কাল্পনিক রহমান", "Mock Chamber", "২৭/১০/২০২৬", ["পেটে ব্যথা ২ দিন"], "Pulse 78", ["USG of abdomen", "Serum creatinine"],
                  [_m("Cap. Unrealzole 40 mg", "১+০+১", "১ মাস", "খাবারের ৩০ মিনিট আগে"), _m("Tab. Imagiprin 75 mg", "০+১+০", "চলবে", "খাবারের পরে")],
                  "ঝাল খাবার খাবেন না", "১ মাস পর আবার দেখাবেন"),
    # held out: never looked at while the rules were written, and drawn in fonts of their own
    "ho1": _paper("Dr. Fictional Akter", "উদাহরণ ক্লিনিক", "০৩/০৫/২০২৬", ["গলা ব্যথা ৪ দিন", "জ্বর"], "Temp 101", ["Throat swab", "ESR"],
                  [_m("Tab. Fakoril 250 mg", "১+১+১", "১০ দিন", "খাবারের পরে"), _m("Syp. Pretendol 60 ml", "দিনে ২ বার", "৭ দিন", dose="১ চামচ"),
                   _m("Cap. Illusin 30 mg", "০+০+১", "২১ দিন", "খাবারের আগে")], "গরম পানি পান করবেন", "১০ দিন পর আবার দেখাবেন"),
    "ho2": _paper("ডা. অনুমান হোসেন", "মহড়া হাসপাতাল", "১৪/০২/২০২৬", ["কোমর ব্যথা", "পায়ে ঝিঁঝি"], "ওজন ৭৪ কেজি", ["এক্সরে", "রক্ত পরীক্ষা"],
                  [_m("ট্যাব. রূপকথাম ১০", "০+১+১", "১৫ দিন", "খাবারের পরে"), _m("ক্যাপ. স্বপ্নোল ৬০", "১+০+১", "২ মাস", "খাবারের আগে")],
                  "ভারী জিনিস তুলবেন না", "১৫ দিন পর আবার আসবেন"),
    "ho3": _paper("Dr. Imaginary Roy", "Rehearsal Centre", "30/04/2026", ["Joint pain", "Swelling 5 days"], "BP 145/90", ["Uric acid", "X-ray knee"],
                  [_m("Tab. Dreamcet 325 mg", "1+1+1", "10 days", "after meal"), _m("Tab. Mythoxin 90 mg", "0+0+1", "21 days", "after meal"),
                   _m("Cap. Fabletin 15 mg", "1+0+0", "2 months", "before meal")], "Rest the knee", "Review after 3 weeks"),
    "mx4": _paper("Dr. Placeholder Khan", "পরীক্ষা ক্লিনিক", "১৯/০৭/২০২৬", ["দুর্বলতা", "হাত ব্যথা"], "BP 110/70", ["Hb%", "Vitamin D"],
                  [_m("Tab. Calcifake 500 mg", "০+১+০", "৩ মাস", "খাবারের পরে"), _m("Cap. Vitamock 1 mg", "০+০+১", "১৯ দিন"),
                   _m("Tab. Synthol 650 mg", "১+১+১", "৮ দিন", "খাবারের পরে")], "রোদে হাঁটবেন", "৩ মাস পর আবার আসবেন"),
}
# (fonts for Latin letters, for Bangla letters, font size, ink)
STYLES = {"print": ("Hind Siliguri", "Hind Siliguri", 30, "#1a1a1a"), "handA": ("Caveat", "Galada", 40, "#1c2f86"),
          "handB": ("Reenie Beanie", "Atma", 41, "#20242c")}
HELD_OUT_STYLES = {"print": ("Noto Serif Bengali", "Noto Serif Bengali", 29, "#111"), "handC": ("Kalam", "Mina", 35, "#23357a"),
                   "handD": ("Shadows Into Light", "Baloo Da 2", 36, "#2b2b2b")}
POOR = {"bn1": "low", "bn2": "tilt", "en1": "low", "en2": "side", "mx1": "low", "mx2": "tilt", "mx3": "side", "mx4": "down"}


def _lines(p):
    """Everything written on the paper, one text per line as drawn; what the OCR's text is compared with."""
    how = lambda m: "  ".join(v for v in (m["dose"], m["frequency"], m["duration"], m["food_instruction"]) if v)  # noqa: E731
    return [p["doctor"], p["place"], p["date"], *p["symptoms"], p["exam"], *([p["diagnosis"]] if p["diagnosis"] else []), *p["tests"],
            *(t for m in p["meds"] for t in (m["name"], how(m))), p["advice"], p["back"]]


def expected(p):
    return [_item("doctor", p["doctor"]), _item("facility", p["place"]), _item("date", p["date"]),
            *(_item("symptom", s) for s in p["symptoms"]), *([_item("diagnosis", p["diagnosis"])] if p["diagnosis"] else []),
            *(_item("investigation", t) for t in p["tests"]),
            *(_med(m["name"], **{k: v for k, v in m.items() if k != "name" and v}) for m in p["meds"]),
            _item("advice", p["advice"]), _item("follow_up", p["back"])]


def styles(paper):
    return HELD_OUT_STYLES if paper.startswith("ho") else STYLES


def page(p, fonts):
    latin, bangla, size, ink = fonts
    e = html.escape
    families = "&family=".join(f.replace(" ", "+") for f in dict.fromkeys((latin, bangla)))
    div = lambda *texts: "".join(f"<p>{e(t)}</p>" for t in texts)  # noqa: E731
    meds = "".join(f"<p><b>{n}. {e(m['name'])}</b></p><p class=how>" + " &emsp; ".join(
        e(v) for v in (m["dose"], m["frequency"], m["duration"], m["food_instruction"]) if v) + "</p>" for n, m in enumerate(p["meds"], 1))
    diagnosis = f"<p>D/D</p>{div(p['diagnosis'])}" if p["diagnosis"] else ""
    return f"""<!doctype html><meta charset=utf-8><link rel=stylesheet href="https://fonts.googleapis.com/css2?family={families}&display=block">
<style>body{{margin:0;background:#fff}}.paper{{width:1240px;height:1640px;padding:60px;box-sizing:border-box;font:{size}px '{latin}','{bangla}'}}
p{{margin:0 0 14px}}.top{{display:flex;justify-content:space-between;border-bottom:3px solid #222;font:30px 'Hind Siliguri','Nirmala UI'}}
.grid{{display:grid;grid-template-columns:340px 1fr;gap:36px;padding-top:26px;color:{ink}}}.right{{border-left:2px solid #999;padding-left:36px}}
.how{{margin:0 0 34px 44px}}</style><div class=paper><div class=top><div>{div(p['doctor'], p['place'])}</div><div>{div(p['date'])}</div></div>
<div class=grid><div><p>C/C</p>{div(*p['symptoms'])}<p>O/E</p>{div(p['exam'])}{diagnosis}<p>Inv.</p>{div(*p['tests'])}</div>
<div class=right><p>Rx</p>{meds}{div(p['advice'], p['back'])}</div></div></div>"""


def _draw(browser, folder, name, source):
    """One page as a picture, with a browser profile of its own so that several can run at once."""
    path, shot = Path(folder, f"{name}.html"), Path(folder, f"{name}.png")
    path.write_text(source, encoding="utf-8")
    subprocess.run([browser, "--headless", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={Path(folder, 'p-' + name)}",
                    "--window-size=1240,1640", "--virtual-time-budget=8000", f"--screenshot={shot}", path.as_uri()],
                   check=True, capture_output=True, timeout=90)
    with Image.open(shot) as image:
        return image.convert("RGB")


def _jpeg(image, quality=88):
    out = io.BytesIO()
    image.save(out, "JPEG", quality=quality)
    return out.getvalue()


def poor(image, how):
    """A worse photo of the same page: small, soft and unevenly lit; tilted; turned a quarter; or upside down."""
    if how == "low":
        shade = Image.linear_gradient("L").resize(image.size).point(lambda v: 150 + v * 105 // 255)
        soft = ImageChops.multiply(image, Image.merge("RGB", [shade] * 3)).filter(ImageFilter.GaussianBlur(1.1))
        return _jpeg(soft.resize((image.width * 6 // 10, image.height * 6 // 10)), 45)
    return _jpeg(image.rotate({"tilt": 5, "side": 90, "down": 180}[how], expand=True, fillcolor=(205, 200, 190)))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Draw the made-up prescriptions for the reading evaluation.")
    parser.add_argument("folder")
    parser.add_argument("--browser", default=EDGE)
    args = parser.parse_args(argv)
    folder = Path(args.folder)
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as work, ThreadPoolExecutor(4) as pool:
        jobs = {(paper, style): pool.submit(_draw, args.browser, work, f"{paper}-{style}", page(p, fonts))
                for paper, p in PAPERS.items() for style, fonts in styles(paper).items()}
        images = {key: job.result() for key, job in jobs.items()}
    pictures = {f"{paper}-{style}": (paper, _jpeg(image)) for (paper, style), image in images.items()}
    pictures.update({f"{paper}-handA-{how}": (paper, poor(images[paper, "handA"], how)) for paper, how in POOR.items()})
    for name, (paper, data) in pictures.items():
        folder.joinpath(f"{name}.jpg").write_bytes(data)
        folder.joinpath(f"{name}.json").write_text(json.dumps(
            {"pages": [f"{name}.jpg"], "written_text": "\n".join(_lines(PAPERS[paper])), "expected": expected(PAPERS[paper])},
            ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(pictures)} images in {folder}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
