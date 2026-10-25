import socket

import pytest

from app.capture import CaptureRejected, validate_public_url


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost/",
        "http://service.localhost/",
        "http://127.0.0.1/",
        "http://10.0.0.1/",
        "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "file:///etc/passwd",
        "ftp://example.com/file",
        "http://user:password@example.com/",
    ],
)
def test_rejects_unsafe_urls(url):
    with pytest.raises(CaptureRejected):
        validate_public_url(url)


def test_accepts_public_url_when_dns_is_public(monkeypatch):
    def fake_getaddrinfo(*args, **kwargs):
        return [
            (
                socket.AF_INET,
                socket.SOCK_STREAM,
                socket.IPPROTO_TCP,
                "",
                ("93.184.216.34", 443),
            )
        ]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)

    assert (
        validate_public_url("https://example.com/report")
        == "https://example.com/report"
    )


def test_rejects_hostname_with_mixed_public_and_private_dns(monkeypatch):
    def fake_getaddrinfo(*args, **kwargs):
        return [
            (
                socket.AF_INET,
                socket.SOCK_STREAM,
                socket.IPPROTO_TCP,
                "",
                ("93.184.216.34", 443),
            ),
            (
                socket.AF_INET,
                socket.SOCK_STREAM,
                socket.IPPROTO_TCP,
                "",
                ("192.168.1.10", 443),
            ),
        ]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)

    with pytest.raises(CaptureRejected):
        validate_public_url("https://example.com/")


def test_rejects_unresolvable_hostname(monkeypatch):
    def fake_getaddrinfo(*args, **kwargs):
        raise socket.gaierror("Name resolution failed")

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)

    with pytest.raises(CaptureRejected):
        validate_public_url("https://unresolvable.invalid/")
