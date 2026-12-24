#!/usr/bin/python3 -I
"""Register this Speaking Coach checkout to start at boot on a systemd host."""

import argparse
import os
import pwd
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVICE = "speaking-coach.service"


def service_user(name):
    try:
        account = (
            pwd.getpwuid(ROOT.stat().st_uid) if name is None else pwd.getpwnam(name)
        )
    except KeyError:
        raise ValueError(
            "Unknown service account. Specify an existing --user."
        ) from None
    if account.pw_uid == 0:
        raise ValueError("Choose a non-root account with --user.")
    return account.pw_name


def render_unit(user, tailnet, sync):
    # WorkingDirectory expands % specifiers. Run the venv relative to it so
    # checkout names containing quotes never enter systemd's command parser.
    path = str(ROOT).replace("%", "%%")
    if not path.isprintable() or path.endswith(("\\", " ")):
        raise ValueError("Unsupported checkout path. Move the checkout and try again.")
    network = ""
    flags = ""
    if tailnet or sync:
        network = (
            "Wants=network-online.target tailscaled.service\n"
            "After=network-online.target tailscaled.service\n"
        )
        flags = " --tailnet"
    if sync:
        flags += " --sync"
    return f"""[Unit]
Description=Speaking Coach
{network}
[Service]
Type=exec
User={user}
WorkingDirectory={path}
ExecStart=/usr/bin/env .venv/bin/python -m coach.serve{flags}
Restart=always
RestartSec=15s
UMask=0077
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
"""


def check_setup(tailnet):
    python = ROOT / ".venv/bin/python"
    if not python.is_file() or not os.access(python, os.X_OK):
        raise ValueError("Set up .venv first. See Run locally in README.md.")
    if not (ROOT / "dist/index.html").is_file():
        raise ValueError("Run npm run build in the project directory first.")
    if not shutil.which("systemctl") or not Path("/run/systemd/system").is_dir():
        raise ValueError("Run the installer on a Linux host running systemd.")
    if tailnet and not shutil.which("tailscale"):
        raise ValueError("Install Tailscale before registering a tailnet service.")


def install(unit):
    # Only installation and systemd management require administrator access.
    sudo = [] if os.geteuid() == 0 else ["sudo"]
    with tempfile.TemporaryDirectory() as directory:
        source = Path(directory) / SERVICE
        source.write_text(unit, encoding="utf-8")
        if shutil.which("systemd-analyze"):
            subprocess.run(
                ["systemd-analyze", "verify", "--man=no", source], check=True
            )
        subprocess.run(
            [
                *sudo,
                "install",
                "--owner=root",
                "--group=root",
                "--mode=0644",
                source,
                f"/etc/systemd/system/{SERVICE}",
            ],
            check=True,
        )
    subprocess.run([*sudo, "systemctl", "daemon-reload"], check=True)
    subprocess.run([*sudo, "systemctl", "enable", SERVICE], check=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--user", help="Linux service account (default: checkout owner)"
    )
    parser.add_argument(
        "--tailnet", action="store_true", help="Also listen on Tailscale"
    )
    parser.add_argument(
        "--sync", action="store_true", help="Enable device sync and --tailnet"
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="Print the unit without installing it"
    )
    args = parser.parse_args(argv)
    try:
        user = service_user(args.user)
        unit = render_unit(user, args.tailnet, args.sync)
        if args.dry_run:
            print(unit, end="")
            return
        check_setup(args.tailnet or args.sync)
        install(unit)
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Cannot register {SERVICE}. {exc}\n")
    print(f"Enabled {SERVICE} for the next boot as {user}.")
    print("The installer leaves any running instance unchanged.")


if __name__ == "__main__":
    main()
