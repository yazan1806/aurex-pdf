"""Regression tests. Keys are generated per run and erased by TemporaryDirectory."""
import contextlib
from datetime import datetime, timedelta, timezone
import io
import tempfile
import unittest
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.ec import generate_private_key, SECP256R1
from cryptography.hazmat.primitives.serialization.pkcs12 import serialize_key_and_certificates
from cryptography.x509.oid import NameOID
import pypdf
import pymupdf as pdf

from engine.security import secure
from engine.editing import import_pages


def create_key(path):
    key = generate_private_key(SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Aurex QA Only")])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(hours=1)).not_valid_after(now + timedelta(hours=1))
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.KeyUsage(True, True, False, False, False, False, False, False, False),
                           critical=True).sign(key, hashes.SHA256()))
    path.write_bytes(serialize_key_and_certificates(b"QA", key, cert, None,
                                                   serialization.BestAvailableEncryption(b"test123")))


class SecurityTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.src, self.dst = self.root / "source.pdf", self.root / "output.pdf"
        with pdf.open() as sample:
            sample.new_page().insert_text((30, 60), "email person@example.com 123-45-6789")
            sample[0].insert_text((30, 130), "4111 1111 1111 1111")
            sample.new_page().insert_text((30, 60), "Second page")
            sample.set_metadata({"author": "private-tag"})
            sample.embfile_add("secret", b"private-attachment")
            sample.save(self.src)

    def test_aes(self):
        options = dict(action="protect", newPassword="café-test", ownerPassword="owner123",
                       allowCopy=False, allowEdit=False, allowPrint=False)
        secure(self.src, self.dst, options)
        reader = pypdf.PdfReader(self.dst)
        self.assertTrue(reader.is_encrypted)
        self.assertEqual(reader.trailer["/Encrypt"]["/Length"], 256)
        self.assertEqual(reader.trailer["/Encrypt"]["/CF"]["/StdCF"]["/CFM"], "/AESV3")
        self.assertEqual(reader.decrypt("bad"), 0)
        self.assertEqual(reader.decrypt("café-test"), 1)
        with pdf.open(self.dst) as doc:
            self.assertTrue(doc.authenticate("café-test"))
            self.assertFalse(doc.permissions & (pdf.PDF_PERM_PRINT | pdf.PDF_PERM_COPY | pdf.PDF_PERM_MODIFY))
        output = self.root / "opened.pdf"
        for password in ("bad", "café-test"):
            with self.assertRaises((ValueError, PermissionError)):
                secure(self.dst, output, dict(action="unprotect", password=password))
        self.assertFalse(output.exists())
        secure(self.dst, output, dict(action="unprotect", password="owner123"))
        reader = pypdf.PdfReader(output)
        self.assertFalse(reader.is_encrypted)
        self.assertIn("Second page", reader.pages[1].extract_text())
        with self.assertRaises(PermissionError):
            secure(self.dst, output, dict(action="sanitize", password="café-test"))

    def test_merge_respects_empty_user_password_copy_restriction(self):
        import pikepdf
        with pikepdf.open(self.src) as source:
            source.save(self.dst, encryption=pikepdf.Encryption(owner="owner123", user="",
                        allow=pikepdf.Permissions(extract=False)))
        with pdf.open(self.dst) as source:
            self.assertFalse(source.is_encrypted)
            self.assertFalse(source.permissions & pdf.PDF_PERM_COPY)
        with pdf.open() as target:
            target.new_page()
            with self.assertRaises(PermissionError):
                import_pages(target, [str(self.dst)], 1)
            self.assertEqual(len(target), 1)

    def test_password_validation(self):
        for args in (dict(newPassword=""), dict(newPassword="abc", allowCopy=False),
                     dict(newPassword="A" * 128), dict(newPassword="abc", ownerPassword="abc", allowEdit=False)):
            with self.assertRaises(ValueError):
                secure(self.src, self.dst, dict(action="protect", **args))
        with self.assertRaises(ValueError):
            secure(self.src, self.src, dict(action="protect", newPassword="xyz"))

    def test_sanitize(self):
        secure(self.src, self.dst, dict(action="sanitize"))
        reader = pypdf.PdfReader(self.dst)
        self.assertEqual(len(reader.pages), 2)
        self.assertFalse(reader.attachments)
        self.assertFalse(reader.metadata and reader.metadata.author)
        for page in reader.pages:
            self.assertEqual(len(page.images), 1)
            self.assertEqual(page.extract_text().strip(), "")
        self.assertNotIn(b"private-", self.dst.read_bytes())

    def test_sensitive(self):
        hits = secure(self.src, "", dict(action="sensitive"))["matches"]
        self.assertEqual({item["kind"] for item in hits}, {"Email", "US SSN", "Payment card"})
        self.assertTrue(all(i["page"] == 0 and i["rect"][2] > i["rect"][0] for i in hits))

    def test_sign(self):
        key = self.root / "key.pfx"
        create_key(key)
        self.assertEqual(secure(self.src, "", dict(action="verify"))["signatures"], [])
        secure(self.src, self.dst, dict(action="sign", certificate=key,
               certificatePassword="test123", reason="Regression"))
        reader = pypdf.PdfReader(self.dst)
        signature = next(iter(reader.get_fields().values()))
        self.assertEqual(signature["/FT"], "/Sig")
        self.assertEqual(signature["/V"]["/Reason"], "Regression")
        self.assertTrue(self.dst.read_bytes().startswith(self.src.read_bytes()))
        with contextlib.redirect_stderr(io.StringIO()):
            result = secure(self.dst, "", dict(action="verify"))["signatures"][0]
        self.assertTrue(result["intact"] and result["valid"] and result["unchanged"], result)
        self.assertFalse(result["trusted"], result)
        self.assertIn("Aurex QA Only", result["signer"])
        # An independent incremental update must never report full current coverage.
        with pdf.open(self.dst) as doc:
            doc[0].insert_text((30, 100), "Later revision")
            doc.saveIncr()
        with contextlib.redirect_stderr(io.StringIO()):
            update = secure(self.dst, "", dict(action="verify"))["signatures"][0]
        self.assertFalse(update["unchanged"], update)


if __name__ == "__main__":
    unittest.main()
