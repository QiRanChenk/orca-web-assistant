"""Test both private HTTP listeners, policy redirects and a lost relay without a real login."""
import asyncio
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from build import build_external
from site_config import Site, node

folder = Path(sys.argv[1])
os.umask(0o077)
os.environ['HOME'] = str(folder)
config = json.loads((ROOT / 'config/example.json').read_bytes())
origin = 'https://notebook.example.org:5013'
config['external'].update(enabled=True, directOrigin=origin)
(folder / 'config.json').write_text(json.dumps(config, ensure_ascii=False))
site = Site(folder / 'config.json')
service = folder / 'Service'
edge = folder / 'edge'
site.service(service)
build_external(site, edge)
sys.path[:0] = [str(service), str(edge)]
import direct
import decision
import supervise
import policy_check

tests = []


def check(name, good):
    assert good, name
    tests.append(name)


secret = os.urandom(32)
packet = decision.request(secret, 'fixed', b'x' * 43)
response = decision.answer(secret, packet, 'fixed', lambda tag: b'{}' if tag == b'x' * 43 else b'')
check('authenticated reply', decision.verify(secret, packet, response) == b'{}')
for operation in (lambda: decision.answer(secret, packet, 'changed', lambda tag: b'{}'),
                  lambda: decision.answer(os.urandom(32), packet, 'fixed', lambda tag: b'{}'),
                  lambda: decision.verify(secret, packet, response[:-1]),
                  lambda: decision.verify(secret, decision.request(secret, 'fixed', b'x' * 43), response)):
    try:
        operation()
    except PermissionError:
        tests.append('reject invalid proof or stale response')
    else:
        raise AssertionError('accepted invalid authentication')


conf = (edge / 'nginx-direct.conf.in').read_text()
check('separate endpoint', origin not in (edge / 'nginx-site.conf').read_text() and
      'notebook.example.org:5013' in conf and 'assistant.example.org' not in conf)
check('no default site or TCP upstream', conf.count('listen ') == 1 and 'proxy_pass "http://unix:' in conf and
      'proxy_ssl_' not in conf and 'sndbuf=20k' in conf and 'ssl_protocols TLSv1.2 TLSv1.3' in conf)
for rule in ('limit_req zone=', 'limit_conn ', 'if ($http_origin', 'if ($http_x_orca_peer', 'if ($http_authorization',
             'if ($http_forwarded', 'if ($request_uri', 'proxy_pass_request_headers off', 'proxy_next_upstream off'):
    check('kept ' + rule, rule in conf)
for ip in ('::1', '::', 'fe80::2', 'fd12::1', '2001:db8::4', '2001::1', '2002::1', '3fff::3', 'ff02::1'):
    check('never publish ' + ip, not direct.usable(ip))
info = """en0: flags=active
  inet6 2001:db8::2 prefixlen 64 autoconf temporary
  inet6 2001:db8::3 prefixlen 64 autoconf deprecated
  inet6 2001:db8::4 prefixlen 64 dynamic pltime 2
  inet6 2001:db8::5 prefixlen 64 dynamic
  inet6 2001:db8::6 prefixlen 64 autoconf secured pltime 600 vltime 999
  status: active"""
with patch.object(direct, 'usable', return_value=True):
    check('physical network only', not direct.candidates('utun5', info.replace('en0', 'utun5')))
    check('stable address preferred', direct.candidates('en0', info) == ['2001:db8::6', '2001:db8::5'])
    check('link down', not direct.candidates('en0', info.replace('status: active', 'status: inactive')))
    with socket.socket(socket.AF_UNIX) as s:
        path = folder / 'sample.sock'
        s.bind(str(path))
        check('single interface', 'listen [2001:db8::6]:5013 ssl' in direct.render(conf, '2001:db8::6', path))
        path.chmod(0o660)
        try:
            direct.render(conf, '2001:db8::6', path)
        except PermissionError:
            tests.append('reject shared socket')
        else:
            raise AssertionError('shared socket')

class Records:
    row = None
    mutations = []

    def records(self, zone, name):
        assert zone == 'test' and name == 'notebook.example.org.'
        return [self.row] if self.row else []

    def create(self, zone, name, address, marker):
        from types import SimpleNamespace
        assert not self.row
        self.row = SimpleNamespace(id='owned', name=name, type='AAAA', description=marker, ttl=60,
                                   records=[address], status='ACTIVE')
        self.mutations.append('create')
        return self.row.id

    def replace(self, zone, record, name, address, marker):
        assert self.row.id == record and self.row.name == name and self.row.description == marker
        self.row.records = [address]
        self.mutations.append('replace')

    def remove(self, zone, record):
        assert self.row.id == record
        self.row = None
        self.mutations.append('withdraw')


provider = Records()
with patch.object(direct, 'usable', return_value=True):
    state = None
    for target in ('2001:db8::6', '2001:db8::6', '2001:db8:2::9', None, None, '2001:db8::6'):
        state = direct.update_record(provider, 'test', 'site', state, target)
    check('move, loss, wake, no-op', provider.mutations == ['create', 'replace', 'withdraw', 'create'])
    check('adopt after a lost reply', direct.update_record(provider, 'test', 'site', None, '2001:db8::6') == state)
    try:
        direct.update_record(provider, 'test', 'another marker', None, None)
    except PermissionError:
        tests.append('never adopt without the marker')
    else:
        raise AssertionError('adopted foreign record')
    for field, bad in (('name', 'elsewhere.example.org.'), ('description', 'different'), ('id', 'changed'),
                       ('type', 'A'), ('records', ['2001:db8::8']), ('ttl', 300)):
        with patch.object(provider.row, field, bad):
            try:
                direct.update_record(provider, 'test', 'site', state, None)
            except PermissionError:
                tests.append('do not remove other records')
            else:
                raise AssertionError('changed foreign record')


def cert_tests():
    import datetime as dt
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    day = dt.timedelta(days=1)
    signer, leaf = [ec.generate_private_key(ec.SECP256R1()) for _ in range(2)]
    ca = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, 'Example Authority')])
    subject = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, 'notebook.example.org')])
    base = (x509.CertificateBuilder().issuer_name(ca).not_valid_before(now - day).not_valid_after(now + day)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(signer.public_key()), False))
    root = (base.subject_name(ca).public_key(signer.public_key()).serial_number(1)
            .add_extension(x509.BasicConstraints(True, 0), True)
            .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False), True)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(signer.public_key()), False).sign(signer, hashes.SHA256()))
    pem = serialization.Encoding.PEM

    def chain(name):
        return (base.subject_name(subject).public_key(leaf.public_key()).serial_number(2)
                .add_extension(x509.BasicConstraints(False, None), True)
                .add_extension(x509.SubjectAlternativeName([x509.DNSName(name)]), False)
                .add_extension(x509.ExtendedKeyUsage([x509.ExtendedKeyUsageOID.SERVER_AUTH]), False)
                .sign(signer, hashes.SHA256()).public_bytes(pem))

    def private(key):
        return key.private_bytes(pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())

    cert, key = chain('notebook.example.org'), private(leaf)
    check('validated certificate', direct.validate_chain(cert, key, now, [root]) == now + day)
    for bad, other, when in ((chain('*.example.org'), key, now), (chain('other.example.org'), key, now),
                             (cert, private(signer), now), (cert, key, now + day * 2), (cert, key, now - day * 2)):
        try:
            direct.validate_chain(bad, other, when, [root])
        except (ValueError, x509.verification.VerificationError):
            tests.append('reject wrong name, key or time')
        else:
            raise AssertionError('invalid certificate accepted')


cert_tests()


# Exercise the actual checks on synthetic rows only. No database or identity files.
def redirects(module, expected):
    program = module.PROGRAM
    scope = {'json': json}
    exec(program[program.index('def decode('):program.index('print(json.dumps(')], scope)
    row = [None, '[{"name":"app","rule":"Required"}]', 1, 1, 1, 1, 1, 1,
           '[{"name":"Password"}]', '[]', '["authorization_code"]']
    for uris in (expected, expected[:-1], expected[::-1], expected + ['https://other.example.org/oidc/callback']):
        facts = scope['facts'](row + [json.dumps(uris)])
        check('exact redirects only', module.approved(facts) == (uris == expected))
    for key in module.FIELDS - {'account_inherits'}:
        check('fail closed ' + key, not module.approved(dict.fromkeys(module.FIELDS, True) | {key: False}))


callbacks = [f'http://127.0.0.1:{site.port}/oidc/callback', site.origin + '/oidc/callback']
redirects(policy_check, callbacks + [origin + '/oidc/callback'])
config['external']['directOrigin'] = ''
(folder / 'standard.json').write_text(json.dumps(config, ensure_ascii=False))
Site(folder / 'standard.json').file(ROOT / 'service/policy_check.py', service / 'standard.py')
import standard
redirects(standard, callbacks)


async def reconnect():
    results = []
    online = asyncio.Event()

    async def attempt(path):
        results.append(path)
        if len(results) == 1:
            raise ConnectionError()
        online.set()
        await asyncio.Future()

    async def pause(seconds):
        assert seconds >= 10

    with patch.object(supervise, 'relay', attempt), patch.object(supervise, 'status', results.append), \
            patch.object(supervise.asyncio, 'sleep', pause):
        task = asyncio.create_task(supervise.maintain('private'))
        await asyncio.wait_for(online.wait(), 2)
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
    check('loss and reconnect', results == ['private', 'direct-only', 'private'])


asyncio.run(reconnect())
p = subprocess.run([node(), '--no-global-search-paths', ROOT / 'tests/external/direct.cjs', service, origin],
                   cwd=folder, env={'HOME': str(folder), 'PATH': '/usr/bin:/bin'}, capture_output=True, timeout=20)
if p.returncode:
    raise RuntimeError(p.stderr.decode()[-600:])
print(len(tests) + int(p.stdout))
