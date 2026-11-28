#!/usr/bin/env python3
"""Read actual first volumes from the extracted release corpus; write fixtures to stdout."""
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
path = root / 'resource-audit/extracted/assets/db/tripitaka.db'
with sqlite3.connect(path.as_uri()+'?mode=ro', uri=True) as db, tempfile.NamedTemporaryFile() as dictionary:
    dictionary.write(db.execute("select v from kv where k='dict'").fetchone()[0])
    dictionary.flush()

    def decode(blob):
        return json.loads(subprocess.check_output(['zstd', '-qdc', '-D', dictionary.name], input=blob))

    fixtures = []
    for book in ('CC0005', 'B0028', 'T0251', 'A1057'):
        meta = decode(db.execute('select zb from meta where id=?', (book,)).fetchone()[0])
        part = meta['juans'][0]
        chapter = decode(db.execute('select zb from juan where id=? and jn=?', (book, part)).fetchone()[0])
        fixtures.append(dict(id=book, meta=meta, part=part, chapter=chapter))
    print(json.dumps(fixtures, ensure_ascii=False))
