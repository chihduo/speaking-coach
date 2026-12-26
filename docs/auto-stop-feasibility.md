# Can Speaking Coach tell when a learner has finished a phrase?

**Recommendation.** Offer an optional automatic stop. Start with a three-second
wait after speech and shorten it only when the words and final sound both
support completion. Keep **Stop**, **Discard**, and the 45-second recording
limit. A learner can finish with a mistake, so a perfect reading should never
be required to stop.

The [recording settings](../README.md#recording-settings) now offer this
approach as **Smart**, alongside **Silence** and manual stopping. In the app,
the browser looks for about 400 ms of quiet using the microphone level.
The private host runs Silero on a snapshot, then checks the words and last
sound if speech and a quiet tail are present. Speaking again cancels that
pause’s decision. The browser never waits past the three-second quiet limit
for the server to reply.

With **Live transcript** enabled in Smart mode, the browser also sends
snapshots while you speak. Whisper returns provisional text without seeing
the expected line as a prompt. A preview can show **Possible ending** but
cannot trigger a stop. The browser allows one preview at a time and cancels
it for a fresh ending check at a pause. The display keeps the last decision
and elapsed quiet time visible through scoring. Dismiss it, retry, or switch
sentences to clear it.

The December 26, 2026 study below used generated speech on the local host.
It simulated continuous Silero detection. Its timings are estimates for that
experiment and may differ from microphone recordings over a network.

## How long would a learner wait?

The benchmark replayed 180 synthetic cases with five English voices. Each row
below uses the same speech detector and the same audio. The delay column uses
48 full readings without inserted pauses, half with added noise. The cutoff
column uses 36 separate readings with pauses before speech resumed.

| Stop rule | Median delay after speech | Cut off before the speaker continued |
| --- | ---: | ---: |
| 1.2 seconds of quiet | 1.25 s | 24 of 36 |
| 2 seconds of quiet | 2.05 s | 12 of 36 |
| 3 seconds of quiet | 3.05 s | 0 of 36 |
| Check the phrase, wait up to 3 seconds | 0.86 s | 0 of 36 |

The longer wait protected hesitations. Checking the phrase let the recorder
finish sooner on 35 of the 48 uninterrupted readings and 23 of the 36 paused
readings. Across all 84 complete readings, the median estimated stop delay was
0.88 seconds. The other 26 readings used the fallback and waited a median of
3.10 seconds. These timings exclude network travel and the final feedback
calculation. A hesitation of three seconds or longer could still end a take.

In a separate isolated Chrome check, the existing microphone worklet received
synthetic audio at 16 kHz. A local test process checked pauses while the browser
kept recording. On “Let's take the scenic route home,” four complete examples
with and without pauses stopped 0.97–1.03 seconds after the estimated speech
end. A changed ending and a clipped last word stopped after 3.05–3.07 seconds.
The recorder released the test stream in all six cases. This check used a
local test bridge. A remote Tailscale session and the downloaded recorder still
need separate validation.

## Why the last word alone is risky

The table counts decisions to **stop early**. A low count is desirable for
incomplete speech. The three-second fallback still ends the recording if the
learner stays quiet.

| Audio presented at the pause | Script match alone | Final sound check alone | Both checks |
| --- | ---: | ---: | ---: |
| Whole phrase | 21/24 | 21/24 | 18/24 |
| Whole phrase with noise | 21/24 | 20/24 | 17/24 |
| Early fragment | 0/24 | 0/24 | 0/24 |
| Final word missing | 0/24 | 0/24 | 0/24 |
| Final word changed | 0/24 | 7/24 | 0/24 |
| Cut 30% into the last word | 20/24 | 2/24 | 2/24 |

Whisper often supplied a plausible ending when it had heard only part of the
word. Both remaining false matches were on “you” in “It was a pleasure to
meet you.” In the other direction, the recognizer wrote “8.30” for “eight
thirty,” making a correct reading wait longer. Number normalization would
help. A forced alignment can also assign sounds to a word the learner never
said, as the changed endings show.

## Proposed behavior

1. Start listening only when the learner presses **Record**. Use
   [Silero VAD](https://github.com/snakers4/silero-vad) to distinguish speech
   from quiet. Begin checking for an ending only after speech has started.
2. After 384 ms of quiet, check one snapshot of the current take. Keep the
   recorder running. Cancel the pending decision as soon as speech resumes.
   Discard results from a different take, sentence, or pause.
3. Use [faster-whisper](https://github.com/SYSTRAN/faster-whisper) to recognize
   the snapshot without providing the expected text as a prompt. Require
   the last two words to match and at least 80% of the reference words to
   match in order. The benchmark ignores case, apostrophes and punctuation.
4. Check the expected final sound using the existing
   [Pronunciada](https://github.com/moglearn/pronunciada) scorer. Hold the
   recording open if the last word is missing or the estimated last sound
   ends more than 60 ms beyond the last audible signal. This is a tentative
   timing check. It cannot prove correct pronunciation.
5. If both checks pass, stop once the response arrives and at least 800 ms of
   quiet has elapsed. Otherwise allow three seconds. Show a countdown with a
   way to keep recording. Give the learner a chance to retry an uncertain
   ending before replacing a saved take.

Smart sends one snapshot per pause to the private host by default.
The browser preference for additional live previews starts off, including
for existing Smart users. Settings explains when audio leaves the browser.
A discarded take may already have been checked. Partial results stay in
memory, separate from grading, archiving and sync. Only a finished take
enters the analysis flow. If recognition is disabled, a timer can still work. The existing
US English alignment model needs validation for other accents.

## Reproduce the offline test

From the project root, with the existing models installed, run

```sh
.venv/bin/python -m tools.probe_autostop
```

Add `--details` for individual decisions and transcripts. The
[benchmark](../tools/probe_autostop.py) uses 12 lines and two voice and speed
combinations per line at 0.8×, 1.0× or 1.15×. The first 144 cases cover the
six conditions in the second table. The remaining 36 insert 0.6 or 2.4 seconds
before the last word or 1.6 seconds near the middle. Word boundaries for the
edits come from the aligner being tested. They are approximate. The noise is
seeded Gaussian noise, which leaves competing speakers and room echo untested.

The simulation feeds Silero 32 ms frames in order. After six speech frames,
12 quiet frames trigger a check. The recognizer gets audio only up to that
check. The simulated stop uses measured CPU time and the next detected speech
frame to cancel stale decisions. The clean signal's energy provides the
evaluation endpoint. Over 220 checks on this host, warm English Whisper
small.en recognition took a median of 364 ms and the extra timing check
49 ms. The script uses a single decoding beam without word timestamps for
these checks. It keeps the app's normal transcription settings intact.

The next validation should use consenting English learners with different
accents, variable speaking speeds, quiet final consonants, false starts and
real microphones. Measure premature stops, the wait after the last word, and
how often learners need to press **Stop** or retry. These synthetic cases do
not estimate accuracy for an individual learner.
