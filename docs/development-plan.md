# Development plan

**Prototype status.** Milestones 1 and 2 are implemented. The [practice guide](../README.md) covers the local app and [private access](private-access.md) covers remote use. Milestone 3 includes US English word grades, sound cues and aligned replay. Further human evaluation and hosted services remain future work.

Build a personal English shadowing coach. The first release answers one question
after each take. **What can I change when I say that sentence again?**

## Practice loop

1. Paste a script. Suggest sentence boundaries, preserve paragraph breaks, and let
   the learner split long sentences or join fragments before practicing.
2. Choose an English voice and pace. Generate one reference clip per sentence.
   The learner can replay it as often as needed.
3. Stop playback, then record the learner. Offer explicit start and stop controls,
   a microphone level meter, and a way to discard a take.
4. Play the two clips back to back. Show their pitch curves and speaking times.
   Give one specific cue based on the clearest reliable difference.
5. Retry, go back, or advance. On a retry, check the last cue first so the learner
   can hear what changed. Keep the reference fixed across attempts.

Start with listen-and-repeat to isolate the learner's voice. Later, offer
simultaneous shadowing with headphones and test for playback leaking into the mic.

## Implementation

Use a React and TypeScript interface served by a loopback-only Python service
with FastAPI by default. Tailnet mode also binds the assigned Tailscale IPv4 address. Use [browser microphone capture](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
and [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet)
for recording and playback. The downloadable client uses the browser’s native recorder. Package dependencies and assets locally.

The service handles synthesis, audio conversion, measurements, and cue selection.
Speech analysis processes recordings in memory. Keep progress, preferences, custom
scripts and the most recent numeric summaries in browser `localStorage`. In
IndexedDB, store each sentence’s latest recording with its original reference,
report and score history. Write the report and audio pair in one transaction.
Load the active script’s reports for passage review and read audio on demand.
Match the sentence, voice, speed and take before playback. Discard late
results from older attempts and release the microphone after recording.

See [provider options](provider-options.md) for the boundaries between services.
Start with the [local profile](../config/local.example.toml). Download and verify
model files during setup, then load them from local paths during practice. Report
missing files with a repair action. Never fetch a replacement during a session.

## How feedback works

- **Prepare both clips.** Decode to mono PCM at a common analysis rate, retaining
  originals for playback. Trim leading and trailing silence for timing, preserve
  internal pauses, and check for clipping and insufficient speech.
- **Measure pitch.** Estimate fundamental frequency (F0) on voiced frames. Express
  each value as `12 × log2(F0 / median voiced F0)` in semitones for that speaker's
  clip. A lower voice can then match the same rise or fall. Leave gaps where
  pitch is uncertain. Keep pitch range differences visible.
- **Compare the delivery.** Measure speech duration, internal pause length,
  pitch range, and the direction of the final voiced phrase. Use normalized time
  for the first overlay and real seconds for pace. Only name a specific word once
  its boundaries are reliable in both clips.
- **Choose a cue.** If the ending clearly rises in the reference and falls in the
  take, suggest a small lift at the end. If the recording is noisy or too short,
  ask for another take. If the measured features agree, acknowledge the match.
  Do not infer emotion, accent quality, or phoneme errors from pitch alone.

## Milestones and acceptance tests

### 1. Practice one sentence offline

Start with one short sentence, one local voice, and a fixed speaking rate.
Generate, listen, record, replay, compare the ending and pace, then retry.

- After setup, block external networking and remove all service credentials.
  Complete two attempts with the same reference and no external requests.
- Check a synthetic rising contour against a pitch-shifted copy and a falling
  version. Only the falling version should trigger a direction cue. Added
  leading silence should leave the pace result unchanged.
- Test silence, a clipped recording, and denied microphone access. Show a
  recovery action and suppress unsupported advice.
- Measure time from stopping a take to seeing the first cue. Target a warm
  95th percentile under two seconds for 3–10 second sentences on a documented
  CPU, over at least 30 takes. Report cold startup and synthesis separately.

### 2. Practice a script

Add editable sentence boundaries, selectable US and UK voices, speed control,
navigation, progress, and automatic preparation of the next reference.

- Exercise abbreviations, quotes, decimals, and manual line breaks.
- Change speed and voice during practice. Verify that the audio, graph, and
  suggestion always refer to the current reference and take.
- Reload and reopen the studio. Restore the selected script, sentence and
  practiced marks. Replay both voices and individual words, and compare the
  saved pitch curves, assessments and exercise suggestions with the originals.
- Retry a sentence. Verify the latest audio replaces the previous pair and
  earlier scores remain available. If storage fills up, preserve the last
  successful save and allow replay of the new take in the tab.
- Clear one script’s recordings, reports, scores and counts while retaining
  its text and the other scripts’ progress. Clear the session to remove all
  saved practice data without affecting unrelated browser data.

### 3. Give word-specific feedback

Use local Pronunciada to align the script to both clips for US English.
Rank eligible words by estimated grade and suggest at most one word.
Let the learner choose another word, hear both versions, try an articulation
cue and compare the next grade. Imported audio uses a reviewed Whisper transcript.

- Compare timing estimates against a small set of manually marked recordings
  from different speakers. Validate the initial 6.8 cutoff on fresh recordings.
- Test repeated, skipped, and substituted words. Fall back to phrase-level
  guidance when the match is ambiguous. A transcript mismatch alone cannot
  establish a pronunciation error.
- Let the learner replay just the relevant phrase and compare retries.
  Revisit the first build's latency target with word analysis running separately.

### 4. Evaluate optional services

Add a hosted provider only for a demonstrated need, such as sound-level
pronunciation assessment. First exercise the integration with a test double.

- Switch a single provider without changing the practice screen or scoring rules.
- Verify privacy, spending limits, failure handling, and offline behavior using
  the [provider checklist](provider-options.md#adding-a-provider).
- Only evaluate a real paid service after the user opts in. Compare its
  usefulness, latency, and cost per session against the local baseline.

### 5. Shadow an original recording

Let the learner import local speech or video, optionally with a separate
picture. Send mono audio to local Whisper in chunks of at most 29 seconds.
Split on sentence endings, substantial pauses and practical length limits.
Let the learner review the wording, preview cuts, adjust times and split or
merge lines before practicing.

- Overlap adjacent local Whisper requests by four seconds. Match words using
  spelling and source time. Check disagreements near a cut with an eight-second
  clip and favor a reading only when the extra pass supports it.
- Recheck four-letter words lasting at most 80 ms and longer words lasting at
  most 100 ms in six- and ten-second windows. Require matching neighbors and
  agreement on the change. Preserve repeated words and keep the original on
  inconclusive checks. A failed optional check must leave the import usable.
- Join short comma introductions across brief pauses within the sentence
  duration and text limits. For older podcasts, check the saved source and
  chapter before joining and preserve a recorded continuation in Earlier clips.
- For a short Whisper line with multiple zero-duration words, recheck the
  adjacent speech in two windows before skipping the line. Keep archive keys
  stable and derive sentence numbers from the corrected playback order.
- Offer corrections to saved podcast lines in the sentence editor. Keep prior
  recordings, scores and word bookmarks by offering a separate practice copy.
- Use the original speaker for pitch and timing, preserving pitch at different
  playback speeds. Align words again after changes to speed or transcript.
- Drive a muted video from the audio playback position, including seeks and
  word clips. During recording, use the microphone clock for a silent visual cue.
- Keep source media in browser storage. Verify that clearing history preserves
  the source and removing an import deletes its media and takes together.

### 6. Resume on another device

[Device sync](private-access.md#device-sync) is available to the host owner
through Tailscale Serve. Keep it optional for the host and each browser.
The sync API stores personal practice separately from transient speech requests.

- Verify that a fresh browser sends no library data before consent. Reject
  direct connections and other Tailscale identities.
- Start with a populated browser. Resume at the same sentence in a second
  profile and compare the saved recording, report, IPA and pitch. Verify
  video seeking and sentence playback without another import.
- Resume an interrupted upload, merge separate offline edits and surface
  conflicting changes for review. Check that deleting history, removing an
  import and clearing the session propagate when the devices reconnect.

Separate app accounts and multi-user sharing remain future work.
