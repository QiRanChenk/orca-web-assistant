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


def build_external(site, target):
    for name in ('relay.py', 'nginx-site.conf'):
        site.file(ROOT / 'external' / name, target / name)
    compile((target / 'relay.py').read_bytes(), 'relay.py', 'exec')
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
