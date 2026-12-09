"""Keeps the dashboard's private settings in step with the team's shared copy, so every computer shows the same tabs.

The settings are internal, so they live in the git-ignored data folder and a new copy of the repository starts
without them, which hides the MCRF tabs. They are the MCRF framework's figures (mcrf_config.json), the manager groups
(manager_groups.json), the kept qualitative assessments (manager_assessments.json), the IRMP's limits
(irmp_constraints.json), corrections to how managers are grouped (manager_map.json) and the Tracking Error
dashboard's IDs (exante_config.json). The team keeps one copy in the Portfolio Risk Solutions team's files on
SharePoint (PRS), which OneDrive syncs to each computer:

    PRS > Portfolio Risk > Portfolio Risk Dashboard > FCIM dashboard settings

The launcher and each Update data bring data/ and that folder into step. A file in only one place is copied to the
other. Where the two differ, the newer wins, and the copy it replaces is kept in data/shared_backup. The kept
assessments are merged instead, so no version either computer found is lost. A file that is not valid JSON, or is
still its template, is never shared. Where OneDrive does not sync the folder to the usual place, FCIM_SHARED, or
"shared" in data/local_settings.json, names it.

Run:  python fcim_shared.py   (exit code 2 when data/ took settings from the shared folder, so the page needs rebuilding)
"""
from __future__ import annotations

import datetime as dt
import json
import os
import shutil
import stat
import sys
from dataclasses import dataclass, field
from pathlib import Path


HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
FILES = ("mcrf_config.json", "manager_groups.json", "manager_assessments.json", "irmp_constraints.json",
         "manager_map.json", "exante_config.json")
STORE = "manager_assessments.json"  # written by each refresh, so merged rather than replaced
# The folder's place in the team's files, from the top of the library. A shortcut to, or a sync of, a folder part of
# the way down leaves off the start.
PLACE = ("Portfolio Risk", "Portfolio Risk Dashboard", "FCIM dashboard settings")
WHERE = " > ".join(("PRS",) + PLACE)
BACKUP = "shared_backup"
SETTINGS = "local_settings.json"


def roots() -> list[Path]:
    """The folders OneDrive syncs on this computer: each SharePoint library or folder it syncs or has a shortcut to
    (from its registry), then the OneDrive folders themselves and what they hold."""
    found: list[Path] = []
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\SyncEngines\Providers\OneDrive") as key:
            for i in range(winreg.QueryInfoKey(key)[0]):
                try:
                    with winreg.OpenKey(key, winreg.EnumKey(key, i)) as sub:
                        found.append(Path(winreg.QueryValueEx(sub, "MountPoint")[0]))
                except OSError:
                    continue
    except (ImportError, OSError):
        pass
    tops = [Path(v) for v in (os.environ.get("OneDriveCommercial"), os.environ.get("OneDrive")) if v]
    # A library synced, rather than added as a shortcut, sits beside OneDrive in a folder named after the organisation.
    tops += [Path.home() / t.name.split(" - ", 1)[1] for t in tops if " - " in t.name]
    for top in tops:
        found.append(top)
        try:
            found += [p for p in top.iterdir() if p.is_dir()]
        except OSError:
            pass
    return list(dict.fromkeys(found))


def locate(path: str | Path, least: int = 2) -> Path | None:
    """Where a OneDrive or SharePoint path written on another computer is on this one. It is the path itself if it
    exists here; otherwise the longest end of it (at least `least` folders) found under a folder OneDrive syncs here,
    or starting at one: a synced folder takes its own name, or "<site> - <name>" when synced on its own. That covers
    another user name, and a library or folder synced or added under another name. None if it is not on this computer."""
    p = Path(os.path.expandvars(str(path)))
    if p.is_absolute() and p.exists():
        return p
    parts = p.parts[1:] if p.anchor else p.parts
    places = roots()
    for k in range(len(parts) - least + 1):
        for root in places:
            candidates = [root.joinpath(*parts[k:])]
            if root.name == parts[k] or root.name.endswith(" - " + parts[k]):
                candidates.append(root.joinpath(*parts[k + 1:]))
            for candidate in candidates:
                if candidate.exists():
                    return candidate
    return None


def _saved(key: str):
    try:
        return json.loads((DATA / SETTINGS).read_text(encoding="utf-8-sig")).get(key)
    except (OSError, ValueError, AttributeError):
        return None


def folder() -> Path | None:
    """The shared settings folder on this computer: FCIM_SHARED, else "shared" in data/local_settings.json, else the
    team's folder wherever OneDrive syncs it here. None if none is found."""
    for given in (os.environ.get("FCIM_SHARED"), _saved("shared")):
        if given and Path(os.path.expandvars(str(given))).is_dir():
            return Path(os.path.expandvars(str(given)))
    found = locate(Path(*PLACE), least=1)
    return found if found is not None and found.is_dir() else None


def _read(path: Path) -> tuple[bytes, object] | None:
    """A file's bytes and its JSON (None where it is not valid JSON), or None if there is no file."""
    if not path.is_file():
        return None
    raw = path.read_bytes()
    try:
        return raw, json.loads(raw.decode("utf-8-sig"))
    except ValueError:
        return raw, None


def _is_template(name: str, value) -> bool:
    """Whether a settings file is still its template, unfilled."""
    try:
        return value == json.loads((HERE / name.replace(".json", ".template.json")).read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return False


def merge_stores(a: dict, b: dict) -> dict:
    """Two copies of the kept assessments as one: the copy updated last, with each version, workbook column and
    criterion only the other found added, so neither computer's finds are lost."""
    new, old = (a, b) if str(a.get("updated") or "") >= str(b.get("updated") or "") else (b, a)
    out = json.loads(json.dumps(new))
    versions = out.setdefault("versions", [])
    by_id = {v.get("id"): v for v in versions}
    for v in old.get("versions") or []:
        mine = by_id.get(v.get("id"))
        if mine is None:
            versions.append(json.loads(json.dumps(v)))
            by_id[v.get("id")] = versions[-1]
            continue
        sources = mine.setdefault("sources", [])
        keyed = {(s.get("file"), s.get("sheet"), s.get("col")): s for s in sources}
        for s in v.get("sources") or []:
            kept = keyed.get((s.get("file"), s.get("sheet"), s.get("col")))
            if kept is None:
                sources.append(dict(s))
            elif str(s.get("firstSeen") or "9") < str(kept.get("firstSeen") or "9"):
                # Found earlier on the other computer: its date for the workbook's change stands.
                kept.update({k: s.get(k) for k in ("modified", "named", "asAt", "firstSeen")})
    for k, why in (old.get("criteria") or {}).items():
        out.setdefault("criteria", {}).setdefault(k, why)
    return out


def _substance(store: dict) -> str:
    """What of the kept assessments the page uses: each version, where and when it was first found, and the
    criteria. Each scan restamps when it last saw them, which alone is not news worth rebuilding the page for."""
    versions = []
    for v in store.get("versions") or []:
        x = {k: val for k, val in v.items() if k != "sources"}
        x["sources"] = sorted(json.dumps({k: val for k, val in s.items() if k not in ("lastSeen", "present", "idx")},
                                         sort_keys=True) for s in v.get("sources") or [])
        versions.append(json.dumps(x, sort_keys=True))
    return json.dumps([sorted(versions), store.get("criteria") or {}], sort_keys=True)


@dataclass
class Synced:
    folder: Path | None
    pulled: list[str] = field(default_factory=list)  # what data/ took from the shared folder that the page shows
    pushed: list[str] = field(default_factory=list)  # what the shared folder took from data/
    problems: list[str] = field(default_factory=list)

    def lines(self) -> list[str]:
        if self.folder is None:
            return [f"The team's shared settings folder ({WHERE}) is not synced to this computer, so the dashboard "
                    "uses only the settings in data\\. See README.md, Share the settings with the team."]
        out = []
        if self.pulled:
            out.append(f"Took the team's latest {', '.join(self.pulled)} from {self.folder}.")
        if self.pushed:
            out.append(f"Shared this computer's newer {', '.join(self.pushed)} with the team in {self.folder}.")
        out += self.problems
        return out or [f"Settings are in step with the team's shared folder ({self.folder})."]


def _read_only(path: Path) -> bool:
    """OneDrive marks a file read-only where the user may only view it."""
    return path.exists() and not os.access(path, os.W_OK)


def _writable(path: Path) -> None:
    """Clears the read-only flag on a copy in data/, which an earlier copy may have carried over."""
    if _read_only(path):
        os.chmod(path, stat.S_IREAD | stat.S_IWRITE)


def _copy(src: Path, dst: Path) -> None:
    """The file's contents and last change, without its read-only flag (shutil.copy2 would carry that over)."""
    shutil.copyfile(src, dst)
    st = src.stat()
    os.utime(dst, ns=(st.st_atime_ns, st.st_mtime_ns))


def _write(path: Path, value) -> None:
    path.write_text(json.dumps(value, indent=1, ensure_ascii=False), encoding="utf-8")


def sync(data: Path = DATA, shared: Path | None = None, stamp: str | None = None) -> Synced:
    """Brings data/ and the shared folder into step; see the module's note. Problems are listed, not raised."""
    shared = folder() if shared is None else shared
    done = Synced(shared)
    if shared is None:
        return done
    data.mkdir(parents=True, exist_ok=True)
    stamp = stamp or dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    view_only = "the shared copy is read-only (view-only access?), so this computer's newer one was not shared."
    for name in FILES:
        here, there = data / name, shared / name
        try:
            mine, team = _read(here), _read(there)
            if mine is not None and team is not None and mine[0] == team[0]:
                continue
            # An unfilled template counts as no settings: the other copy replaces it, and it is never shared.
            if mine is not None and _is_template(name, mine[1]):
                mine = None
            if team is not None and _is_template(name, team[1]):
                team = None
            if mine is None and team is None:
                continue
            if name == STORE and mine is not None and team is not None and isinstance(mine[1], dict) and isinstance(team[1], dict):
                try:
                    merged = merge_stores(mine[1], team[1])
                    news = _substance(merged) != _substance(mine[1])
                except (AttributeError, TypeError) as exc:
                    done.problems.append(f"{name} could not be merged ({exc}), so each copy stays as it is.")
                    continue
                if merged != mine[1]:
                    _writable(here)
                    _write(here, merged)
                    if news:
                        done.pulled.append(name)
                if merged != team[1]:
                    if _read_only(there):
                        done.problems.append(f"{name}: {view_only}")
                    else:
                        _write(there, merged)
                        done.pushed.append(name)
                continue
            push = mine is not None and (team is None or here.stat().st_mtime > there.stat().st_mtime)
            src, dst, value = (here, there, mine[1]) if push else (there, here, team[1])
            if value is None:
                done.problems.append(f"{name} in {'data' if push else 'the shared folder'} is not valid JSON, so it "
                                     "was not shared; fix it and update again.")
                continue
            if push and _read_only(dst):
                done.problems.append(f"{name}: {view_only}")
                continue
            if dst.exists():
                keep = data / BACKUP
                keep.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(dst, keep / f"{here.stem}.{stamp}.{'shared' if push else 'local'}.json")
                _writable(dst)
            _copy(src, dst)
            (done.pushed if push else done.pulled).append(name)
        except OSError as exc:
            done.problems.append(f"{name} could not be synced with the shared folder ({exc}).")
    return done


def main() -> int:
    done = sync()
    for line in done.lines():
        print(line)
    return 2 if done.pulled else 0


if __name__ == "__main__":
    sys.exit(main())
