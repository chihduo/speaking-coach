# Speaking Coach

A personal English shadowing studio. Paste a script, listen to one sentence,
record yourself, and try a specific change in the next take.

## Practice

1. Try the six sample sentences or choose **New script**. Use **Review split**
   to check the suggested sentence boundaries. Add or remove line breaks to
   correct them. Use up to 60 lines of 240 characters each.
2. Choose one of five US and UK voices and a speed from 0.7× to 1.2×. Press
   **Listen**, then **Record**. Press **Stop** when you finish. Recording stops
   automatically at 45 seconds. You can also upload a short audio file.
   Playback trims silence around your speech automatically, keeping a small
   margin at each end and preserving pauses within the sentence.
3. **Play both** plays the reference followed by your take. **Play together**
   aligns the first speech sounds and plays both at their original speeds.
   The two pitch cursors show when your pace differs. **Play endings** isolates
   the last second of each clip. Expand **Timing and pitch details** for the
   numbers. **Retry** compares your delivery with the same reference again.
   The script list marks completed sentences.
4. Press **Clear session** to discard the current script and recordings.
   Reloading also clears the session. Switching voice or speed starts a new
   comparison and asks before discarding existing takes.

### Playback controls

The player below the pitch chart starts on **Reference**. After a recording,
use its source menu to choose **My take**, **In sequence**, **Together** or
**Endings**. The one-click listening buttons also select the source.
The slider shows the reference in teal and your take in orange. The bars
appear side by side in sequence and stack when both voices play together.

- Drag the slider before pressing **Play** to start at a particular word.
  Drag while listening to keep playing from the new point. **Pause** holds
  the audio and pitch cursors in place until you **Resume**.
- **Replay** (circular arrow) starts the selection again. **Stop** (square)
  returns to zero. The slider shows playback time, including the short margins
  around speech and the gap in sequential comparisons. Speaking time measures
  just the span from the first detected sound to the last.
- Space plays, pauses or resumes. With the slider focused, the left and right
  arrows move 0.05 seconds or 0.01 seconds with Shift. Home and End jump to
  the beginning and end. Away from the slider, the arrows change sentences.
- R starts or stops recording, P plays both clips in sequence, T plays them
  together and Escape stops playback or discards a take in progress.

## Run locally

Tested with Python 3.12, Node 22.23, npm 12, and Chrome on Linux. A CPU is
sufficient. Initial setup needs internet access for packages and about 354 MB
of model files. No cloud account or API key is needed.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m coach.models
npm ci
npm run build
.venv/bin/python -m coach.serve
```

Open [the local app](http://127.0.0.1:8765). Once installed, only the last
command is needed. Rebuild after frontend changes. For a private deployment
on another computer, see [Tailscale access](docs/private-access.md).

### Audio and privacy

The browser holds the latest successful take per sentence. It sends the current
and upcoming sentences to the host for synthesis and sends a mono recording
after each take for analysis. The host processes these in memory and has no
practice database. No third-party service receives the recordings or scripts.
On a remote connection, the host and the device running the browser are separate
computers. A file selected for upload stays on its original device.

Kokoro generates the reference. Praat estimates pitch on voiced sounds. The
graph shows changes relative to each speaker's median pitch and scales the
horizontal axis to fit each clip. Use the duration readout to compare real
seconds. Gaps indicate no reliable pitch. The cue compares pitch range,
ending movement, pace and pauses. A different delivery can still be natural
English. This version cannot check the spoken words, identify phoneme errors
or evaluate intent. Treat its suggestions as practice cues.

### Development

- [Development plan](docs/development-plan.md) describes the milestones and acceptance checks.
- [Provider options](docs/provider-options.md) covers the local tools, alternatives and integration boundaries.
- [Local settings](config/local.example.toml) are active by default. Copy to `config/local.toml` for private overrides. The prototype rejects cloud providers and persistent recording.
- [Model setup](coach/models.py) pins the [Kokoro v1.0 model and voices](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) by SHA-256. Run the setup command again to repair an invalid download. [Kokoro weights](https://huggingface.co/hexgrad/Kokoro-82M) use Apache 2.0. Runtime components include kokoro-onnx (MIT), phonemizer (GPLv3), eSpeak NG and Praat through Parselmouth (GPLv3). Review the individual components before redistributing a bundle.

### Verification

```sh
.venv/bin/python -m pytest -q
npm run build
npm test
```

The Python tests use synthetic signals and a test voice. The browser tests
need the local model and Chrome. They run their own server on loopback port
8766 and feed generated audio into a simulated microphone.

With the normal server running on port 8765, run `node tools/benchmark.mjs`
for the local app or `node tools/benchmark.mjs --desktop` for the downloaded
client. The benchmark makes 30 simulated takes, blocks external browser
requests, and measures from Stop to the rendered cue. A local run on an AMD
Ryzen 9 9950X3D with a 4.3-second clip in the downloaded client measured
89 ms median and 93 ms at the 95th percentile. Remote latency depends on the
connection. This test measures responsiveness. It does not establish coaching
accuracy for human speakers.
