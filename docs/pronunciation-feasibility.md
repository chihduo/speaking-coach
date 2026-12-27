# English pronunciation feedback in Speaking Coach

The original feasibility study and the later word selection comparison used
the same test corpus. The studio now uses the grade approach described below.

## Word grades in the studio

For US voices, the studio ranks eligible words by Pronunciada 1.3.1’s
unrounded `WordResult.score`. Multiplying by ten puts the estimate on the
expert rating scale. A grade below 6.8 triggers at most one suggestion.
A learner can still select any scored word. Playback uses separate reference
and take timings with 45 ms of padding on each side.

### Sound and stress feedback

For each eligible word, the studio calls Pronunciada’s
[contrast check](https://github.com/moglearn/pronunciada/blob/main/docs/CONTRAST.md)
at each sound position with the alternative left open. It displays the US
English target in the Expected row. The Detected row uses the alternative
when the model’s conditional probability for the target is at most 0.10,
and the target when it is at least 0.90. For intermediate values the
[probable-match rule](ipa-study.md) can show the target with a dotted
underline. It uses the individual phone score and, optionally, a separate
Wav2Vec2 check on the private Spark. Missing evidence and unresolved
comparisons keep a question mark. A two-candidate comparison cannot
establish the exact sound among all possibilities.

The grade recommendation takes priority. If there is none, the app previews
the first word with a possible contrast, then falls back to the first scored
word. Within a word, the lowest graded sound with a contrast gets the first
tip. If there is no contrast, the lowest graded sound gets the first tip.
Selecting another sound shows its articulation cue and any applicable drill.

For words with a single primary stress among several syllables, a large dot
marks that syllable. The app shows its IPA when the sound times are available.
It suggests practicing emphasis when the estimated match is at most 0.20
and reports a close match at 0.80 or higher. These settings still need
validation with human learners.

### Sentence scores and practice guidance

The report uses Pronunciada’s continuous accuracy, fluency, prosodic and
total scores scaled to ten, plus completeness scaled to 100%. Unavailable
measurements stay blank. A word is a possible omission only when the model
marks it omitted and it has a known pronunciation.

For each aligned word, the browser measures duration before playback padding,
median pitch from at least three voiced contour points, and mean-square
signal level in dB for words at least 65 ms long. It centers level on the
median of at least three words measurable in both clips. That removes
a constant gain difference between microphones. A boundary gap is compared
only when both neighboring words were aligned in both recordings.

Initial practice thresholds are 85 ms and 28% for duration, 4 dB for level
and 2.5 semitones for pitch. A pause of at least 300 ms that differs by
240 ms or more takes priority. These are coaching heuristics for matching
a particular example. They do not change any model grades or establish that
another reading is wrong.

The personal profile counts only confident two-way sound estimates. Each
expected/detected pair has an occurrence count and a count of distinct takes
containing the pair. Repeated differences are ranked by number of takes,
then by the share of that expected sound’s clear estimates. The aggregate profile
saves counts and IPA labels when the learner opts in. Each sentence’s latest
take also keeps its own pronunciation report in this browser.

### Word selection results

In the follow-up comparison, 14,227 words in 2,240 recordings from the
[SpeechOcean762 test split](https://huggingface.co/datasets/mispeech/speechocean762/tree/06385584fad212b26134c656fdd3ccf9f093f33e/data)
were eligible for both Pronunciada and OpenPronounce distilled. Exclusions
covered mismatched word sequences, retry or alignment warnings, omissions
and guessed words from either model. There were 837 expert ratings of 1–6.

For each recording, choose the lowest eligible word under each measure.
Sort those candidates from lowest to highest, then count matches with expert
ratings of 1–6 at equal suggestion counts.

| Ranking measure | Matches among 200 | Matches among 400 |
| --- | ---: | ---: |
| Pronunciada pass probability (`prob`) | 120 (60%) | 199 (49.8%) |
| Pronunciada word grade (`score`) | 151 (75.5%) | 240 (60%) |

The 6.8 cutoff produced those 200 grade suggestions on the shared set.
It was chosen after seeing the results. Live precision can differ, especially
with different speakers or recording conditions. The app only runs Pronunciada.
It also skips unreliable word timings and withholds tips if less than half the
words are usable or, with at least three usable words, a majority score below
6. These checks help when the learner speaks a different sentence. The study
assessed word selection. The accuracy and usefulness of individual sound
cues still need evaluation with learners.

## Original feasibility study, 13 December 2026

### Recommendation

Start with an optional **Practice this word** action for US English. Let the
learner pick a word or accept one suggested by the coach. Play the same short
phrase from the reference and the take. Give one tip for the target sound,
then let the learner retry it in the sentence. Keep pitch and pacing feedback
available even if the word analysis fails.

For example, for **think**, let the learner play **think** and **sink** and try
the first sound separately. A possible cue is “Rest the tip of your tongue
lightly between your front teeth. Let air flow gently without using your voice.
Try ‘think’, then ‘I think so’.” This teaches the target without asserting
which sound the learner produced. See [BBC Learning English on /θ/](https://downloads.bbc.co.uk/learningenglish/features/the_pronunciation_lounge/pron_lounge_episode__13_transcript.pdf).

### Local experiment

I tested [Pronunciada 1.3.1](https://pypi.org/project/pronunciada/1.3.1/) in
a temporary environment on the coach host. It takes the sentence and the
recording, aligns them and estimates how acceptable the words and sounds are.
The [English dictionary](https://github.com/moglearn/pronunciada/blob/main/pronunciada/text/en.py)
targets US English. Validate British English separately before offering
automatic corrections for the UK voices.

#### How reliable would a suggested word be?

I scored the full [SpeechOcean762 test split](https://huggingface.co/datasets/mispeech/speechocean762/tree/06385584fad212b26134c656fdd3ccf9f093f33e/data)
from Zhang et al. It has 2,500 recordings from 125 speakers. Five experts
rated the speech. The corpus contains adults and children who speak Mandarin
as their first language. It cannot predict results for a particular learner.
The model developers [used the training split and evaluated earlier versions on this benchmark](https://github.com/moglearn/pronunciada/blob/main/results/SCOREBOARD.md).

For this check, an expert word accuracy rating of 1–6 counted as an issue,
7–10 as acceptable and 0 as no speech, following the
[corpus rubric](https://github.com/jimbozhang/speechocean762#word-level).
Of 15,967 words, 15,957 matched the model's word sequence. I excluded one
sentence with a different token count or sequence. There were 1,268 issues
among the matched words.

I suppressed prompts on three takes marked for retry and ignored words marked
omitted. For each other take I selected the word with the lowest acceptance
estimate, showing it only if it fell below the cutoff.

| Cutoff | Suggestions | Matched expert issues | Share of suggestions supported | Share of all issues found |
| --- | ---: | ---: | ---: | ---: |
| 0.50 | 775 | 364 | 47.0% | 28.7% |
| 0.20 | 400 | 233 | 58.3% | 18.4% |
| 0.05 | 182 | 130 | 71.4% | 10.3% |
| 0.02 | 95 | 79 | 83.2% | 6.2% |

The last two cutoffs were explored after the first results. They need fresh
validation. Limiting the app to one tip also limits how many issues it can
find. At 0.20, allowing every flagged word raised coverage to 347 of 1,268
issues, with 579 suggestions. These figures measure word selection. They
cannot establish whether the coach identified the exact sound or gave a
useful correction.

#### Can it distinguish two sounds?

I synthesized “Please say the word ___ again” at normal speed with all five
Kokoro voices. For each pair I scored both versions against the first word.
The pairs were think/sink, ship/sheep, right/light, vest/west, fan/van,
three/tree, seat/sit and rice/rise.

With the target position and competing sound specified, the
[two-sound check](https://github.com/moglearn/pronunciada/blob/main/docs/CONTRAST.md)
favored the generated sound in all 80 controlled clips. The general word
estimate fell below 0.50 for only 11 of the 40 substitutions and none of the
40 unchanged targets.

Real speech gave a different result. On **think**, the check favored /s/
over /θ/ in 10 of 28 examples where experts gave the initial sound full
marks. Across the six initial sound comparisons tested on learner speech,
only five eligible examples had the specific substitution marked by experts.
That is too few to estimate how often a genuine substitution will be found.
Keep sound comparisons available for intentional drills. Avoid automatically
telling learners they said a specific different word.

### Speed and reproduction

The host used an AMD Ryzen 9 9950X3D, Python 3.12.3, ONNX Runtime 1.32.0 and
the 52 MB ZIPA model. With the model downloaded, initialization took 354 ms.
I used the first 31 clips lasting 3–10 seconds in file order, with the first
as warmup. The 30 timed clips lasted 3.02–5.57 seconds.

| Local processing | Median | 95th percentile |
| --- | ---: | ---: |
| Score a take | 47.1 ms | 65.3 ms |
| Find boundaries for replay | 72.2 ms | 101.1 ms |
| Both passes combined | 119.5 ms | 166.4 ms |

These times exclude browser capture, upload, reference preparation and UI
rendering. I used the public model and public or generated audio only.

To repeat the measurements, decode the test WAV bytes as mono float32 at
16 kHz. Use `Scorer("en", precision="q4", threads=4, cache_size=0)` for
timing, default strictness, and the lowercase prompt. Call `score` then
`timings` on the same samples. The corpus pass used three workers with two
threads each. Match word text after case folding and normalizing apostrophes.
Use `audio["retry_recommended"]`, `word.omitted` and `word.prob` for selection.
For **think**, call `result.contrast(word_index, 0, against="s")` when
the target starts with /θ/. A value of `prob` below 0.5 favors /s/.

## Original integration notes

- Add the sentence and voice ID to the take analysis when pronunciation is
  enabled. The original request had audio and pitch summaries only. Match the
  selected voice to its locale. Keep the provider optional, provision the
  model at setup, disable cross-session caching on the host and process takes in memory.
- Prepare [word replay ranges](https://github.com/moglearn/pronunciada/blob/main/docs/TIMINGS.md)
  once for each reference. For a take, get ranges when needed and keep the
  original audio clock so trimming does not shift the highlighted word.
  Fall back to a phrase or the whole sentence if alignment is uncertain.
- Test guidance on fresh human examples, including natural reductions, valid
  accent variants, skipped words, repeated words and background noise. Check
  whether the cue helps on the next attempt. Avoid issuing a percentage grade.
- A future opt-in [Azure Pronunciation Assessment](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment)
  adapter could return word and phoneme scores and candidate US English sounds.
  It would send the sentence and recording to Microsoft and incur
  [usage charges](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/pronunciation-assessment-tool#pricing).
  Apply the existing [provider safeguards](provider-options.md#adding-a-provider).
  No hosted assessment service was tested.
