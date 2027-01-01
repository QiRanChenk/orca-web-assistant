"""Load one deployment configuration and render the source templates with it.

Sources contain __OWA_NAME__ placeholders. They are valid identifiers, so the
unrendered files still parse. Nothing in this module reads credentials.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
NAME = 'Orca 网页助手'
APP = NAME + '.app'
SERVICE_IN_APP = Path('Contents/Resources/Service')
ROLES = ('chief', 'robot', 'code', 'game', 'design', 'copy')
PRIVATE_CONFIG = Path.home() / '.config/orca-web-assistant/config.json'
PLACEHOLDER = re.compile(r'__OWA_[A-Z0-9_]+?__')
SERVICE_FILES = {
    'connector.py', 'wire.py', 'supervise.py', 'policy_check.py', 'deployment.cjs', 'history.cjs', 'menu.cjs',
    'release.json', 'runtime.cjs', 'start.cjs',
    *('lib/' + n + '.cjs' for n in ('archives base compat core delivery files folders gate http identity masks messages orca pages '
                                    'policy replies rules scenes selection uploads versions work-screen').split()),
    *('web/' + n for n in 'office.js app.js icons.js index.html layout.css safe-url.js'.split()),
}


class ConfigError(Exception):
    pass


def require(ok, reason='内容或状态不符'):
    if not ok:
        raise ConfigError(reason)


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def tree(base):
    """Digest every file. Links, foreign owners and shared-writable entries are refused."""
    base = Path(base)
    found = {}
    for f in [base, *sorted(base.rglob('*'))]:
        s = f.lstat()
        require(not f.is_symlink() and s.st_uid == os.getuid() and not s.st_mode & 0o022, '不安全路径 ' + str(f))
        if stat.S_ISREG(s.st_mode):
            require(s.st_nlink == 1, '不安全路径 ' + str(f))
            found[f.relative_to(base).as_posix()] = sha(f)
        else:
            require(stat.S_ISDIR(s.st_mode), '不安全路径 ' + str(f))
    return found


def tree_digest(files):
    """Same digest as digestTree in plugin/src/probes.mjs."""
    rows = sorted(files.items())
    return hashlib.sha256(json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def run(*argv, timeout=60, **kw):
    return subprocess.run([str(a) for a in argv], check=True, capture_output=True, timeout=timeout, **kw).stdout.decode().strip()


def node():
    for p in ('/opt/homebrew/opt/node@22/bin/node', '/usr/local/opt/node@22/bin/node'):
        if os.access(p, os.X_OK):
            return p
    raise ConfigError('需要 Homebrew 安装的 node@22')


def config_path(value=None):
    return Path(value or os.environ.get('OWA_CONFIG') or PRIVATE_CONFIG).expanduser().resolve()


TEXT = re.compile(r"""[^'"`\\\n\r\t$|<>]{1,200}""")


def _text(value, label):
    require(isinstance(value, str) and TEXT.fullmatch(value) and '__OWA_' not in value, label + ' 含有不支持的字符')
    return value


def _segment(value, label):
    require(_text(value, label) == value.strip() and '/' not in value and value not in ('.', '..'), label + ' 应为单个目录名')
    return value


def _relative(value, label):
    require(not value.startswith('/') and '..' not in value.split('/'), label + ' 应为主目录下的相对路径')
    return '/'.join(_segment(p, label) for p in value.split('/'))


def _pattern(items, label):
    require(isinstance(items, list) and items and all(isinstance(x, str) and x and not re.search(r"['\"`/\n]", x) for x in items),
            label + ' 至少需要一项')
    for x in items:
        require(not re.compile(x).search(''), label + ' 不能匹配空内容')
    return '|'.join(items)


def _origin(value, label):
    u = urlsplit(value)
    require(u.scheme == 'https' and u.hostname and re.fullmatch(r'[a-z0-9.-]+', u.hostname) and
            value == 'https://' + u.netloc and '@' not in u.netloc and (u.port is None or 0 < u.port < 65536), label + ' 应为 HTTPS 来源，不带路径')
    return value


def _port(value, label):
    require(type(value) is int and 1024 < value < 65536, label + ' 应为 1025 到 65535')
    return value


def _js_list(values):
    return ','.join("'" + v + "'" for v in values)


class Site:
    def __init__(self, path=None):
        self.path = config_path(path)
        require(self.path.is_file(), '未找到配置 ' + str(self.path) + '，请复制 config/example.json 后填写')
        self.cfg = c = json.loads(self.path.read_text(encoding='utf8'))
        self.meta = m = json.loads((ROOT / 'version.json').read_text())
        for k in ('version', 'plugin', 'orca'):
            require(re.fullmatch(r'[1-9]\d?\.\d{1,3}\.\d{1,4}', m[k]), 'version.json 格式错误')
        self.version, self.port = m['version'], _port(c['app']['port'], 'app.port')
        self.bundle_id = _text(c['app']['bundleId'], 'app.bundleId')
        require(re.fullmatch(r'[A-Za-z0-9.-]+', self.bundle_id), 'app.bundleId 格式错误')
        self.signing = _text(c['app'].get('signingIdentity', '-'), 'app.signingIdentity')
        self.storage = {k: _segment(c['storage'][k], 'storage.' + k) for k in ('local', 'receipts', 'identity', 'external')}
        require(len({x.casefold() for x in self.storage.values()}) == 4, 'storage 的四个目录必须各不相同')
        self.issuer = _origin(c['auth']['issuer'], 'auth.issuer')
        self.assistants = [_text(c['assistants'][r], 'assistants.' + r) for r in ROLES]
        require(len(set(self.assistants)) == len(ROLES), 'assistants 的名称不能重复')
        self.plugin_id = _text(c['plugin']['id'], 'plugin.id')
        require(re.fullmatch(r'[a-z][a-z0-9-]{1,60}', self.plugin_id), 'plugin.id 格式错误')
        self.adapt = c['plugin'].get('adaptAutomation', '')
        require(self.adapt == '' or isinstance(self.adapt, str) and re.fullmatch(r'[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', self.adapt),
                'plugin.adaptAutomation 应为自动化的完整编号，或留空')
        e = c['external']
        require(type(e['enabled']) is bool, 'external.enabled 应为 true 或 false')
        self.external = e['enabled']
        self.origin = _origin(e['origin'], 'external.origin') if self.external else ''
        self.direct = e.get('directOrigin', '')
        require(isinstance(self.direct, str), 'external.directOrigin 应为字符串')
        if self.direct:
            direct = urlsplit(_origin(self.direct, 'external.directOrigin'))
            relay = urlsplit(self.origin)
            require(self.external and direct.hostname not in (relay.hostname, urlsplit(self.issuer).hostname)
                    and direct.port and direct.port not in (relay.port or 443, self.port)
                    and self.direct == f'https://{direct.hostname}:{direct.port}'
                    and len(direct.hostname) <= 253 and '.' in direct.hostname and not direct.hostname.rsplit('.', 1)[1].isdigit()
                    and all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', s) for s in direct.hostname.split('.')),
                    '直连需要启用外网，使用独立的域名和端口')
            _port(direct.port, 'external.directOrigin')
        self.label = _text(e['launchLabel'], 'external.launchLabel')
        self.values = self._values()

    def _brand(self, key, default):
        value = self.cfg.get('brand', {}).get(key)
        return (self.path.parent / value).resolve() if value else ROOT / 'brand' / default

    def _values(self):
        c, m, e = self.cfg, self.meta, self.cfg['external']
        d, r, p = c['delivery'], e['relay'], e['policy']
        u = urlsplit(e['origin'])
        favicon = base64.b64encode(self._brand('favicon', 'favicon.svg').read_bytes()).decode()
        legacy = c['legacy']
        require(re.fullmatch(r'[a-f0-9]{64}', p['moduleSha256']) and re.fullmatch(r'sha256:[a-f0-9]{64}', p['imageDigest']),
                'external.policy 的摘要格式错误')
        for k in ('module', 'className'):
            require(p[k].isidentifier(), 'external.policy.' + k + ' 格式错误')
        for k in ('host', 'macAddress'):
            require(re.fullmatch(r'(?:\d{1,3}\.){3}\d{1,3}', r[k]), 'external.relay.' + k + ' 应为 IPv4 地址')
        return {
            'VERSION': m['version'], 'REVISION': str(int(m['revision'])), 'PLUGIN_VERSION': m['plugin'], 'ORCA_VERSION': m['orca'],
            'PORT': str(self.port), 'PLUGIN_ID': self.plugin_id, 'ADAPT_AUTOMATION': self.adapt, 'LAUNCH_LABEL': self.label,
            **{'STORAGE_' + k.upper(): v for k, v in self.storage.items()},
            'ISSUER': self.issuer, 'ORGANIZATION': _text(c['auth']['organization'], 'auth.organization'),
            'ASSISTANTS': _js_list(self.assistants),
            'PRIVATE_WORD': _text(d['privateWord'], 'delivery.privateWord'),
            'PROJECT_ROOT': _segment(d['projectRoot'], 'delivery.projectRoot'),
            'PROJECT_CONTAINER': _segment(d['projectContainer'], 'delivery.projectContainer'),
            'PRIVATE_PROJECTS': _pattern(d['privateProjects'], 'delivery.privateProjects'),
            'OPERATIONAL_DIRS': _pattern(d['operationalDirs'], 'delivery.operationalDirs'),
            'LEGACY_ROOT': _js_list(_relative(legacy['root'], 'legacy.root').split('/')),
            'LEGACY_VERSIONS': _js_list(_segment(v, 'legacy.versions') for v in legacy['versions']),
            'PUBLIC_ORIGIN': _origin(e['origin'], 'external.origin'), 'EXTERNAL_URL': self.origin and self.origin + '/',
            'DIRECT_ORIGIN': self.direct,
            'PUBLIC_HOST': u.hostname, 'PUBLIC_AUTHORITY': u.netloc, 'PUBLIC_PORT': str(u.port or 443),
            'PUBLIC_ORIGIN_PATTERN': e['origin'].replace('.', '[.]'),
            'RELAY_NAME': _text(r['name'], 'external.relay.name'), 'RELAY_TITLE': r['name'].capitalize(),
            'RELAY_HOST': r['host'], 'RELAY_MAC': r['macAddress'],
            'RELAY_PORT': str(_port(r['port'], 'external.relay.port')), 'RELAY_EDGE_PORT': str(_port(r['edgePort'], 'external.relay.edgePort')),
            'EDGE_CERTS': _text(r['edgeCertificates'], 'external.relay.edgeCertificates'),
            'POLICY_PYTHON': _js_list(_relative(p['python'], 'external.policy.python').split('/')),
            'POLICY_TOOLS': _relative(p['tools'], 'external.policy.tools'), 'POLICY_MODULE': p['module'], 'POLICY_CLASS': p['className'],
            'POLICY_MODULE_SHA256': p['moduleSha256'], 'POLICY_CONTAINER': _text(p['container'], 'external.policy.container'),
            'POLICY_IMAGE': p['imageDigest'], 'POLICY_DATABASE': _text(p['database'], 'external.policy.database'),
            'POLICY_APPLICATION': _text(p['application'], 'external.policy.application'),
            'FAVICON': 'data:image/svg+xml;base64,' + favicon,
            'PROVIDER_MARKS': self._brand('providerMarks', 'provider-marks.inc').read_text(encoding='utf8').rstrip('\n'),
        }

    def text(self, source, **extra):
        values = {**self.values, **extra}

        def fill(match):
            key = match[0][6:-2]
            require(key in values, '未定义的配置项 ' + key)
            return values[key]
        return PLACEHOLDER.sub(fill, source)

    def file(self, source, target, **extra):
        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with target.open('x', encoding='utf8', newline='') as f:
            f.write(self.text(Path(source).read_text(encoding='utf8'), **extra))
        target.chmod(0o600)

    def service(self, target, office=None):
        """Render the exact Service directory that both entries run."""
        for f in sorted((ROOT / 'service').rglob('*')):
            if f.is_file():
                self.file(f, target / f.relative_to(ROOT / 'service'))
        shutil.copyfile(self._brand('icons', 'icons.js'), target / 'web/icons.js')
        release = dict(version=self.version, port=self.port, publicOrigin=self.origin, directOrigin=self.direct, storage=self.storage['local'])
        (target / 'release.json').write_text(json.dumps(release, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        bundle = target / 'web/office.js'
        if office:
            shutil.copyfile(office, bundle)
        else:
            build_office(bundle)
        for f in ('web/icons.js', 'release.json', 'web/office.js'):
            (target / f).chmod(0o600)
        require({p.relative_to(target).as_posix() for p in target.rglob('*') if p.is_file()} == SERVICE_FILES, '服务文件清单不符')


def build_office(target):
    base = ROOT / 'office'
    require((base / 'node_modules/esbuild').is_dir(), '请先运行 npm ci --prefix office')
    run(node(), 'build.mjs', target, cwd=base)
