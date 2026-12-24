# Speaking Coach

Practice English one sentence at a time. Listen to an example, record yourself,
then compare the two voices and pick one change to try. You can use a local AI
voice, an audio or video file, or a YouTube lesson. The speech models run on
your computer or private host without a paid service or API key.

[Run locally](#run-locally) · [Practice](#practice) · [Import a lesson](#practice-with-original-audio) · [Pitch](#pitch-overview) · [Pronunciation](#pronunciation) · [Report](#practice-report) · [Playback](#playback-controls) · [Device sync](#continue-on-a-phone) · [All screenshots](docs/screenshots)

![Shadowing studio with How to practice, Original audio and New script](docs/screenshots/studio.png)

## Practice

1. Open **University classroom** to try the first sentence, choose **New script**
   to paste your own text, or select **Original audio** to follow a speaker.
2. Press **Listen**. Notice which syllable the speaker holds or stresses.
3. Press **Record**, allow microphone access, repeat the line and press **Stop**.
   Recording stops automatically after 45 seconds.
4. Press **Replay** to hear yourself. Use **Play both** to hear the example
   first or **Play together** to listen for a difference in timing.
5. Choose one suggestion under **Report**, then press **Retry**. Use the arrows
   beside the sentence to move on when you're ready.

![Sentence 12 of 188 with navigation arrows and the word helpful selected](docs/screenshots/practice-sentence.png)

After a take, **Retry** replaces **Record**. **Replay** beside it starts your
latest take from the beginning. Playback trims silence at the edges, leaves
a small margin for consonants and keeps pauses inside the sentence.

![Original source, Listen, Retry, Replay, recording volume at 150% and speed at 1.0×](docs/screenshots/recording-controls.png)

- Set the example speed from **0.7× to 1.2×**. For imported audio, the app
  preserves pitch and recalculates the word timings.
- Use **My volume** (the speaker icon) to boost your voice from **100% to
  400%** during playback, including word comparisons. The reference stays
  at its original level. The setting leaves the saved audio and scores unchanged.

### Microphone and file upload

Use Chrome on [localhost](http://127.0.0.1:8765) or the
[private HTTPS address](docs/private-access.md#optional-private-https).
If **Upload** appears in place of **Record**, check the address and the
browser's microphone permission.

On a desktop using the direct Tailscale HTTP address, choose **Download
the microphone version**. Open the downloaded HTML file in Chrome and allow
microphone and local network access when prompted. Keep the file private and
download a fresh copy after a server restart. See the
[private access instructions](docs/private-access.md#direct-tailscale-access).

<img src="docs/screenshots/upload-take.png" alt="Upload a take below the pitch chart" width="156">

**Upload a take** below the pitch chart accepts a recording of **your voice**
for the current sentence (up to 45 seconds and 12 MB). To change the speaker
you are imitating, use **Original audio** at the top of the page.

### Practice scripts

The library sits beside the player on wide screens and below it on narrow
screens. Choose a script to resume at its last selected sentence. **Sections**
jumps to an activity or speaking role in a built-in script.

![Practice scripts with two built-in scripts, an imported podcast and the Edit button](docs/screenshots/practice-scripts.png)

| Built-in script | Lines | Practice |
| --- | ---: | --- |
| University classroom | 80 | Open a lecture, explain a graph, lead a discussion and assign work. |
| Paper presentation session | 92 | Chair a session, introduce a speaker, present findings and handle questions as Host or Presenter. |

The example paper and findings are fictional. Each script includes 50 longer
sentences of 17–23 words. The speaker skips section headings.

For your own script, choose **New script**, paste English text and optionally
add a title. **Review split** puts each sentence on its own line. Adjust the
line breaks, then choose **Start practice**. A text script can have up to
120 lines of 240 characters each. **Edit** makes a copy of a built-in script.
Changing the sentences of a custom script clears its history. Renaming it
preserves the history.

Kokoro reads text scripts. Choose **Bella**, **Michael** or **Heart** for US
English with word feedback. **Emma** and **George** provide UK English with
pitch, timing and playback comparisons.

## Practice with original audio

Use recordings you have permission to import. **Original audio** supports
files and individual YouTube videos. For the clearest comparison, choose
speech with little background noise and one speaker at a time.

### Local files

1. Choose **Original audio** → **Local file** and select a recording. Chrome
   supports common WAV, MP3, M4A, MP4 and WebM files, depending on the codecs.
   The main file can be up to 512 MB and one hour long.
2. If the picture is separate, use **Attach separate video (optional)**.
   The picture and audio should start at the same moment. For a video with
   its own soundtrack, select just the video.
3. Choose **Transcribe**. Local Whisper finds word times. The app uses
   punctuation, pauses and length to divide the transcript into practice lines.

### Practice with YouTube captions

Choose **Original audio** → **YouTube**, paste a link and select **Import video**.
The app imports the selected video even if the link includes a playlist.
A link ending in `/#youtube=VIDEO_ID` opens the importer with the video
selected. The host contacts YouTube when you start the import.

- The importer tries creator-provided English captions first, then automatic
  English captions. It skips translated tracks and uses local Whisper if
  neither source gives usable text. **Review transcript** shows which source
  was used. Caption cuts can move up to 200 ms toward a quieter moment.
- New imports prefer **720p**. If that stream is unavailable or too large
  with audio, the app tries lower resolutions. The host needs internet access,
  `yt-dlp` and Node on its `PATH`. Videos must be public, unrestricted, at most
  one hour long and have compatible MP4 media within the 512 MB limit.
- **Resume practice** reopens a saved lesson at its saved resolution.
  If a transfer fails, retry or import a local copy you have permission to use.

### Review the transcript and follow the video

Preview each line before choosing **Start practice**. Check names, fast speech
and sentence endings. Correct any words or adjust the **From** and **to** times
in seconds. Lines must be 0.2–45 seconds long, contain at most 240 characters
and have no overlap.

- Place the cursor between words and select **Split**. The app uses nearby
  word times when available. If you changed the word count, check the cut by ear.
- Use **Merge next** to join fragments. After saving, **Original** in the
  player or **Edit** in the library reopens the transcript. Changing the
  words or times clears that lesson's practice history.

![Muted practice video showing the current position and the end of the sentence](docs/screenshots/muted-video.png)

The video stays muted. **Listen** plays the original soundtrack for the
selected sentence. The picture follows playback, seeking, word comparisons
and endings. During recording it provides a silent cue. During replay it
follows the duration of your take.

Pitch and rhythm use the original speaker. Pronunciation feedback uses the
reviewed text and a US English target. A transcript error or a different
accent can affect the result, so listen before deciding what to change.

## Review a take

![Quick links to Report, Rhythm and stress, Profile and Pitch chart](docs/screenshots/quick-links.png)

The links under **Replay** take you to the relevant panels. Start with
**Pitch chart** to inspect a word or **Report** for a suggested exercise.
**Rhythm & stress** and **Profile** appear when word analysis is available.

### Pitch overview

![Pitch overview of five recorded sentences, with line 12 outlined and both voices overlaid](docs/screenshots/pitch-overview.png)

Each plot shows the latest take for one recorded line at the current voice
and speed. Lines appear in script order. **Teal** is the reference and
**orange** is your voice. The outline marks the current sentence. Choose
**Show all** to expand a long passage.

Look for a rise in one voice where the other falls. Select that point to open
[Pitch comparison](#pitch-comparison) at the same position without starting
playback. Press **Play** to hear the reference from there.

### Pronunciation

Tap an underlined word in the practice sentence to jump to its exact
occurrence in **Passage IPA**, even if the same word occurs twice. You can
also select the word from the menu and use **Compare word**.

![Pronunciation menu with helpful selected, its previous and current grade of 9.7 and Compare word](docs/screenshots/word-comparison.png)

#### Reading the IPA comparison

The International Phonetic Alphabet (IPA) represents speech sounds. Read
each word from **Expected** (the target) to **Detected** (the model's estimate).
Tap either row to hear the reference word followed by your take. This works
across recorded sentences in the current script.

![Passage IPA for line 12 with expected and detected sounds for each word and helpful highlighted](docs/screenshots/passage-ipa.png)

- An orange underline marks a possible sound difference.
- A raised **?** means at least one sound was uncertain. **?** in the
  Detected row marks its position. Uncertainty carries no extra grade penalty.
- A dash means sound feedback is missing. Word playback requires matching
  audio timings. A retry replaces that sentence's IPA entry.

![Sound comparison for helpful with a possible /ə/ to /ɔ/ difference and an articulation tip](docs/screenshots/sound-feedback.png)

In this example, *helpful* scored **9.7/10** as a whole word. The model
still heard a possible difference in the unstressed vowel. Tap a sound
to see a tip or drill. For /ə/, try the first vowel of *about*, then say
*helpful* again with a short, relaxed final vowel.

<img src="docs/screenshots/word-stress.png" alt="Word stress marks the first of two syllables in helpful" width="315">

The larger dot marks the stressed syllable. In *helpful*, emphasize the
first syllable. Listen to the whole word again before retrying the sentence.

## Practice report

![Sentence assessment for take 5 of line 12, with a 7.9 overall grade and 100% completeness](docs/screenshots/sentence-assessment.png)

For original audio and US voices, Pronunciada estimates **Overall**,
**Accuracy**, **Fluency** and **Prosody** out of ten. **Completeness** estimates
how much of the sentence was heard. The model predicts the overall grade
separately, so it can differ from the average of the other grades.

Changes compare the preceding take of the same sentence at the same voice
and speed. Completeness changes use percentage points. Poor audio or a weak
match to the script can leave some scores unavailable.

### For your next take

![Practice tips for the vowel in helpful and the duration of natural, with buttons to hear both examples](docs/screenshots/next-take.png)

Play one suggested example and change just that part on your next try.
Here, *natural* lasted **437 ms** in the take and **920 ms** in the reference.
Select **Hear “natural”**, listen for the stressed vowel and try holding it
a little longer in the full sentence. Check suggested omissions by ear too.
The model can miss a quickly spoken word.

### Rhythm and stress

![Rhythm and stress control showing ten cues](docs/screenshots/rhythm-stress.png)

Expand **Rhythm & stress** to compare each aligned word. The reference is
above your take. The rows show word length in milliseconds, pitch in
semitones and level in decibels. Pitch and level are relative to each voice.
A stress number identifies the syllable to emphasize. Select a word to hear
the comparison.

### Score history

![Score history control for five takes](docs/screenshots/score-history.png)

After a retry, open **Score history** to compare grades, voice, speed,
duration and recording time. The latest take replaces the previous audio pair
and full report for that sentence. Earlier scores remain in the history.

### Pronunciation profile

![Pronunciation profile control with no takes currently counted](docs/screenshots/pronunciation-profile.png)

**Profile** shows up to four recurring sound differences across scripts and
retries. Each pattern must occur in at least two distinct takes. The profile
excludes uncertain sounds. You can replay matching examples still available
in the open script.

To keep the counts after reloading, enable **Remember sound counts on this
device**. With sync linked, the label is **Remember sound counts across
linked devices**. Turning this off deletes the saved counts. Your sentence
history and the profile count can differ.

## Pitch comparison

![Word-level pitch comparison with helpful highlighted at different positions on the reference and take curves](docs/screenshots/pitch-comparison.png)

Praat estimates how far each speaker's pitch rises or falls from their median
in that clip. Each curve fits its own speech from start to end. Gaps indicate
that pitch was unclear. The example shows *helpful* starting later in the take.
Use the duration readouts to compare elapsed seconds.

**Show words** adds labels when word timings are available. The teal bars
above the plot follow the reference. The orange bars below follow your
recording. Each row keeps its own timing.

- Hover over a word or focus it with Tab to highlight the same occurrence
  in both voices. Select it to hear both. A reference word without a matched
  take starts playback from that word.
- Move across the plot to see which word each voice is saying at a point.
  Scroll sideways for long sentences or turn off **Show words** to fit
  the full curves.

### Playback controls

![Playback source set to My take, with Play, Replay, Stop and a position slider](docs/screenshots/playback-controls.png)

The source menu starts on **Reference**. Drag the slider to set a starting
point or seek while listening. **Pause** holds the cursors until **Resume**.
The circular arrow restarts the current selection. The square stops it and
returns the slider to zero.

![Duration readouts and buttons for My take, Play endings, Play both and Play together](docs/screenshots/comparison-modes.png)

| What to hear | Control | What to listen for |
| --- | --- | --- |
| Your recording alone | **My take** | Pauses or a word you rushed. |
| The end of each clip | **Play endings** | A final rise, fall or steady vowel in the last second. |
| Reference followed by your take | **Play both** | A change in emphasis or phrasing. |
| Both voices at once | **Play together** | Where the voices drift apart after their first speech sounds align. |
| One matched word | **Word pair** in the source menu | A consonant, vowel or stressed syllable. |

The slider shows the two voices side by side for **In sequence** and
stacked for **Together**. Simultaneous playback preserves each clip's pace.
Playback time includes short margins and the gap between sequential clips.

![Feedback on pace and pitch range above the Timing and pitch details control](docs/screenshots/timing-and-pitch.png)

Expand **Timing and pitch details** for speaking time, longest pause, pitch
range and final pitch change. Speaking time spans the first detected sound
to the last. The range covers the middle 80% of voiced pitch values in
semitones (st). A positive ending change means a rise, a negative one a fall.
A different delivery can still sound natural.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Play, pause or resume. |
| R | Start or stop recording. |
| P / T | Play both in sequence / play together. |
| ← / → | Change sentence, or seek 0.05 seconds with the slider focused. |
| Shift + ← / → | Seek 0.01 seconds on the slider. |
| Home / End | Jump to the start / end of the focused slider. |
| Esc | Stop playback, discard an active recording or close a dialog. |

## Resuming and clearing practice

![Five of 188 sentences practiced, with the checked current line and the next sentence in the library](docs/screenshots/progress.png)

Reopen the same site in the same browser profile. Select a checked sentence
to restore the latest recording, its matching reference, pitch, IPA and
report. If you changed the voice or speed, **Review saved take** switches
back to the settings used for that recording. Older sessions with only
numeric scores still count toward progress.

**Before clearing data**, check whether you use [device sync](#continue-on-a-phone).
Clearing history, removing an import or clearing the session also deletes the
corresponding data on the host and other linked devices when they sync.

![Clear history at the foot of the sentence list](docs/screenshots/clear-history.png)

- **Clear history** restarts the selected script at sentence one. It removes
  its recordings, scores, reports and associated sound counts. The script,
  imported media and other scripts' progress remain. Legacy counts without a
  script ID stay in the overall profile.
- **Edit** → **Remove import** deletes the imported media, transcript and
  practice data for that lesson. The source file on your device is unchanged.

<img src="docs/screenshots/clear-session.png" alt="Clear session below the library" width="156">

**Clear session** removes all imports, custom scripts, recordings, history
and sound counts and restores the default settings. The two built-in scripts
remain available.

## Continue on a phone

Device sync is optional. It requires a user-owned Tailscale host running
with `--tailnet --sync` and Tailscale Serve on HTTPS port 8443. Follow the
[private HTTPS and sync setup](docs/private-access.md#device-sync) first.
The direct HTTP address and downloaded HTML client do not offer sync.

1. Connect both devices using the Tailscale account that owns the host.
   Start in the browser with your practice history at the private HTTPS address.
2. Choose **Sync** → **Turn on sync** and keep the tab open until **Saved**
   appears. A first upload that includes videos can take several minutes.
3. Open the same HTTPS address on the phone and turn on sync there. The app
   restores scripts, sentence position, voice, speed, volume, word display,
   scores, IPA, pitch, reports and saved sound counts. It fetches and caches
   a sentence's audio pair when you open that take. Imported audio and video
   can stream from the private host.

Wait for **Saved** before switching devices. The other browser checks on
opening, when you return to the tab and every 15 seconds while visible.
A dialog, playback or recording defers the update. Open the status button
and choose **Sync now** for a manual check.

| Status | What to do |
| --- | --- |
| **Offline** | Keep working with cached material. Sync retries after reconnection. New speech analysis, new references and uncached media need the host. |
| **Review** | Choose **Keep this device** or **Keep server changes** for overlapping edits. Independent sentence recordings merge automatically. |
| **Paused** | **Pause sync** leaves the server copy available. Use **Resume sync** to merge changes from this browser. |
| **Retry** | Open the status button to read the error and address it before switching devices. |

Browser profiles and different site addresses have separate storage. A browser
at the direct HTTP address cannot see practice saved at the HTTPS address.
Clearing site data disconnects the browser and removes its local copy. Keep
the server copy until you have verified the transfer.

## Run locally

Tested on Linux with Python 3.12, Node 22.23, npm 12 and Chrome. A CPU is
sufficient. Install FFmpeg for speed changes to imported audio and for browser
tests. YouTube import also needs `yt-dlp` and Node on the host's `PATH`.

Run these commands from the repository root. Initial setup needs internet
access for packages and about 892 MB of model files, including the 486 MB
English Whisper model. The first pronunciation run prepares another 52 MB
locally.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m coach.models
npm ci
npm run build
.venv/bin/python -m coach.serve
```

Open [Speaking Coach on this computer](http://127.0.0.1:8765). For subsequent
starts, run the last command. Rebuild after frontend changes.

On Linux with systemd, run `./tools/install_service.py` to start the local
app automatically at boot. See [automatic startup](docs/private-access.md#start-automatically-on-linux)
for preview, Tailscale and device sync options. The [private access guide](docs/private-access.md)
also covers HTTPS and microphone access.

### Audio and privacy

The browser and the computer running the coach may be different devices.

| Where | What happens |
| --- | --- |
| Browser | `localStorage` holds scripts, transcript timings, progress, preferences, numeric summaries and optional sound counts. IndexedDB holds reports, score history, recordings and imported media or their synced references. |
| Speech host | The browser requests the current and upcoming text references. For imports it sends individual audio segments and reviewed text for analysis. Local transcription sends short mono chunks to Whisper. Each take sends mono audio and, when pronunciation is enabled, the sentence, voice and speed. The speech endpoints process requests in memory. |
| YouTube | The host requests the chosen video, audio and captions. The importer sends no practice recordings, scripts or browser cookies to YouTube and has no persistent media cache. |
| Optional sync | The private host stores a copy of practice data, including saved recordings and imported media. See [storage and recovery](docs/private-access.md#storage-and-recovery) for file locations and backups. |

Anyone using the same browser profile can replay saved takes. Use a private
profile on a trusted device. Large media can exhaust browser storage. If a
take cannot be saved, the app warns you and keeps it available in the open
tab. Uploading a recording leaves the original file on your device.

### How word scores work

[Pronunciada 1.3.1](https://pypi.org/project/pronunciada/1.3.1/) aligns a
known English script to a recording. The studio ranks eligible words by
the continuous `WordResult.score` scaled to 0–10. It excludes the pass
probability (`prob`) from this ranking. The lowest eligible grade below
6.8 can trigger one word recommendation. The coach skips uncertain matches,
omissions and guessed pronunciations. It can withhold word feedback when
the recording appears unrelated to the script.

The whole-word grade estimates how a listener might rate the word. The
[two-sound check](https://github.com/moglearn/pronunciada/blob/main/docs/CONTRAST.md)
compares each target with its strongest alternative at that position.
It cannot transcribe extra sounds or establish exactly what you said.
Reductions, accents, noise and timing can influence the result. See the
[word selection experiment](docs/pronunciation-feasibility.md#word-grades-in-the-studio).

### Development

- [Development plan](docs/development-plan.md) lists milestones and acceptance checks.
- [Provider options](docs/provider-options.md) covers the local tools and possible integrations.
- [Default settings](config/local.example.toml) apply unless you copy them to
  `config/local.toml` and edit that file. Restart the host after changing
  settings. The speech providers reject cloud processing and recording
  retention. Device sync uses a separate opt-in store.
- Under `[providers]`, set `pronunciation = "pronunciada"` for word feedback
  or `"off"` for pitch and timing only. Set `transcription = "whisper"` for
  original audio and YouTube imports. Setting it to `"off"` disables new
  imports and leaves existing lessons playable.

[Model setup](coach/models.py) verifies the
[Kokoro v1.0 model and voices](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0),
[Pronunciada Q4 model](https://huggingface.co/kimitonatsu/pronunciada/tree/5859863ba5b627e5690c5ac707be723af2ea2f7f/zipa-small-crctc-500k)
and [Whisper small.en](https://huggingface.co/Systran/faster-whisper-small.en/tree/d1d751a5f8271d482d14ca55d9e2deeebbae577f)
by SHA-256. Run `.venv/bin/python -m coach.models` again to repair an invalid
download. Whisper runs on the CPU through faster-whisper.

[Kokoro weights](https://huggingface.co/hexgrad/Kokoro-82M) use Apache 2.0.
Runtime components include kokoro-onnx (MIT), phonemizer (GPLv3), eSpeak NG
and Praat through Parselmouth (GPLv3). Review the individual components before
redistributing a bundle.

### Verification

```sh
.venv/bin/python -m pytest -q
npm run build
npm test
```

The Python tests use synthetic signals and a test voice. Browser tests need
the local models, default providers, FFmpeg and Chrome. They run their own
server on loopback port 8766 and feed generated audio into a simulated
microphone. The handoff test uses a simulated owner and a temporary sync
database shared by two isolated Chrome profiles.

With the normal server running on port 8765, run `node tools/benchmark.mjs`
for the local app or `node tools/benchmark.mjs --desktop` for the downloaded
client. The benchmark makes 30 simulated takes, blocks external browser
requests and measures from **Stop** to the rendered cue. It also counts the
takes with selectable words.

In an earlier local Chrome benchmark on an AMD Ryzen 9 9950X3D, Pronunciada
returned word feedback for all 30 takes of a 4.3-second synthetic clip.
Feedback took about 320 ms at the median and 328 ms at the 95th percentile.
Reference synthesis and analysis took 553 ms separately. Remote latency
depends on the connection. Accuracy for human speakers requires a separate
evaluation.
