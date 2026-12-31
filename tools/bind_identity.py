#!/usr/bin/env python3
"""Create the owner binding used by both entries. Reads one JSON object from standard input.

Required keys: clientId, clientSecret, signingKey (the issuer's RS256 key id), subject (the owner's `sub`).
Values are never printed. An existing binding is kept unless --replace is given.
"""
import argparse
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import sys
sys.dont_write_bytecode = True
from site_config import ConfigError, Site, require


def binding(site, given):
    keys = ('clientId', 'clientSecret', 'signingKey', 'subject')
    require(isinstance(given, dict) and set(given) == set(keys) and
            all(isinstance(given[k], str) and given[k] and given[k] == given[k].strip() and len(given[k]) < 1024 for k in keys),
            '输入应只含 ' + '、'.join(keys))
    require(len(given['clientSecret']) >= 48, 'clientSecret 至少 48 个字符')
    require(len(given['subject']) <= 255 and not re.search(r'\s', given['subject']), 'subject 格式错误')
    text = json.dumps([site.issuer, given['clientId'], given['subject']], ensure_ascii=False, separators=(',', ':'))
    tag = hmac.new(given['clientSecret'].encode(), text.encode(), hashlib.sha256).digest()
    return dict(registered=True, issuer=site.issuer, callback=f'http://127.0.0.1:{site.port}/oidc/callback',
                clientId=given['clientId'], clientSecret=given['clientSecret'], signingKey=given['signingKey'],
                subjectTag=base64.urlsafe_b64encode(tag).rstrip(b'=').decode())


def save(site, doc, home, replace=False):
    folder = home / 'Library/Application Support' / site.storage['identity']
    folder.mkdir(mode=0o700, exist_ok=True)
    s = folder.lstat()
    require(not folder.is_symlink() and s.st_uid == os.getuid() and not s.st_mode & 0o077, '绑定目录权限不安全')
    target = folder / 'client.json'
    require(replace or not target.exists(), '已有绑定，未覆盖。确认后使用 --replace')
    temp = folder / f'.client-{os.getpid()}.json'
    with os.fdopen(os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600), 'w', encoding='utf8') as f:
        json.dump(doc, f, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, target)
    return target


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--config')
    p.add_argument('--replace', action='store_true')
    a = p.parse_args()
    try:
        site = Site(a.config)
        require(not sys.stdin.isatty(), '请从标准输入传入 JSON，不要写在命令行参数里')
        save(site, binding(site, json.load(sys.stdin)), Path.home(), a.replace)
        print('已保存本人绑定')
    except (ConfigError, ValueError, OSError) as e:
        sys.exit('未保存：' + str(e))
