# Aurex PDF 0.13.0 development release

This version builds on the verified 0.12.1 release. It adds reconstructed scanned tables, arithmetic form calculations, and translations of comment and calculation controls.

- OCR spreadsheet conversion can reconstruct continuous ruled grids using raster line detection and assign recognized words to cells. Independent XLSX readback verified numeric values and an empty cell. Complex, broken, skewed or overlapping grids may require manual correction.
- Form calculations support addition, subtraction, multiplication and division. The optional automatic setting persists a declarative formula in the PDF, evaluates chains, rejects cycles and updates the result when a field is filled in Aurex. Other PDF readers can display saved values. They do not execute Aurex's local formula metadata. The test reopened the PDF and verified the updated result with pypdf.
- Comment filters, sorting, reply and reopening controls and the calculation dialog have translations in the six additional supported languages.

All 61 Python regression tests passed. The unpacked packaged application passed ten worker tests and three desktop suites covering forms, conversion and reading, editing and recovery. The logs are in docs/results/0.13. The installer built and passed 7-Zip container verification. The portable and source ZIP CRCs and release SHA-256 checksums passed. The newly built installer wizard and separately extracted payload were not exercised to conserve disk space. Full original specification gaps remain, including conversion fidelity, complex editing, accessibility, localization, complete Windows isolation and hardware testing.
