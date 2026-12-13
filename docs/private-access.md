# Private access from a second computer

Keep Tailscale connected on both machines. The app uses the host for voice
generation and analysis. It is intended for a personal, trusted network.

## Direct Tailscale access

After [setup](../README.md#run-locally), run the following on the host.

```sh
.venv/bin/python -m coach.serve --tailnet
```

The second URL it prints uses the host's Tailscale IPv4 address and port
8765. The server also listens on loopback. It does not bind to all interfaces.
Anyone allowed to reach that address and port by the tailnet policy can start
their own session. The app does not have a separate login or an endpoint to
retrieve other people's sessions. Avoid port forwarding or public tunnels.

Use the Tailscale URL to listen or upload a recording. Browsers require
a [secure context for microphone capture](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).
Ordinary HTTP on a Tailscale IP does not qualify, even though traffic goes
through the private network.

To record from a remote desktop without setting up HTTPS, choose **Download
the microphone version** on that page. Open the downloaded HTML file in
Chrome and allow microphone and local network access when prompted. The file
contains the same web interface, the private server address and a temporary
client token. It contains no script or recording from the current session.
Keep the file private and download a new copy after a server restart.
Keep Tailscale connected while practicing.

## Optional private HTTPS

Where [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)
is already authorized, an operator can serve the app over HTTPS. Check
existing routes first, and use an unused port. For example, with the app
already running in tailnet mode and port 8443 free, run these commands.

```sh
tailscale serve status
tailscale serve --bg --https=8443 http://127.0.0.1:8765
```

The HTTPS link printed by Serve supports the normal recording interface.
If Serve prompts for approval, review [Tailscale's certificate disclosure](https://tailscale.com/docs/how-to/set-up-https-certificates).
Issuing a certificate makes the machine's full DNS name visible in public
certificate transparency logs. The app does not require Tailscale Funnel.
To retire this particular route, use `tailscale serve --https=8443 off` only
if it still belongs to this app.

## Keeping the prototype running

For a detached session from the project root, use the following commands on
the host. Run only one instance per port.

```sh
tmux -L speaking-coach new-session -d -s studio -c "$PWD" 'exec .venv/bin/python -m coach.serve --tailnet'
tmux -L speaking-coach list-sessions
curl -fsS http://127.0.0.1:8765/api/settings
```

Stop this session with `tmux -L speaking-coach send-keys -t studio C-c`.
It does not automatically restart after reboot.
