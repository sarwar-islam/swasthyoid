"""What leaves for a cloud AI (2.4): no metadata, and the lines that hold only the patient's own identifiers covered. Synthetic only."""
import io

import numpy as np
import pytest
from PIL import Image

from swasthyoid.capture import imaging, masking

PHONE, HEALTH_ID, BOX = "+8801700000001", "SID-1234567897", [0.1, 0.1, 0.5, 0.2]


@pytest.mark.parametrize("text, covered", [
    ("Name: Synthetic Person", True), ("Patient's Name : SYNTH PERSON", True), ("রোগীর নামঃ নমুনা রোগী", True),
    ("Mobile: 01700-000001", True), ("মোবাইল নম্বর: ০১৭০০০০০০০১", True), ("+88 01700 000001", True), ("Health ID: SID-1234567897", True),
    ("Name: Synthetic Person  Age: 45", False),       # the age is needed
    ("Date: 12/12/2026", False), ("Dr. Synthetic Doctor", False), ("Phone: 01811111111", False),  # not the patient's own number
    ("Tab. Synthol 500 mg 1+0+1", False), ("Serial 01700000001 call after 5 pm", False), ("", False),
])
def test_only_a_line_with_nothing_but_the_patients_identifier_is_covered(text, covered):
    got = masking.covers([{"page": 2, "text": text, "box": BOX}], PHONE, HEALTH_ID)
    assert got == ({2: [BOX]} if covered else {})


def test_a_line_without_a_place_on_the_photo_covers_nothing():
    assert masking.covers([{"page": 1, "text": "Name: Synthetic Person", "box": None}], PHONE, HEALTH_ID) == {}


@pytest.mark.parametrize("kind", ["JPEG", "PNG"])
def test_the_copy_has_no_metadata_and_the_box_is_painted_over(kind):
    exif = Image.Exif()
    exif[0x010F] = "SYNTH-CAMERA"
    exif[0x0112] = 6  # stored sideways: the box is on the picture as a person sees it
    exif.get_ifd(0x8825)[1] = "N"  # GPS
    out = io.BytesIO()
    Image.new("RGB", (200, 400), "white").save(out, kind, exif=exif)
    original = out.getvalue()
    sent, _ = imaging.strip_metadata(original, [BOX])
    with Image.open(io.BytesIO(sent)) as copy:
        assert copy.size == (400, 200) and not copy.getexif() and b"SYNTH-CAMERA" not in sent
        grey = np.asarray(copy.convert("L"))
    assert abs(int(grey[30, 120]) - 128) < 6 and grey[150, 300] > 250  # inside the box, outside it
    assert out.getvalue() == original
