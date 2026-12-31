#!/usr/bin/env python3
"""Offline publication check. Reports the rule and location, never the matched value.

--worktree   tracked and new files on disk
--index      staged content
--history    every commit reachable from HEAD, with author identities
Owner-specific words belong in a private file outside the repository, one per line:
~/.config/orca-web-assistant/private-terms.txt (or OWA_PRIVATE_TERMS).
"""
import argparse
import ipaddress
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
TERMS = Path(os.environ.get('OWA_PRIVATE_TERMS') or Path.home() / '.config/orca-web-assistant/private-terms.txt')
SUFFIXES = {'.cjs', '.mjs', '.js', '.ts', '.tsx', '.mts', '.cts', '.css', '.html', '.py', '.swift', '.json', '.md', '.svg', '.conf', '.inc', '.txt', '.png', '.yml'}
PLAIN = {'LICENSE', '.gitignore', '.gitattributes'}
IMAGES = re.compile(r'docs/images/[a-z0-9-]+\.png')
TOP = {'app', 'brand', 'config', 'docs', 'external', 'office', 'plugin', 'service', 'tests', 'tools'}
RULES = {
    'embedded key': r'-----BEGIN (?:[A-Z0-9 ]+ )?(?:PRIVATE KEY|CERTIFICATE)-----\s*[A-Za-z0-9+/=\\]|-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----$',
    'credential': r'\b(?:gh[pousr]_|github_pat_|sk-(?:proj-|ant-)?|xox[baprs]-|AKIA|ASIA|AIza)(?=[\w-]*\d)[\w-]{16,}',
    'assignment': r'''\b(?:password|passwd|token|api[_-]?key|client_?secret)\b["']?\s*[:=]\s*["'](?=[^"'\s]*\d)(?=[^"'\s]*[A-Za-z])[^"'\s]{8,}["']''',
    'internal id': r'\b(?:task|ctx|msg|run|dispatch)_[a-f0-9]{8,}\b|\borca_session_id:[a-f0-9]{8}-',
    'uuid': r'\b[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b',
    'phone': r'(?<![\d.])1[3-9]\d{9}(?!\d)',
    'bidirectional text': '[\u202a-\u202e\u2066-\u2069]',
}
RULES = {k: re.compile(v, re.I if k not in ('credential',) else 0) for k, v in RULES.items()}
URL = re.compile(r'\b(?:https?|wss?|ssh|ftp)://(?:[^/\s@\'"`]*@)?([A-Za-z0-9.-]+\.[A-Za-z]{2,}|\d+(?:\.\d+){3})', re.I)
DOMAIN = re.compile(r'(?<![\w.@/-])(?:[a-z0-9-]+\.)+(?:com|cn|net|org|io|xyz|vip|cloud|tech)\b(?![\w(=])')
SAFE_HOST = re.compile(r'(?:[a-z0-9-]+\.)*(?:example\.(?:org|com|net)|example|invalid|test|localhost)|127\.0\.0\.1|(?:www\.)?w3\.org|schemas\.(?:openxmlformats|microsoft)\.(?:org|com)|purl\.oclc\.org|github\.com|registry\.npmjs\.org', re.I)
EMAIL = re.compile(r'[\w.+-]+@([\w-]+(?:\.[\w-]+)+)')
ADDRESS = re.compile(r'(?<![\w.-])(\d{1,3}(?:\.\d{1,3}){3})(?![\w.]|-\w)')
DOC = [ipaddress.ip_network(n) for n in ('192.0.2.0/24', '198.51.100.0/24', '203.0.113.0/24', '127.0.0.0/8', '0.0.0.0/32')]
HOME = re.compile(r'/(?:Users|home)/([A-Za-z][\w.-]*)')
SAFE_HOME = {'a', 'demo', 'mock', 'test', 'other', 'fake'}


def hosts(text):
    found = [h for h in URL.findall(text) + DOMAIN.findall(text) if not SAFE_HOST.fullmatch(h)]
    return [h for h in found if not ADDRESS.fullmatch(h)]


def addresses(text):
    out = []
    for a in ADDRESS.findall(text):
        try:
            if not any(ipaddress.ip_address(a) in n for n in DOC):
                out.append(a)
        except ValueError:
            pass
    return out


def scan(name, text, terms=()):
    found = []
    for n, line in enumerate(text.split('\n'), 1):
        def add(rule):
            found.append(f'{name}:{n} {rule}')
        for rule, pattern in RULES.items():
            if pattern.search(line):
                add(rule)
        if hosts(line):
            add('host')
        if addresses(line):
            add('address')
        if any(not SAFE_HOST.fullmatch(d) and not d.endswith('.py') for d in EMAIL.findall(line)):
            add('email')
        if any(u.lower() not in SAFE_HOME for u in HOME.findall(line)):
            add('home path')
        low = line.lower()
        if any(t.lower() in low for t in terms):
            add('private term')
    return found


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


def check_file(name, data, mode, terms):
    p = Path(name)
    if mode not in ('100644', '100755'):
        return [name + ' irregular entry']
    if p.name not in PLAIN and p.suffix not in SUFFIXES or len(p.parts) > 1 and p.parts[0] not in TOP:
        return [name + ' unexpected file type or folder']
    if len(data) > 600000:
        return [name + ' unexpected size']
    out = [name + ' private term'] if any(t.lower() in name.lower() for t in terms) else []
    if p.suffix == '.png':
        if not IMAGES.fullmatch(name) or not data.startswith(b'\x89PNG') or any(k in data for k in (b'eXIf', b'tEXt', b'iTXt', b'zTXt')):
            out.append(name + ' unreviewed image or metadata')
        return out
    try:
        text = data.decode('utf8')
    except UnicodeError:
        return [name + ' not UTF-8']
    return out + scan(name, text, terms)


def files(kind, ref=None):
    if kind == 'worktree':
        for raw in sorted(set(git('ls-files', '-co', '--exclude-standard', '-z').split(b'\0'))):
            p = ROOT / os.fsdecode(raw)
            if raw and p.is_symlink():
                yield os.fsdecode(raw), b'', '120000'
            elif raw and p.is_file():
                yield os.fsdecode(raw), p.read_bytes(), '100755' if p.stat().st_mode & 0o100 else '100644'
        return
    rows = git('ls-files', '--stage', '-z') if kind == 'index' else git('ls-tree', '-rz', ref)
    for row in filter(None, rows.split(b'\0')):
        meta, raw = row.split(b'\t', 1)
        parts = meta.decode().split()
        yield os.fsdecode(raw), git('cat-file', 'blob', parts[1] if kind == 'index' else parts[2]), parts[0]


def history(terms):
    out, seen = [], set()
    commits = git('rev-list', 'HEAD').decode().split()
    for sha in commits:
        who = git('show', '-s', '--format=%an%n%ae%n%cn%n%ce', sha).decode().split('\n')
        for name, mail in ((who[0], who[1]), (who[2], who[3])):
            if not (re.fullmatch(r'\d+\+' + re.escape(name) + r'@users\.noreply\.github\.com', mail) or (name, mail) == ('GitHub', 'noreply@github.com')):
                out.append(sha[:9] + ' identity is not a GitHub noreply address')
        body = git('show', '-s', '--format=%B', sha).decode()
        out += [x for x in scan(sha[:9] + ' message', body, terms) if not x.endswith(' email') or 'noreply@' not in body]
        first = not git('show', '-s', '--format=%P', sha).strip()
        for name, data, mode in files('tree', sha):
            key = (name, hash(data), mode)
            if key not in seen:
                seen.add(key)
                if first and not name.endswith('.png'):
                    # The first public release had another layout. Its content is still scanned.
                    out += [sha[:9] + ' ' + x for x in scan(name, data.decode('utf8'), terms)]
                else:
                    out += [sha[:9] + ' ' + x for x in check_file(name, data, mode, terms)]
    return out, len(commits)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = p.add_mutually_exclusive_group(required=True)
    for k in ('worktree', 'index', 'history'):
        g.add_argument('--' + k, action='store_true')
    a = p.parse_args()
    terms = [x.strip() for x in TERMS.read_text(encoding='utf8').splitlines() if x.strip() and not x.startswith('#')] if TERMS.is_file() else []
    if a.history:
        found, count = history(terms)
        unit = 'commits'
    else:
        rows = list(files('worktree' if a.worktree else 'index'))
        found, count = [x for r in rows for x in check_file(*r, terms)], len(rows)
        unit = 'files'
    print('\n'.join(found))
    print('FAIL' if found else 'PASS', count, unit + ',', len(found), 'findings,', len(terms), 'private terms')
    sys.exit(bool(found))
