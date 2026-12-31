import pytest

from fenceline.settings import load_cameras


def write(tmp_path, text):
    path = tmp_path / "cameras.toml"
    path.write_text(text)
    return path


def test_fills_in_the_password_from_the_environment(tmp_path, monkeypatch):
    monkeypatch.setenv("GATE_PASSWORD", "example")
    path = write(tmp_path, '[[camera]]\nid = "gate"\nsource = "rtsp://a:${GATE_PASSWORD}@host/1"')
    assert load_cameras(path) == {"gate": "rtsp://a:example@host/1"}


def test_a_missing_password_stops_the_start(tmp_path, monkeypatch):
    monkeypatch.delenv("GATE_PASSWORD", raising=False)
    path = write(tmp_path, '[[camera]]\nid = "gate"\nsource = "rtsp://a:${GATE_PASSWORD}@host/1"')
    with pytest.raises(ValueError, match="GATE_PASSWORD"):
        load_cameras(path)


def test_two_cameras_cannot_share_an_id(tmp_path):
    block = '[[camera]]\nid = "gate"\nsource = "a.mp4"\n'
    with pytest.raises(ValueError, match="twice"):
        load_cameras(write(tmp_path, block * 2))
