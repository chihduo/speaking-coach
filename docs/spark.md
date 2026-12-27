# Private coaching on a DGX Spark

The ordinary speech host continues to run Kokoro, Whisper, Praat, Pronunciada,
the rule-based report and optional sync. The Spark expands an existing cue
into an English drill when the learner explicitly requests one. It has no
access to the sync database or the browser.

An optional [phoneme worker](#optional-phoneme-worker) can check a finished
take when the owner enables it in that browser. Each feature has its own
input format and SSH command.

## How the text coach works

1. The browser derives a practice focus from the current report or the latest
   reports for up to 60 sentences. It reads local report metadata only.
2. **Generate practice sentences** sends the selected English sentence,
   optional target word, existing cue, practice setting, mode and counts of
   matching lines and lessons to `POST /api/coach`. A cue can include timing,
   IPA or score information. The drill request excludes microphone samples,
   reference audio, media files, identifiers and the rest of the library.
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

## Optional phoneme worker

The text coach and the sound check have separate worker processes. To use the
sound check, install the [Wav2Vec2 phoneme model](https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft)
on the Spark. The tested setup uses a GB10, CUDA 13 and Python 3.12 on ARM64.
Copy the [audio worker](../tools/phonemes.py) from the app host.

```sh
scp -P 2223 tools/phonemes.py user@your-spark:coach/phonemes.py
```

On the Spark, use a dedicated Python environment. The PyTorch download
includes several GB of CUDA libraries. No Docker or root access is needed.

```sh
set -eu
umask 077
cd ~/coach
mkdir -p cache tmp models/phonemes run
export HOME="$PWD" TMPDIR="$PWD/tmp" XDG_CACHE_HOME="$PWD/cache"
python3 -m venv phoneme-env
phoneme-env/bin/pip install --only-binary=:all: --extra-index-url https://download.pytorch.org/whl/cu130 torch==2.12.1+cu130
phoneme-env/bin/pip install --only-binary=:all: transformers==4.57.6 numpy==2.2.6
cd models/phonemes
base=https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft/resolve/ae45363bf3413b374fecd9dc8bc1df0e24c3b7f4
for file in config.json preprocessor_config.json vocab.json pytorch_model.bin; do
  curl -fL --retry 4 -C - -o "$file" "$base/$file"
done
echo "4609fb49b7e1d28aecb2840da1926c40bd915bc6f1120a940afacf7159bbfb13  config.json" | sha256sum -c -
echo "a2254a5b58f72cd4de3632f8eee64f3f098b7c1402128d2f419e7d00ae13e335  preprocessor_config.json" | sha256sum -c -
echo "d732ab2456c0c017930001dc9af0b41b3b93d25b2eb9740bf9d925508d7d87d0  vocab.json" | sha256sum -c -
echo "3173bde9e9ce490fa0f989e413c42f25bc1820c020adc1e6b9b87025b3cfcc5e  pytorch_model.bin" | sha256sum -c -
```

On the host, add `phonemes = true` to the enabled `config/spark.toml`
and restart Speaking Coach. In the owner's HTTPS browser, turn on
**Settings → Recording → Check unclear sounds on Spark** and save.
The preference stays in that browser. Turning it off stops future audio
checks. Setting `phonemes = false` and restarting the app disables the
feature for every browser while keeping the text coach available.

Only eligible completed takes can trigger a check. The host verifies the
owner, origin, configuration and per-take opt-in. It sends the full mono
16 kHz recording over SSH to the audio worker without the script, reference,
history or identifiers. The worker uses an account-private Unix socket
under `~/coach/run/phones`. It starts a GPU process on first use, runs
offline, returns time-stamped sound estimates, and saves no audio files.
Smart pause checks stay on the ordinary host. Saved reports include the
probable-match flags and follow the normal sync choice.

The GPU process exits after 30 idle minutes. Use `tmux -L coach ls` to
inspect it. After updating the script, stop just that process with
`tmux -L coach kill-session -t phones` and the next eligible take will
restart it. An offline worker, a busy slot, an invalid response or a
12-second timeout leaves local feedback available. In an eight-clip SSH
check the first request took about 3 seconds and warm requests took
about 0.4 seconds. See [the sound study](ipa-study.md) for the comparison
rules, coverage and remaining uncertainty.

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
