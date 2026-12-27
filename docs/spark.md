# Private coaching on a DGX Spark

The ordinary speech host continues to run Kokoro, Whisper, Praat, Pronunciada,
the rule-based report and optional sync. The Spark expands an existing cue
into an English drill when the learner explicitly requests one. It has no
access to the sync database or the browser.

## How the request works

1. The browser derives a practice focus from the current report or the latest
   reports for up to 60 sentences. It reads local report metadata only.
2. **Generate practice sentences** sends the selected English sentence,
   optional target word, existing cue, practice setting, mode and counts of
   matching lines and lessons to `POST /api/coach`. A cue can include timing,
   IPA or score information. The app never sends microphone samples, reference
   audio, media files, identifiers or the whole library to the Spark.
3. The app verifies the same Tailscale Serve owner and origin used for sync.
   This requires the host's `--tailnet --sync` flags. Browser sync itself can
   remain off. The HTTP address and downloaded microphone page have no access.
4. The app starts a fixed command using the service account's SSH identity.
   The [worker](../tools/spark_worker.py) reads a single request from standard
   input, starts Ollama on Spark loopback if needed and returns the generated
   JSON through SSH. No model port needs to be published. SSH host keys must
   be trusted already. The command never contains the learner's text.
5. The [app server](../coach/spark.py) checks the structured response before
   displaying it. It selects three distinct new lines from five suggestions.
   When a target word is present, every selected line must contain it.
   Written coaching can reuse the IPA symbols supplied in the cue. The host
   requests a second response if validation fails. The
   exercise cannot update grades, sound estimates or stored attempts. Check
   advice against the recordings, as generated exercises can be mistaken.

## Spark installation

Use a trusted user account on the Spark with working NVIDIA drivers, Python 3,
tmux, curl, tar and zstd. The setup uses an ARM64 Ollama binary under
`~/coach`. The model, cache and runtime data also live there. No Docker daemon
or system installation is required. Leave the app and Spark on the same
private network. The local Ollama API is unauthenticated, so use this setup
only on a trusted computer.

Copy the worker from the app checkout to the Spark account. Substitute the
actual SSH destination and port in both commands.

```sh
ssh -p 2223 user@your-spark 'mkdir -p ~/coach'
scp -P 2223 tools/spark_worker.py user@your-spark:coach/worker.py
```

On the Spark, for a fresh installation, download the
[Ollama ARM64 release](https://github.com/ollama/ollama/releases/tag/v0.40.26).
The checksum below is for this specific release. Check its published digest
before using a different build.

```sh
set -e
umask 077
cd ~/coach
mkdir -p downloads runtime models
archive=downloads/ollama-linux-arm64-v0.40.26.tar.zst
curl -fL --retry 4 -C - -o "$archive" https://github.com/ollama/ollama/releases/download/v0.40.26/ollama-linux-arm64.tar.zst
echo "9be76f2e6c315b9d60b4a4bdcf6620e91bb742ab238f0daffb71a4c8e110aaaa  $archive" | sha256sum -c -
tar --zstd -xf "$archive" -C runtime
tmux -L coach new-session -d -s inference -c "$PWD" 'exec /usr/bin/python3 -I worker.py serve'
curl --retry 15 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:11981/api/version
HOME="$PWD" OLLAMA_HOST=127.0.0.1:11981 runtime/bin/ollama pull qwen3:14b
```

The [Qwen3 14B model](https://ollama.com/library/qwen3:14b) is about 9.3 GB.
The first download requires internet access. The worker runs local inference
with cloud features disabled and never pulls models during practice.

## App host configuration

Ensure the account running Speaking Coach can reach the Spark without an
interactive prompt. Verify the SSH host fingerprint when setting up access.
The SSH private key stays with that account. Use a dedicated account where
possible. The standard app service can run without an interactive SSH agent.

```sh
ssh -T -p 2223 -o BatchMode=yes -o StrictHostKeyChecking=yes user@your-spark 'test -r ~/coach/worker.py'
cp config/spark.example.toml config/spark.toml
```

In the ignored `config/spark.toml`, set `enabled = true`, set `host` to
the SSH destination, and set `port`. Build with `npm run build` and restart
Speaking Coach following the [private access guide](private-access.md#device-sync).
Open the owner HTTPS address and follow the [exercise guide](../README.md#ai-coach).

## Verification on the GB10

In a local check with Qwen3 14B, each of the three settings produced a drill
in 6.4–7.3 seconds with the model loaded. After stopping the dedicated instance,
a fresh request started the server and returned a drill in 14.4 seconds with
the GPU compilation cache already present. Ollama reported 100% GPU placement.
The first run on a completely fresh installation exceeded a minute. Timing
varies with context, GPU load, connection quality and validation retries.

## Operation and recovery

- To test only the model service, run `curl -fsS http://127.0.0.1:11981/api/ps`
  on the Spark immediately after generating an exercise. Check the loaded model
  and GPU memory allocation. A cold start can take longer than subsequent requests.
- The worker requests a 20-minute model keep-alive. The next exercise can
  restart the loopback server after a reboot. No system service is installed on
  the Spark. To stop the dedicated instance manually on the Spark, use
  `tmux -L coach kill-session -t inference`.
- To disable the integration, set `enabled = false` on the app host and
  restart the app. This keeps previously saved exercises and recordings.
- If an exercise fails, check Tailscale connectivity, the service account's
  SSH access and the model installation. The app keeps normal feedback
  available. Closing a panel cancels the browser request. A job already
  running on the Spark can still finish.
- Browser tests use artificial audio and simulated model responses. Run
  `npm test -- tests/spark.spec.mjs` and
  `.venv/bin/python -m pytest tests/test_spark.py` from the app checkout.
