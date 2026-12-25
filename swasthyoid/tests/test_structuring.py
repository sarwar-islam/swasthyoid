"""Putting the OCR's lines into items without a model (capture/structuring.py), and comparing two readings
(capture/crosscheck.py). Made-up prescriptions only."""
import copy

import pytest

from swasthyoid.capture import crosscheck, reading, structuring

SIZE = [(1000, 1400)]


def line(text, x, y, score=0.95, w=None):
    w = w or 14 * len(text)
    return {"text": text, "confidence": score, "position": [[x, y], [x + w, y], [x + w, y + 30], [x, y + 30]]}


def page(*lines):
    return {"pages": [{"page_number": 1, "items": list(lines)}]}


TWO_COLUMNS = page(
    line("Dr. Synth Physician", 40, 20), line("Synth Clinic", 600, 20), line("নাম: নমুনা রোগী", 40, 100),
    line("বয়স: ৪৫ বছরতারিখ: ১২/১১/২০২৬", 500, 100),
    line("C/C:", 40, 200), line("জ্বর ৩ দিন", 40, 250), line("Rx", 420, 200), line("1. Tab. Synthol 500 mg", 420, 250),
    line("O/E:", 40, 300), line("১+০+১ খাবারের পরে", 440, 300), line("৭ দিন", 860, 302),
    line("BP: 130/85", 40, 350), line("2. Syp. Madeup 100 ml", 420, 350), line("Inv: CBC, RBS", 40, 400),
    line("২ চামচ করে দিনে ৩ বার", 440, 400), line("Diagnosis: (?) Synthitis", 40, 450),
    line("উপদেশ: বেশি পানি খাবেন, ঠান্ডা এড়িয়ে চলবেন।", 420, 500), line("৭ দিন পর আবার দেখাবেন", 420, 560))


def read(got, sizes=SIZE):
    return reading.validate(structuring.structure(got, sizes), pages=len(got["pages"]))


def of(checked, category):
    return [i for i in checked["items"] if i["category"] == category]


def written(item):
    return {k: v["original_text"] for k, v in item["attributes"].items() if v["original_text"]}


def test_a_two_column_prescription_keeps_each_dose_with_its_own_medicine():
    got = read(TWO_COLUMNS)
    first, second = of(got, "medication")
    assert first["label"] == "Tab. Synthol 500 mg"
    assert written(first) == {"frequency": "১+০+১", "duration": "৭ দিন", "food_instruction": "খাবারের পরে"}
    assert second["label"] == "Syp. Madeup 100 ml" and written(second) == {"dose": "২ চামচ করে", "frequency": "দিনে ৩ বার"}
    assert second["attributes"]["duration"]["status"] == "not_mentioned"  # never filled in
    assert [i["original_text"] for i in of(got, "investigation")] == ["CBC", "RBS"]
    assert [i["original_text"] for i in of(got, "symptom")] == ["জ্বর ৩ দিন"]
    assert [i["original_text"] for i in of(got, "date")] == ["১২/১১/২০২৬"]
    assert [i["original_text"] for i in of(got, "follow_up")] == ["৭ দিন পর আবার দেখাবেন"]


def test_every_text_is_copied_from_the_page_and_no_line_is_lost():
    got = read(TWO_COLUMNS)
    page_text = "".join("".join(i["text"].split()) for i in TWO_COLUMNS["pages"][0]["items"])
    for item in got["items"]:
        for text in (item["original_text"], *written(item).values()):
            for part in text.split("; "):
                assert "".join(structuring._nfc(part).split()) in structuring._nfc(page_text)
    kept = "".join("".join(t.split()) for i in got["items"] for t in (i["original_text"], i["label"] or "", *written(i).values()))
    for word in ("Physician", "Clinic", "130/85", "Synthitis", "Madeup", "RBS"):
        assert word in kept
    assert got["dropped"] == [] and got["stripped"] == []


def test_a_question_mark_before_a_diagnosis_is_kept_so_it_never_reads_as_certain():
    assert [i["original_text"] for i in of(read(TWO_COLUMNS), "diagnosis")] == ["(?) Synthitis"]


def test_the_word_for_you_will_do_in_an_advice_line_is_not_a_duration():
    """চলবেন (you will) holds চলবে (continue): with the heading lost, the advice line landed on the last medicine."""
    got = read(page(line("Rx", 20, 20), line("Tab. Synthol", 20, 70), line("১+০+১ ৫ দিন", 20, 120),
                    line("ঠান্ডা এড়িয়ে চলবেন", 20, 170)))
    assert written(of(got, "medication")[0])["duration"] == "৫ দিন"


@pytest.mark.parametrize("text, score, status", [
    ("১+০+১", 0.95, "present"), ("১+০+১", 0.6, "ambiguous"), ("৭ দিন", 0.95, "present"), ("8 দিন", 0.95, "ambiguous"),
    ("1+৪+1", 0.95, "ambiguous"), ("১+[?]+১", None, "ambiguous")])
def test_an_unsure_line_and_a_digit_that_can_be_two_numbers_are_marked_for_the_patient(text, score, status):
    got = read(page(line("Rx", 20, 20), line("Tab. Synthol", 20, 70), line(text, 20, 120, score)))
    values = [v for v in of(got, "medication")[0]["attributes"].values() if v["original_text"]]
    assert values and {v["status"] for v in values} == {status}


@pytest.mark.parametrize("written, frequency, duration, unsure", [
    ("১+০+০১৪ দিন", "১+০+০", "১৪ দিন", True),   # the schedule and the days ran together: never ১+০+০১ and ৪ দিন
    ("১+০+১৭ দিন", "১+০+১", "৭ দিন", True),
    ("১.০,০ ১৪ দিন", "১.০,০", "১৪ দিন", None),   # a plus read as a dot: shown as read, and only that value is doubted
    ("O+1+0 5 days", "O+1+0", "5 days", None),
    ("1+0+0 ৩ দিন", "1+0+0", "৩ দিন", True),     # two scripts in one dose line
    ("0+0+0 11 days", "0+0+0", "11 days", None), ("0+7+0 5 days", "0+7+0", "5 days", None),
    ("1-0-1 5 days", "1-0-1", "5 days", False), ("১০+০+১০ ৫ দিন", "১০+০+১০", "৫ দিন", False), ("½+0+½ 5 days", "½+0+½", "5 days", False)])
def test_a_dose_line_that_was_misread_somewhere_is_never_shown_as_sure(written, frequency, duration, unsure):
    """Found on the made-up set 2026-12-24: the OCR was over 0.9 sure of these lines. unsure None: the schedule only."""
    got = read(page(line("Rx", 20, 20), line("Tab. Synthol", 20, 70), line(written, 20, 120)))
    how = of(got, "medication")[0]["attributes"]
    assert (how["frequency"]["original_text"], how["duration"]["original_text"]) == (frequency, duration)
    assert (how["frequency"]["status"], how["duration"]["status"]) == (
        "present" if unsure is False else "ambiguous", "ambiguous" if unsure else "present")


@pytest.mark.parametrize("name, how, status", [
    ("Tab. Synthol + mg", "১+০+১", "ambiguous"), ("Syp. Madeup 100 m/", "১+০+১", "ambiguous"), ("Tab. Synthol 7s mg", "১+০+১", "ambiguous"),
    ("Tab. Synthol 75 mg", "১+০+১", "present"), ("Tab. Synthol 75 mg", "খাবারের পরে", "ambiguous")])  # last: how much and how often is missing
def test_a_strength_without_its_number_and_a_medicine_without_a_dose_ask_for_a_close_look(name, how, status):
    got = read(page(line("Rx", 20, 20), line(name, 20, 70), line(how, 20, 120)))
    assert of(got, "medication")[0]["status"] == status


def test_a_number_that_fits_no_box_is_shown_and_marked():
    got = read(page(line("Rx", 20, 20), line("Tab. Synthol", 20, 70), line("১০-১ ৭ দিন", 20, 120), line("দিনেওবার", 20, 170)))
    left = of(got, "medication")[0]["attributes"]["special_instruction"]
    assert left["original_text"] == "১০-১; দিনেওবার" and left["status"] == "ambiguous"


def test_an_empty_page_gives_no_reading_and_lines_that_fit_nowhere_are_kept_and_marked():
    """Seen live 2026-12-24: both readers had read the page, no line fitted a rule, and the patient got an empty form."""
    assert structuring.structure(page(), SIZE) is None and structuring.structure(page(line("--", 10, 10)), SIZE) is None
    got = read(page(line("zz", 10, 10, 0.4), line("Synthetic words", 50, 90)))
    assert [(i["category"], i["original_text"], i["status"]) for i in got["items"]] == [
        ("other", "zz", "ambiguous"), ("other", "Synthetic words", "present")]
    assert not structuring.recognised(got["items"]) and structuring.recognised(read(TWO_COLUMNS)["items"])


def test_a_schedule_says_that_a_line_is_a_medicine_without_rx_or_tab():
    got = read(page(line("Synthol 500 mg 1+0+1 7 days", 20, 20), line("Madeup 20", 20, 70), line("0+0+1 5 days", 20, 120), line("Third 5 mg 1+1+1", 20, 170)))
    first, second, third = of(got, "medication")
    assert first["label"] == "Synthol 500 mg" and written(first) == {"frequency": "1+0+1", "duration": "7 days"}
    assert (third["label"], first["status"], third["status"]) == ("Third 5 mg", "present", "present")
    assert second["label"] == "Madeup 20" and written(second) == {"frequency": "0+0+1", "duration": "5 days"}
    alone = read(page(line("Madeup 20", 20, 70), line("0+0+1 5 days", 20, 120)))
    assert [(i["label"], i["status"]) for i in alone["items"]] == [("Madeup 20", "ambiguous")]  # the line above was taken as the name
    assert of(read(page(line("0+0+1 5 days", 20, 120))), "medication") == []  # no name anywhere: none is made up


def test_a_tilted_or_sideways_photo_reads_the_same_and_boxes_stay_on_the_photo():
    turned = copy.deepcopy(TWO_COLUMNS)
    for item in turned["pages"][0]["items"]:
        item["position"] = [[1400 - y, x] for x, y in item["position"]]  # a quarter turn clockwise
    straight, sideways = read(TWO_COLUMNS), read(turned, [(1400, 1000)])
    assert [(i["label"], i["original_text"], written(i)) for i in sideways["items"]] == \
        [(i["label"], i["original_text"], written(i)) for i in straight["items"]]
    x0, y0, x1, y1 = of(sideways, "medication")[0]["source"]["box"]
    assert 0 <= x0 < x1 <= 1 and y1 - y0 > x1 - x0  # taller than wide on the sideways photo


def test_the_summary_says_which_words_are_unsure():
    got = read(page(line("Rx", 20, 20), line("Tab. Synthol 500 mg", 20, 70), line("১.০.০ ১৪ দিন", 20, 120)))
    assert "Tab. Synthol 500 mg (১.০.০ [অস্পষ্ট], ১৪ দিন)" in got["summary"]["bn"]
    assert "(১.০.০ [unclear], ১৪ দিন)" in got["summary"]["en"]


def test_the_summary_keeps_when_and_how_a_medicine_is_taken():
    got = read(page(line("Rx", 20, 20), line("Tab. Synthol 10 mg", 20, 70), line("0+0+1 - 10 days (at bedtime)", 20, 120)))
    assert "at bedtime" in got["summary"]["en"]


def test_the_summary_only_restates_the_items_in_both_languages():
    got = read(TWO_COLUMNS)
    assert "Tab. Synthol 500 mg (১+০+১, ৭ দিন, খাবারের পরে)" in got["summary"]["bn"] and "CBC; RBS" in got["summary"]["en"]
    assert "যে পরীক্ষা করতে লেখা" in got["summary"]["bn"]  # asked for, never "done"


# ---- a transcription by another reader

def test_a_transcription_becomes_the_same_items_and_never_a_confidence():
    raw = {"pages": [{"page": 1, "lines": ["Dr. Synth Physician", "Rx", "Tab. Synthol 500 mg", "১+০+১ ৭ দিন", 5, " "]}]}
    got = reading.transcribed(raw, 2)
    assert len(got["pages"]) == 2 and got["pages"][1]["items"] == []
    checked = read(got, [(1, 1), (1, 1)])
    assert written(of(checked, "medication")[0]) == {"frequency": "১+০+১", "duration": "৭ দিন"}
    assert structuring.transcript(got, [(1, 1), (1, 1)])[0] == {"page": 1, "text": "Dr. Synth Physician", "confidence": None, "box": None}


@pytest.mark.parametrize("raw", [None, {}, {"pages": "x"}, {"pages": [{"text": "x"}]}, {"pages": [{"page": 1, "lines": []}]}])
def test_an_answer_that_is_not_a_transcription_is_refused(raw):
    with pytest.raises(reading.ReadingInvalid):
        reading.transcribed(raw, 1)


# ---- two readings compared

def simple(*medicines):
    lines = [line("Rx", 20, 20)]
    for n, (name, how) in enumerate(medicines):
        lines += [line(name, 20, 100 + 120 * n), line(how, 40, 150 + 120 * n)]
    return read(page(*lines))


def test_a_different_number_is_marked_as_a_conflict_with_both_texts_and_no_winner():
    ours, theirs = simple(("Tab. Synthol 500 mg", "১+০+১ ৭ দিন")), simple(("Tab Synthol 50 mg", "১+০+১ ০৭ দিন"))
    assert crosscheck.compare(ours, theirs) == 1
    (item,) = of(ours, "medication")
    assert (item["label"], item["status"], item["second"]) == ("Tab. Synthol 500 mg", "conflicting", "Tab Synthol 50 mg")
    assert item["attributes"]["duration"]["status"] == "present"  # ৭ and ০৭ are the same number


def test_a_value_only_one_reader_saw_is_a_conflict_and_is_not_filled_in():
    ours, theirs = simple(("Tab. Synthol", "১+০+১")), simple(("Tab. Synthol", "১+০+১ ৭ দিন"))
    crosscheck.compare(ours, theirs)
    duration = of(ours, "medication")[0]["attributes"]["duration"]
    assert duration["original_text"] is None and (duration["status"], duration["second"]) == ("conflicting", "৭ দিন")


@pytest.mark.parametrize("ours, theirs, same", [("1/2 tab", "1-2 tab", False), ("1/2 tab", "১ / ২ tab", True), ("1-0-1", "১+০+১", True),
                                                ("1.5 ml", "15 ml", False), ("0.5 ml", "5 ml", False)])
def test_how_a_number_is_written_does_not_matter_but_its_size_does(ours, theirs, same):
    assert (crosscheck._key(ours) == crosscheck._key(theirs)) is same


def test_a_medicine_only_one_reader_saw_is_kept_and_marked():
    ours = simple(("Tab. Synthol", "১+০+১"), ("Cap. Madeup", "১+০+০"))
    theirs = simple(("Tab. Synthol", "১+০+১"), ("Inj. Otherone", "১+১+১"))
    assert crosscheck.compare(ours, theirs) == 2
    assert [(i["label"], i["status"]) for i in of(ours, "medication")] == \
        [("Tab. Synthol", "present"), ("Cap. Madeup", "ambiguous"), ("Inj. Otherone", "conflicting")]
    assert ["second" in i for i in of(ours, "medication")] == [False, True, True]  # the patient is asked about both
    assert len({i["id"] for i in ours["items"]}) == len(ours["items"])


def test_agreement_marks_nothing_and_clears_nothing():
    ours = simple(("Tab. Synthol", "১+০+১"))
    ours["items"][0]["attributes"]["frequency"]["status"] = "ambiguous"
    assert crosscheck.compare(ours, simple(("Tab. Synthol", "১+০+১"))) == 0
    assert ours["items"][0]["attributes"]["frequency"]["status"] == "ambiguous"


def test_what_the_patient_sends_back_keeps_none_of_the_comparison_marks():
    ours = simple(("Tab. Synthol 500 mg", "১+০+১"))
    crosscheck.compare(ours, simple(("Tab. Synthol 50 mg", "১+১+১")))
    assert "second" not in str(reading.check_items(ours["items"], pages=1))
