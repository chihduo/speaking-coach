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
2. Set `title`, `shortTitle` for narrow tab bars, `description` and
   `publisher`. Supply an ordered `playlists` array. Each object needs an
   `id` from the YouTube URL’s `list` parameter and a `title` for the source
   link. The optional `firstLesson` is a video ID to suggest before the
   learner opens any lessons.
3. Choose `studio`, `conversation`, `classroom` or `podcast` for the cover.
   To draw another cover, extend [practiceModes.ts](../src/practiceModes.ts),
   [ModeCover.tsx](../src/ModeCover.tsx), the icon map in
   [Home.tsx](../src/Home.tsx) and the registry test. Add help under the
   course title in [SectionHelp.tsx](../src/SectionHelp.tsx).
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
| `shadowing` | Repeat-after-me lessons with short replies | Looks for nearby repetitions of complete phrases, including a repeat split by punctuation. Also matches longer examples within the timed words. |
| `demonstrations` | Guided repetition and pronunciation lessons | Groups demonstrations within chapters and offers alternate examples, explanation, looping and editing. Instructor comments require separate cue data. |

[prepareLesson](../src/exercises.ts) receives the caption or Whisper
transcript, timed words, duration and chapters. A specialized teaching
processor can return a different selection of lines and the matching course
metadata. Keep one exercise and one time range per line, with a valid
chapter index. Existing imports keep their saved ranges and local corrections.

## Catalogs and refresh

Daily Practice has a [starting list](../src/dailyCatalog.ts). Claire and
English Podcast use [bundled catalogs](../src/courseCatalogs.json). These
contain public video IDs, titles and durations only. To ship a list with a
new course, use the course ID as the key in the bundled catalogs and the
array from `GET /api/playlists?module=<id>` as its value. A course without
a bundled catalog requests its list on first open.

The server accepts enabled module IDs only. It checks up to 500 entries
per playlist, in registry order. When the same video appears several times,
the first occurrence supplies its position and title. An unavailable source
fails the whole refresh so the last complete list remains in the browser.
Saved lessons remain accessible even if a refresh drops their video IDs.
Thumbnails load as their rows become visible. Starting a lesson imports
only that video. Older clients can still use the `/api/daily` routes.

| Course | Sources and processing |
| --- | --- |
| Daily Practice | [Interactive English](https://www.youtube.com/playlist?list=PL22PlEs4C28OQqfekW9KaLA454EI54JUZ) uses `demonstrations` with a separate instructor comment index. |
| Claire's Shadowing Practice | [English Teacher Claire](https://www.youtube.com/playlist?list=PLadPPSeVr0LJ_feBf1Kr-R0bFrLbteDTT) uses `shadowing` with chapter context and editable examples. The starting catalog contains 26 lessons. |
| English Podcast | BeeLikeNative’s [English Podcast](https://www.youtube.com/playlist?list=PLbBGtioDdd3U) followed by [How To…](https://www.youtube.com/playlist?list=PLUAaYG4y3cyw) uses `sentences`. The starting catalog contains nine episodes. |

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
- Bookmark `/#studio`, `/#daily`, `/#claire`, `/#podcasts`, `/#favorites`
  or `/#favorites/review`. A course lesson uses `/#<module-id>/<video-id>`.
  The existing `/#youtube=<video-id>` link opens the Studio importer with a video selected.
