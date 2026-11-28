#!/usr/bin/env python3
"""Read-only host check of the Android assets used as the BB10 reference."""
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile

root = Path(__file__).resolve().parent / 'resource-audit/extracted/assets'
web = root / 'web'
fonts = {'jhsong', 'jgsong', 'wenkai', 'huiwen', 'qiji', 'hana1', 'hana2'}
assert {p.stem for p in (web / 'font').glob('*.woff2')} == fonts
reader = (web / 'reader.html').read_text(encoding='utf-8')
for color in ('#efe4cb', '#2a2015', '#9e2b22', '#6b4a28'):
    assert color in reader
with sqlite3.connect((root / 'db/tripitaka.db').as_uri() + '?mode=ro', uri=True) as db, tempfile.NamedTemporaryFile() as dictionary:
    assert db.execute('pragma quick_check').fetchone() == ('ok',)
    dictionary.write(db.execute("select v from kv where k='dict'").fetchone()[0])
    dictionary.flush()
    for book, expect_notes in (('T0251', False), ('A1057', True)):
        part, blob = db.execute('select jn,zb from juan where id=? order by jn limit 1', (book,)).fetchone()
        decoded = subprocess.run(['zstd','-qdc','-D',dictionary.name], input=blob, capture_output=True, check=True).stdout
        payload = json.loads(decoded)
        assert payload['id'] == book and payload['text'] and payload['ju'] and payload['dou']
        assert bool(payload['note']) == expect_notes
        print(f'{book}/{part} {payload["title"]}: {len(payload["ju"])} 句、{len(payload["dou"])} 读、{len(payload["note"])} 夹注')
print('PASS: Android SQLite, zstd dictionary, punctuation/annotation fixtures and visual assets')
