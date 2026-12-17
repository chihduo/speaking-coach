# Speaking Coach

A personal English shadowing studio. Import a recording or paste a script,
listen to one sentence, record yourself and try a specific change in the next take.

## Practice with original audio

1. Choose **Original audio** next to **New script**. Pick an English audio or
   video file you have permission to use. Chrome can read common WAV, MP3,
   M4A, MP4 and WebM files, depending on their codecs. The source limit is
   512 MB and one hour. Short clips with one clear speaker work best.
2. If the picture is in a separate file, choose **Attach separate video**.
   Use a video with the same starting point as the audio. A video with its
   own speech track needs only the first file.
3. Select **Transcribe**. Local Whisper finds the words and times. The app
   uses punctuation, pauses and length to divide them into practice lines.
   Preview the results, correct text and adjust the start and end in seconds.
   **Split** uses the nearest space to the cursor and the corresponding
   word times from captions or Whisper when available. After changes to the word count the cut
   is approximate. **Merge next** joins fragments. Check all lines before
   starting, especially names, numbers, fast speech and overlapping speakers.
4. Select **Start practice**. **Listen** plays the original speaker.
   Changing speed keeps the pitch and recomputes the reference timings.
   The muted picture follows the selected line, seeks, word comparisons and
   endings. **Record** plays the picture silently as a visual cue. When
   replaying your take, the picture follows the duration of your recording.
5. Pitch and rhythm use the imported speaker. Pronunciation and expected IPA
   use the US English model and the reviewed text. Differences in accent or a
   transcription error can affect the scores. Check a flagged word by ear.
6. **Edit** reopens the transcript. Changes to words or times clear that
   import’s practice history. Renaming preserves it. **Clear history** keeps
   the source, while **Edit** → **Remove import** deletes the browser copy,
   transcript and associated practice data.

### Practice with YouTube captions

Choose **Original audio** → **YouTube**, paste a video link and click
**Import video**. Use only videos you have permission to import. The app
takes one video from a watch link, even when the link includes a playlist.
New imports default to 720p. If that resolution is unavailable or would
exceed the 512 MB limit with audio, the app chooses the highest compatible
lower resolution. Saved lessons keep their original video when you resume.
The host needs `yt-dlp` and Node on its PATH. The local file workflow
remains available without YouTube access.

The importer looks for English captions supplied by the creator, then
automatic English captions. It skips translated tracks. When neither
supplies usable text, the app transcribes the soundtrack with local Whisper.
The review screen identifies the source. Check the cuts and wording,
especially for automatic captions. The app can move a shared cut by up to
200 ms to find a quieter moment. Select **Start practice** to keep the lesson
in this browser. The separate take upload still represents your voice.

A link ending in `/#youtube=VIDEO_ID` opens the importer with that video
selected. Opening the link alone makes no YouTube request. After you import,
you can reopen the saved lesson from the library or use **Resume practice**.

The private host sends the video ID to YouTube and streams the soundtrack,
picture and available captions to your browser. No browser cookies, scripts
or microphone recordings are sent to YouTube. This path needs internet access
on the host for the first import. It supports public, unrestricted recordings
up to one hour with a compatible MP4 stream and up to 512 MB of media.
Playback availability and captions can change. If a transfer fails, try a
permitted local copy. The importer uses no persistent cache. Device sync can store the saved lesson on the host.

## Practice

1. Choose a script in **Practice scripts** on the right, or below the player
   on a phone. Use **Sections** to jump to an activity or a speaking role.
   The coach reads one phrase at a time and skips the headings.

   | Script | Lines | What you can practice |
   | --- | ---: | --- |
   | University classroom | 80 | Open a lecture, review concepts, explain graphs, guide group work, clarify a difficult point and set assignments |
   | Paper presentation session | 92 | Chair a session, introduce speakers, explain research, interpret findings, handle challenging questions and move between papers |

   Each script includes 50 longer sentences of 17–23 words. New users start
   in **University classroom**. Switch scripts to resume each one at the sentence
   you last selected.
   The **Host** and **Presenter** labels show whose turn it is. The sample
   paper and its findings are fictional.
2. Choose one of five US and UK voices and a speed from 0.7× to 1.2×. Press
   **Listen**, then **Record**. Press **Stop** when you finish. Recording stops
   automatically at 45 seconds. You can also upload a short audio file.
   Press **Replay** next to **Retry** to hear your latest take from the start.
   Playback trims silence around your speech automatically, keeping a small
   margin at each end and preserving pauses within the sentence.
   Use **My volume** to boost your recorded voice from 100% to 400% while
   listening. The setting applies to all comparisons, including saved takes
   and individual words. Loud peaks are softened at boosted levels. Select
   **100%** for the original level. The reference, recordings and scores stay
   unchanged.
3. **Play both** plays the reference followed by your take. **Play together**
   aligns the first speech sounds and plays both at their original speeds.
   The two pitch cursors show when your pace differs. **Play endings** isolates
   the last second of each clip. Expand **Timing and pitch details** for the
   numbers. **Retry** compares your delivery with the same reference again.
   The script list marks completed sentences.
4. For original audio or a US voice, look for **Pronunciation** under
   the recording controls. Tap an underlined word in the practice sentence
   to jump to its entry in **Passage IPA**. Tap the **Expected** or **Detected**
   transcription to hear the reference word followed by your take. You can
   also use the word menu and press **Compare word**. Tap a sound in the word
   details for a practice tip. Use **Retry** to record the sentence again and
   compare grades.
5. Open **Report** below Replay to choose a practice target. Play the example
   and try the suggested exercise. **Rhythm & stress**, **Profile** and
   **Pitch chart** jump to the corresponding panels.
6. Choose **New script** to add your own text and an optional title. Use
   **Review split** to adjust sentence boundaries. Use up to 120 lines of
   240 characters each. **Edit** opens a copy of a built-in script. Editing
   your own text resets its history. Renaming a script preserves its history.

### Continue on a phone

1. Connect both devices to Tailscale with the account that owns the server.
   Use the [private HTTPS setup](docs/private-access.md#device-sync).
2. Start in the browser and at the HTTPS address where you already practice.
   Choose **Sync** → **Turn on sync**. Leave this tab open until **Saved** appears.
   This first upload can be large if you have imported videos.
3. Open the same address on the phone and turn on sync once there. The app
   restores your script, sentence, voice, speed, volume and word display.
   It also brings over your scores, IPA, pitch, reports, saved sound counts
   and latest take per sentence. Play a recording to cache its audio on the phone.
   Imported media streams from the server, including saved YouTube lessons.

Before switching devices, wait for **Saved**. The other device checks for changes
on opening, when you return to the tab and every 15 seconds while visible.
An open editor, playback or a recording defers the update. Choose **Sync now**
from the status button to check immediately. **Offline** means local changes
will retry when connected. Speech analysis, new references and uncached audio
and video still need the server.

**Review** appears when changes overlap. Choose **Keep this device** or
**Keep server changes** for the conflicting edits. Independent sentence
recordings merge automatically. **Pause sync** stops updates on this browser.
The server copy remains available, and changes merge after **Resume sync**.

**Clear history**, **Remove import** and **Clear session** apply to the server
and other linked devices when they sync. Clearing the browser’s site data instead
removes the local copy and disconnects this browser. Keep the server copy until
you have checked the handoff. A browser at another address, such as the direct
HTTP port, cannot read the practice saved at the HTTPS address.

### Resuming and clearing practice

Reopen the same site in the same browser profile and select a practiced
sentence. **Replay** plays your latest recording. **Play together** uses
the exact reference you heard when you practiced. The pitch chart, word
timings, IPA comparisons and practice report return with the take. If the
voice or speed changed, choose **Review saved take** to switch back.

Each new take replaces the previous audio pair and detailed report for
that sentence. After a retry, open **Score history** in the report to
compare available grades, voice, speed, duration and recording time. The
scorecard shows changes when the preceding take used the same settings.
Earlier versions saved only the last numeric results. These still count
toward progress, but old recordings cannot be recovered.

The app keeps the script library, your position and practiced marks, voice,
speed, **My volume**, **Show words** and latest numeric summaries in `localStorage`. It
keeps recordings, reports and earlier scores in IndexedDB. The default setup keeps
these saves on the device. Optional sync copies them to the private host. Browser storage can run out of
space or be cleared. If a recording cannot be saved, the app warns you
and keeps it available in the open tab. Clearing site data removes saved
practice from that browser profile.

- To restart one script, select it under **Practice scripts**, choose **Clear
  history** below its sentence list and confirm the title. This returns to
  sentence one and removes that script’s attempts, scores, recordings, reports
  and associated sound counts. The text and other scripts’ progress stay available.
- Enable **Remember sound counts on this device** in **Profile** to save IPA
  counts by script and see recurring patterns across the library. Turning it
  off deletes saved sound counts. Older combined counts have no script IDs
  and remain in the overall profile when you clear a single script.
- **Clear session** removes all imports, custom scripts, recordings, saved practice
  history and sound counts for this app and restores the defaults. Both
  built-in scripts remain available.

### Practice report

With original audio or a US voice, the report shows Pronunciada’s overall grade, accuracy,
fluency and prosody out of ten. Completeness estimates the percentage of the
script that was heard. Each grade comes from the model directly. The overall
grade can differ from the average of the other measures. Changes compare
the displayed values with the previous take of the same sentence. Poor audio
or a weak script match can suppress the scores. UK voices still get acoustic
feedback and playback.

The report picks one or two exercises using the current sounds, stress,
possible omissions and delivery. Listen to confirm a suggestion before
practicing it. The model can miss a word that was spoken quickly.

- **Rhythm & stress** compares the unpadded duration of each aligned word,
  its median pitch relative to the speaker’s median and its average signal
  level relative to the typical word in that clip. The top row is the
  reference, the bottom row your take. Tap a word to hear the pair.
- **Pronunciation profile** shows up to four recurring sound differences.
  A contrast must appear in at least two separate takes. Unknown sounds are
  excluded. Example buttons play matching words still available in the open
  script.

### Playback controls

**Pitch overview** below the quick links shows the latest recording of each
sentence made with your current voice and speed, in script order. Each plot
fits both voices from start to end. Teal shows the reference and orange shows
your take, relative to each speaker’s usual pitch. Gaps mean the pitch could
not be measured reliably. Choose **Show all** to expand long passages. Select
a point to open **Pitch comparison** at that position and press **Play** to
hear the reference from there.

In **Pitch comparison**, **Show words** adds labels when US English timings
are available. The teal bars above the curves mark the reference words.
The orange bars below mark your words. Each row follows its own recording.
A word can move left or right when you change pace or pause.

Hover over a label or focus it with Tab to highlight the same occurrence
on both curves. Tap it to compare the two versions. A reference word without
a matching take starts playback from that word. Move across the plot to see
which word falls at that point in each voice. Scroll horizontally on long
sentences, or turn off **Show words** to fit the whole curve.

The player below the pitch chart starts on **Reference**. After a recording,
use its source menu to choose **My take**, **In sequence**, **Together** or
**Endings**. **Word pair** is available when a selected word has matching
times in both clips. The one-click listening buttons also select the source.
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
sufficient. Install FFmpeg for speed changes and the browser tests.
Initial setup needs internet access for packages and about 892 MB
of model files, including the 486 MB English Whisper model. The first pronunciation run prepares another 52 MB locally.
No cloud account or API key is needed.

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

Anyone with access to this browser profile can replay saved takes. Use a
private profile and enable sync only on trusted devices. For text scripts,
the browser requests synthesis for the current and upcoming sentences.
For imports it decodes speech in the browser and sends individual lines of
PCM and corrected text to the host for pitch and alignment. Local files and
videos without usable captions also send short mono audio chunks to
Whisper. Pictures from local files stay in the browser unless you enable sync. IndexedDB holds
the imported audio and optional video. The transcript and sentence ranges
are saved alongside the script library. Long recordings can take substantial
memory and storage. After each take
it sends a mono recording and, with pronunciation
enabled, the selected sentence, voice and speed. The browser retains the
preceding word grades to show changes.
The speech endpoints process these in memory. With sync enabled, the app also
saves practice and media in the host's private [sync storage](docs/private-access.md#storage-and-recovery).
No third-party service receives the recordings or scripts.
On a remote connection, the host and the device running the browser are separate
computers. Uploading a file leaves the original on your device and saves a
playable copy in the browser with your take.

Kokoro reads text scripts. Praat estimates pitch on voiced sounds. The
graph shows changes relative to each speaker's median pitch and scales the
horizontal axis to fit each clip. Use the duration readout to compare real
seconds. Gaps indicate no reliable pitch. The cue compares pitch range,
ending movement, pace and pauses. A different delivery can still be natural
English.

### Pronunciation

[Pronunciada 1.3.1](https://pypi.org/project/pronunciada/1.3.1/) matches
the known US English script to each recording. It ranks words by the model’s
continuous word grade (`WordResult.score`), displayed on a 0–10 scale. The
pass probability (`prob`) is excluded from the ranking. A grade below 6.8
can trigger one suggestion per sentence. The coach skips uncertain matches,
omissions and guessed pronunciations. It also withholds word feedback if
the recording appears unrelated to the script.

#### Reading the IPA comparison

**Passage IPA** shows recorded sentences with sound feedback in script
order. Recording a sentence again replaces its entry. Select a word in
either row to return to that sentence, play both versions and view its
sound details. Each occurrence has its own audio. A dash marks missing sound
feedback. Words without matching audio timings have playback disabled.

The two rows use the International Phonetic Alphabet (IPA). Read each column
from top to bottom. For example, the first sound of *think* is /θ/. If the
recording sounds closer to /s/, the app may show this comparison.

| | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| Expected | θ | ɪ | ŋ | k |
| Detected | s | ɪ | ŋ | k |

Orange underlines mark possible differences. A raised **?** beside a word
means the model couldn’t identify one or more sounds confidently. Select
the word to see a **?** at each uncertain position in the Detected row.
A question mark carries no extra penalty in the word grade.
Tap either symbol in a column to practice the target. Some pairs
include a short drill, such as alternating *sink* and *think*. On longer
words, the larger dot marks the syllable to emphasize.

A high word grade can coexist with a sound difference. The grade estimates
how a listener would rate the whole word. The [two-sound check](https://github.com/moglearn/pronunciada/blob/main/docs/CONTRAST.md)
compares each target sound with its strongest alternative at that position
in the script. It cannot transcribe extra sounds or establish exactly what
you said. Natural reductions, accents, noise and timing can affect the
results. See the [word selection experiment](docs/pronunciation-feasibility.md#word-grades-in-the-studio).

UK voices and sessions without the word model keep pitch and timing feedback.
For pitch and timing only, set `pronunciation = "off"` under `[providers]`
in `config/local.toml` and restart. When upgrading a private configuration
with the old default, set `pronunciation = "pronunciada"` to enable word feedback.

### Development

- [Development plan](docs/development-plan.md) describes the milestones and acceptance checks.
- [Provider options](docs/provider-options.md) covers the local tools, alternatives and integration boundaries.
- [Local settings](config/local.example.toml) are active by default. Copy to `config/local.toml` for private overrides. The speech endpoints reject cloud providers and recording retention. Device sync uses a separate opt-in store.
- [Whisper small.en](https://huggingface.co/Systran/faster-whisper-small.en/tree/d1d751a5f8271d482d14ca55d9e2deeebbae577f) runs on the CPU with faster-whisper. Set `transcription = "whisper"` under `[providers]` when upgrading an old private configuration. Setting it to `"off"` disables new imports and keeps saved recordings playable.
- [Model setup](coach/models.py) pins the [Kokoro v1.0 model and voices](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) and [Pronunciada Q4 model](https://huggingface.co/kimitonatsu/pronunciada/tree/5859863ba5b627e5690c5ac707be723af2ea2f7f/zipa-small-crctc-500k) by SHA-256. Run the setup command again to repair an invalid download. [Kokoro weights](https://huggingface.co/hexgrad/Kokoro-82M) use Apache 2.0. Runtime components include kokoro-onnx (MIT), phonemizer (GPLv3), eSpeak NG and Praat through Parselmouth (GPLv3). Review the individual components before redistributing a bundle.

### Verification

```sh
.venv/bin/python -m pytest -q
npm run build
npm test
```

The Python tests use synthetic signals and a test voice. The browser tests
need the local models, default providers, FFmpeg and Chrome. They run
their own server on loopback port 8766 and feed generated audio into a
simulated microphone. The handoff test uses a simulated owner and a temporary
sync database shared by two isolated Chrome profiles.

With the normal server running on port 8765, run `node tools/benchmark.mjs`
for the local app or `node tools/benchmark.mjs --desktop` for the downloaded
client. The benchmark makes 30 simulated takes, blocks external browser
requests and measures from Stop to the rendered cue. It counts the takes with
selectable words. On an AMD Ryzen 9 9950X3D, the local Chrome app with
Pronunciada returned word feedback for all 30 takes of a 4.3-second synthetic
clip. Feedback took about 320 ms at the median and 328 ms at the 95th
percentile. Reference synthesis and analysis took 553 ms separately.
Remote latency depends on the connection. Assessing accuracy for human
speakers requires a separate evaluation.
