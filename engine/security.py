"""Local PDF protection, offline signature checks and document hygiene."""

import math
import os
import re
import uuid
from pathlib import Path

import pymupdf as pdf


_job = None


def confine_worker():
    """Contain worker descendants and resource consumption on Windows.

    The non-inheritable job handle belongs only to the worker. On cancellation,
    its closure ends any remaining Office or Java helpers, including grandchildren.
    """
    global _job
    if os.name != "nt" or _job is not None:
        return
    import threading
    import win32api
    import win32event
    import win32job as job

    handle = job.CreateJobObject(None, "Aurex-" + str(uuid.uuid4()))
    limits = job.QueryInformationJobObject(handle, job.JobObjectExtendedLimitInformation)
    basic = limits["BasicLimitInformation"]
    basic["LimitFlags"] = (job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE |
                           job.JOB_OBJECT_LIMIT_ACTIVE_PROCESS |
                           job.JOB_OBJECT_LIMIT_JOB_MEMORY |
                           job.JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION)
    basic["ActiveProcessLimit"] = 12
    limits["JobMemoryLimit"] = 6 * 1024**3
    job.SetInformationJobObject(handle, job.JobObjectExtendedLimitInformation, limits)
    job.AssignProcessToJobObject(handle, win32api.GetCurrentProcess())
    _job = handle
    # A host process already running in a job can disallow nested UI policies.
    # Keep the process-tree limits even when that optional policy is unavailable.
    try:
        ui = (job.JOB_OBJECT_UILIMIT_READCLIPBOARD | job.JOB_OBJECT_UILIMIT_WRITECLIPBOARD |
              job.JOB_OBJECT_UILIMIT_SYSTEMPARAMETERS | job.JOB_OBJECT_UILIMIT_DISPLAYSETTINGS |
              job.JOB_OBJECT_UILIMIT_EXITWINDOWS | job.JOB_OBJECT_UILIMIT_DESKTOP)
        job.SetInformationJobObject(handle, job.JobObjectBasicUIRestrictions, {"UIRestrictionsClass": ui})
    except win32api.error:
        pass
    parent = os.getenv("AUREX_DESKTOP_PID")
    if parent:
        # A development Python launcher may sit between Electron and the worker.
        # Watching both handles allows cancellation even during native processing.
        owners = [win32api.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE only
                  for pid in {int(parent), os.getppid()}]

        def watch():
            win32event.WaitForMultipleObjects(owners, False, win32event.INFINITE)
            os._exit(1)

        threading.Thread(target=watch, daemon=True).start()


def is_signed(doc):
    """Conservative editing warning, separate from signature verification."""
    if doc.get_sigflags() > 0 and doc.get_sigflags() & 1:
        return True
    for ref in range(1, doc.xref_length()):
        if doc.xref_is_stream(ref):
            continue
        # Some producers omit AcroForm, use a direct /V, or omit SigFlags.
        keys = doc.xref_get_keys(ref)
        for key in ("", "V/", "Perms/DocMDP/"):
            if (key.split("/")[0] if key else "ByteRange") not in keys:
                continue
            if (doc.xref_get_key(ref, key+"ByteRange")[0] in ("array","xref") and
                    doc.xref_get_key(ref, key+"Contents")[0] != "null"):
                return True
    return False


def _check_shared_artwork(doc, page, area):
    """Reject partial edits that would leave another reference to original artwork."""
    message = ("This area uses artwork repeated elsewhere in the PDF. "
               "Review every occurrence before sharing. Create a sanitized image-only "
               "copy first, then redact the matching areas on the copy.")
    forms = page.get_xobjects()
    targets = {ref for ref, _, parent, box in forms
               if parent == 0 and (pdf.Rect(box) * page.transformation_matrix).intersects(area)}
    for ref, _, parent, _ in forms:
        if parent in targets:
            targets.add(ref)
    images = page.get_image_info(hashes=True)
    digests = {im["digest"] for im in images if pdf.Rect(im["bbox"]).intersects(area)}
    if not targets and not digests:
        return
    if digests and sum(im["digest"] in digests for im in images) > len(digests):
        raise ValueError(message)
    if targets:
        seen = set()
        sources = {}
        for ref, name, parent, _ in forms:
            if ref not in targets:
                continue
            if ref in seen:
                raise ValueError(message)
            seen.add(ref)
            if parent not in sources:
                sources[parent] = doc.xref_stream(parent) if parent else page.read_contents()
            commands = sources[parent] or b""
            if len(re.findall(rb"/" + re.escape(name.encode()) + rb"\s+Do\b", commands)) > 1:
                raise ValueError(message)
    for other in doc:
        if other.number == page.number:
            continue
        if targets and any(row[0] in targets for row in other.get_xobjects()):
            raise ValueError(message)
        if digests and any(im["digest"] in digests for im in other.get_image_info(hashes=True)):
            raise ValueError(message)


def redact(doc, q):
    if __package__:
        from .editing import region, remove_text
    else:
        from editing import region, remove_text
    page = doc[q.get("page", 0)]
    area = region(page, q["rect"])
    _check_shared_artwork(doc, page, area)
    remove_text(page, [area], permanent=True)
    return {}


def _password(q, name):
    value = q.get(name) or ""
    if not isinstance(value, str) or "\0" in value or len(value.encode("utf-8")) > 127:
        raise ValueError("PDF passwords must fit in 127 UTF-8 bytes and contain no NUL characters.")
    return value


def _protection(src, dest, q):
    import pikepdf as pike

    limit = 256 << 20
    pike.settings.set_qpdf_limits(flate_max_memory=limit, dct_max_memory=limit,
                                 png_max_memory=limit, run_length_max_memory=limit,
                                 tiff_max_memory=limit)
    password = q.get("password") or ""
    try:
        doc = pike.open(src, password=password)
    except pike.PasswordError:
        raise ValueError("Check the original owner password.") from None
    with doc:
        if doc.is_encrypted and (not password or not doc.owner_password_matched):
            raise PermissionError("Enter the owner password to change protection.")
        if q["action"] == "unprotect":
            if not doc.is_encrypted:
                raise ValueError("This file is already unencrypted.")
            doc.save(dest, encryption=False)
            return {"encrypted": False}
        user = _password(q, "newPassword")
        if not user:
            raise ValueError("Enter a new password to open the PDF.")
        owner = _password(q, "ownerPassword") or user
        printing, copy, edit = (bool(q.get("allow" + k, True)) for k in ("Print", "Copy", "Edit"))
        if not all((printing, copy, edit)) and owner == user:
            raise ValueError("Choose a separate owner password to manage restrictions.")
        allowed = pike.Permissions(
            print_lowres=printing, print_highres=printing, accessibility=True, extract=copy,
            modify_annotation=edit, modify_assembly=edit, modify_form=edit, modify_other=edit,
        )
        doc.save(dest, encryption=pike.Encryption(user=user, owner=owner, R=6,
                                                 allow=allowed, aes=True, metadata=True))
    return {"encrypted": True}


def _sign(src, dest, q):
    from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
    from pyhanko.sign import signers

    key_path = Path(q.get("certificate") or "")
    if not key_path.is_file() or key_path.suffix.lower() not in {".pfx", ".p12"}:
        raise ValueError("Choose a local PKCS#12 certificate (.p12 or .pfx) with a private key.")
    with open(src, "rb") as stream:
        writer = IncrementalPdfFileWriter(stream)
        if writer.prev.encrypted:
            raise ValueError("Remove password protection before signing.")
        signer = signers.SimpleSigner.load_pkcs12(
            str(key_path), passphrase=(q.get("certificatePassword") or "").encode("utf-8") or None
        )
        if signer is None or signer.signing_key is None:
            raise ValueError("Check the certificate, private key and password.")
        field = q.get("field") or "Aurex_" + uuid.uuid4().hex
        metadata = signers.PdfSignatureMetadata(field_name=field, reason=q.get("reason") or None)
        with open(dest, "wb") as output:
            signers.sign_pdf(writer, metadata, signer=signer, output=output,
                             existing_fields_only=bool(q.get("field")))
    return {"field": field}


def _verify(src, q):
    from pyhanko.pdf_utils.reader import PdfFileReader
    from pyhanko.pdf_utils.crypt.api import AuthStatus
    from pyhanko.sign.validation import validate_pdf_signature
    from pyhanko.sign.validation.status import SignatureCoverageLevel
    from pyhanko_certvalidator import ValidationContext

    signatures = []
    with open(src, "rb") as stream:
        reader = PdfFileReader(stream)
        if reader.encrypted and reader.decrypt(q.get("password") or "").status == AuthStatus.FAILED:
            raise ValueError("Check the PDF password.")
        for signature in reader.embedded_regular_signatures:
            result = dict(field=signature.field_name, signer="Unknown", intact=False, valid=False,
                          unchanged=False, trusted=False)
            try:
                # Never retrieve AIA / OCSP / CRL URLs supplied by a document.
                context = ValidationContext(allow_fetching=False, revocation_mode="soft-fail")
                result["signer"] = signature.signer_cert.subject.human_friendly
                status = validate_pdf_signature(signature, signer_validation_context=context,
                                                ts_validation_context=context)
                result.update(intact=status.intact, valid=status.valid, trusted=status.trusted,
                              unchanged=status.coverage == SignatureCoverageLevel.ENTIRE_FILE,
                              summary=status.summary())
            except Exception as exc:
                # An unsupported or malformed signature must not mask another signature.
                result["summary"] = f"Could not validate ({type(exc).__name__})"
            signatures.append(result)
    return {"signatures": signatures}


def _sanitize(doc, dest, q):
    """Rebuild from visible pixels only, retaining no source PDF objects."""
    dpi = int(q.get("dpi") or 180)
    if not 72 <= dpi <= 600:
        raise ValueError("Choose a resolution from 72 to 600 dpi.")
    with pdf.open() as clean:
        for page in doc:
            bounds = page.rect
            scale = min(dpi / 72, math.sqrt(25_000_000 / bounds.get_area()),
                        32000 / max(bounds.width, bounds.height))
            pixmap = page.get_pixmap(matrix=pdf.Matrix(scale, scale), alpha=False, annots=True)
            target = clean.new_page(width=bounds.width, height=bounds.height)
            target.insert_image(target.rect, pixmap=pixmap, keep_proportion=False)
            del pixmap
        clean.save(dest, garbage=4, deflate=True)
    return {"pages": len(doc)}


_CANDIDATES = {
    "Email": re.compile(r"[\w.+%-]{1,64}@[\w.-]{1,250}\.\w{2,24}\b"),
    "US SSN": re.compile(r"\b\d{3}-\d{2}-\d{4}\b"),
    "IBAN": re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z\d]){11,30}\b", re.I),
    "Payment card": re.compile(r"\b(?:\d[ -]?){12,18}\d\b"),
    "Phone": re.compile(r"(?<!\w)\+\d(?:[ ().-]?\d){7,14}\b"),
}


def _sensitive(doc, q):
    hits = []
    for page_num in q.get("pages") or range(len(doc)):
        page = doc[page_num]
        for block in page.get_text("rawdict", flags=pdf.TEXTFLAGS_RAWDICT & ~pdf.TEXT_PRESERVE_IMAGES)["blocks"]:
            for line in block.get("lines", []):
                chars = [ch for span in line["spans"] for ch in span["chars"]]
                text = "".join(ch["c"] for ch in chars)
                for kind, pattern in _CANDIDATES.items():
                    for match in pattern.finditer(text):
                        rect = pdf.Rect()
                        for ch in chars[match.start():match.end()]:
                            rect |= pdf.Rect(ch["bbox"])
                        hits.append(dict(page=page_num, kind=kind, text=match.group(), rect=list(rect)))
    return {"matches": hits}


def secure(src: str, dest: str, q: dict) -> dict:
    """Write to a caller-managed temporary destination or return diagnostics."""
    action = q["action"]
    if action == "verify":
        return _verify(src, q)
    if action != "sensitive":
        if not dest or Path(src).resolve() == Path(dest).resolve() or (
            Path(dest).exists() and Path(src).samefile(dest)
        ):
            raise ValueError("Choose a different file for the output.")
    if action in ("protect", "unprotect"):
        return _protection(src, dest, q)
    if action == "sign":
        return _sign(src, dest, q)
    if action not in ("sanitize", "sensitive"):
        raise ValueError("Unknown security operation.")
    with pdf.open(src) as doc:
        if not doc.is_pdf:
            raise ValueError("Select a PDF.")
        password = q.get("password") or ""
        if doc.needs_pass or doc.metadata.get("encryption"):
            auth = doc.authenticate(password)
            if not auth:
                raise ValueError("Check the PDF password.")
            if not auth & 4 and (action == "sanitize" or not doc.permissions & pdf.PDF_PERM_COPY):
                raise PermissionError("Enter the owner password for this operation.")
        return _sensitive(doc, q) if action == "sensitive" else _sanitize(doc, dest, q)
