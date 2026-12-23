from pathlib import Path
from tempfile import TemporaryDirectory
import archive

with TemporaryDirectory() as tmp:
    src, backup, restore = [Path(tmp) / name for name in ("source", "backup", "restored")]
    take = src / "Studio" / "course" / "takes" / "Day 1"
    take.mkdir(parents=True)
    (take / "a.flac").write_bytes(b"audio")
    assert archive.inspect(src)
    (take / "manifest.json").write_text('{"parts":{"one":{"takes":[{"file":"a.flac"}],"keep":"a.flac"}}}')
    assert not archive.inspect(src)
    archive.copy_new(src, backup)
    archive.copy_new(backup, restore, True)
    assert archive.inventory(restore) == archive.inventory(src)
    (backup / "Sacristy" / ".DS_Store").write_text("left by Finder")
    archive.verified(backup)
    (backup / "Sacristy" / "extra").write_text("unexpected")
    for action in (lambda: archive.verified(backup), lambda: archive.copy_new(src, restore),
                   lambda: archive.copy_new(src, src / "nested")):
        try:
            action()
        except ValueError:
            continue
        raise AssertionError("Expected refusal")
print("PASS archive backup, restore, integrity and destination protection")
