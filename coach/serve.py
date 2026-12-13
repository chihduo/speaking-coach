"""Serve the production build on loopback, optionally also on this node's Tailscale IPv4."""

import argparse
import ipaddress
import json
import os
import socket
import subprocess

import uvicorn

from .models import ROOT


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument(
        "--tailnet", action="store_true", help="Also listen directly on Tailscale IPv4"
    )
    args = parser.parse_args()
    if not (ROOT / "dist" / "index.html").is_file():
        parser.error("Run npm run build first.")
    addresses = ["127.0.0.1"]
    if args.tailnet:
        status = json.loads(subprocess.check_output(["tailscale", "status", "--json"], timeout=5))
        if status["BackendState"] != "Running":
            parser.error("Connect Tailscale first.")
        node = status["Self"]
        address = next(
            ip
            for ip in node["TailscaleIPs"]
            if ipaddress.ip_address(ip) in ipaddress.ip_network("100.64.0.0/10")
        )
        addresses.append(address)
        name = node["DNSName"].rstrip(".")
        os.environ["COACH_HOSTS"] = ",".join([address, name, name.split(".")[0]])
    sockets = []
    try:
        for address in addresses:
            listener = socket.socket()
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            listener.bind((address, args.port))
            sockets.append(listener)
            print(f"Listening on http://{address}:{args.port}", flush=True)
        cfg = uvicorn.Config(
            "coach.server:app",
            access_log=False,
            proxy_headers=False,
            limit_concurrency=16,
            server_header=False,
            log_level="warning",
        )
        uvicorn.Server(cfg).run(sockets=sockets)
    finally:
        for listener in sockets:
            listener.close()


if __name__ == "__main__":
    main()
