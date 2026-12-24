from pathlib import Path
from types import SimpleNamespace

import pytest

from tools import install_service as installer


@pytest.mark.parametrize(
    "options, flags",
    [
        ([], ""),
        (["--tailnet"], " --tailnet"),
        (["--sync"], " --tailnet --sync"),
        (["--tailnet", "--sync"], " --tailnet --sync"),
    ],
)
def test_preview_uses_checkout_owner_and_selected_mode(
    options, flags, tmp_path, monkeypatch, capsys
):
    checkout = tmp_path / "Pat's 100% English"
    checkout.mkdir()
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(installer, "ROOT", checkout)
    owner = SimpleNamespace(pw_uid=1234, pw_name="pat")
    monkeypatch.setattr(installer.pwd, "getpwuid", lambda uid: owner)
    monkeypatch.setattr(
        installer, "install", lambda _: pytest.fail("preview installed")
    )
    installer.main(["--dry-run", *options])
    unit = capsys.readouterr().out
    assert "User=pat\n" in unit
    assert f"WorkingDirectory={str(checkout).replace('%', '%%')}\n" in unit
    assert f"ExecStart=/usr/bin/env .venv/bin/python -m coach.serve{flags}\n" in unit
    assert ("After=network-online.target tailscaled.service" in unit) == bool(flags)
    assert "Restart=always\nRestartSec=15s" in unit
    assert "WantedBy=multi-user.target" in unit


def test_service_account_must_exist_and_be_unprivileged(monkeypatch):
    users = {
        "learner": SimpleNamespace(pw_uid=1234, pw_name="learner"),
        "admin": SimpleNamespace(pw_uid=0, pw_name="admin"),
    }
    monkeypatch.setattr(installer.pwd, "getpwnam", users.__getitem__)
    assert installer.service_user("learner") == "learner"
    with pytest.raises(ValueError, match="non-root"):
        installer.service_user("admin")
    with pytest.raises(ValueError, match="Unknown"):
        installer.service_user("missing")


def test_incomplete_setup_stops_before_registration(tmp_path, monkeypatch):
    monkeypatch.setattr(installer, "ROOT", tmp_path)
    with pytest.raises(ValueError, match="venv"):
        installer.check_setup(False)
    python = tmp_path / ".venv/bin/python"
    python.parent.mkdir(parents=True)
    python.touch(mode=0o755)
    with pytest.raises(ValueError, match="npm run build"):
        installer.check_setup(False)


def test_registration_checks_unit_and_enables_next_boot_only(monkeypatch):
    unit = installer.render_unit("pat", True, True)
    calls = []

    def record(command, *, check):
        assert check
        calls.append(command)
        if command[0] == "systemd-analyze":
            assert Path(command[-1]).read_text() == unit
        if command[:2] == ["sudo", "install"]:
            assert Path(command[-2]).read_text() == unit

    monkeypatch.setattr(installer.os, "geteuid", lambda: 1234)
    monkeypatch.setattr(installer.shutil, "which", lambda name: name)
    monkeypatch.setattr(installer.subprocess, "run", record)
    installer.install(unit)
    verify, copy, reload, enable = calls
    assert verify[:2] == ["systemd-analyze", "verify"]
    assert copy[:2] == ["sudo", "install"]
    assert copy[-1] == "/etc/systemd/system/speaking-coach.service"
    assert reload == ["sudo", "systemctl", "daemon-reload"]
    assert enable == ["sudo", "systemctl", "enable", "speaking-coach.service"]
