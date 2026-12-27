# Speaking Coach

Practice English one sentence at a time. Listen to an example, record yourself,
then compare the two voices and pick one change to try. You can use a local AI
voice, an audio or video file, or a YouTube lesson. The speech models run on
your computer or private host without a paid service or API key.

[Run locally](#run-locally) · [Practice](#practice) · [Daily Practice](#daily-practice) · [Claire and English Podcast](#claire-and-english-podcast) · [Import a lesson](#practice-with-original-audio) · [Pitch](#pitch-overview) · [Pronunciation](#pronunciation) · [Report](#practice-report) · [Playback](#playback-controls) · [Device sync](#continue-on-a-phone) · [All screenshots](docs/screenshots)

![Home with Shadowing Studio, Daily Practice, Claire's Lessons, English Podcast and My favorites](docs/screenshots/home.png)

## Home

Open **Home** to see your current script, lesson and review queue side by side.
Choose **Continue** on the relevant card or use the tabs to switch modes.
The progress bars count distinct sentences or exercises with a recording.
Moving to a later sentence changes your position without marking skipped lines
as practiced. In the example above, the studio is on sentence 39 of a podcast
and Daily Practice is on exercise 22 of Lesson 02.

| Mode | Direct link | What you can resume |
| --- | --- | --- |
| Shadowing Studio | `/#studio` | Your script or imported media, sentence, video position, voice and playback settings. **Browse scripts** jumps to the library. |
| Daily Practice | `/#daily` | **Continue** on Home reopens your most recent lesson at the saved exercise. **All lessons** opens the course list. Each lesson keeps its own playback settings. |
| Claire's Lessons | `/#claire` | Repeat Claire’s examples, try another demonstration or return to a saved exercise. |
| English Podcast | `/#podcasts` | Continue the last episode across two BeeLikeNative playlists. Each episode also remembers its own sentence and video position. |
| My favorites | `/#favorites` | **Continue review** restores the saved phrase or word queue, including shuffled order, the current item and playback settings. **View favorites** opens the shared list. |

The tabs remember the last view of each mode in this browser tab. Select
the active course or review tab again to see its list. Back and Forward
work between views. Reloading an open lesson keeps it open. If that lesson
has been removed, its course list opens instead. Switching modes stops
playback and preserves your place in a video.

[See Home on a phone](docs/screenshots/home-phone.png) · [Add another course](docs/practice-modes.md)

## Practice

Open **Shadowing Studio** for the script library and original audio imports.

![Shadowing Studio with the mode tabs, Original audio and New script](docs/screenshots/studio.png)

Select the circled **?** beside a heading for an explanation and a practice
tip for that section. Opening help pauses playback. Close it with **×**, Esc
or a tap outside the popup, then press **Resume** to keep listening.
The **?** at the right of the top bar opens **How to practice**, the full guide.

1. Open **University classroom** to try the first sentence, choose **New script**
   to paste your own text, or select **Original audio** to follow a speaker.
2. Press **Listen** beside **Record** to hear the sentence. With video,
   you can also use **Play** below the picture. Notice which syllable the
   speaker holds or stresses.
3. Press **Record**, allow microphone access, repeat the line and press **Stop**.
   For hands-free stopping, turn on [auto-stop in Settings](#recording-settings).
   Each take has a 45-second limit.
4. In **My recording**, press **Recorded** to hear yourself or **Reference** to hear
   the speaker. Use **Together** to listen for differences in timing.
5. Choose one suggestion under **Report**, then press **Retry**. Use the arrows
   beside the sentence to move on when you're ready.

The pronunciation and pitch examples use sentence 39 of *Talking about
Hobbies*. Select *surfing* to compare the last word with the speaker’s version.

![Sentence 39 of 107 with navigation arrows and the word surfing selected](docs/screenshots/practice-sentence.png)

After a take, **Reference** in **My recording** replaces **Listen** for that
sentence. Press **Recorded** or **Reference** again to pause or resume that
voice. **Together** plays both voices at once. Press it again to stop both.
Drag the orange slider to find a word in your recording, or use the circular
arrow to replay it from the beginning. Press **Retry** to record a new take.

The app saves a speech start point for each voice alongside the original
audio. **Recorded**, **Reference**, **Together** and **Play both** skip the quiet
lead-in, leaving up to 10 milliseconds before the detected sound to protect
soft consonants. The app skips isolated noises before the first word and
keeps pauses inside the sentence. Older takes get updated start points when
you open them, without changing the original audio or score history. If a
saved pause may have been part of the skipped opening, the timing panel
marks it **Uncertain**.

You can switch to the video or compare a word and then resume your recording
where you left off. The recording position resets when you change sentences,
replace the take or reload the page. The slider follows the trimmed audio.

![My recording with Recorded, Reference, Together and Retry, a replay arrow and volume at 150%](docs/screenshots/recording-controls.png)

- Set the example speed from **0.7× to 1.2×**. For imported audio, the app
  preserves pitch and recalculates the word timings.
- Use **My volume** in **My recording** to boost your recording from **100% to
  400%**. For video lessons, **Video volume** beside the speed selector
  adjusts the original speaker independently. Both controls work during
  playback and comparisons. Saved audio and scores stay unchanged.

### Recording settings

Open **Settings** using the gear in the navigation bar. Turn on
**Auto-stop recording**, choose a mode and press **Save settings**. It starts
off. This choice stays in the current browser for all practice, including
Daily Practice. Each device and site address has its own recording preference.

<img src="docs/screenshots/recording-settings.png" alt="Settings with Smart auto-stop and Live transcript enabled, the Silence option and playback and pitch controls" width="420">

- **Smart** checks the spoken words and final sound after 0.4 seconds of
  quiet. It stops once the ending is confirmed and at least 0.8 seconds of
  quiet have passed. Otherwise it allows three seconds of quiet. The result
  shows why the microphone stopped and how long the pause lasted. Scoring
  happens afterward.
- **Live transcript** is optional in Smart mode. Turn it on and press **Save
  settings** to see the words Whisper hears as you speak. The first reading
  can be incomplete. Words update roughly once a second on short phrases and
  may change. **Possible ending** means the words look close. **Ending
  detected** means the pause and final sound also passed the check. With the
  switch off, Smart checks words only at pauses.
- **Heard** preserves Whisper’s wording and highlights differences using the
  same comparison as Smart. English number words and their digit forms count
  as a match, including “two” and “2”, “twenty-one” and “21”, and “one point
  five” and “1.5”. A different value still appears highlighted.
- **Silence** waits for a pause of 0.8, 1.2, 2, 3 or 4 seconds after it hears
  activity. It uses the microphone level in your browser. Background sounds
  can start or reset the timer.

You can always press **Stop** or **R** to finish immediately. To think through
a long pause, choose **Keep recording**. This turns off auto-stop for that take
only. **Discard** or **Esc** drops the take. The usual 45-second limit applies
in every mode. Uploaded files are unaffected.

The same dialog lets you adjust recording and video playback volume and show
or hide words on the pitch chart. These preferences are separate for the studio,
the current course lesson and a Favorites review. They participate in
optional device sync. The Settings dialog shows which set you are changing.

#### Ending review

After a Smart stop, open **Ending review** under the transcript. It opens
automatically for the two warnings below. You can also press **Stop** during
the countdown to keep the completed check. Auto-stop decisions have no effect
on your pronunciation grade.

- **Pause not confirmed** means the mic level dropped, but the speech detector
  still picked up activity at the early check. **Quiet at check** counts the
  consecutive quiet frames at the end of that snapshot, up to six 32 ms
  frames (192 ms). The longer timer measures quiet in the browser. **Earlier
  preview** shows the last live reading. Smart skipped transcription and
  final sound timing for this pause. Leave a brief quiet beat after speaking
  and keep the microphone still.
- **Final sound unclear** means the words matched at the pause. The model
  couldn’t locate the final word or time its last sound reliably, or it
  placed the sound more than 60 ms past the estimated end of audible speech.
  The review shows the timing gap when available.

Check **Completed take** for the expected and estimated last sound in IPA.
If they match, keep the ending natural. For a possible difference or an
uncertain estimate, try the suggested sound and say the last few words
together. **Compare endings** plays the reference ending, then yours.
The early check and preview stay out of saved reports and sync.

In this generated example, the early timing estimate missed the cutoff
by 10 ms. The completed recording still matched the final /p/ in *stop*.

<img src="docs/screenshots/ending-review.png" alt="Ending review for I think we should stop. Words matched, pause confirmed, 70 ms timing gap, and a final /p/ in both versions." width="723">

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

![Practice scripts with two built-in scripts, two imported podcast episodes and Talking about Hobbies selected](docs/screenshots/practice-scripts.png)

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

### My favorites

Select the star beside a sentence number to bookmark a phrase, even before
you record it. Open **My favorites → Phrases** in the top bar to see saved
phrases from text scripts, imported recordings and videos. On phones, tap
the star and count. The count includes both phrases and word examples.

![My favorites with a source filter, score history and pitch comparison](docs/screenshots/favorites.png)

- Search the text or filter by source. Sort by **Recently bookmarked**,
  **Lowest score** (overall) or **Least recently practiced** (unrecorded first).
- Play **Reference** or **My recording** from the list. **History** shows
  attempt dates and scores, the latest pitch curves and a practice suggestion.
  Pronunciation uses accuracy. Rhythm uses prosody, which also covers stress
  and intonation. Changes compare consecutive takes at the same voice and speed.
- Select **Practice** on a phrase, or use **Practice all** or **Shuffle** for
  the filtered list. The arrows and ← → keys move through the chosen phrases
  across sources. Each opens with its last recorded voice and speed when
  available. **Exit favorites** returns to your previous script, sentence and
  video position.

Starting another review replaces the saved queue. Removing a bookmark
also removes it from the queue. Moving through a review leaves the Studio
sentence and course exercise in place.

Favorites use the original sentence's history and media. A retry replaces
the latest audio and full report and keeps earlier scores. Removing a star
keeps the history. If you edit a script, unchanged sentences keep their stars.
The app matches repeated lines in their order of appearance.

#### Favorite words

After recording a sentence with word feedback, tap an underlined word
and select the star in the popup. A right-click, long press or **Shift + F10**
opens the same popup. The word picker in **Pronunciation** also has a star
beside **Compare word**.

<img src="docs/screenshots/word-menu.png" alt="Popup for again with the word grade, star, expected and detected IPA, second-syllable stress and a tip for /ɛ/" width="384">

Open **My favorites → Words**. Each star saves the specific occurrence,
independently of the sentence star. Words with the same spelling share a card.
Choose an example to see the original sentence and its latest grade and IPA.
**My word** plays your recording. **Details** opens sound guidance and the
grade history. Word playback requires matching timings for that example.

![Saved word “don't” in its original sentence, with a possible /oʊ/ to /ɑ/ difference and three grades](docs/screenshots/word-favorites.png)

**Suggested words** uses the latest reports and available sound counts.
It flags a grade below 7, two consecutive grades below 8, recurring sound
substitutions or repeated stress differences. An uncertain sound alone does
not trigger a suggestion. Use the star to keep any example you want to revisit.

Search for a word or filter by source and expected IPA sound, then choose
**Practice**, **Practice all** or **Shuffle**. Record the full sentence for a
new grade on the highlighted word. A retry updates the original sentence's
recording and feedback. Removing a word star preserves its practice history.
**Clear history** keeps word bookmarks but removes the recordings and grades.

## Daily Practice

Open **Daily Practice** in the top bar, or the calendar icon on a phone.
You can bookmark the dashboard by adding `/#daily` to the site address.
It has a separate list for the [Interactive English course](https://www.youtube.com/playlist?list=PL22PlEs4C28OQqfekW9KaLA454EI54JUZ).
Your studio script, position and playback settings stay in place.

![Daily Practice dashboard with lesson filters and a Continue button for Lesson 02, with 20 of 39 exercises practiced](docs/screenshots/daily-practice.png)

1. Choose **Start lesson** for the suggested workout on your first visit or
   **Continue** to resume a lesson. You can also search for another lesson
   and select **Start**. The app imports only the selected video.
   Use videos you have permission to import. **Refresh playlist**
   checks YouTube for changes and keeps your saved lessons available.
2. Select an exercise. **Demonstration** restarts the selected example.
   **Loop** repeats it with a short pause. **Explanation** opens the surrounding
   chapter or a shorter excerpt for long chapters. Closing it returns you to
   the same exercise. On phones, **Exercises** jumps to the list.
3. Press **Record**, say the line and press **Stop**. Review the pitch, IPA
   and pronunciation feedback. You can star phrases and words in the same
   **My favorites** list you use in the studio.
4. Choose **All lessons** to browse the course or **Exit lesson** to return
   to Shadowing Studio. **Continue** resumes your last lesson. To bookmark
   a specific imported lesson, copy its address while it is open. A lesson link
   opens an existing import on that device and never starts a download.

![Exercise 11 in Daily Practice with the speaker's video, demonstration controls, instructor comments and recording playback](docs/screenshots/daily-lesson.png)

### Instructor's comments

![Lesson 02 comments on linking “get a few groceries”, reducing “going to” and clapping stressed beats](docs/screenshots/instructor-comments.png)

Choose a topic below the video to hear the instructor explain the current
phrase. **Play all** plays the related comments in order. **Show transcript**
shows the saved captions or Whisper text for the selected clip. Use the
arrow beside the heading to collapse the panel while you practice.

Use the video controls to pause, seek, restart or slow down an explanation.
**Space** pauses and resumes it. **Exercise** or **Esc** returns early.
When playback ends, your place in the sentence, speaking speed, recording
and scores are still there. Use **Explanation** for the surrounding lesson
when you want more context or a phrase has no matching comment.

The [comment index](src/instructorCues.json) covers the 21 videos in the
built-in playlist. It contains topic labels and original video times in
seconds. Each group pairs a list of exercise intervals with a list of
comment clips, each stored as `[start, end, title]`. More specific groups
come first. The app matches repeated demonstrations by time, so existing
imports work without downloading the lesson again. New videos added by
**Refresh playlist** need their own entries to show this panel.

### Progress and editing

Each exercise with a take counts once toward completion. The average uses
the latest available overall grade per exercise. **Review** finds lessons
where the latest overall grade is below 8 or a word grade is below 7.
Open a result to jump to the first such exercise. **Review mistakes** in
the lesson filters its list using the same thresholds.

The app uses chapter titles, English captions or local Whisper, and repeated
phrases to suggest exercises. It groups repeated demonstrations, keeps longer
variations separate, and falls back to transcript lines if it finds no clear
repetitions. Automatic text and timing can be wrong, especially with fast speech.

- **Edit** previews alternate examples and lets you correct the text and
  times. Saving a change resets only this exercise's recording and grades.
  Changing the text also removes its word bookmarks.
- **Full transcript** lets you search and play any line. Use **+** to add
  a missing exercise, including a line from an explanation. The trash
  button next to **+** removes just that transcript line. Exercises and
  instructor comments stay available.
- To remove an exercise, including one you added, open **Full transcript →
  Exercises** (**Practice** in English Podcast) and tap its trash button.
  The lesson skips the exercise and excludes it from
  progress. Keep at least one exercise in each lesson.
- In all three courses, **Full transcript → Removed** lets you restore
  a line or exercise in its original position. Removing an exercise keeps
  its recordings, scores and favorites.
- **Remove lesson** deletes the lesson, its media, bookmarks and practice
  history. Linked devices receive these changes through private sync.

All playlist courses prefer 720p and accept public lessons up to 65 minutes
and 512 MB. **Original audio** keeps its separate one-hour limit.

## Claire and English Podcast

Choose **Claire's Lessons** on Home, or **Claire** in the compact
tab bar, for [English Teacher Claire’s playlist](https://www.youtube.com/playlist?list=PLadPPSeVr0LJ_feBf1Kr-R0bFrLbteDTT).
The suggested first lesson is the conversational phrases video. You can
also start with the introductory lesson at the top of the list. The app
looks for repeated lines, including short replies. A single exchange can
produce several practice lines. Use **Loop** to shadow an example,
**Explanation** to hear the surrounding lesson and **Edit** to choose
another repetition or adjust timing. **Full transcript** lets you add any
line the automatic grouping missed.

Choose **English Podcast** or the compact **Podcast** tab for BeeLikeNative’s
[English Podcast](https://www.youtube.com/playlist?list=PLbBGtioDdd3U) and
[How To…](https://www.youtube.com/playlist?list=PLUAaYG4y3cyw) series. Both
appear in one searchable list, in that order. Each video appears once.
The player uses the Studio sentence boundaries and keeps repeated lines.
**Refresh playlists** checks both lists. If either source fails, your
previous list stays available.

Both courses import only the video you start. The app tries English captions
first and uses local Whisper when captions are unavailable. A long episode can
take a few minutes to prepare. You can switch between courses and return with
**Continue** on Home or **Resume** beside a saved lesson.

When you open a saved podcast, the app joins a short introduction such as
“For example,” to the clause that follows a brief pause. If you practiced
the second part, its original clip and scores remain available under
**Earlier clips** at the end of the list. The joined sentence gets its own
score when you record it. The app skips an unpracticed line in a pause only
when several words have zero duration and two local checks agree that the
surrounding words follow one another. Sentence numbers update automatically.
A lesson saved on a skipped line resumes at the next spoken sentence.

Select the pencil beside a podcast sentence number to **Edit sentence**. If the original Whisper transcript contains an unusually short
word, the app checks that part of the original audio again. Preview the clip
before accepting a suggestion. With a recording or word bookmark on that
line, **Practice corrected copy** adds a new line under **My exercises** and
keeps the original and its history. Otherwise, choose **Use suggestion** and
**Save changes**. Opening the editor leaves your saved text intact.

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

For new Whisper imports, each side of a cut includes two seconds of extra
audio. If the readings disagree near the cut, the app transcribes a short
clip across it to check the wording and sentence ending. It also checks
unusually short words in context. Removing or replacing one at this stage
requires two readings that agree between the same neighboring words.
These checks run on the speech host and can add a little time to imports.
YouTube captions use their own timing and skip the Whisper checks.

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
in seconds. Imported lines must be 0.2–45 seconds long, contain at most 480
characters and have no overlap. Automatic cuts keep up to 30 seconds of speech
together so you can still shadow the line at 0.7×.

When you reopen a podcast, the app rejoins clear continuations caused by the
old 230-character cutoff. It skips joins that would move or replace a saved
recording or bookmark.

- Place the cursor between words and select **Split**. The app uses nearby
  word times when available. If you changed the word count, check the cut by ear.
- Use **Merge next** to join fragments. After saving, **Original** in the
  player or **Edit** in the library reopens the transcript. Changing the
  words or times clears that lesson's practice history.

![Muted practice video showing the current position and the end of the sentence](docs/screenshots/muted-video.png)

The bar directly below the video plays the original soundtrack for the
selected sentence. The corner clock shows the time in the full video.
The slider shows elapsed time and duration within this sentence.

- Press **Play**, **Pause** or **Resume** in the same spot, or use Space.
  Drag the slider or jump five seconds in either direction. The controls
  stay within the sentence. **Restart sentence** starts it again immediately.
- If the speaker is quiet, use the speaker icon beside speed to raise
  **Video volume**. Start at **125%** and adjust while listening. Choose
  **100%** to return to the original level. The setting carries across videos.
- Changing speed keeps you on the same word. You can pause, record a take,
  listen to a word comparison, then press **Resume** under the video.
  The player under the pitch chart still controls the selected comparison.
- The app remembers the current sentence and paused position for each
  video, including when you reopen the lesson. Selecting a different sentence
  starts that line at the beginning. Playback stops at the end of the line.

The picture stays muted. It follows playback and seeking, gives you a
silent cue while recording and follows your timing during replay.

Pitch and rhythm use the original speaker. Pronunciation feedback uses the
reviewed text and a US English target. A transcript error or a different
accent can affect the result, so listen before deciding what to change.

## Review a take

![Quick links to Report, Pronunciation, Rhythm and stress, Profile and Pitch chart](docs/screenshots/quick-links.png)

The links below the recording controls take you to the relevant panels. Start with
**Pitch chart** to inspect a word or **Report** for a suggested exercise.
**Pronunciation** jumps straight to **Passage IPA** when sound comparisons
are available. **Rhythm & stress** and **Profile** appear when word analysis
is available.

### Pitch overview

![Pitch overview for lines 35 through 42 with both voices overlaid and line 39 outlined](docs/screenshots/pitch-overview.png)

The **green** reference curve appears as soon as the current sentence is
ready, before you press Play. Follow the moving cursor as you listen.
Recording adds your **orange** curve to the same chart.

The overview shows your latest take for each line at the current voice and
speed, newest first. Recording a line again moves its chart to the top.
The current sentence is highlighted. If you haven't recorded it yet, its
reference preview appears above the recordings. Choose **Show all** to
expand a long passage.

Look for a rise in one voice where the other falls. Select that point to open
[Pitch comparison](#pitch-comparison) at the same position without starting
playback. Press **Play** to hear the reference from there.

### Pronunciation

Tap an underlined word in the practice sentence to open its grade, expected
and detected IPA, stress and pronunciation tip. Tap **Expected** to hear the
reference word or **Detected** to hear your recording. **Compare word**
plays the reference followed by your take.

Close the popup with **×**, **Escape** or a tap outside to keep your place.
Choose **Passage IPA** to go to that exact occurrence in the full comparison,
even if the same word occurs twice.

![Pronunciation with surfing selected, a grade change from 8.1 to 9.2, Save word and Compare word](docs/screenshots/word-comparison.png)

#### Reading the IPA comparison

The International Phonetic Alphabet (IPA) represents speech sounds. Read
each word from **Expected** (the target) to **Detected** (the model's estimate).
In **Passage IPA**, tap either row to hear the reference word followed by
your take. Recorded sentences appear newest first, just like **Pitch
overview**. Retrying a sentence moves it to the top. Words stay in reading order.

![Passage IPA for line 39 with expected and detected sounds, question marks on uncertain words and surfing highlighted](docs/screenshots/passage-ipa.png)

- An orange underline marks a possible sound difference.
- A dotted underline in **Detected** marks a probable match to the target.
  Select that sound for details. It stays out of your sound counts.
- A raised **?** means at least one sound was uncertain. **?** in the
  Detected row marks its position. Uncertainty carries no extra grade penalty.
- A dash means sound feedback is missing. Word playback requires matching
  audio timings. A retry replaces that sentence's IPA entry.

For a second check on new takes, use **Settings → Recording → Check unclear
sounds on Spark** on the owner’s private HTTPS page and save. This is
off by default on each browser. It appears when the
[phoneme worker](docs/spark.md#optional-phoneme-worker) is configured.
If a sound qualifies, the app sends your full finished take to your private
Spark for an in-memory check. Grades stay the same. Saved takes retain their
original IPA. See the [comparison on learner speech](docs/ipa-study.md).

![Expected /sɝfɪŋ/ and detected /sɝvɪŋ/ for surfing, highlighting the difference between /f/ and /v/](docs/screenshots/sound-feedback.png)

Here, *surfing* earned a word grade of **9.2/10**. The model heard a
possible /v/ in place of /f/. Select **Compare word** to listen for a buzz.
Try alternating *van* and *fan*, then say *surfing* with steady airflow
and no buzz on the /f/.

<img src="docs/screenshots/word-stress.png" alt="Word stress marks /sɝ/ as the first of two syllables in surfing" width="277">

The IPA mark **ˈ** comes before the syllable to emphasize. Stress the
first syllable in *surfing* /ˈsɝfɪŋ/ and the second in *again* /əˈɡɛn/.
The large dot and syllable number also show the target when the exact
boundary is unclear. **Detected** shows **ˈ** only when the model is
confident you emphasized the target syllable. A missing mark can mean
the model was unsure. It cannot tell which other syllable you stressed.

## Practice report

![Sentence assessment for take 6 of sentence 39, with a 7.9 overall grade and 100% completeness](docs/screenshots/sentence-assessment.png)

For original audio and US voices, Pronunciada estimates **Overall**,
**Accuracy**, **Fluency** and **Prosody** out of ten. **Completeness** estimates
how much of the sentence was heard. The model predicts the overall grade
separately, so it can differ from the average of the other grades.

Changes compare the preceding take of the same sentence at the same voice
and speed. Completeness changes use percentage points. Poor audio or a weak
match to the script can leave some scores unavailable.

### For your next take

![Practice tips for /f/ in surfing and the duration of try, with buttons to hear each word](docs/screenshots/next-take.png)

Play one suggested example and change just that part on your next try.
Here, *try* lasted **295 ms** in the take and **585 ms** in the reference.
Select **Hear “try”**, listen for the stressed vowel and try holding it
a little longer in the full sentence. Check suggested omissions by ear too.
The model can miss a quickly spoken word.

### AI coach

With [private Spark coaching](docs/spark.md) enabled, open **Practice
report → AI coach** after a take. If the model could not reliably match
the sentence, try recording it again first.

1. Select a practice focus when the report offers more than one. Choose
   everyday conversation, teaching a class or an academic presentation.
2. Choose **Generate practice sentences**. Read the short explanation
   and try the warm-up. The three new sentences give you a way to practice
   the same point in different contexts.
3. **Practice in Studio** saves the three lines as an ordinary script.
   Listen, record and check the usual report. Existing lessons stay in
   your library. A saved drill follows your normal sync preferences.

![Academic presentation exercise generated for a synthetic English greeting](docs/screenshots/spark-exercise.png)

After saving a take, open **Home → Progress & daily plan**. The five-minute
plan picks a recurring sound difference across recent lines or a recent
practice cue. **Open original line** returns to the source for a retry.
You can use the plan even while the Spark is offline.

![Recent practice and a five-minute plan for matching the rhythm of a greeting](docs/screenshots/spark-plan.png)

The summary covers up to 60 recently practiced sentences. It counts
dated attempts by local day and charts the last week. For each line with
comparable scores it measures the change from the first scored attempt
to the latest take at the same speed and voice, then averages those changes.
Sound patterns count each line once per contrast, using the latest report
and skipping unclear estimates. Use these patterns to choose what to rehearse.

### Rhythm and stress

![Expanded Rhythm and stress panel with eight cues and paired timing, pitch and level measurements for the first five words](docs/screenshots/rhythm-stress.png)

Expand **Rhythm & stress** to compare each aligned word. The reference is
above your take. The rows show word length in milliseconds, pitch in
semitones and level in decibels. Pitch and level are relative to each voice.
A stress number identifies the syllable to emphasize. Select a word to hear
the comparison.

### Score history

![Score history showing the latest five of six takes, with the overall grade rising from 7.0 to 7.9 on the latest retry](docs/screenshots/score-history.png)

After a retry, open **Score history** to compare grades, voice, speed,
duration and recording time. The latest take replaces the previous audio pair
and full report for that sentence. Earlier scores remain in the history.

### Pronunciation profile

![Pronunciation profile across 168 takes showing four recurring sound differences and an example to replay](docs/screenshots/pronunciation-profile.png)

**Profile** shows up to four recurring sound differences across scripts and
retries. Each pattern must occur in at least two distinct takes. The profile
excludes uncertain sounds. You can replay matching examples still available
in the open script.

To keep the counts after reloading, enable **Remember sound counts on this
device**. With sync linked, the label is **Remember sound counts across
linked devices**. Turning this off deletes the saved counts. Your sentence
history and the profile count can differ.

## Pitch comparison

![End of the pitch chart with surfing highlighted on both rising curves](docs/screenshots/pitch-comparison.png)

Praat estimates how far each speaker's pitch rises or falls from their median
in that clip. Each curve fits its own speech from start to end. Gaps indicate
that pitch was unclear. In the example, both voices rise on *surfing*.
The orange curve rises more steeply near the end of the word.
Use the duration readouts to compare elapsed seconds.

**Show words** adds labels when word timings are available. The teal bars
above the plot follow the reference. The orange bars below follow your
recording. Each row keeps its own timing. The curves, words and cursors
use the same speech start points as playback. The video slider and bookmarks
keep their original video times. A quiet opening can make the video clock
show a later time than the comparison player.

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

![A suggestion to shorten a pause and the expanded timing table comparing speaking time, pauses, pitch range and ending pitch](docs/screenshots/timing-and-pitch.png)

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
| Shift + F10 | Open the menu for a focused word in the practice sentence. |
| Home / End | Jump to the start / end of the focused slider. |
| Esc | Stop playback, discard an active recording or close a dialog. |

## Resuming and clearing practice

![41 of 107 sentences practiced, with the current line about surfing highlighted and two more checked sentences below it](docs/screenshots/progress.png)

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
  favorites, imported media and other scripts' progress remain. Legacy counts without a
  script ID stay in the overall profile.
- **Edit** → **Remove import** deletes the imported media, transcript, favorites and
  practice data for that lesson. The source file on your device is unchanged.

<img src="docs/screenshots/clear-session.png" alt="Clear session below the library" width="156">

**Clear session** removes all imports including course lessons, custom scripts, favorites, recordings, history
and sound counts. It restores studio defaults for voice, speed, playback and
pitch display. The two built-in scripts and this browser’s auto-stop preference remain.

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
   restores scripts, favorites, the review queue, sentence and video positions,
   voice, speed, both volume settings, word display,
   scores, IPA, pitch, reports and saved sound counts. It fetches and caches
   a sentence's audio pair when you open that take. Imported audio and video
   can stream from the private host.

The URL, current tab and list searches stay local to each browser tab.
Background sync updates the open module in place. A bookmark or volume change
on another device leaves your paused audio and video, selected word and
search focus intact. If the sentence or recording itself changes, the player
loads the updated one.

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
| Browser | `localStorage` holds scripts, favorites, transcript timings, progress, preferences, numeric summaries and optional sound counts. IndexedDB holds reports, score history, recordings and imported media or their synced references. |
| Speech host | The browser requests the current and upcoming text references. For imports it sends individual audio segments and reviewed text for analysis. Local transcription sends short mono chunks to Whisper. Each take sends mono audio and, when pronunciation is enabled, the sentence, voice and speed. The speech endpoints process requests in memory. |
| Smart auto-stop | At a pause, the browser sends the script line and audio so far to the private speech host. Enabling **Live transcript** also sends snapshots while you speak. Checks run in memory even if you later discard the take. The transcript stays out of saved takes, grades and sync. Manual and Silence modes only send the completed take. |
| YouTube | Playlist courses request visible thumbnails through the host. Refresh requests the course’s playlist indexes. Starting an import requests the selected video, audio and captions. The importer sends no practice recordings, scripts or browser cookies to YouTube and has no persistent media cache. |
| Optional sound check | With **Check unclear sounds on Spark** enabled, a finished take with eligible uncertain sounds goes to a separate Wav2Vec2 worker over SSH. The Spark saves no recordings. The app keeps the resulting estimates with the report. |
| Optional AI coach | On request, the private Spark receives one practice line, its focus and cue, exercise setting and recurrence counts over SSH. The ordinary report works independently. Generated exercises become part of the library only when you choose **Practice in Studio**. See [Spark setup](docs/spark.md). |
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

- [Practice modes](docs/practice-modes.md) explains the shared registry, playlist import strategies and resume behavior.
- [Development plan](docs/development-plan.md) lists milestones and acceptance checks.
- [Provider options](docs/provider-options.md) covers the local tools and possible integrations.
- [Default settings](config/local.example.toml) apply unless you copy them to
  `config/local.toml` and edit that file. Restart the host after changing
  settings. The speech providers reject cloud processing and recording
  retention. Device sync uses a separate opt-in store.
- Under `[providers]`, set `pronunciation = "pronunciada"` for word feedback
  or `"off"` for pitch and timing only. Set `transcription = "whisper"` for
  original audio and YouTube imports. Setting it to `"off"` disables new
  imports and leaves existing lessons playable. Smart auto-stop uses both
  providers. Silence and manual stopping work with either provider off.
  See the [auto-stop study](docs/auto-stop-feasibility.md) for the trade-offs.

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
