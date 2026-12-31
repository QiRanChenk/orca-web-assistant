#!/usr/bin/env python3
"""Create the private mutual-TLS material for the optional external entry in a new directory.

mac/    copy to the external storage folder as transport/
relay/  place next to relay.py on the relay host
edge/   place in external.relay.edgeCertificates for nginx
CA keys are used once and never written to disk. Requires the `cryptography` package.
"""
import argparse
import datetime
import json
import os
from pathlib import Path
import sys

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization as ser
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID as Usage, NameOID


def write(path, data):
    path.parent.mkdir(mode=0o700, exist_ok=True)
    with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as f:
        f.write(data)


def name(value):
    return x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, value)])


class Authority:
    def __init__(self, label, start, end):
        self.key, self.start, self.end = ec.generate_private_key(ec.SECP256R1()), start, end
        self.name = name(label)
        usage = dict.fromkeys(('digital_signature', 'content_commitment', 'key_encipherment', 'data_encipherment', 'key_agreement',
                               'encipher_only', 'decipher_only'), False)
        self.cert = (self._builder(self.name, self.key).add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
                     .add_extension(x509.KeyUsage(key_cert_sign=True, crl_sign=True, **usage), critical=True)
                     .add_extension(x509.SubjectKeyIdentifier.from_public_key(self.key.public_key()), critical=False)
                     .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(self.key.public_key()), critical=False)
                     .sign(self.key, hashes.SHA256()))

    def _builder(self, subject, key):
        return (x509.CertificateBuilder().subject_name(subject).issuer_name(self.name).public_key(key.public_key())
                .serial_number(x509.random_serial_number()).not_valid_before(self.start).not_valid_after(self.end))

    def pem(self):
        return self.cert.public_bytes(ser.Encoding.PEM)

    def issue(self, host, usage, cert, key):
        k = ec.generate_private_key(ec.SECP256R1())
        c = (self._builder(name(host), k).add_extension(x509.SubjectAlternativeName([x509.DNSName(host)]), critical=False)
             .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
             .add_extension(x509.ExtendedKeyUsage([usage]), critical=False)
             .add_extension(x509.SubjectKeyIdentifier.from_public_key(k.public_key()), critical=False)
             .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(self.key.public_key()), critical=False)
             .sign(self.key, hashes.SHA256()))
        write(cert, c.public_bytes(ser.Encoding.PEM))
        write(key, k.private_bytes(ser.Encoding.PEM, ser.PrivateFormat.PKCS8, ser.NoEncryption()))


def make(out, days):
    if not 1 <= days <= 398:
        raise ValueError('days 应为 1 到 398')
    os.umask(0o077)
    out.mkdir(mode=0o700)
    now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    start, end = now - datetime.timedelta(minutes=5), now + datetime.timedelta(days=days)
    reverse, origin = Authority('Web assistant reverse CA', start, end), Authority('Web assistant origin CA', start, end)
    reverse.issue('och126-reverse.invalid', Usage.SERVER_AUTH, out / 'relay/reverse.crt', out / 'relay/reverse.key')
    reverse.issue('och126-mac.invalid', Usage.CLIENT_AUTH, out / 'mac/mac.crt', out / 'mac/mac.key')
    origin.issue('och126-origin.invalid', Usage.SERVER_AUTH, out / 'relay/origin.crt', out / 'relay/origin.key')
    origin.issue('och126-edge.invalid', Usage.CLIENT_AUTH, out / 'edge/client.crt', out / 'edge/client.key')
    write(out / 'relay/reverse-ca.pem', reverse.pem())
    write(out / 'mac/reverse-ca.pem', reverse.pem())
    write(out / 'relay/origin-ca.pem', origin.pem())
    write(out / 'edge/trust.pem', origin.pem())
    write(out / 'mac/release.json', json.dumps({'valid_until': end.isoformat()}).encode())


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('out', type=Path, help='仓库之外的新目录')
    p.add_argument('--days', type=int, default=90)
    a = p.parse_args()
    try:
        make(a.out.expanduser().absolute(), a.days)
    except (OSError, ValueError) as e:
        sys.exit('未生成：' + str(e))
    print('已生成', a.out)
