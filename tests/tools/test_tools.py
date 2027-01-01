import copy
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import audit
import bind_identity
import deploy
from site_config import APP, PLACEHOLDER, ConfigError, Site, tree

EXAMPLE = json.loads((ROOT / 'config/example.json').read_text(encoding='utf8'))


class Case(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(dir='/private/tmp', prefix='owa-unit-')
        self.addCleanup(t.cleanup)
        self.dir = Path(t.name)
        self.old_umask = os.umask(0o077)
        self.addCleanup(os.umask, self.old_umask)

    def site(self, change=lambda c: None):
        c = copy.deepcopy(EXAMPLE)
        change(c)
        p = self.dir / 'config.json'
        p.write_text(json.dumps(c, ensure_ascii=False))
        return Site(p)


class ConfigTests(Case):
    def test_external_entry_is_off_by_default(self):
        s = self.site()
        self.assertFalse(s.external)
        self.assertEqual((s.origin, s.values['EXTERNAL_URL']), ('', ''))

    def test_every_placeholder_is_defined(self):
        s = self.site(lambda c: c['external'].update(enabled=True))
        known = set(s.values) | {'BUNDLE_TREE'}
        used = set()
        for folder in ('service', 'plugin', 'external', 'app'):
            for f in (ROOT / folder).rglob('*'):
                if f.is_file() and not {'.orca', 'node_modules'} & set(f.parts):
                    used |= {m[6:-2] for m in PLACEHOLDER.findall(f.read_text(encoding='utf8'))}
        self.assertEqual(used - known, set())
        self.assertEqual(known - used - {'PUBLIC_PORT'}, set())

    def test_unsafe_values_are_refused(self):
        bad = [
            lambda c: c['auth'].update(issuer='http://auth.example.org'),
            lambda c: c['auth'].update(issuer='https://auth.example.org/path'),
            lambda c: c['auth'].update(issuer='https://user@auth.example.org'),
            lambda c: c['auth'].update(organization="x' OR '1"),
            lambda c: c['app'].update(port=80),
            lambda c: c['app'].update(port='47183'),
            lambda c: c['storage'].update(local='../x'),
            lambda c: c['storage'].update(local=c['storage']['external']),
            lambda c: c['assistants'].update(copy=c['assistants']['chief']),
            lambda c: c['delivery'].update(privateProjects=[]),
            lambda c: c['delivery'].update(privateProjects=['a*']),
            lambda c: c['delivery'].update(privateWord='x__OWA_PORT__'),
            lambda c: c['plugin'].update(id='../bad'),
            lambda c: c['plugin'].update(adaptAutomation='my automation'),
            lambda c: c['plugin'].update(adaptAutomation='--id'),
            lambda c: c['plugin'].update(adaptAutomation=None),
            lambda c: c['external'].update(enabled='yes'),
            lambda c: c['external'].update(directOrigin='https://direct.example.org:5013'),
            lambda c: c['external'].update(enabled=True, directOrigin='https://assistant.example.org:5013'),
            lambda c: c['external'].update(enabled=True, directOrigin='https://direct.example.org:5002'),
            lambda c: c['external'].update(enabled=True, directOrigin='https://direct.example.org:5013/'),
            lambda c: c['external'].update(enabled=True, directOrigin='https://192.0.2.3:5013'),
            lambda c: c['external'].update(enabled=True, directOrigin='https://auth.example.org:5013'),
            lambda c: c['external'].update(enabled=True, directOrigin='https://direct.example.org:443'),
            lambda c: c['external']['relay'].update(host='relay.example.org'),
            lambda c: c['external']['policy'].update(module='a.b'),
            lambda c: c['external'].update(enabled=True, origin='https://example.org/x'),
        ]
        for i, change in enumerate(bad):
            with self.subTest(i), self.assertRaises(ConfigError):
                self.site(change)

    def test_example_uses_only_documentation_values(self):
        text = (ROOT / 'config/example.json').read_text(encoding='utf8')
        for name in ('hosts', 'addresses'):
            self.assertEqual(getattr(audit, name)(text), [])


class BindingTests(Case):
    given = dict(clientId='synthetic', clientSecret='s' * 48, signingKey='key-1', subject='example/owner')

    def test_tag_matches_the_service(self):
        s = self.site()
        doc = bind_identity.binding(s, self.given)
        js = ("const c=require('crypto');process.stdout.write(c.createHmac('sha256','" + 's' * 48 + "').update(JSON.stringify(['" + s.issuer +
              "','synthetic','example/owner'])).digest('base64url'))")
        self.assertEqual(doc['subjectTag'], subprocess.check_output(['/opt/homebrew/opt/node@22/bin/node', '-e', js]).decode())
        self.assertNotIn('subject', doc)

    def test_saved_privately_and_never_replaced_silently(self):
        s = self.site()
        (self.dir / 'Library/Application Support').mkdir(parents=True)
        doc = bind_identity.binding(s, self.given)
        p = bind_identity.save(s, doc, self.dir)
        self.assertEqual((p.stat().st_mode & 0o777, p.parent.stat().st_mode & 0o777), (0o600, 0o700))
        with self.assertRaises(ConfigError):
            bind_identity.save(s, doc, self.dir)
        with self.assertRaises(ConfigError):
            bind_identity.binding(s, self.given | {'clientSecret': 'short'})


class PanelTests(Case):
    def test_the_panel_loads_nothing_that_only_exists_in_the_background_process(self):
        """Panel tests run in Node, so a node: import would only fail inside Orca."""
        src = ROOT / 'plugin/src'
        seen, queue = set(), ['panel.tsx']
        while queue:
            name = queue.pop()
            if name in seen:
                continue
            seen.add(name)
            # Type-only imports disappear when the panel is compiled.
            text = re.sub(r'(?m)^import type .*$', '', (src / name).read_text(encoding='utf8'))
            for target in re.findall(r"""(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]""", text):
                if target == 'orca':
                    continue
                self.assertTrue(target.startswith('./'), f'{name} 引用了 {target}')
                queue.append(next(n for n in (target[2:], target[2:] + '.ts', target[2:] + '.tsx') if (src / n).is_file()))
        self.assertIn('issues.mjs', seen)


class FakeHost(deploy.Host):
    """Real files and the real atomic exchange. Processes and the plugin command are recorded only."""

    def __init__(self, site, home, fail=()):
        super().__init__(site, home)
        self.calls, self.fail = [], set(fail)

    def stop(self):
        self.calls.append('stop')

    def start(self, plugin):
        label = (self.live / 'version').read_text()
        self.calls.append(('start', label, plugin.name))
        if label in self.fail:
            raise ConfigError('synthetic')


class DeployTests(Case):
    def prepare(self, fail=(), installed=True):
        s = self.site(lambda c: c['external'].update(enabled=True))
        h = FakeHost(s, self.dir, fail)
        self.slot = self.dir / 'slot'
        for base, label in ((h.live, 'old'), (self.slot / APP, 'new')):
            if label == 'new' or installed:
                base.mkdir(parents=True)
                (base / 'version').write_text(label)
        self.receipts = h.states[0] / '答复回执'
        self.receipts.mkdir(parents=True)
        (self.receipts / 'r1').write_text('accepted')
        self.enterContext(mock.patch.object(deploy, 'app_version', lambda app: (app / 'version').read_text()))
        return h

    def label(self, base):
        return (base / 'version').read_text()

    def test_success_keeps_the_previous_app_in_the_slot(self):
        h = self.prepare()
        deploy.switch(h, self.slot, Path('next'), Path('previous'))
        self.assertEqual((self.label(h.live), self.label(self.slot / APP)), ('new', 'old'))
        self.assertEqual(h.calls, ['stop', ('start', 'new', 'next')])

    def test_failure_restores_the_same_pair_and_new_receipts_survive(self):
        h = self.prepare(fail=['new'])
        before = tree(h.live)
        start = h.start

        def late(plugin):
            (self.receipts / 'r2').write_text('written after the switch')
            start(plugin)
        h.start = late
        with self.assertRaises(ConfigError):
            deploy.switch(h, self.slot, Path('next'), Path('previous'))
        self.assertEqual(tree(h.live), before)
        self.assertEqual(h.calls, ['stop', ('start', 'new', 'next'), 'stop', ('start', 'old', 'previous')])
        self.assertEqual((self.receipts / 'r2').read_text(), 'written after the switch')

    def test_waiting_for_an_orca_update_does_not_block_the_fix(self):
        h = self.prepare()
        h.listener = lambda: None
        h.job = lambda: 4242
        os.utime(self.receipts, (1, 1))
        state = h.runtime / 'process.state'
        for text, idle in (('version', True), ('online', False)):
            state.write_text(text)
            with mock.patch.object(deploy, 'run', side_effect=ConfigError('no child')) as run:
                if idle:
                    self.assertTrue(h.quiet())
                    run.assert_not_called()
                else:
                    self.assertRaises(ConfigError, h.quiet)

    def test_failed_first_install_leaves_nothing_installed(self):
        h = self.prepare(fail=['new'], installed=False)
        with self.assertRaises(ConfigError):
            deploy.switch(h, self.slot, Path('next'), None)
        self.assertFalse(h.live.exists())
        self.assertEqual(self.label(self.slot / APP), 'new')

    def test_rollback_needs_a_complete_slot(self):
        h = self.prepare()
        for name in ('', '../x', '20260101-000000-6.2.9'):
            with self.subTest(name), self.assertRaises(ConfigError):
                deploy.rollback(h, name)
        self.assertEqual(h.calls, [])

    def test_the_previous_plugin_is_kept_with_its_generated_files(self):
        h = self.prepare()
        digest = lambda p: hashlib.sha256(json.dumps(tree(p), sort_keys=True).encode()).hexdigest()
        source = self.dir / 'installed'
        (source / '.orca/types').mkdir(parents=True)
        (source / '.orca/types/a.d.ts').write_text('generated')
        (source / 'main').write_text('old')
        source = source.rename(self.dir / digest(source))
        with mock.patch.object(h, 'installed_plugin', lambda: source), mock.patch.object(h, 'inspect', lambda p: (digest(p), {})):
            old = deploy.keep_plugin(h, self.slot)
            self.assertEqual(tree(old), tree(source))
            shutil.rmtree(old)
            (source / 'main').write_text('damaged')
            with self.assertRaises(ConfigError):
                deploy.keep_plugin(h, self.slot)

    def test_recent_receipts_block_a_switch(self):
        h = self.prepare()
        with mock.patch.object(h, 'listener', lambda: None), mock.patch.object(h, 'job', lambda: None):
            self.assertFalse(h.quiet())
            for p in (self.receipts,):
                os.utime(p, (1, 1))
            self.assertTrue(h.quiet())


class AuditTests(Case):
    def test_private_values_are_found(self):
        home = '/' + 'Users/' + 'someone/x'
        for text in ('mail a.person@' + 'company' + '.cn', home, 'http://' + '10.1' + '.2.3/', 'https://' + 'internal.company' + '.cn/x',
                     '-----BEGIN ' + 'PRIVATE KEY-----', 'ghp_' + 'a1B2' * 9, 'token = "' + 'q8Zk2LmN' + '"'):
            with self.subTest(text[:12]):
                self.assertTrue(audit.scan('service/x.py', text))
        self.assertEqual(audit.scan('service/x.py', 'https://auth.example.org 192.0.2.10 /Users/demo/a'), [])

    def test_private_terms_are_reported_without_the_term(self):
        found = audit.scan('README.md', 'about Secret Client Ltd', ['secret client'])
        self.assertTrue(found)
        self.assertNotIn('secret client', str(found).lower())


if __name__ == '__main__':
    unittest.main()
