#!/usr/bin/env python3
"""Offline build of the signed app, the matching plugin and the optional external entry.

Nothing is installed or started. Output goes to a new directory only.
"""
import argparse
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import sys
import tempfile
from urllib.parse import urlsplit
sys.dont_write_bytecode = True
from site_config import (ROOT, NAME, APP, SERVICE_IN_APP, SERVICE_FILES, ConfigError, Site, node, require, run, sha, tree, tree_digest)

SWIFT = ['/usr/bin/xcrun', 'swiftc', '-swift-version', '5', '-O', '-target', 'arm64-apple-macosx13.0', '-warnings-as-errors']
SECRET = re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|"(?:clientSecret|subjectTag)"\s*:\s*"[\w-]{20,}')


def info(site):
    d = dict(
        CFBundleDevelopmentRegion='zh_CN', CFBundleLocalizations=['zh_CN'], CFBundleName=NAME, CFBundleDisplayName=NAME,
        CFBundleExecutable='OrcaWebHelper', CFBundleIdentifier=site.bundle_id, CFBundleInfoDictionaryVersion='6.0',
        CFBundleIconFile='AppIcon.icns', CFBundlePackageType='APPL', CFBundleShortVersionString=site.version,
        CFBundleVersion=site.version, LSMinimumSystemVersion='13.0', LSUIElement=True, NSHighResolutionCapable=True,
        NSPrincipalClass='NSApplication', NSSupportsAutomaticTermination=False, NSSupportsSuddenTermination=False,
        OWPort=site.port, OWStorage=site.storage['local'],
        NSDocumentsFolderUsageDescription='在本人登录后核对旧版助手选择、答复回执和本人获准访问的附件。',
        NSDownloadsFolderUsageDescription='仅用于查看已授权聊天中的交付附件。',
        NSDesktopFolderUsageDescription='仅用于查看已授权聊天中的交付附件。')
    if site.external:
        d['OWExternal'] = site.origin + '/'
    return d


def swift(output, *sources, defines=()):
    run(*SWIFT, *('-D' + d for d in defines), '-file-prefix-map', str(ROOT) + '=.', *sources, '-o', output, cwd=ROOT, timeout=300)
    output.chmod(0o700)


def check_service(service):
    for name in sorted(SERVICE_FILES):
        f = service / name
        data = f.read_bytes()
        if name.endswith(('.js', '.cjs')):
            run(node(), '--check', f)
        if name.endswith('.py'):
            compile(data, name, 'exec')
        require(b'__OWA_' not in data, '仍有未填写的占位符 ' + name)
        require(not SECRET.search(data), '禁止包含私密数据 ' + name)


def build_app(site, stage, work):
    app = stage / APP
    mac, res = app / 'Contents/MacOS', app / 'Contents/Resources'
    mac.mkdir(parents=True)
    res.mkdir()
    (app / 'Contents/Info.plist').write_bytes(plistlib.dumps(info(site)))
    swift(mac / 'OrcaWebHelper', *('app/' + f + '.swift' for f in ('Runtime', 'Mark', 'Actions', 'main')),
          defines=['EXTERNAL_ENTRY'] if site.external else [])
    swift(work / 'Icons', 'app/Mark.swift', 'app/Icons.swift')
    run(work / 'Icons', work)
    run('/usr/bin/iconutil', '-c', 'icns', work / 'AppIcon.iconset', '-o', res / 'AppIcon.icns')
    site.service(app / SERVICE_IN_APP)
    check_service(app / SERVICE_IN_APP)
    run('/usr/bin/codesign', '--force', '--options', 'runtime', '--sign', site.signing, '--timestamp=none', app)
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', app)
    files = tree(app)
    require(len(files) == len(SERVICE_FILES) + 4 and
            not any(str(Path.home()).encode() in (app / f).read_bytes() for f in files), '意外打包内容')
    return files


def build_plugin(site, target, bundle_tree):
    for f in sorted((ROOT / 'plugin').rglob('*')):
        rel = f.relative_to(ROOT / 'plugin')
        if f.is_file() and not {'.orca', 'node_modules'} & set(rel.parts):
            site.file(f, target / rel, BUNDLE_TREE=bundle_tree)
    # 插件和服务用同一份规则默认值和格式检查。
    site.file(ROOT / 'service/lib/rules.cjs', target / 'src/rules.cjs')
    return tree(target)


def direct_config(site):
    """Reuse the relay's complete HTTP policy, changing only the two transports."""
    u = urlsplit(site.direct)
    source = (ROOT / 'external/nginx-site.conf').read_text()
    listen = 'listen [::]:__OWA_PUBLIC_PORT__ ssl;'
    upstream = 'proxy_pass https://127.0.0.1:__OWA_RELAY_EDGE_PORT__;'
    require(source.count(listen) == source.count(upstream) == source.count('proxy_http_version 1.1;') == 1,
            '请核对中转与直连的 nginx 模板')
    start, end = source.index(upstream), source.index('proxy_http_version 1.1;')
    require(start < end and all(line.strip().startswith('proxy_ssl_')
                                for line in source[start:end].strip().splitlines()[1:]), '不能丢弃代理规则')
    source = source[:start] + 'proxy_pass "http://unix:@SOCKET@";\n      ' + source[end:]
    source = source.replace(listen, '''listen [@ADDRESS@]:__OWA_PUBLIC_PORT__ ssl sndbuf=20k;
    ssl_certificate keys/fullchain.pem;
    ssl_certificate_key keys/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_buffer_size 4k;''')
    header = '''daemon off;
worker_processes 1;
pid nginx.pid;
error_log /dev/null emerg;
events { worker_connections 128; }
http {
  access_log off;
  server_tokens off;
  client_body_temp_path tmp/body;
  proxy_temp_path tmp/proxy;
  fastcgi_temp_path tmp/fastcgi;
  uwsgi_temp_path tmp/uwsgi;
  scgi_temp_path tmp/scgi;
'''
    return header + site.text(source, PUBLIC_HOST=u.hostname, PUBLIC_AUTHORITY=u.netloc, PUBLIC_PORT=str(u.port),
                              PUBLIC_ORIGIN_PATTERN=site.direct.replace('.', '[.]')) + '}\n'


def build_external(site, target):
    for name in ('relay.py', 'nginx-site.conf'):
        site.file(ROOT / 'external' / name, target / name)
    compile((target / 'relay.py').read_bytes(), 'relay.py', 'exec')
    if site.direct:
        for name in ('direct.py', 'decision.py'):
            site.file(ROOT / 'external' / name, target / name)
            compile((target / name).read_bytes(), name, 'exec')
        conf = target / 'nginx-direct.conf.in'
        conf.write_text(direct_config(site))
        conf.chmod(0o600)
    return tree(target)


def build(site, out):
    os.umask(0o077)
    require(run(node(), '-v').startswith('v22.'), '需要 Node.js 22')
    require(not out.exists(), '输出目录已存在，请换用新的目录 ' + str(out))
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent, prefix='.build-') as t:
        work = Path(t).resolve()
        stage = work / 'release'
        app = build_app(site, stage, work)
        digest = tree_digest(app)
        plugin = build_plugin(site, stage / 'plugin' / site.plugin_id, digest)
        external = build_external(site, stage / 'external') if site.external else {}
        manifest = dict(version=site.version, revision=site.meta['revision'], plugin=site.meta['plugin'], orca=site.meta['orca'],
                        pluginKey='local.' + site.plugin_id, bundleTree=digest, externalEnabled=site.external,
                        app=app, pluginFiles=plugin, externalFiles=external)
        (stage / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2) + '\n')
        stage.rename(out)
    return manifest


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--config', help='部署配置，默认 ~/.config/orca-web-assistant/config.json')
    p.add_argument('--out', type=Path, help='新的输出目录，默认 dist/<版本>')
    a = p.parse_args()
    site = Site(a.config)
    out = (a.out or ROOT / 'dist' / site.version).absolute()
    m = build(site, out)
    print(out)
    print('版本', m['version'], '插件', m['plugin'], '外网入口', '启用' if m['externalEnabled'] else '关闭')


if __name__ == '__main__':
    try:
        main()
    except (ConfigError, KeyError, OSError) as e:
        sys.exit('未能构建：' + (repr(e) if isinstance(e, KeyError) else str(e)))
