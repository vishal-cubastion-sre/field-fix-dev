#!/usr/bin/env python3
"""Verify yellow-highlighted LQA doc rows against current locale translation.json files."""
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
    return re.sub(r"\s+", " ", text).strip()


def en_aliases(text: str) -> set[str]:
    aliases = {text, normalize(text)}
    for variant in list(aliases):
        for old, new in [
            (" RC ", " RO "),
            ("(RC ", "(RO "),
            (" RC)", " RO)"),
            (" to RC", " to RO"),
            ("RC ", "RO "),
            (" RC", " RO"),
        ]:
            aliases.add(variant.replace(old, new))
    return {a for a in aliases if a}


def flatten(obj, prefix=""):
    out = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            p = f"{prefix}.{k}" if prefix else k
            out.update(flatten(v, p))
    elif isinstance(obj, str):
        out[prefix] = obj
    return out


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


def parse_docx_pairs(path: Path):
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    pairs = []
    for tr in root.findall(f".//{W}tr"):
        cells = tr.findall(f"{W}tc")
        if len(cells) < 2:
            continue
        en = "".join((t.text or "") for t in cells[0].iter(f"{W}t")).strip()
        tr_parts = []
        for p in cells[1].findall(f".//{W}p"):
            text = "".join((t.text or "") for t in p.iter(f"{W}t")).strip()
            if text:
                tr_parts.append((text, _paragraph_yellow(p)))
        if not en or not tr_parts:
            continue
        translation = tr_parts[0][0]
        updated = any(y for _, y in tr_parts)
        if (en.lower(), translation.lower()) in HEADER_PAIRS:
            continue
        pairs.append({"en": en, "translation": translation, "updated": updated})
    return pairs


def keys_for_en(en_index: dict, en_text: str) -> list[str]:
    for alias in en_aliases(en_text):
        if alias in en_index:
            return en_index[alias]
    return []


def main():
    with open(LOCALES / "en" / "translation.json", encoding="utf-8") as f:
        en_flat = flatten(json.load(f))
    en_index = {}
    for key, value in en_flat.items():
        for alias in en_aliases(value):
            en_index.setdefault(alias, []).append(key)

    totals = {
        "yellow_rows": 0,
        "no_en_key": 0,
        "fully_applied": 0,
        "not_applied": 0,
        "partially_applied": 0,
        "intentional_override": 0,
    }
    all_gaps = []

    # Known intentional deviations from yellow doc text
    overrides = {
        ("it", "codeGeneration.kitPartSource"): "Fonte di approvvigionamento",
        ("it", "codeGeneration.kitModalSource"): "Fonte di approvvigionamento",
    }

    for lang, doc_path in DOC_FILES.items():
        with open(LOCALES / lang / "translation.json", encoding="utf-8") as f:
            loc_flat = flatten(json.load(f))

        yellow_rows = [r for r in parse_docx_pairs(doc_path) if r["updated"]]
        print(f"\n{'=' * 60}\n{lang.upper()} — {len(yellow_rows)} yellow rows\n{'=' * 60}")

        no_en = []
        not_applied = []
        partial = []
        fully = []

        for row in yellow_rows:
            keys = keys_for_en(en_index, row["en"])
            if not keys:
                no_en.append(row)
                continue

            expected = row["translation"]
            with_new = [k for k in keys if loc_flat.get(k) == expected]
            with_old = [k for k in keys if loc_flat.get(k) != expected]

            # count intentional overrides as applied
            for k in list(with_old):
                if (lang, k) in overrides and loc_flat.get(k) == overrides[(lang, k)]:
                    with_new.append(k)
                    with_old.remove(k)
                    totals["intentional_override"] += 1

            if with_new and not with_old:
                fully.append((row, keys))
            elif with_new and with_old:
                partial.append((row, keys, with_new, with_old))
            else:
                not_applied.append((row, keys))

        print(f"No matching EN key: {len(no_en)}")
        for row in no_en[:8]:
            print(f"  • {row['en'][:85]}")
            print(f"    -> {row['translation'][:85]}")

        print(f"\nNot applied (no key has yellow translation): {len(not_applied)}")
        for row, keys in not_applied[:12]:
            print(f"  • EN: {row['en'][:75]}")
            print(f"    Expected: {row['translation'][:75]}")
            sample = [(k, loc_flat.get(k)) for k in keys[:3]]
            print(f"    Keys/current: {sample}")

        print(f"\nPartially applied: {len(partial)}")
        for row, keys, good, bad in partial[:8]:
            print(f"  • EN: {row['en'][:70]}")
            print(f"    Expected: {row['translation'][:70]}")
            print(f"    Updated {len(good)}/{len(keys)} keys; still old: {bad[:3]}")

        print(f"\nFully applied: {len(fully)}")

        totals["yellow_rows"] += len(yellow_rows)
        totals["no_en_key"] += len(no_en)
        totals["not_applied"] += len(not_applied)
        totals["partially_applied"] += len(partial)
        totals["fully_applied"] += len(fully)

        for bucket, rows in [
            ("no_en_key", no_en),
            ("not_applied", not_applied),
            ("partial", partial),
        ]:
            if bucket == "no_en_key":
                for row in rows:
                    all_gaps.append({"lang": lang, "type": bucket, "en": row["en"], "expected": row["translation"]})
            elif bucket == "not_applied":
                for row, keys in rows:
                    all_gaps.append(
                        {
                            "lang": lang,
                            "type": bucket,
                            "en": row["en"],
                            "expected": row["translation"],
                            "keys": keys,
                            "current": {k: loc_flat.get(k) for k in keys},
                        }
                    )
            else:
                for row, keys, good, bad in rows:
                    all_gaps.append(
                        {
                            "lang": lang,
                            "type": bucket,
                            "en": row["en"],
                            "expected": row["translation"],
                            "updated_keys": good,
                            "pending_keys": bad,
                            "pending_current": {k: loc_flat.get(k) for k in bad},
                        }
                    )

    report = REPO / "scripts" / "lqa_verification_report.json"
    with open(report, "w", encoding="utf-8") as f:
        json.dump({"totals": totals, "gaps": all_gaps}, f, ensure_ascii=False, indent=2)

    print(f"\n{'=' * 60}\nSUMMARY\n{'=' * 60}")
    for k, v in totals.items():
        print(f"  {k}: {v}")

    matched = totals["fully_applied"] + totals["partially_applied"] + totals["intentional_override"]
    pct = round(100 * matched / totals["yellow_rows"], 1) if totals["yellow_rows"] else 0
    print(f"\nYellow rows with at least one key updated: ~{pct}%")
    print(f"Report: {report}")


if __name__ == "__main__":
    main()
