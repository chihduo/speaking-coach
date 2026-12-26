# Practice modes

[The registry](../config/practice-modes.json) controls the Home cards and
the order of the tabs. The web build and the Python playlist service read the
same file. Rebuild the web client and restart the server after editing it.
Use public course metadata only. The file is bundled with the client.

## Add a playlist

1. Copy a playlist entry. Give it a unique, stable `id` using lowercase
   letters, numbers and hyphens, starting with a letter. Keep the keys
   `studio`, `daily`, `favorites`, `home` and `youtube` reserved.
   Changing an existing course ID disconnects its saved lessons from the tab.
2. Set `title`, `description`, `publisher` and `playlistId`. Use the value
   of the YouTube URL’s `list` parameter. An optional `firstLesson` is a
   video ID to suggest before any lessons have been opened.
3. Choose `studio` or `conversation` for the cover. To draw another cover,
   extend the cover choices in [practiceModes.ts](../src/practiceModes.ts)
   and [ModeCover.tsx](../src/ModeCover.tsx) and the registry test.
4. Choose how to split each video using the table below. Use
   `"enabled": false` to keep an entry out of Home, navigation and the
   server’s playlist lookup until it has been checked.
5. Enable the course in a development build. Run the [verification
   steps](../README.md#verification) and open `/#<id>` on loopback. Test one
   import you have permission to use. Check sentence boundaries, then change
   position and speed and switch to another course. Return via Home and
   reload. Confirm that each course kept its own place.

| Strategy | Suitable material | Practice behavior |
| --- | --- | --- |
| `sentences` | Podcasts, interviews and continuous speech | Retains every Studio transcript segment in order, including repetitions. Chapters organize the sidebar. |
| `demonstrations` | Guided repetition and pronunciation lessons | Groups demonstrations within chapters and offers alternate examples, explanation, looping and editing. Instructor comments require separate cue data. |

[prepareLesson](../src/exercises.ts) receives the caption or Whisper
transcript, timed words, duration and chapters. A specialized teaching
processor can return a different selection of lines and the matching course
metadata. Keep one exercise and one time range per line, with a valid
chapter index. Existing imports keep their saved ranges and local corrections.

Daily Practice includes an [offline starting list](../src/dailyCatalog.ts).
Other courses request their index on first open and cache it by mode.
`GET /api/playlists?module=<id>` accepts enabled course names and checks up
to 500 playlist entries. It returns video IDs, titles and durations.
Thumbnails load as their rows become visible. Starting a lesson imports
only that video. Older clients can still use the `/api/daily` routes.

## Candidate courses

| Course | Current status |
| --- | --- |
| [Shadowing Practice by English Teacher Claire](https://youtube.com/playlist?list=PLadPPSeVr0LJ_feBf1Kr-R0bFrLbteDTT) | Disabled. The demonstration strategy is a starting point. Check how the teacher introduces examples, repeats them and adds commentary before enabling it. |
| [How To… by BeeLikeNative](https://www.youtube.com/playlist?list=PLUAaYG4y3cyw) | Disabled. Uses the sentence strategy for continuous speech. |

The initial check loaded 26 teaching videos and 4 podcast episodes. A
temporary build used both live indexes with synthetic audio, video and timed
captions to test importing and resuming. This check did not assess the
quality of the actual captions, cuts or instructor comments.

## How resume works

- Studio keeps its selected script and the saved position in each script.
  Courses use `original.course.moduleId` and the source video ID. Older
  lessons without a module ID belong to Daily Practice. The serialized
  `daily` field still holds each lesson’s settings for compatibility.
- Home uses the last opened lesson in each course. The progress bar counts
  distinct recorded lines in the current script or lesson. Older Studio
  summaries without a recording date contribute to progress.
- Favorites stores review order, item position, playback settings and video
  offset alongside the practice library. Items refer to their original
  script and star. The review shares recordings with the source. Editing a
  script can move a saved occurrence and deleting a bookmark removes it from
  the queue. Suggested words can also be reviewed without a star.
- Optional device sync carries these checkpoints. The open view stays in
  the URL. Search fields, list filters and tab destinations use browser
  session storage. Applying a remote revision does not move the active
  device to another tab.
- `/#studio`, `/#daily`, `/#daily/<video-id>`, `/#favorites` and
  `/#favorites/review` can be bookmarked. The existing `/#youtube=<video-id>`
  link opens the Studio importer with a video selected.
