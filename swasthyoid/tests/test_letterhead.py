"""The printed part of a prescription and medicines whose form word was misread (capture/letterhead.py, structuring.py;
DECISIONS Q5d). Made-up names; the misread letters are of the kind a real photo gave."""
import pytest

from swasthyoid.capture import letterhead, reading_text, structuring
from swasthyoid.tests.test_structuring import SIZE, line, of, page, read, written
from swasthyoid.verification import reading_map

# the left edge is outside the photo, "Tab." was read as "(ab.", "Cap." as "S.", Rx as "b;", and every schedule is broken
BROKEN = [
    line("Manbub Tbne Kalpon (Joy)", 0, 80), line("ডা, মানবুব ইবনে কল্পন (জয়)", 420, 70),
    line(". HCS (Health), FCPS (Surgery), FACS (America)", 0, 110, w=340), line("এমবিবিএস, বিসিএস (স্বা্থ), এফসিপিএস (সার্জারী)", 420, 100, w=400),
    line("nt Professor, Burn & Plastic Surgery Department", 0, 150, w=340), line("সহকারী অধ্যাপক, বার্ণ এন্ড প্রাস্টিক সার্জারী বিভাগ", 420, 150, w=400),
    line("a Medical College Hospital, Namunapur.", 0, 180, w=300), line("নমুনাপুর মেডিকেল কলেজ হাসপাতা্ল, নমুনাপুর।", 420, 180, w=400),
    line("Reg. No: A-00000", 0, 210), line("anown", 0, 240, 0.6), line("Elam", 100, 240, 0.6), line("Age: 23", 440, 240), line("Date: 15/9/26", 640, 240),
    line("বয়াল নাম্বারে", 0, 300), line("রে আসবেন", 0, 330), line("I satacias ast in el", 430, 350, 0.55), line("bullock", 540, 390, 0.6),
    line("b;", 390, 460, 0.5), line("(ab. Merofict (OVD)", 450, 510, 0.7), line("107 দ", 560, 570, 0.5),
    line("Tab. Renotom XR", 460, 660, 0.7), line("HHI- 91", 590, 720, 0.5), line("S. Esomoid (Lon", 460, 800, 0.6), line("HOU মাস", 560, 880, 0.5),
    line("............ দিন/সপ্তাহ/মাস পর দেখা করবেন। পরবর্তী সাক্ষাতের সময় ব্যবস্থাপত্র সাথে নিয়ে আসবেন।", 80, 1190, w=750),
    line("চেম্বার ঃ উদাহরণ ডায়াগনোস্টিক এন্ড কনসালটেশন সেন্টার, নমুনাপুর", 20, 1240, w=850)]


def test_a_broken_reading_still_has_one_doctor_and_every_medicine_on_its_own():
    got = read(page(*BROKEN), [(960, 1280)])
    doctor, = of(got, "doctor")
    assert doctor["original_text"] == "ডা. মানবুব ইবনে কল্পন (জয়)"  # the English side is cut off at the edge of the photo
    details = written(doctor)
    assert list(details) == ["qualification", "designation", "registration", "chamber"]
    assert "এমবিবিএস" in details["qualification"] and "HCS" not in details["qualification"]
    assert details["registration"] == "A-00000" and details["chamber"].startswith("উদাহরণ ডায়াগনোস্টিক")
    assert len(of(got, "facility")) == 1
    medicines = of(got, "medication")
    assert [m["label"] for m in medicines] == ["(ab. Merofict (OVD)", "Tab. Renotom XR", "S. Esomoid (Lon"]
    assert all(m["status"] == "ambiguous" for m in medicines)  # never shown as sure, never corrected
    assert not any("ডায়াগনোস্টিক" in " ".join(written(m).values()) for m in medicines)
    unread = {i["original_text"] for i in of(got, "unread")}
    assert {"anown", "Elam", "I satacias ast in el", "bullock", "b"} <= unread  # kept, but apart from the text


def test_the_doctor_reads_back_from_the_text_and_only_the_name_and_number_go_into_the_record():
    items = read(page(*BROKEN), [(960, 1280)])["items"]
    for lang in ("bn", "en"):
        text = reading_text.write(items, "prescription")[lang]
        assert text.count("কল্পন") == 1 and "satacias" not in text
        back, _ = reading_text.read(text, items, "prescription")
        assert sorted(back, key=lambda i: i["id"]) == sorted((i for i in items if i["category"] != "unread"), key=lambda i: i["id"])
    fields = reading_map.to_fields("prescription", items)
    assert fields["prescriber_name"] == "ডা. মানবুব ইবনে কল্পন (জয়)" and fields["prescriber_registration"] == "A-00000"


def test_two_doctors_on_one_paper_stay_two_each_with_their_own_degrees():
    got = read(page(line("Dr. Synth Alpha", 40, 20), line("Dr. Mock Beta", 700, 20), line("MBBS, MD", 40, 60), line("BDS", 700, 60),
                    line("Name: Nobody", 40, 120), line("Rx", 40, 200), line("Tab. Synthol 5 mg 1+0+1", 40, 250)))
    assert [(d["original_text"], written(d)) for d in of(got, "doctor")] == [
        ("Dr. Synth Alpha", {"qualification": "MBBS, MD"}), ("Dr. Mock Beta", {"qualification": "BDS"})]


def test_a_doctor_whose_name_was_not_read_is_asked_for_and_never_made_up():
    got = read(page(line("MBBS, FCPS (Medicine)", 40, 20), line("Name: Nobody", 40, 120), line("Rx", 40, 200), line("Tab. Synthol 5 mg 1+0+1", 40, 250)))
    doctor, = of(got, "doctor")
    assert doctor["status"] == "illegible" and not doctor["original_text"]
    assert "[Unclear]\n- Qualifications: MBBS, FCPS (Medicine)" in reading_text.write(got["items"], "prescription")["en"]


def test_what_belongs_to_the_patient_never_becomes_the_doctors():
    got = read(page(line("Dr. Synth Alpha", 40, 20), line("Name: Nobody", 40, 80), line("Mobile: 01000-000000", 40, 120), line("Reg. No: 12345", 500, 120),
                    line("Rx", 40, 200), line("Tab. Synthol 5 mg 1+0+1", 40, 250)))
    assert written(of(got, "doctor")[0]) == {}


@pytest.mark.parametrize("advice", ["মোবাইল কম দেখবেন", "সমস্যা হলে হাসপাতালে যাবেন", "৭ দিন পর রিপোর্ট সাথে নিয়ে দেখা করবেন"])
def test_advice_below_the_medicines_is_not_taken_for_the_printed_foot(advice):
    got = read(page(line("Dr. Synth Alpha", 40, 20), line("Name: Nobody", 40, 80), line("Rx", 40, 200), line("Tab. Synthol 5 mg 1+0+1", 40, 250), line(advice, 40, 400)))
    assert written(of(got, "doctor")[0]) == {} and not of(got, "facility")


def test_visiting_hours_are_never_a_dose():
    got = read(page(line("Dr. Synth Alpha", 40, 20), line("Name: Nobody", 40, 80), line("Rx", 40, 200), line("Tab. Synthol 5 mg", 40, 250), line("1+0+1", 60, 300),
                    line("রোগী দেখার সময়: বিকাল ৫টা - রাত ৯টা", 40, 1300)))
    assert written(of(got, "medication")[0]) == {"frequency": "1+0+1"}
    assert "৫টা" in written(of(got, "doctor")[0])["chamber"]


def test_a_schedule_whose_pluses_were_read_as_digits_is_no_length_of_time():
    got = read(page(line("Rx", 40, 200), line("Tab. Synthol 5 mg", 40, 250), line("14041 - 14 days", 60, 300)))
    how = of(got, "medication")[0]["attributes"]
    assert how["duration"]["original_text"] == "14 days"
    assert how["special_instruction"] == {"original_text": "14041", "normalized": None, "status": "ambiguous"}


def test_a_blood_test_that_starts_like_a_broken_cap_is_not_a_medicine():
    got = read(page(line("Dr. Synth Alpha", 40, 20), line("Inv:", 40, 200), line("S. Creatinine", 40, 240), line("Rx", 420, 200), line("Tab. Synthol 5 mg 1+0+1", 420, 250)))
    assert [m["label"] for m in of(got, "medication")] == ["Tab. Synthol 5 mg"]
    assert [i["original_text"] for i in of(got, "investigation")] == ["S. Creatinine"]


@pytest.mark.parametrize("en, bn, same", [("Namuna Ibne Kalpan (Joy)", "নমুনা ইবনে কল্পন (জয়)", True), ("Porikkha Rahman", "পরীক্ষা রহমান", True),
                                          ("Synth Alpha", "নমুনা ইবনে কল্পন", False), ("Trial Medical College", "উদাহরণ জেনারেল ক্লিনিক", False)])
def test_a_name_is_the_same_in_two_scripts_only_when_it_sounds_the_same(en, bn, same):
    assert letterhead.alike(en, bn) is same and letterhead.alike(bn, en) is same


def test_a_paper_on_which_nothing_was_recognised_keeps_every_line_in_the_text():
    got = structuring.structure(page(line("xq", 40, 20, 0.4), line("zzkr mnp", 40, 60, 0.4)), SIZE)
    assert [i["category"] for i in got["items"]] == ["other", "other"]
