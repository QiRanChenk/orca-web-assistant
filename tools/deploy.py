#!/usr/bin/env python3
"""Check, install or roll back one app and plugin pair on this Mac.

`check` only reads. `install` and `rollback` briefly stop both entries, swap the
app atomically and restore the previous pair when any verification fails.
Receipts and attachments written after a switch are never overwritten.
"""
import argparse
import ctypes
import fcntl
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
sys.dont_write_bytecode = True
from site_config import APP, SERVICE_IN_APP, ConfigError, Site, require, run, tree, tree_digest

ORCA = '/Applications/Orca.app/Contents/Resources/bin/orca'
QUIET = 12  # seconds without a new receipt or attachment


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def soon(test, limit, reason):
    end, last = time.monotonic() + limit, ''
    while time.monotonic() < end:
        try:
            if test():
                return
        except (OSError, ValueError, RuntimeError, ConfigError, subprocess.SubprocessError) as e:
            last = str(e)
        time.sleep(.4)
    raise ConfigError(reason + (' ' + last[:200] if last else ''))


def exchange(a, b):
    """APFS RENAME_SWAP. Both names always exist and neither copy is modified."""
    lib = ctypes.CDLL(None, use_errno=True)
    lib.renamex_np.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint]
    if lib.renamex_np(os.fsencode(a), os.fsencode(b), 2):
        raise OSError(ctypes.get_errno(), '原子交换失败')


def app_version(app):
    return plistlib.loads((app / 'Contents/Info.plist').read_bytes())['CFBundleShortVersionString']


def read_release(folder):
    """A build output of tools/build.py, verified against its own manifest."""
    m = json.loads((folder / 'manifest.json').read_text())
    require(tree(folder / APP) == m['app'] and tree_digest(m['app']) == m['bundleTree'], '应用与构建清单不符')
    plugin = folder / 'plugin' / m['pluginKey'].removeprefix('local.')
    require(tree(plugin) == m['pluginFiles'], '插件与构建清单不符')
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', folder / APP)
    return m, plugin


class Host:
    """Everything that touches the running Mac. Tests replace this class."""

    def __init__(self, site, home=None):
        self.site, self.home = site, home or Path.home()
        support = self.home / 'Library/Application Support'
        self.live = self.home / 'Applications' / APP
        self.runtime = support / site.storage['external']
        self.states = [support / site.storage['local'] / '本机资料', support / site.storage['receipts']]
        if site.external:
            self.states.insert(0, self.runtime / 'state')
        self.agent = self.home / 'Library/LaunchAgents' / (site.label + '.plist')
        self.slots = support / (site.storage['local'] + ' 升级备份')
        self.key = 'local.' + site.plugin_id
        self.gui = 'gui/' + str(os.getuid())
        self.loop = 'http://127.0.0.1:' + str(site.port)

    # plugin, through the official command only
    def orca(self, *args, check=True):
        p = subprocess.run([ORCA, *args, '--json'], capture_output=True, text=True, timeout=60)
        s = p.stdout or p.stderr
        require('{' in s, 'Orca 命令没有返回结果')
        d = json.loads(s[s.index('{'):])
        require(d.get('ok') or not check, json.dumps(d.get('error'), ensure_ascii=False)[:300])
        return d

    def plugin(self):
        return next((p for p in self.orca('plugin', 'list')['result']['plugins'] if p['pluginKey'] == self.key), None)

    def inspect(self, folder):
        r = self.orca('plugin', 'inspect', str(folder))['result']
        return r['contentHash'], r['plugin']['grants']

    def installed_plugin(self):
        p = self.plugin()
        return p and self.home / 'Library/Application Support/orca/plugins' / self.key / p['source']['contentHash']

    def add_plugin(self, folder):
        d = self.orca('plugin', 'install', str(folder), check=False)
        if not d.get('ok'):
            m = re.search(r'\b(ap1-[\w-]+)', json.dumps(d))
            require(m, '插件安装被拒绝')
            self.orca('plugin', 'install', str(folder), '--approve', m[1])
        if self.plugin()['status'] == 'disabled':
            self.orca('plugin', 'enable', self.key)

    # processes
    def job(self):
        for row in run('/bin/launchctl', 'list').splitlines():
            a = row.split()
            if a and a[-1] == self.site.label:
                return int(a[0]) if a[0].isdigit() else 0
        return None

    def listener(self):
        p = subprocess.run(['/usr/sbin/lsof', '-nP', '-t', f'-iTCP:{self.site.port}', '-sTCP:LISTEN'], capture_output=True, text=True)
        return int(p.stdout.split()[0]) if p.stdout.split() else None

    def menu(self):
        target = str(self.live / 'Contents/MacOS/OrcaWebHelper')
        return any(r.split(None, 1)[-1] == target for r in run('/bin/ps', '-ax', '-o', 'pid=,comm=').splitlines())

    def quiet(self):
        for base in self.states:
            for name in ('答复回执', '私有附件'):
                p = base / name
                if p.exists() and time.time() - p.stat().st_mtime < QUIET:
                    return False
        pid = self.listener()
        if pid:
            rows = run('/usr/sbin/lsof', '-anP', '-p', pid, '-iTCP', '-FT').splitlines()
            if [r for r in rows if r.startswith('TST=')] != ['TST=LISTEN']:
                return False
        if self.site.external and self.job() and not self.waiting_for_update():
            child = run('/usr/bin/pgrep', '-P', self.job()).split()
            if len(child) != 1:
                return False
            rows = run('/usr/sbin/lsof', '-anP', '-p', child[0], '-U', '-Ffn').splitlines()
            # Count the optional listener only if lsof identifies it by its
            # full path. Accepted streams still prevent a switch.
            direct = 'n' + str(self.runtime / 'direct.sock')
            return sum(r.startswith('f') for r in rows) <= 2 + int(direct in rows)
        return True

    def waiting_for_update(self):
        """The supervisor idles without a child after Orca changed. That must not block the fix."""
        p = self.runtime / 'process.state'
        return p.is_file() and p.read_text() == 'version'

    def agent_bytes(self):
        service = self.live / SERVICE_IN_APP
        return plistlib.dumps(dict(
            Label=self.site.label, KeepAlive=True, RunAtLoad=True, ProcessType='Background', ExitTimeOut=8, ThrottleInterval=15,
            EnvironmentVariables={'PATH': '/usr/bin:/bin:/usr/sbin:/sbin'}, StandardErrorPath='/dev/null', StandardOutPath='/dev/null',
            WorkingDirectory=str(service), ProgramArguments=[str(self.runtime / 'env/bin/python'), '-I', '-B', str(service / 'supervise.py')]))

    def stop(self):
        if self.site.external and self.job() is not None:
            run('/bin/launchctl', 'bootout', self.gui + '/' + self.site.label)
            soon(lambda: self.job() is None and self.unlocked(), 20, '外网服务没有停止')
            log('外网已停')
        p = self.plugin()
        if p and p['status'] != 'disabled':
            self.orca('plugin', 'disable', self.key)
        soon(lambda: self.listener() is None, 15, '本机服务没有停止')
        log('本机已停')

    def unlocked(self):
        with (self.runtime / 'instance.lock').open('rb') as f:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True

    def start(self, plugin):
        version = app_version(self.live)
        if self.site.external:
            run('/bin/launchctl', 'bootstrap', self.gui, self.agent)
            soon(lambda: (self.runtime / 'process.state').read_text() == 'online' and self.page(self.site.origin, version), 45, '外网没有就绪')
            log('外网就绪', version)
        self.add_plugin(plugin)
        soon(lambda: self.page(self.loop, version), 35, '本机没有就绪')
        require(self.plugin()['source']['contentHash'] == self.inspect(plugin)[0], '插件版本不符')
        log('本机就绪', version)

    def page(self, origin, version):
        web = self.live / SERVICE_IN_APP / 'web'
        for name in ('app.js', 'layout.css', 'office.js'):
            with urllib.request.urlopen(urllib.request.Request(origin + '/' + name, headers={'User-Agent': 'check'}), timeout=8) as r:
                same = hashlib.sha256(r.read()).digest() == hashlib.sha256((web / name).read_bytes()).digest()
                require(same and r.headers['X-Orca-Version'] == version, name + ' 与应用不符')
        body = urllib.request.Request(origin + '/api', data=b'{"action":"snapshot"}', headers={
            'Content-Type': 'application/json', 'Origin': origin, 'Sec-Fetch-Site': 'same-origin', 'X-Orca-Tab': 'x' * 43})
        try:
            urllib.request.urlopen(body, timeout=8)
        except urllib.error.HTTPError as e:
            require(e.code == 401, '匿名读取返回 ' + str(e.code))
            return True
        raise ConfigError('未登录也能读取，立即停止')


def check(host, folder):
    m, plugin = read_release(folder)
    site = host.site
    require(m['externalEnabled'] == site.external and m['pluginKey'] == host.key, '构建与当前配置不符')
    require(run('/usr/bin/plutil', '-extract', 'CFBundleShortVersionString', 'raw', '/Applications/Orca.app/Contents/Info.plist') == m['orca'],
            '已安装的 Orca 版本与适配版本不符')
    binding = host.home / 'Library/Application Support' / site.storage['identity'] / 'client.json'
    require(binding.is_file() and not binding.stat().st_mode & 0o077, '尚未建立本人绑定，请先运行 tools/bind_identity.py')
    require(not host.menu(), '菜单栏应用仍在运行，请先正常退出')
    if site.external:
        for f in ('transport/mac.crt', 'transport/mac.key', 'transport/reverse-ca.pem', 'transport/release.json'):
            require((host.runtime / f).is_file() and not (host.runtime / f).stat().st_mode & 0o077, '外网入口缺少 ' + f)
        require(os.access(host.runtime / 'env/bin/python', os.X_OK), '外网入口缺少 env/bin/python')
        require(not host.agent.exists() or host.agent.read_bytes() == host.agent_bytes(), '现有启动项与预期不同')
    if host.live.exists():
        run('/usr/bin/codesign', '--verify', '--deep', '--strict', host.live)
        old = host.installed_plugin()
        require(old, '已有应用但没有对应插件，请先核对')
        if host.inspect(old)[1] != host.inspect(plugin)[1]:
            log('注意：新插件申请的权限与现有插件不同，安装前请先核对')
    return m, plugin


def receipts(folder):
    p = folder / '答复回执'
    return {f.name: f.read_bytes() for f in p.iterdir() if f.is_file()} if p.exists() else {}


def switch(host, slot, new_plugin, old_plugin):
    """slot holds the incoming app. After success it holds the previous one."""
    incoming, had = slot / APP, host.live.exists()
    before = tree(host.live) if had else None
    target = tree(incoming)
    saved = [receipts(d) for d in host.states]
    swapped = False
    try:
        host.stop()
        if had:
            exchange(host.live, incoming)
        else:
            host.live.parent.mkdir(exist_ok=True)
            incoming.rename(host.live)
        swapped = True
        require(tree(host.live) == target, '交换后的应用不符')
        host.start(new_plugin)
    except BaseException as e:
        log('失败，恢复上一版', type(e).__name__, str(e)[:300])
        host.stop()
        if swapped and had:
            exchange(host.live, incoming)
        elif swapped:
            host.live.rename(incoming)
        if had:
            require(tree(host.live) == before, '恢复后的应用不符，请人工处理')
            host.start(old_plugin)
            log('已恢复上一版')
        raise
    kept = all(receipts(d).get(k) == v for d, rows in zip(host.states, saved) for k, v in rows.items())
    log('完成', app_version(host.live), '原有回执一致', kept)


def new_slot(host, label):
    host.slots.mkdir(mode=0o700, parents=True, exist_ok=True)
    slot = host.slots / (time.strftime('%Y%m%d-%H%M%S-') + label)
    slot.mkdir(mode=0o700)
    return slot


def keep_plugin(host, slot):
    """An exact copy. Generated folders such as .orca are part of the installed content hash."""
    source, old = host.installed_plugin(), slot / 'previous'
    shutil.copytree(source, old)
    require(host.inspect(old)[0] == source.name, '现有插件副本不完整')
    return old


def install(host, folder):
    m, plugin = check(host, folder)
    slot = new_slot(host, m['version'])
    shutil.copytree(folder / APP, slot / APP)
    shutil.copytree(plugin, slot / 'next')
    require(tree(slot / APP) == m['app'], '暂存副本不符')
    old = None
    if host.live.exists():
        old = keep_plugin(host, slot)
    if host.site.external and not host.agent.exists():
        host.agent.parent.mkdir(exist_ok=True)
        with os.fdopen(os.open(host.agent, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as f:
            f.write(host.agent_bytes())
    soon(host.quiet, 120, '一直有收发在进行，没有切换')
    for i, d in enumerate(host.states):
        if d.exists():
            shutil.copytree(d, slot / f'data-{i}')
    log('备份', slot)
    switch(host, slot, slot / 'next', old)


def rollback(host, name):
    require(re.fullmatch(r'[0-9]{8}-[0-9]{6}-[0-9.]+', name or ''), '请用 --slot 指定备份目录名')
    slot = host.slots / name
    require((slot / APP).is_dir() and (slot / 'previous').is_dir(), '这份备份里没有上一版')
    require(not host.menu(), '菜单栏应用仍在运行，请先正常退出')
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', slot / APP)
    soon(host.quiet, 120, '一直有收发在进行，没有切换')
    switch(host, slot, slot / 'previous', slot / 'next')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('action', choices=['check', 'install', 'rollback'])
    p.add_argument('--config')
    p.add_argument('--release', type=Path, help='tools/build.py 的输出目录')
    p.add_argument('--slot', help='rollback 使用的备份目录名')
    a = p.parse_args()
    os.umask(0o077)
    try:
        host = Host(Site(a.config))
        if a.action == 'rollback':
            rollback(host, a.slot)
        else:
            require(a.release, '请用 --release 指定构建目录')
            folder = a.release.resolve()
            if a.action == 'check':
                m, _ = check(host, folder)
                log('可以安装', m['version'], '当前空闲', host.quiet())
            else:
                install(host, folder)
    except (ConfigError, OSError, ValueError, subprocess.SubprocessError) as e:
        sys.exit('未完成：' + str(e)[:400])
