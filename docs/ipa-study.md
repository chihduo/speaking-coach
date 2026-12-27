# How often can we resolve an uncertain sound?

The updated coach shows **probable matches** with a dotted underline. On the
public learner recordings below, this resolved 46.4% of the question marks.
The local check accounted for 3,828 of the 4,286 additional estimates. The
optional Spark check contributed another 458. It is off by default because
the second model needs the complete recording and often leaves the result
unchanged.

In a [public test example](https://huggingface.co/datasets/mispeech/speechocean762),
the local rule supplied a probable /aɪ/ in *five*. The Spark added /v/.
Selecting the final sound shows the evidence and a practice cue.

![The word five with dotted underlines for the vowel and the final v, with the Spark explanation open](screenshots/ipa-probable.png)

## What changed

1. Keep the current [Pronunciada contrast](https://github.com/moglearn/pronunciada/blob/main/docs/CONTRAST.md)
   decisions. A conditional target probability at least 0.90 displays the
   target. A value at most 0.10 displays the competing sound. Missing
   timing, a failed comparison or an invalid pair stays **?**.
2. In the undecided range, mark a **probable** target if its individual
   phone score is at least 0.85 and the comparison favors the target or
   ties (at least 0.50). The phone score estimates pronunciation quality.
   It is separate from the two-sound comparison and the whole-word grade.
3. For remaining comparisons with phone scores of at least 0.80, the
   browser can opt in to a second opinion. The host sends the finished
   recording to [Wav2Vec2](https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft/tree/ae45363bf3413b374fecd9dc8bc1df0e24c3b7f4)
   on the private Spark. The decoder hears the audio without seeing the
   prompt. Take the peak of each greedy nonblank CTC token run. Match a
   peak to a local phone center only if they are each other's unique
   nearest neighbor within 60 ms. Ignore zero-length phone timings, which
   can overlap a neighbor. A probable match requires the target
   symbol and peak softmax at least 0.50. Ignore a terminal IPA length
   mark and allow dark and light L to match. Peak softmax only selects
   candidates. It does not measure the likelihood of correct pronunciation.
4. Leave the rest as **?**. In particular, avoid guessing a new alternative
   sound from these ambiguous comparisons. A probable match leaves the
   underlying detected field empty. It cannot affect grades, error counts,
   stress, drill selection or word alignment.

## Test results

We chose the conditions on the training partition of
[SpeechOcean762](https://huggingface.co/datasets/mispeech/speechocean762)
and then evaluated them on its separate test partition. The local model
also used the training partition in its own development. The test corpus
has previously been used for the app's [word ranking study](pronunciation-feasibility.md).
These measurements concern a new sound display rule.

Of 2,500 test recordings from 125 speakers, 2,481 passed the app's existing
audio and alignment checks. A word is marked uncertain when it contains
at least one unresolved phone.

| Display rule | Unclear sounds out of 47,052 | Marked words out of 15,671 |
| --- | ---: | ---: |
| Previous display | 9,245 (19.6%) | 6,058 (38.7%) |
| Local probable matches | 5,417 (11.5%) | 3,905 (24.9%) |
| Local and Spark probable matches | 4,959 (10.5%) | 3,620 (23.1%) |

523 of the original unclear sounds lacked usable comparison evidence. The
app would have sent 1,353 of the 2,481 eligible takes to the Spark with
the option enabled. The offline experiment processed all public recordings
on both machines to support comparisons. It used no personal recordings.

Replaying all 2,500 test clips through the integrated assessment code with
the stored public model outputs reproduced these counts. Every eligible
word retained its original grade. All prior clear detections stayed the same.

### How reliable are the additional matches?

Five experts rated individual sounds from 0 to 2. We report how many newly
displayed targets received an average of at least 1.6, a study threshold
for strong support. A 1 can indicate a correct but heavily accented sound.
We also count all full marks and all annotations of mispronunciation.

| Previously unclear phones shown as targets | Shown | Comparable | Full marks | At least 1.6 | Marked errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lower the target threshold to 0.60 alone | 4,594 | 3,395 | 2,482 | 3,043 (89.6%) | 107 |
| Local score at least 0.80 and contrast at least 0.50 | 4,375 | 3,275 | 2,607 | 3,093 (94.4%) | 23 |
| Selected local rule | 3,828 | 2,878 | 2,370 | 2,749 (95.5%) | 13 |
| All remaining candidates before a Spark check | 2,397 | 1,860 | 1,337 | 1,705 (91.7%) | 25 |
| Extra matches supported by Spark | 458 | 367 | 289 | 349 (95.1%) | 1 |
| Selected local rule and Spark | 4,286 | 3,245 | 2,659 | 3,098 (95.5%) | 14 |

For comparison, require equal sentence word counts, aligned word text and
an identical target phone sequence after mapping ARPAbet to IPA, ignoring
stress digits and merging the two AH, ER and L variants. This excludes
1,041 of the 4,286 additional estimates, including 91 of the Spark estimates.
Ratings for these excluded positions cannot be inferred.

The corpus does not transcribe every sound. For a narrower identity check,
use full marks as evidence for the canonical sound and use separately named
substitutions where experts supplied one. Of 2,667 such positions among the
new estimates, 2,659 agreed and eight contradicted the proposed identity.
One of the eight contradictions was a Spark estimate. This subset heavily
favors clean speech. The 95.5% above describes expert **ratings** among
comparable positions. Neither measure establishes exact IPA accuracy in
natural conversation or on an individual learner's voice.

### Reproduce the comparison

Use a fresh checkout with the normal Python dependencies and local model,
plus the [Spark sound worker](spark.md#optional-phoneme-worker) and SSH
configuration. These steps keep the analysis library, public data and
intermediate files under the ignored models directory. The Spark step
resumes existing peak files. Use a fresh study directory for another model.

```sh
set -e
dir=models/ipa-study
mkdir -p "$dir"
.venv/bin/python -m pip install --no-deps --target "$dir/.lib" pyarrow==20.0.0
source_url=https://huggingface.co/datasets/mispeech/speechocean762/resolve/06385584fad212b26134c656fdd3ccf9f093f33e/data
for split in train test; do
  curl -fL --retry 4 -o "$dir/$split.parquet" "$source_url/$split-00000-of-00001.parquet"
done
echo "b06fe00f49d2c02c7239677714c68502706e914e029bc01d8e8c6c52416326a7  $dir/train.parquet" | sha256sum -c -
echo "c951056c8bbc52f776b571c0d02f46b6753f49774a8526f130fcf89400736e98  $dir/test.parquet" | sha256sum -c -
export PYTHONPATH="$dir/.lib:." OPENBLAS_NUM_THREADS=1 HF_HUB_OFFLINE=1
.venv/bin/python -m tools.benchmark_ipa local
.venv/bin/python -m tools.benchmark_ipa spark
.venv/bin/python -m tools.benchmark_ipa report
```

The baseline uses Pronunciada 1.3.1 with its Q4 English backbone. The Spark
runs one normalized, mono 16 kHz clip at a time in bfloat16 on the GB10.
Inspect the [measurement script](../tools/benchmark_ipa.py) and the
[shared matching rules](../coach/phonemes.py) for details.
