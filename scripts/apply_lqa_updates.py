#!/usr/bin/env python3
"""Apply yellow-highlighted LQA updates from client docx files to locale translation.json."""
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
REPO = Path(__file__).resolve().parent.parent
LOCALES = REPO / "frontend" / "src" / "locales"
DOCS_BASE = Path(
    r"c:\Users\ShivaSaraswat\Downloads\Proof reading & Validation\Proof reading & Validation"
)
DOC_FILES = {
    "fr": DOCS_BASE / "English_to_French_LQA_Final.docx",
    "de": DOCS_BASE / "English_to_German_LQA_Final.docx",
    "it": DOCS_BASE / "English_to_Italian_LQA_Final.docx",
    "es": DOCS_BASE / "English_to_Spanish_LQA_Final.docx",
}
HEADER_PAIRS = {
    ("english", "french"),
    ("english", "german"),
    ("english", "italian"),
    ("english", "spain"),
    ("english", "spanish"),
}


def normalize(text: str) -> str:
    text = text.replace("\u2014", "-").replace("\u2013", "-")
    text = text.replace("\u2018", "'").replace("\u2019", "'")
    text = text.replace("\u201c", '"').replace("\u201d", '"')
    text = text.replace("\u2026", "...")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def en_aliases(text: str) -> set[str]:
    aliases = {text, normalize(text)}
    for variant in list(aliases):
        aliases.add(variant.replace(" RC ", " RO "))
        aliases.add(variant.replace("(RC ", "(RO "))
        aliases.add(variant.replace(" RC)", " RO)"))
        aliases.add(variant.replace(" to RC", " to RO"))
        aliases.add(variant.replace(" RC ", " RO "))
        aliases.add(variant.replace("RC ", "RO "))
        aliases.add(variant.replace(" RC", " RO"))
    return {a for a in aliases if a}


def _paragraph_yellow(p) -> bool:
    p_pr = p.find(f"{W}pPr")
    if p_pr is not None:
        r_pr = p_pr.find(f"{W}rPr")
        if r_pr is not None:
            hl = r_pr.find(f"{W}highlight")
            if hl is not None and hl.get(f"{W}val") in ("yellow", "lightYellow"):
                return True
    for r in p.iter(f"{W}r"):
        r_pr = r.find(f"{W}rPr")
        if r_pr is not None:
            hl = r_pr.find(f"{W}highlight")
            if hl is not None and hl.get(f"{W}val") in ("yellow", "lightYellow"):
                return True
    return False


def _cell_lines(tc) -> list[tuple[str, bool]]:
    lines = []
    for p in tc.findall(f".//{W}p"):
        text = "".join((t.text or "") for t in p.iter(f"{W}t")).strip()
        if text:
            lines.append((text, _paragraph_yellow(p)))
    return lines


def parse_docx_pairs(path: Path):
    with zipfile.ZipFile(path) as z:
        xml = z.read("word/document.xml")
    root = ET.fromstring(xml)
    pairs = []
    for tr in root.findall(f".//{W}tr"):
        cells = tr.findall(f"{W}tc")
        if len(cells) < 2:
            continue
        en_parts = _cell_lines(cells[0])
        tr_parts = _cell_lines(cells[1])
        if not en_parts or not tr_parts:
            continue
        en = en_parts[0][0]
        translation = tr_parts[0][0]
        updated = any(y for _, y in tr_parts)
        if (en.lower(), translation.lower()) in HEADER_PAIRS:
            continue
        pairs.append({"en": en, "translation": translation, "updated": updated})
    return pairs


def flatten(obj, prefix=""):
    out = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            p = f"{prefix}.{k}" if prefix else k
            out.update(flatten(v, p))
    elif isinstance(obj, str):
        out[prefix] = obj
    return out


def unflatten(flat: dict):
    root = {}
    for path, value in flat.items():
        parts = path.split(".")
        cur = root
        for part in parts[:-1]:
            cur = cur.setdefault(part, {})
        cur[parts[-1]] = value
    return root


def build_en_index(en_flat: dict) -> dict[str, list[str]]:
    index: dict[str, list[str]] = {}
    for key, value in en_flat.items():
        for alias in en_aliases(value):
            index.setdefault(alias, []).append(key)
    return index


def resolve_update_row(rows: list[dict], current: str | None) -> dict | None:
    yellow_rows = [r for r in rows if r["updated"]]
    if not yellow_rows:
        return None

    matched = None
    if current is not None:
        for candidate in rows:
            if candidate["translation"] == current or normalize(candidate["translation"]) == normalize(
                current
            ):
                matched = candidate
                break

    if matched is not None:
        if matched["updated"]:
            return matched
        matched_idx = rows.index(matched)
        for offset in (-1, 1):
            neighbor_idx = matched_idx + offset
            if 0 <= neighbor_idx < len(rows):
                neighbor = rows[neighbor_idx]
                if neighbor["updated"] and neighbor["translation"] != matched["translation"]:
                    return neighbor
        return None

    if len(yellow_rows) == 1 and len(rows) == 1:
        return yellow_rows[0]
    return None


def main():
    with open(LOCALES / "en" / "translation.json", encoding="utf-8") as f:
        en_json = json.load(f)
    en_flat = flatten(en_json)
    en_index = build_en_index(en_flat)

    summary = {}
    all_changes = {}

    for lang, doc_path in DOC_FILES.items():
        pairs = parse_docx_pairs(doc_path)
        rows_by_en: dict[str, list[dict]] = {}
        for pair in pairs:
            for alias in en_aliases(pair["en"]):
                rows_by_en.setdefault(alias, []).append(pair)

        locale_path = LOCALES / lang / "translation.json"
        with open(locale_path, encoding="utf-8") as f:
            locale_json = json.load(f)
        locale_flat = flatten(locale_json)

        applied = []
        skipped_no_row = []
        skipped_same = []

        for key, current in locale_flat.items():
            en_value = en_flat.get(key)
            if not en_value:
                continue
            rows = None
            for alias in en_aliases(en_value):
                if alias in rows_by_en:
                    rows = rows_by_en[alias]
                    break
            if not rows:
                continue

            row = resolve_update_row(rows, current)
            if row is None:
                skipped_no_row.append({"key": key, "en": en_value, "current": current})
                continue
            new = row["translation"]
            if current == new:
                skipped_same.append(key)
                continue
            locale_flat[key] = new
            applied.append({"key": key, "en": en_value, "old": current, "new": new})

        if applied:
            updated_json = unflatten(locale_flat)
            with open(locale_path, "w", encoding="utf-8", newline="\n") as f:
                json.dump(updated_json, f, ensure_ascii=False, indent=2)
                f.write("\n")

        yellow_count = sum(1 for p in pairs if p["updated"])
        summary[lang] = {
            "yellow_rows_in_doc": yellow_count,
            "applied": len(applied),
            "skipped_no_row": len(skipped_no_row),
            "skipped_same": len(skipped_same),
        }
        all_changes[lang] = applied

        print(f"\n=== {lang.upper()} ===")
        print(json.dumps(summary[lang], indent=2))

    report_path = REPO / "scripts" / "lqa_update_report.json"
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump({"summary": summary, "changes": all_changes}, f, ensure_ascii=False, indent=2)

    print(f"\nReport: {report_path}")
    print(f"Total applied: {sum(s['applied'] for s in summary.values())}")


if __name__ == "__main__":
    main()
