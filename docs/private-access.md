# Private access from a computer or phone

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
their own session. The direct address supports browser-local practice only.
Avoid port forwarding or public tunnels.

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

## Device sync

This optional feature stores one personal library on the host. Use a trusted
single-user host. Connect the computer and phone as the user who owns the
untagged Tailscale server. Configure the Serve route above on HTTPS port 8443
with the loopback target. Start the coach with both flags.

```sh
.venv/bin/python -m coach.serve --tailnet --sync
```

On each device visit the Serve HTTPS address and follow
[Continue on a phone](../README.md#continue-on-a-phone). The first visit only
offers sync. Each browser must opt in to send its existing library. Browsers
isolate different site addresses, profiles and downloaded HTML files. The
direct Tailscale address and downloaded client have no sync access.

The app checks the [Serve identity header](https://tailscale.com/docs/features/tailscale-serve)
against the node owner's login, restricts the host and origin and accepts the
proxy connection on loopback only. Forwarded IP headers are disabled. This
trusts processes on the host. Keep the loopback target private. A separate
reverse proxy forwarding untrusted identity headers to it would break this
assumption. Tagged devices without a user identity do not qualify.

### Storage and recovery

- The app uses a private directory under `data/sync/<account hash>/`, excluded
  from Git. SQLite holds the current library and file index. Files alongside it
  contain reports, audio pairs, word times, source PCM and optional video.
  These are ordinary files on disk. Use host disk encryption and protect backups.
- Allow space for the original media and recordings. The browser uploads
  missing files in chunks of at most 4 MiB. An interrupted upload resumes from
  the server offset. A library update becomes visible only after its files
  arrive and the previous revision still matches. Overlapping edits trigger a
  review. Replacing a take removes its old audio and report and keeps the
  earlier scores. A successful save also cleans up abandoned uploads older
  than a day.
- To back up or restore the library, stop the service and copy the entire
  account directory together. A browser that remembers a newer revision will
  stop syncing if the server's revision goes backwards.
- Starting without `--sync` disables the sync API and access to server-only
  media. It leaves stored files in place. To clear the synced library from
  the app, use **Clear session** while connected and wait for **Saved**.

## Keeping the prototype running

For a detached session from the project root, use the following commands on
the host. Run only one instance per port. For device sync, add `--sync`
after `--tailnet` inside the command below.

```sh
tmux -L speaking-coach new-session -d -s studio -c "$PWD" 'exec .venv/bin/python -m coach.serve --tailnet'
tmux -L speaking-coach list-sessions
curl -fsS http://127.0.0.1:8765/api/settings
```

Stop this session with `tmux -L speaking-coach send-keys -t studio C-c`.
It does not automatically restart after reboot.
