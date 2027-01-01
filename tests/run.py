#!/usr/bin/env python3
"""Run the project tests. Everything uses temporary homes, synthetic data and loopback only.

python3 tests/run.py tools service external plugin   related groups
python3 tests/run.py service -k masked                one suite
python3 tests/run.py browser -k "card-*-chrome-*"     selected browser cases (see --list)
python3 tests/run.py all                              everything, once before a release
"""
import argparse
import fnmatch
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from functools import partial
sys.dont_write_bytecode = True
TESTS = Path(__file__).resolve().parent
ROOT = TESTS.parent
sys.path.insert(0, str(ROOT / 'tools'))
from site_config import Site, node, tree
from backend import clone

ORCA = '/Applications/Orca.app/Contents/Resources/bin/orca'
OFFLINE = '(version 1)(allow default)(deny network-outbound (remote ip "*:*"))(allow network-outbound (remote ip "localhost:*"))'
ROLES = ('menu', 'connector')
# Suites that share the small synthetic desktop in fixture.cjs / init.cjs.
SHARED = ('multi-device multi-device-files reply-edges owner-cases attachment-limits delivery-files delivery-places identity-binding '
          'entry-isolation orca-compat new-chat-reuse masked-paths pending-items question-review reply-once answer-format unopened-chat office-documents file-versions file-rules').split()
# Suites that bind their own temporary home.
ALONE = 'delivery-bundles delivery-text-paths scene-images page-preview delivery-security revocation'.split()
# PDF pages are rendered by a system helper that the offline sandbox would block.
NATIVE = {'delivery-files'}
# These assert elapsed time, so they run alone after the parallel cases.
TIMED = {'page-preview', 'scene-images', 'delivery-files'}
VIEWS = (('chrome', '桌面'), ('chrome', '手机'), ('webkit', '手机'))
BROWSER = {
    'general': [], 'review': ['--review', '--review-office'], 'delivery-inline': ['--scenes', '--delivery-inline'], 'reply': ['--reply'],
    'delivery-zip': ['--scenes', '--delivery-zip'], 'delivery-folders': ['--scenes', '--delivery-folders'], 'file-rules': ['--scenes', '--file-rules'], 'steer-before-reply': ['--recovery'],
    'send-recovery': ['--recovery'], 'steer': ['--steer', '--with-previews'], 'scene-history': ['--scenes'], 'scenes': ['--scenes'],
    'refs': ['--refs'], 'new-chat': ['--sequence'], 'office-chat': ['--office-chat', '--narrow'], 'office-guard': ['--office-chat', '--narrow', '--office-guard'],
    'auto-refs': ['--office-chat', '--auto-refs'], 'office-reply': ['--office-reply'], 'card': ['--office-reply', '--card'],
    'card-protect': ['--office-reply', '--card', '--card-protect'], 'card-reload': ['--office-reply', '--card', '--card-reload'],
    'single-confirm': ['--office-reply', '--single-confirm'], 'cross-entry': ['--office-reply', '--card', '--cross-entry'],
}
REDUCED = {'card-protect', 'card-reload', 'single-confirm', 'office-guard'}
ENTRY = {'scene-history': 'scene_history.py', 'steer-before-reply': 'steer_before_reply.py'}
CROSS = [('card', False), ('office', True), ('list', True), ('list', False), ('card', True), ('office', False)]


def test_config(folder, external=True):
    c = json.loads((ROOT / 'config/example.json').read_text(encoding='utf8'))
    c['external']['enabled'] = external
    c['legacy']['versions'] = ['V4.1', 'V4']
    p = folder / ('external.json' if external else 'local.json')
    p.write_text(json.dumps(c, ensure_ascii=False))
    return Site(p)


def environment(home):
    return {'HOME': str(home), 'TMPDIR': str(home), 'PATH': str(Path(node()).parent) + ':/usr/bin:/bin:/usr/sbin:/sbin', 'LANG': 'zh_CN.UTF-8',
            'PYTHONDONTWRITEBYTECODE': '1'}


class Runner:
    def __init__(self, pattern, keep, jobs):
        self.pattern, self.rows, self.jobs, self.queue = pattern, [], jobs, []
        self.lock = threading.Lock()
        self.work = Path(tempfile.mkdtemp(prefix='owa-tests-', dir='/private/tmp')).resolve()
        self.keep = keep
        self.site = test_config(self.work)
        self._service = None

    @property
    def service(self):
        if not self._service:
            self._service = self.work / 'Service'
            self.site.service(self._service)
        return self._service

    def wanted(self, name):
        return not self.pattern or fnmatch.fnmatch(name, '*' + self.pattern + '*')

    def step(self, name, action):
        if self.wanted(name):
            self.queue.append((name, action))

    def flush(self, jobs):
        """Cases never share a home, port or output folder, so one group may run side by side."""
        queue, self.queue = self.queue, []
        timed = [x for x in queue if any('-' + n + '-' in x[0] for n in TIMED) and x[0].startswith('service-')]
        with ThreadPoolExecutor(jobs) as pool:
            for f in [pool.submit(self.perform, *x) for x in queue if x not in timed]:
                f.result()
        for x in timed:
            self.perform(*x)

    def perform(self, name, action):
        start = time.monotonic()
        try:
            count, error = action(), ''
        except subprocess.CalledProcessError as e:
            count, error = 0, ((e.stdout or b'') + (e.stderr or b'')).decode(errors='replace')[-1500:]
        except Exception as e:
            count, error = 0, type(e).__name__ + ' ' + str(e)[-1500:]
        row = dict(name=name, ok=not error, checks=count, seconds=round(time.monotonic() - start, 1))
        with self.lock:
            self.rows.append(row)
            print('FAIL' if error else 'PASS', name, count, row['seconds'], flush=True)
            if error:
                print(error, flush=True)

    # groups -------------------------------------------------------------
    def tools(self):
        def unit():
            p = subprocess.run([sys.executable, '-B', '-m', 'unittest', 'discover', '-s', str(TESTS / 'tools'), '-p', 'test_*.py'],
                               capture_output=True, check=True, cwd=ROOT, timeout=120)
            return int(re.search(rb'Ran (\d+)', p.stderr)[1])
        self.step('tools', unit)

    def service_suite(self, name, role):
        with tempfile.TemporaryDirectory(dir='/private/tmp', prefix='och143-') as d:
            home = Path(d).resolve()
            root = clone(self.service, home)
            shared = ['--require', TESTS / 'service/init.cjs'] if name in SHARED else []
            extra = [home / 'revocation', 'after'] if name == 'revocation' else []
            before = tree(root)
            sandbox = [] if name in NATIVE else ['/usr/bin/sandbox-exec', '-p', OFFLINE]
            p = subprocess.run([*sandbox, node(), '--no-global-search-paths', *shared, TESTS / 'service' / (name + '.cjs'), root, role, *extra],
                               env=environment(home), cwd=home, capture_output=True, check=True, timeout=120)
            assert tree(root) == before, '测试改动了服务文件'
            out = p.stdout.decode()
            m = re.search(r'checks passed: (\d+)', out)
            if m:
                return int(m[1])
            d = json.JSONDecoder().raw_decode(out[out.index('{'):])[0]
            n = next((d[k] for k in ('通过', 'checks', 'count', 'cases', 'tests') if k in d), None)
            n = len(n) if isinstance(n, (list, dict)) else n
            assert n, '没有得到检查数量'
            return n

    def group_service(self):
        self.service  # render once before the workers start
        for role in ROLES:
            for name in SHARED + ALONE:
                self.step('service-' + name + '-' + role, partial(self.service_suite, name, role))

    def external(self):
        for name in ('relay_loop.py', 'direct_loop.py'):
            def loop(name=name):
                with tempfile.TemporaryDirectory(dir='/private/tmp', prefix='owa-relay-') as d:
                    p = subprocess.run([sys.executable, '-B', TESTS / 'external' / name, d], capture_output=True, check=True, timeout=90)
                    return int(p.stdout.split()[0])
            self.step('external-' + name[:-3].replace('_', '-'), loop)

    def plugin(self):
        from build import build_plugin
        for mode in ('external', 'local'):
            def check(mode=mode):
                folder = self.work / ('plugin-' + mode)
                site = test_config(self.work, mode == 'external')
                build_plugin(site, folder, 'a' * 64)
                env = environment(self.work) | dict(CFFIXED_USER_HOME=str(self.work), ORCA_USER_DATA_PATH=str(self.work / 'blank'))

                def orca(*args):
                    return subprocess.run([ORCA, 'plugin', *args, folder, '--json'], env=env, cwd=self.work, capture_output=True, check=True, timeout=120)
                orca('types')
                orca('validate')
                orca('check')
                out = orca('test')
                m = re.search(rb'(?:# |\xe2\x84\xb9 )?pass (\d+)', out.stderr + out.stdout)
                return int(m[1]) if m else 1
            self.step('plugin-' + mode, check)

    def build(self):
        from build import build
        for mode in ('external', 'local'):
            def make(mode=mode):
                site = test_config(self.work, mode == 'external')
                a = build(site, self.work / ('build-a-' + mode))
                b = build(site, self.work / ('build-b-' + mode))
                assert a == b, '相同输入得到不同构建'
                text = (self.work / ('build-a-' + mode) / 'Orca 网页助手.app/Contents/MacOS/OrcaWebHelper').read_bytes()
                assert ('复制外网地址'.encode() in text) == (mode == 'external')
                return len(a['app']) + len(a['pluginFiles'])
            self.step('build-' + mode, make)

    def cases(self):
        for tag in BROWSER:
            for i, (role, (engine, view)) in enumerate((r, v) for v in VIEWS for r in ROLES):
                if tag in REDUCED and i not in (0, 3, 5) or tag == 'auto-refs' and role == 'connector' and view == '桌面':
                    continue
                yield '-'.join((tag, role, engine, {'桌面': 'desktop', '手机': 'phone'}[view])), tag, role, engine, view, i

    def browser_case(self, tag, role, engine, view, index):
        args = list(BROWSER[tag])
        if tag == 'cross-entry':
            first, lost = CROSS[index]
            args[args.index('--cross-entry') + 1:] = [first] + (['--cross-lost'] if lost else [])
        if tag == 'review' and view == '手机':
            args.append('--narrow')
        if tag == 'delivery-inline' and view == '手机' and engine == 'chrome':
            args.append('--narrow-dpr')
        if tag == 'reply' and index in (0, 5):
            args.append('--realtime')
        if engine == 'webkit':
            args.append('--webkit')
        out = self.work / 'browser' / '-'.join((tag, role, engine, view))
        out.mkdir(parents=True)
        with (out / 'run.log').open('wb') as log:
            env = os.environ | {'PYTHONDONTWRITEBYTECODE': '1'}
            r = subprocess.run([sys.executable, '-B', TESTS / 'browser' / ENTRY.get(tag, 'browser.py'), self.service, out, view, role, *args, '--nogl'],
                               stdout=log, stderr=subprocess.STDOUT, env=env, cwd=out, timeout=240)
        if r.returncode:
            raise RuntimeError(str(out) + '\n' + (out / 'run.log').read_text(errors='replace')[-1200:])
        reports = [json.loads(p.read_text()) for p in sorted(out.glob('*.json'))]
        report = next(d for d in reports if isinstance(d, dict) and {'tests', 'cases', 'checks', '项目'} & set(d))
        rows = next(report[k] for k in ('tests', 'cases', 'checks', '项目') if k in report)
        assert isinstance(rows, list) and rows and not report.get('errors') and not report.get('offsite'), '页面有错误或外联'
        return len(rows)

    def browser(self):
        self.service
        for name, *case in self.cases():
            self.step('browser-' + name, partial(self.browser_case, *case))


def main():
    groups = ('tools', 'service', 'external', 'plugin', 'build', 'browser')
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('groups', nargs='*', choices=(*groups, 'all'), help=', '.join(groups) + ' 或 all')
    p.add_argument('-k', dest='pattern', help='名称片段或通配')
    p.add_argument('--keep', action='store_true', help='保留临时目录和截图')
    p.add_argument('-j', dest='jobs', type=int, default=4, help='并行数，默认 4')
    p.add_argument('--list', action='store_true')
    a = p.parse_args()
    r = Runner(a.pattern, a.keep, max(1, min(a.jobs, 8)))
    if a.list:
        print('\n'.join('browser-' + c[0] for c in r.cases()))
    chosen = groups if 'all' in a.groups else a.groups
    for g in chosen:
        getattr(r, {'service': 'group_service'}.get(g, g))()
        r.flush(r.jobs)
    failed = [x['name'] for x in r.rows if not x['ok']]
    print(len(r.rows) - len(failed), 'passed,', len(failed), 'failed,', sum(x['checks'] for x in r.rows), 'checks')
    if failed or a.keep:
        (r.work / 'summary.json').write_text(json.dumps(r.rows, ensure_ascii=False, indent=2))
        print('记录保留在', r.work)
    else:
        shutil.rmtree(r.work)
    if failed or not r.rows and not a.list:
        sys.exit(1)


if __name__ == '__main__':
    main()
