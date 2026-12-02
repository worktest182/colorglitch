#!/usr/bin/env python3
"""
Convert data/final_catalog.json into data/final_catalog.js exposing window.COLORGLITCH_CATALOG
for 100% offline execution under the file:// protocol without fetch() CORS restrictions.
Zero external dependencies (Python 3 standard library only).
"""

import json
from pathlib import Path


def convert_catalog(input_path: Path, output_path: Path) -> int:
    with input_path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    if not isinstance(data, list):
        raise ValueError(f"Expected a JSON array in {input_path}, got {type(data).__name__}")

    serialized = json.dumps(data, ensure_ascii=False, separators=(",", ":"))

    js_content = (
        "// Auto-generated from data/final_catalog.json by convert_data.py\n"
        "// Exposes window.COLORGLITCH_CATALOG for zero-fetch offline (file://) and HTTP usage.\n"
        "(function (global) {\n"
        "  'use strict';\n"
        "  var catalog = " + serialized + ";\n"
        "  global.COLORGLITCH_CATALOG = catalog;\n"
        "  global.catalog = catalog;\n"
        "  global.ColorGlitch = global.ColorGlitch || {};\n"
        "  global.ColorGlitch.catalog = catalog;\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = catalog;\n"
        "  }\n"
        "})(typeof window !== 'undefined' ? window : globalThis);\n"
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="\n") as f:
        f.write(js_content)

    return len(data)


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    input_path = base_dir / "data" / "final_catalog.json"
    output_path = base_dir / "data" / "final_catalog.js"
    count = convert_catalog(input_path, output_path)
    print(f"Successfully converted {count} entries from {input_path} to {output_path} (UTF-8).")


if __name__ == "__main__":
    main()
