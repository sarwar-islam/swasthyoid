"""M2 — documents: the uploaded originals and their status (FRD M2).

Uploading stores the images and a row with status `uploaded`, nothing more. It never
creates events and never verifies anything: that is M3's confirm step.

Before anything is stored every image is really decoded (JPEG or PNG within the pixel cap: `imaging.load`, once) and
quality-checked (`imaging.check_measures`, provisional limits). A file that cannot be used is refused whatever the caller
asks (UploadRejected). A file that decodes but looks poor is refused with its reason codes (QualityWarning) unless the
caller passed upload_anyway, in which case the warnings are stored with the image and an audit entry records the override
(decision D5, docs/DECISIONS.md "Phase 5"). The original bytes are stored exactly as received.
"""
import hashlib
import io
import threading
from uuid import uuid4

import pypdfium2
from psycopg.rows import dict_row

from swasthyoid.capture import imaging, storage
from swasthyoid.core import audit

# Engineering limits, not FRD values.
MAX_IMAGES = 10
MAX_IMAGE_BYTES = 10 * 1024 * 1024

# Document state machine, FRD M2/M3. verified and rejected are terminal.
TRANSITIONS = {
    "uploaded": {"extracting", "needs_review"},  # needs_review: manual entry before any extraction (D12)
    "extracting": {"needs_review", "extraction_failed"},
    "extraction_failed": {"extracting", "needs_review"},
    "needs_review": {"verified", "rejected", "extracting"},  # extracting: another AI reading (extraction.retry_extraction)
    "verified": set(),
    "rejected": set(),
}

_SIGNATURES = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")
# decoding and measuring a large page takes a lot of memory: only this many pages are checked at the same time
_CHECKS = threading.BoundedSemaphore(2)
_PDF = b"%PDF-"
_PDFIUM = threading.Lock()  # pdfium is not thread-safe, and uploads run in a thread pool
PDF_SCALE = 200 / 72  # 200 dots per inch: small print stays readable for the OCR
PDF_MAX_PIXELS = 12_000_000  # a very large page is rendered smaller, well under imaging.MAX_PIXELS


class Corrupted(Exception):
    """A stored original no longer matches the hash recorded at upload."""


class UploadRejected(Exception):
    """A file that cannot be stored, and that no choice by the caller changes. `code` is a stable machine-readable word
    (image_file_too_large, image_unsupported, image_undecodable, image_too_large); `page` is its 1-based position."""

    def __init__(self, code, page):
        super().__init__(code)
        self.code, self.page = code, page


class QualityWarning(Exception):
    """Every file decodes, but some look poor. `pages` is [(page, [reason codes])] for those pages only. The caller may
    retake the photo or repeat the upload with upload_anyway."""

    def __init__(self, pages):
        super().__init__("image_quality_warning")
        self.pages = pages


def pdf_pages(files):
    """Each PDF in `files` replaced by its pages as JPEG pictures; other files unchanged. Returns (images, rendered), where
    rendered is the set of 0-based positions that came from a PDF: they are not photos, so the photo-quality checks (glare,
    blur, skew) do not apply to them. The PDF itself is not kept. UploadRejected (pdf_unreadable, image_file_too_large)
    names the file's 1-based position; ValueError when the pages come to more than MAX_IMAGES."""
    images, rendered = [], set()
    for position, data in enumerate(files, 1):
        if not data or not data.startswith(_PDF):
            images.append(data)
            continue
        if len(data) > MAX_IMAGE_BYTES:
            raise UploadRejected("image_file_too_large", position)
        try:
            with _PDFIUM:
                document = pypdfium2.PdfDocument(data)  # no form or script support is started: nothing in it runs
                try:
                    if len(document) + len(images) > MAX_IMAGES:
                        raise ValueError(f"a document needs 1 to {MAX_IMAGES} pages")
                    for page in document:
                        width, height = page.get_size()
                        scale = min(PDF_SCALE, (PDF_MAX_PIXELS / max(width * height, 1)) ** 0.5)
                        out = io.BytesIO()
                        page.render(scale=scale, grayscale=True).to_pil().save(out, "JPEG", quality=90)
                        rendered.add(len(images))
                        images.append(out.getvalue())
                finally:
                    document.close()
        except ValueError:
            raise
        except Exception:  # a damaged, encrypted or otherwise unreadable PDF
            raise UploadRejected("pdf_unreadable", position) from None
    return images, rendered


def inspect_images(images, *, upload_anyway=False, rendered=frozenset()):
    """Validate every image and return [{content_type, ext, warnings}] in order, or raise. Touches no database and no file.
    ValueError for the number of images or an empty one; UploadRejected for a file that cannot be used; QualityWarning
    (unless upload_anyway) for decodable but poor pages. The cheap checks for every page run before any decoding."""
    if not 1 <= len(images) <= MAX_IMAGES:
        raise ValueError(f"a document needs 1 to {MAX_IMAGES} images")
    for page, data in enumerate(images, 1):
        if not data:
            raise ValueError("an image must not be empty")
        if len(data) > MAX_IMAGE_BYTES:
            raise UploadRejected("image_file_too_large", page)
        if not data.startswith(_SIGNATURES):  # by content, never by the file name or type the client claims
            raise UploadRejected("image_unsupported", page)
    checked, flagged = [], []
    for page, data in enumerate(images, 1):
        with _CHECKS:
            try:
                grey, kind = imaging.load(data, exif=True)  # the one decode of this image
            except imaging.ImageRejected as e:
                raise UploadRejected(e.args[0], page) from None
            reasons = [] if page - 1 in rendered else imaging.check_measures(imaging.measure_grey(grey))
            del grey
        content_type, ext = imaging.CONTENT_TYPES[kind]
        checked.append({"content_type": content_type, "ext": ext, "warnings": reasons})
        if reasons:
            flagged.append((page, reasons))
    if flagged and not upload_anyway:
        raise QualityWarning(flagged)
    return checked


def create(conn, *, patient_id, doc_type, uploaded_by, images, upload_anyway=False, actor=None, context=None):
    """Store the original images and the document row (status `uploaded`). All or nothing.
    The caller must already have authorised uploaded_by to upload for patient_id. See the module note for what is refused;
    when warnings are overridden the audit entry `document.upload_override` is written in the same transaction (actor and
    context as extraction.start_manual_entry takes them)."""
    images, rendered = pdf_pages(images)
    kinds = inspect_images(images, upload_anyway=upload_anyway, rendered=rendered)
    document_id, written = uuid4(), []
    try:
        with conn.transaction():
            row = conn.cursor(row_factory=dict_row).execute(
                "INSERT INTO documents (id, patient_id, doc_type, uploaded_by) VALUES (%s, %s, %s, %s) RETURNING *",
                [document_id, patient_id, doc_type, uploaded_by],
            ).fetchone()
            for n, (data, kind) in enumerate(zip(images, kinds), 1):
                key = f"patients/{patient_id}/documents/{document_id}/{n}.{kind['ext']}"
                storage.put(key, data)
                written.append(key)
                conn.execute(
                    "INSERT INTO document_images (document_id, n, storage_key, content_type, size_bytes, sha256, "
                    "quality_warnings) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                    [document_id, n, key, kind["content_type"], len(data), hashlib.sha256(data).hexdigest(),
                     kind["warnings"]],
                )
            overridden = [(n, k["warnings"]) for n, k in enumerate(kinds, 1) if k["warnings"]]
            if overridden:  # only reachable with upload_anyway: the warnings were shown and accepted
                audit.append(conn, action="document.upload_override", result="allow", patient_id=patient_id,
                             resource_type="document", resource_id=document_id,
                             reason="; ".join(f"page {n}: {','.join(w)}" for n, w in overridden),
                             actor_id=actor.id if actor else uploaded_by, actor_role=actor.role if actor else None,
                             **(context or {}))
    except BaseException:
        for key in written:  # the rows rolled back; do not leave orphan files
            storage.discard(key)
        raise
    return get(conn, document_id)


def _images(conn, document_id):
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT n, content_type, size_bytes, sha256, quality_warnings FROM document_images WHERE document_id = %s ORDER BY n",
        [document_id],
    ).fetchall()


def get(conn, document_id):
    """The document row with its image records, or None."""
    row = conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM documents WHERE id = %s", [document_id]).fetchone()
    return row and {**row, "images": _images(conn, document_id)}


def verified_twin(conn, doc):
    """The id of the patient's already verified document with exactly the same pages as `doc`, or None. The original files are
    compared by hash, so a new photo of the same paper is not found: that one the patient sees on the timeline."""
    row = conn.execute(
        "SELECT d.id FROM documents d WHERE d.patient_id = %s AND d.id <> %s AND d.status = 'verified' AND "
        "(SELECT array_agg(i.sha256 ORDER BY i.n) FROM document_images i WHERE i.document_id = d.id) = "
        "(SELECT array_agg(i.sha256 ORDER BY i.n) FROM document_images i WHERE i.document_id = %s) "
        "ORDER BY d.created_at LIMIT 1", [doc["patient_id"], doc["id"], doc["id"]]).fetchone()
    return row and row[0]


def list_for_patient(conn, patient_id):
    rows = conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM documents WHERE patient_id = %s ORDER BY created_at DESC, id", [patient_id]).fetchall()
    return [{**r, "images": _images(conn, r["id"])} for r in rows]


def read_image(conn, document_id, n):
    """(content_type, original bytes), or None. Raises Corrupted if the file was altered."""
    row = conn.cursor(row_factory=dict_row).execute(
        "SELECT document_id, storage_key, content_type, sha256 FROM document_images WHERE document_id = %s AND n = %s",
        [document_id, n],
    ).fetchone()
    return row and (row["content_type"], original(row))


def original(row):
    """The original bytes of a document_images row. Raises Corrupted if the file is missing or was altered."""
    try:
        data = storage.get(row["storage_key"])
    except Exception as e:  # missing file, or it does not decrypt
        raise Corrupted(str(row["document_id"])) from e
    if hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise Corrupted(str(row["document_id"]))
    return data


def originals(conn, patient_id):
    """Every page of every document of this patient, oldest first: what `original` needs, without the files themselves."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT i.document_id, i.n, i.storage_key, i.content_type, i.sha256, d.doc_type, d.created_at FROM document_images i "
        "JOIN documents d ON d.id = i.document_id WHERE d.patient_id = %s ORDER BY d.created_at, d.id, i.n", [patient_id]).fetchall()


def set_status(conn, document_id, target):
    """Move a document along the state machine; raises on an illegal move."""
    with conn.transaction():
        row = conn.execute("SELECT status FROM documents WHERE id = %s FOR UPDATE", [document_id]).fetchone()
        if row is None:
            raise LookupError("document not found")
        if target not in TRANSITIONS[row[0]]:
            raise ValueError(f"illegal document transition: {row[0]} -> {target}")
        # a document entering `extracting` is due at once; without a time it would never be picked up
        conn.execute(
            "UPDATE documents SET status = %s, updated_at = clock_timestamp(), next_extraction_at = "
            "CASE WHEN %s = 'extracting' THEN clock_timestamp() ELSE next_extraction_at END WHERE id = %s",
            [target, target, document_id])
