# Provider options

## Local prototype

Use one local tool for each task. A cloud service with a free allowance still
requires network access and may incur charges. The default path has no metered
services. Downloads, storage, and CPU time are the main local costs.

| Task | Local choice | When to reconsider |
| --- | --- | --- |
| Read the script | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) in Python. Use the generated audio for both playback and analysis. | Try [Kokoro in JavaScript](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) if removing the local service becomes important. |
| Measure intonation | [Praat](https://praat.org/manual/how_to_choose_a_pitch_analysis_method.html) through [Parselmouth](https://parselmouth.readthedocs.io/en/stable/). Inspect the pitch track and voicing gaps. | Benchmark a browser pitch tracker if device setup or latency limits adoption. Keep the same test clips. |
| Identify words | [faster-whisper](https://github.com/SYSTRAN/faster-whisper) runs [Whisper small.en](https://huggingface.co/Systran/faster-whisper-small.en) locally on CPU for imports. Pronunciada aligns the reviewed sentence for word replay. | Compare models on accents, background noise and recordings with multiple speakers. |
| Assess pronunciation | [Pronunciada](https://pypi.org/project/pronunciada/1.3.1/) with the local Q4 model. Rank US English words by continuous grade, compare sounds in IPA, show word stress and align both clips for replay. | Test broader accent support and validate sound suggestions with human listeners before expanding. |
| Explain a difference | Local rules select one cue from measured evidence. | The optional private Spark expands a selected cue into a drill. The app keeps cue selection and all scoring local. |

To compare voices before installing anything, try the [Kokoro demo](https://huggingface.co/spaces/webml-community/kokoro-web)
and the [Azure Voice Gallery](https://aka.ms/speechstudio/voicegallery) with the same public sample sentence.
Use a question and a statement to hear how the endings differ.

For the first setup, record the selected runtime, model and voice versions,
checksums, sources, and license notices. Check redistribution terms separately
for code, weights, voice files, and phonemizers before packaging them.

## Optional hosted services

The local build works without any of these services. Check availability, prices,
and data handling before enabling one.

| Capability | Candidate | Data the app would send | Benefit and constraint |
| --- | --- | --- | --- |
| Voice | [Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/get-started-text-to-speech) or [ElevenLabs](https://elevenlabs.io/docs/overview/capabilities/text-to-speech) | Current sentence, voice and speaking settings | More voice choices. Save the exact returned clip for the session so retries share a target. No microphone audio is needed. |
| Pronunciation | [Azure Pronunciation Assessment](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment) | One take, matching script sentence and locale | Word and sound accuracy. Microsoft documents US English prosody as a [separately priced feature](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/pronunciation-assessment-tool#pricing). Continue measuring the two pitch contours locally. |
| Coaching language | [OpenAI API](https://developers.openai.com/api/docs/quickstart) or another text model | Selected cue, supported measurements, and only the relevant words if needed | Rephrase a cue or propose a drill. Reject unsupported claims and retain the local wording on failure. No raw audio is needed. |

For example, choosing a hosted voice should still leave recording, analysis,
and feedback on the learner's device. Choosing hosted pronunciation separately
would require permission to send the recording.

## Framework design

The [Python service](../coach/providers.py) implements speech synthesis, transcription, acoustic analysis, pronunciation and coaching. The registry uses capability and provider ID. Read
the selected IDs from the [local profile](../config/local.example.toml) at
startup. Construct only the enabled adapters. Keep vendor SDKs and response
formats inside the adapters. The session code sees these contracts.

| Capability | Input | Result |
| --- | --- | --- |
| `voice` | Sentence, locale, voice ID, rate | Audio samples, sample rate, optional word times, reference ID |
| `acoustics` | One decoded clip | Time, voiced F0, energy, pause intervals, quality flags |
| `transcription` | One 16 kHz mono English audio chunk | Recognized words with start and end times relative to the chunk |
| `pronunciation` | Reference or take, sample rate and known script for a supported locale | Word times on both clips. For a take, status, optional word grades out of 10, IPA comparisons, articulation tips, stress and a suggested word index |
| `coach` | Selected finding and supporting measurements | One suggestion and an optional replay span |
| [Spark phonemes](spark.md#optional-phoneme-worker) | A finished 16 kHz take with eligible unclear sounds after the owner opts in | Time-stamped phoneme peaks to check probable matches. Grades stay local. |
| [Private Spark](spark.md) | One line, its existing cue and target, context and recurrence counts, on request | An explanation, warm-up, three practice sentences and a listening check |

Use seconds from the start of the original clip for all time spans, matching the Web Audio playback clock.
Keep the trim offset for mapping analysis back to playback. When multiple providers become available, include provider, model version, and locale with results. Represent unavailable features as
missing. A missing score is distinct from a score of zero.

The comparison code owns pitch normalization, time alignment, reliability
checks, and cue selection. A provider cannot change those rules. The interface
displays available capabilities and hides unsupported controls. A change of
voice or measurement method starts a new comparison series.

## Adding a provider

1. Declare its ID, capabilities, locales, network use, data fields, and cost
   units. Implement the appropriate contract and isolate optional dependencies
   so the free installation still works.
2. Require explicit cloud enablement, selection of the provider and task, and
   consent for the data sent. Keep credentials in the service environment.
   A configured key alone must never activate a service.
3. Check a session budget before a billable request. Reserve a conservative
   upper cost bound including any concurrent requests. If the price or bound is
   unknown, skip the request. Show estimated usage and avoid automatic retries.
4. On missing credentials, timeout, rate limit, or exhausted budget, explain
   what failed. Keep existing local results. Offer a local voice as a fresh
   reference when needed. Never reroute a recording to another cloud provider.
5. Run the same contract tests against local adapters and fake hosted responses.
   Verify the outgoing field list, disabled mode, zero budget, unsupported
   locale, and error paths. Run ordinary tests without keys or billable calls.
