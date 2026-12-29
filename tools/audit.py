#!/usr/bin/env python3
"""Offline publication checks. Report rule names and locations, never matched values."""
import argparse
import collections
import math
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
os.environ["GIT_NO_REPLACE_OBJECTS"] = "1"
os.environ["GIT_OPTIONAL_LOCKS"] = "0"


def require(ok, reason):
    if not ok:
        raise SystemExit("FAIL " + reason)


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)


def manifest():
    files = set()
    for line in Path(".gitignore").read_text(encoding="utf8").splitlines():
        if not line.startswith("!"):
            continue
        require(re.fullmatch(r"!/[a-zA-Z0-9_./-]+", line) and ".." not in line, "nonliteral allowlist")
        if line.endswith("/"):
            continue
        name = line[2:]
        require(name in {".gitignore", "LICENSE", "README.md", "homepage.example.json", "mac/Info.plist"}
                or re.fullmatch(r"(?:mac|service(?:/lib|/web)?|tools|tests)/[A-Za-z][\w.-]*\.(?:cjs|js|html|css|swift|sh|py)", name),
                "unexpected file type")
        require(name not in files, "duplicate allowlist rule")
        files.add(name)
    return files


RULES = {
    "email": r"[\w.+-]+@[\w.-]+\.[a-z]{2,}",
    "home path": r"/(?:Users|home)/[^/\\\s\[\]]+",
    "address": r"(?<![\w.])(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}(?![\w.])",
    "IPv6": r"(?<!\w)(?:[a-f0-9]{1,4}:){3,}[a-f0-9:]+|(?:[a-f0-9]{1,4})?::[a-f0-9:]+:[a-f0-9:]+",
    "identifier": r"\b[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b|\b(?:task|ctx|msg|run)_[a-f0-9]{8,}\b",
    "long number": r"\b\d{10,18}\b",
    "identity URL": r"\b(?:client_id|client_secret|redirect_uri|access_token|refresh_token|id_token)=[^&\s]+",
    "embedded key": r"-----BEGIN (?:[A-Z0-9 ]+ )?(?:PRIVATE KEY|CERTIFICATE|PUBLIC KEY)-----",
    "credential": r"\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-|AKIA|ASIA|AIza|Bearer\s+)[\w.+/=-]{10,}",
    "assignment": r"""(?:password|passwd|token|api[_-]?key|secret|client[_-]?id|cookie|验证码|口令|密钥|密码)\s*['"]?\s*[:=：]\s*['"][^'"\s]{4,}['"]""",
    "inline binary": r"data:[\w.+/-]+;base64,|^version https?://git-lfs",
    "external asset": r"(?:@import\s|url\s*\(\s*['\"]?https?:|(?:src|action)=[\"'](?:https?:)?//)",
    "hidden characters": r"[\x00-\x08\x0b-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]",
}
RULES = {k: re.compile(v, re.I) for k, v in RULES.items()}
URL = re.compile(r"""(?i)\b(?:https?|wss?|ssh|ftp)://([^/\\\s'"`<>()\[\]]+)""")
SAFE_HOST = re.compile(r"(?:@?example\.(?:org|com|net)|localhost|127\.0\.0\.1)(?::[0-9]*)?$")
DOMAIN = re.compile(r"(?i)(?<![\w.])(?:[a-z0-9-]+\.)+(?:com|cn|net|org|io|xyz|vip|cloud|local|cc|lan|info|online|site)\b")
LONG = re.compile(r"[a-zA-Z0-9_+/=-]{32,}")


def scan(name, data):
    require(0 < len(data) <= 400000, name + " unexpected size")
    try:
        text = data.decode("utf8")
    except UnicodeError:
        raise SystemExit("FAIL non-UTF-8 data")
    for n, line in enumerate(text.split("\n"), 1):
        where = f"{name}:{n} "
        for label, pattern in RULES.items():
            require(not pattern.search(line), where + label)
        for host in URL.findall(line):
            require(SAFE_HOST.fullmatch(host), where + "unexpected host")
        for domain in DOMAIN.findall(line):
            require(SAFE_HOST.fullmatch(domain), where + "unexpected domain")
        for value in LONG.findall(line):
            entropy = -sum((c / len(value)) * math.log2(c / len(value))
                           for c in collections.Counter(value).values())
            require(len(value) < 64 and entropy < 4.5, where + "opaque string")


def mode(name):
    return "100755" if name in ("tools/test.sh", "tools/build.sh") else "100644"


def worktree(allowed):
    found = set()
    for root, dirs, names in os.walk(".", followlinks=False):
        for d in dirs[:]:
            child = Path(root, d)
            require(not child.is_symlink(), "symlink directory")
            if str(child) in (".git", "build"):
                dirs.remove(d)
            else:
                require(any(s.startswith(str(child) + "/") for s in allowed), "unexpected directory")
        for filename in names:
            p = Path(root, filename)
            name = str(p)
            require(name in allowed, "unexpected file")
            info = p.lstat()
            require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, name + " irregular file")
            require(bool(info.st_mode & 0o111) == (mode(name) == "100755"), name + " executable bit")
            scan(name, p.read_bytes())
            found.add(name)
    require(found == allowed, "worktree manifest mismatch")


def tree(allowed, sha=None):
    listing = git("ls-tree", "-rz", sha) if sha else git("ls-files", "--stage", "-z")
    found = set()
    for row in listing.split(b"\0"):
        if not row:
            continue
        meta, raw = row.split(b"\t", 1)
        parts = meta.decode().split()
        name = os.fsdecode(raw)
        require(name in allowed and name not in found, "unexpected Git path")
        require(parts[0] == mode(name) and (parts[1] == "blob" if sha else parts[2] == "0"), name + " invalid entry")
        blob = parts[2 if sha else 1]
        scan(name, git("cat-file", "blob", blob))
        found.add(name)
    if not sha or sha == "HEAD":
        require(found == allowed, "Git manifest mismatch")


def commit(sha, initial):
    header, message = git("cat-file", "commit", sha).split(b"\n\n", 1)
    rows = header.decode().splitlines()
    require(rows[0].startswith("tree "), "commit tree")
    identities = []
    for line in rows[1:]:
        if line.startswith("parent ") and not initial:
            continue
        match = re.fullmatch(r"(author|committer) ([A-Za-z0-9-]+) <([0-9]+\+\2@users\.noreply\.github\.com)> [0-9]+ [+-][0-9]{4}", line)
        require(match, "non-public identity or unexpected commit header")
        identities.append(match.groups())
    require([i[0] for i in identities] == ["author", "committer"], "commit identities")
    if initial:
        require(identities[0][1:] == identities[1][1:], "initial identity mismatch")
    scan("commit", message)


def history(allowed, initial):
    git("fsck", "--full", "--strict", "--no-reflogs")
    tree(allowed, "HEAD")
    commits = git("rev-list", "--all").decode().splitlines()
    require(commits, "no commits")
    if initial:
        require(len(commits) == 1 and git("symbolic-ref", "HEAD").strip() == b"refs/heads/main", "initial branch")
        refs = git("for-each-ref", "--format=%(refname) %(objectname)").decode().splitlines()
        require(all(line.split()[0] in {"refs/heads/main", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"}
                    and line.split()[1] == commits[0] for line in refs), "unreviewed refs")
        all_ids = set(git("cat-file", "--batch-all-objects", "--batch-check=%(objectname)").splitlines())
        reachable = {row.split()[0] for row in git("rev-list", "--objects", "HEAD").splitlines()}
        require(all_ids == reachable, "unexpected or unreachable objects")
        print("Reviewed objects:", len(all_ids))
    for sha in commits:
        commit(sha, initial)
        tree(allowed, sha)
    print("Reviewed commits:", len(commits))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    choice = parser.add_mutually_exclusive_group(required=True)
    for name in ("worktree", "index", "history"):
        choice.add_argument("--" + name, action="store_true")
    parser.add_argument("--initial", action="store_true")
    args = parser.parse_args()
    require(not args.initial or args.history, "use --initial with --history")
    allowed = manifest()
    try:
        if args.worktree:
            worktree(allowed)
        elif args.index:
            tree(allowed)
        else:
            history(allowed, args.initial)
    except (OSError, ValueError, subprocess.CalledProcessError):
        sys.exit("FAIL cannot inspect file or Git object")
    print("PASS", len(allowed), "allowlisted files")
