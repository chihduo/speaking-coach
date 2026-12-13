# Speaking Coach

Practice English from your own script, one sentence at a time. Listen to an AI
voice, record a take, and get one concrete suggestion for the next attempt.

> **Example** · “Are we still meeting at five?”
>
> Your timing matched the recording. The speaker's pitch rose on “five” and
> yours fell. Replay “at five” and try lifting your pitch through the vowel.

The goal is to help you imitate a reading in your own vocal range. Another
reading of the same sentence can be equally natural.

## Project status

This repository contains the design and development plan. The app is not
implemented yet.

- [Development plan](docs/development-plan.md) covers the practice loop, how feedback works, and tests for each milestone.
- [Provider options](docs/provider-options.md) explains the local choices, what each can measure, and how to add hosted services.
- [Example configuration](config/local.example.toml) describes the proposed defaults for the first working version.

## First build

Use a desktop browser and a Python service on the same computer. Generate the
reference with Kokoro, measure pitch and timing with Praat, and turn reliable
differences into coaching cues with local rules. Add local Whisper transcription
when the app needs to identify individual words.

After the initial downloads, practice must work offline on a CPU with no account,
API key, or usage fees. A hosted voice, pronunciation service, or writing model
can be selected independently later. Recordings stay in memory by default.
