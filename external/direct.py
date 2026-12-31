"""Mac direct HTTPS entry. Site credentials and DNS providers stay outside the build."""
import ipaddress
import os
from pathlib import Path
import re
import socket
import stat
import subprocess
from urllib.parse import urlsplit

ORIGIN = '__OWA_DIRECT_ORIGIN__'
SOCKET = Path.home() / 'Library/Application Support/__OWA_STORAGE_EXTERNAL__/direct.sock'
PHYSICAL = re.compile(r'en[0-9]+')
GLOBAL = ipaddress.IPv6Network('2000::/3')
RESERVED = [ipaddress.IPv6Network(n) for n in ('2001::/23', '2002::/16', '3fff::/20')]
UNUSABLE = {'temporary', 'deprecated', 'tentative', 'duplicated', 'detached', 'optimistic', 'anycast'}


def usable(value):
    ip = ipaddress.IPv6Address(value)
    return (ip.is_global and ip in GLOBAL and not ip.scope_id
            and not any(ip in network for network in RESERVED))


def candidates(device, text):
    """Only global stable addresses on the selected active physical interface."""
    if not PHYSICAL.fullmatch(device) or not text.startswith(device + ':') or 'status: active' not in text:
        return []
    rows = []
    for line in text.splitlines():
        fields = line.split()
        if fields[:1] != ['inet6'] or len(fields) < 2 or UNUSABLE.intersection(fields):
            continue
        try:
            ip = ipaddress.IPv6Address(fields[1])
            if not usable(ip):
                continue
            if any(key in fields and fields[fields.index(key) + 1] != 'infty'
                   and int(fields[fields.index(key) + 1]) < 300 for key in ('pltime', 'vltime')):
                continue
        except (ValueError, IndexError):
            continue
        rows.append(('secured' not in fields, 'dynamic' not in fields, str(ip)))
    return [row[-1] for row in sorted(rows)]


def current():
    def read(*args):
        return subprocess.check_output(args, timeout=4, text=True, stderr=subprocess.DEVNULL)

    info = read('/usr/sbin/scutil', '--nwi').partition('IPv6 network interface information')[2]
    for dev in re.findall(r'^\s*(en[0-9]+)\s+: flags.*IPv6', info, re.M):
        addrs = candidates(dev, read('/sbin/ifconfig', '-L', dev))
        if not addrs:
            continue
        route = read('/sbin/route', '-n', 'get', '-inet6', '-ifscope', dev, 'default')
        if re.search(r'^\s*interface:\s+' + dev + r'\s*$', route, re.M):
            return addrs[0]
    return None


def render(template, address, endpoint=SOCKET):
    """Bind a specific IPv6, never the wildcard. Only an owner-private Unix upstream."""
    if not ORIGIN or not usable(address):
        raise ValueError('direct entry disabled or invalid address')
    endpoint = Path(endpoint)
    if not endpoint.is_absolute() or endpoint.resolve() != endpoint or re.search(r'[\x00-\x1f"\\$:@]', str(endpoint)):
        raise ValueError('unsafe socket path')
    for path, kind in [(endpoint.parent, stat.S_ISDIR), (endpoint, stat.S_ISSOCK)]:
        st = path.lstat()
        if st.st_uid != os.getuid() or st.st_mode & 0o077 or not kind(st.st_mode):
            raise PermissionError('unsafe socket')
    if template.count('@ADDRESS@') != 1 or template.count('@SOCKET@') != 1:
        raise ValueError('wrong template')
    ip = str(ipaddress.IPv6Address(address))
    conf = template.replace('@ADDRESS@', ip).replace('@SOCKET@', str(endpoint))
    expected = '[' + ip + ']:' + str(urlsplit(ORIGIN).port)
    if re.findall(r'(?m)^\s*listen\s+(\S+)', conf) != [expected]:
        raise ValueError('unexpected listener')
    return conf


def check_tls(address, path, digest, timeout=10):
    """Local use gates publication. Only an independent IPv6 host can show inbound access."""
    import hashlib
    import http.client
    import ssl
    if not ORIGIN or not usable(address):
        raise ValueError('invalid target')
    u = urlsplit(ORIGIN)
    with socket.socket(socket.AF_INET6) as raw:
        raw.settimeout(timeout)
        raw.connect((address, u.port))
        with ssl.create_default_context().wrap_socket(raw, server_hostname=u.hostname) as conn:
            if ipaddress.ip_address(conn.getpeername()[0]) != ipaddress.ip_address(address):
                raise ValueError('peer')
            if path not in ('/icons.js', '/app.js'):
                raise ValueError('asset')
            conn.sendall(f'GET {path} HTTP/1.1\r\nHost: {u.netloc}\r\nConnection: close\r\n\r\n'.encode())
            response = http.client.HTTPResponse(conn)
            response.begin()
            body = response.read(1024 * 1024)
            return (response.status == 200 and 'no-store' in response.getheader('Cache-Control', '')
                    and len(body) < 1024 * 1024 and hashlib.sha256(body).hexdigest() == digest)


def update_record(api, zone, marker, previous, address):
    """Compare with the last confirmed value. Only manage this site's one tagged AAAA.

    The random marker is stored privately before the first write, so a record that
    carries it is ours even when the reply to its creation was lost on a changing network.
    """
    name = urlsplit(ORIGIN).hostname
    if not name or not marker or (address is not None and not usable(address)):
        raise ValueError('invalid site')
    fqdn = name + '.'

    def read():
        found = api.records(zone, fqdn)
        if not found:
            return None
        if len(found) != 1:
            raise PermissionError('not an exclusive name')
        row = found[0]
        if (row.name != fqdn or row.type != 'AAAA' or row.description != marker or row.ttl != 60
                or len(row.records) != 1 or not row.id or row.status != 'ACTIVE'):
            raise PermissionError('foreign or pending record')
        return {'id': row.id, 'address': str(ipaddress.IPv6Address(row.records[0]))}

    row = read()
    if row and previous and (row['id'] != previous['id'] or row['address'] not in (previous['address'], address)):
        raise PermissionError('changed by another writer')
    if not row and not address:
        return None
    if row and row['address'] == address:
        return row
    if not address:
        api.remove(zone, row['id'])
        return None
    if row:
        api.replace(zone, row['id'], fqdn, address, marker)
        return {'id': row['id'], 'address': address}
    return {'id': api.create(zone, fqdn, address, marker), 'address': address}


def validate_chain(chain, private, now, trust=None):
    """Require a publicly trusted, exact single-name leaf and the matching private key."""
    from cryptography import x509
    from cryptography.hazmat.primitives import serialization
    from cryptography.x509.verification import PolicyBuilder, Store
    import ssl
    host = urlsplit(ORIGIN).hostname
    if not host or not 0 < len(chain) < 65536 or not 0 < len(private) < 16384:
        raise ValueError('certificate input')
    leaf, *others = x509.load_pem_x509_certificates(chain)
    names = leaf.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    if list(names) != [x509.DNSName(host)] or b'PRIVATE KEY' in chain:
        raise ValueError('expected the single site name')
    if trust is None:
        trust = [x509.load_der_x509_certificate(c) for c in ssl.create_default_context().get_ca_certs(binary_form=True)]
    PolicyBuilder().store(Store(trust)).time(now).build_server_verifier(x509.DNSName(host)).verify(leaf, others)
    key = serialization.load_pem_private_key(private, password=None)
    if key.public_key() != leaf.public_key():
        raise ValueError('key mismatch')
    return leaf.not_valid_after_utc
