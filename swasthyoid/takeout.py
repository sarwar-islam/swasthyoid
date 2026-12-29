"""The patient's own data with the original photos, as one ZIP file (owner request 2026-12-26, 6.4). It is made while it is sent: no copy of the
decrypted photos is written to the disk, only one photo at a time is in memory, and there is no link that somebody else could open later."""
import io
import zipfile

from swasthyoid.capture import documents

EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png"}
MISSING = "not-included.txt"


class _Sent(io.RawIOBase):
    """What the ZIP writer has written and nobody has sent yet."""

    def __init__(self):
        self.parts = []

    def writable(self):
        return True

    def write(self, data):
        self.parts.append(bytes(data))
        return len(data)

    def take(self):
        parts, self.parts = self.parts, []
        return b"".join(parts)


def zipped(files, pages):
    """The bytes of the ZIP, piece by piece. `files`: (name, bytes); `pages`: rows of documents.originals. A photo that fails its integrity check is
    left out and named in not-included.txt, so the file never looks complete when it is not."""
    sent, missing = _Sent(), []
    with zipfile.ZipFile(sent, "w") as out:
        for name, data in files:
            out.writestr(name, data, zipfile.ZIP_DEFLATED)
            yield sent.take()
        for page in pages:
            name = f"photos/{page['created_at']:%Y-%m-%d}-{page['doc_type']}-{str(page['document_id'])[:8]}-{page['n']}.{EXTENSIONS[page['content_type']]}"
            try:
                data = documents.original(page)
            except documents.Corrupted:
                missing.append(name)
                continue
            out.writestr(name, data, zipfile.ZIP_STORED)  # a photo is compressed already
            yield sent.take()
        if missing:
            out.writestr(MISSING, "\n".join(missing) + "\n")
    yield sent.take()
