// Only the spoken lines go to the voice and pronunciation providers.
export type Section = { title: string; start: number; role?: 'Host' | 'Presenter' }
export type Chapter = { title: string; start: number }
export type Span = [number, number]
export type Exercise = {
  chapter: number
  group: string
  examples: Span[]
  status?: 'earlier' | 'omitted'
  removed?: boolean
}
export type Course = {
  moduleId?: string
  chapters: Chapter[]
  exercises: Exercise[]
  // Guided lessons use source transcript indices. Podcasts use script indices.
  removedTranscript?: number[]
}
export type Original = {
  youtube?: { id: string; source: string }
  course?: Course
  duration: number
  video: boolean
  ranges: [number, number][]
}
export type Media = {
  audio: Blob | string
  video?: Blob | string
  wordTimes: Span[]
  transcript?: { text: string; start: number; end: number }[]
}

export type PracticeScript = {
  kind: 'lecture' | 'paper' | 'custom' | 'original'
  original?: Original
  title: string
  lines: string[]
  sections: Section[]
}

function script(
  kind: PracticeScript['kind'],
  title: string,
  parts: { title: string; role?: Section['role']; lines: string[] }[],
): PracticeScript {
  const lines: string[] = []
  const sections = parts.map((part) => {
    const start = lines.length
    lines.push(...part.lines)
    return { title: part.title, role: part.role, start }
  })
  return { kind, title, lines, sections }
}

export const maxLines = 120

const lecture = script('lecture', 'University classroom', [
  {
    title: 'Opening the lecture',
    lines: [
      'Good morning, everyone.',
      'Can you hear me at the back?',
      'Let’s pick up where we left off last week.',
      'Who can remind us what we mean by long-term memory?',
      'Today we’ll look at how the timing of your study sessions affects what you remember.',
    ],
  },
  {
    title: 'Setting expectations',
    lines: [
      'By the end of today’s class, you should be able to design a study schedule and explain why you chose it.',
      'I’ve posted the slides on the course website, so there’s no need to copy down every word you see on the screen.',
      'As we go through the examples, jot down any questions you’d like us to come back to at the end.',
      'If anything I say seems to contradict what you read in the textbook, please stop me so we can talk it through.',
      'Before we get into the details, I’d like to hear how you usually prepare for an exam in a course like this.',
    ],
  },
  {
    title: 'Checking what students remember',
    lines: [
      'Without looking at your notes, take a minute to write down one idea from last week that you could explain to a friend.',
      'If you can remember the example but you can’t quite recall the term, just describe it in your own words.',
      'Who would be willing to walk us through the difference between recognizing an answer and recalling it on your own?',
      'That’s a helpful distinction, and I’d like you to keep it in mind as we move on to the next example.',
      'What I’m interested in here is how much you can remember several days later, once the material is less familiar.',
    ],
  },
  {
    title: 'Introducing an example',
    lines: [
      'Let me give you a simple example.',
      'Imagine you have two hours to study for an exam.',
      'Would you study for two hours tonight or spread that time over four days?',
      'Let’s have a quick show of hands.',
      'How many of you would go with the second option?',
    ],
  },
  {
    title: 'Working through an example',
    lines: [
      'Suppose you have a vocabulary quiz on Friday and a list of forty words that you’ve never seen before.',
      'If you divide your study time equally across four evenings, how many minutes will you have for each session?',
      'Now imagine that your lab runs late on Wednesday and you have to miss one of those sessions.',
      'How would you adjust the rest of your schedule if you still had the same amount of time to study?',
      'There are several reasonable answers here, so I’m more interested in your reasoning than in the schedule you end up with.',
    ],
  },
  {
    title: 'Making a fair comparison',
    lines: [
      'Let’s put those two schedules side by side and see what we’d need to keep the same to make a fair comparison.',
      'For the sake of argument, let’s assume that both groups start with roughly the same level of vocabulary knowledge.',
      'Why might it matter whether the two groups take the quiz at the same time of day?',
      'If one group gets an extra hour of practice, it becomes much harder to tell what made the difference.',
      'Before I show you the actual results, sketch the two lines you’d expect to see on the graph.',
    ],
  },
  {
    title: 'Explaining a graph',
    lines: [
      'Take a look at the graph on the right.',
      'The horizontal axis shows the number of days since the last study session.',
      'The vertical axis shows how much the students remembered.',
      'Notice how the two lines start to pull apart.',
      'What do you think accounts for that difference?',
    ],
  },
  {
    title: 'Reading the evidence carefully',
    lines: [
      'If you’re having trouble reading the labels from the back of the room, I can make the graph a little larger.',
      'Start at the point marked seven days and follow the dotted line straight up until it meets the first curve.',
      'How much of a gap do you see between the two groups at that point in the study?',
      'The scale on this graph starts at fifty, so even a fairly small change can look quite dramatic.',
      'What would happen to your interpretation if I showed you the same results on a scale that started at zero?',
    ],
  },
  {
    title: 'Organizing small groups',
    lines: [
      'For the next activity, I’d like you to work in groups of three with the people sitting closest to you.',
      'If you haven’t found a group yet, raise your hand and I’ll help you find someone to work with.',
      'Could one person in each group take notes while someone else keeps an eye on how much time you have left?',
      'You’ll find the instructions on the back of the handout, just below the table we looked at a moment ago.',
      'Make sure everyone has a chance to explain their first choice before you try to agree on a single answer.',
    ],
  },
  {
    title: 'Leading a discussion',
    lines: [
      'Turn to the person next to you and compare your answers.',
      'Try to come up with another possible explanation.',
      'I’ll give you a couple of minutes to discuss it.',
      'All right, let’s come back together.',
      'Would anyone like to share what you came up with?',
    ],
  },
  {
    title: 'Following up on student ideas',
    lines: [
      'You mentioned that some students may have practiced outside class, and I’d like to hear a little more about that.',
      'What evidence from the graph would you use to support the explanation your group just gave us?',
      'Could someone on this side of the room build on that idea or suggest a different way of looking at it?',
      'I can see a few people shaking their heads, so let’s hear from someone who came to a different conclusion.',
      'Before we move on, let me check that I’ve captured both points of view accurately on the board.',
    ],
  },
  {
    title: 'Clarifying a difficult point',
    lines: [
      'I think I may have gone through that last step a little too quickly, so let me try explaining it another way.',
      'When I use the word interval here, I mean the time between two study sessions on the same material.',
      'It’s easy to confuse the length of a study session with the amount of time you wait before starting the next one.',
      'Would it help if we went back to the example of the Friday quiz and drew the schedule on the board?',
      'Can someone give me a new example so I can see whether that distinction makes sense to everyone?',
    ],
  },
  {
    title: 'Responding to questions',
    lines: [
      'That’s a good question.',
      'Could you say a little more about what you mean?',
      'Let me repeat the question so everyone can hear it.',
      'You’re asking whether shorter breaks would work just as well, right?',
      'I’m not sure, but I’ll look into it and get back to you.',
    ],
  },
  {
    title: 'Connecting the lesson to the assignment',
    lines: [
      'For this week’s assignment, you’ll apply the ideas we’ve discussed to a course you’re taking this semester.',
      'Choose one topic that you find difficult and describe how you would review it over the next two weeks.',
      'In the first paragraph, explain what you hope to remember and how you’ll check whether you’ve actually learned it.',
      'When you justify your choices, refer to at least one of the studies we discussed in class today.',
      'If you’re unsure how much detail to include, take a look at the sample response I’ve posted online.',
    ],
  },
  {
    title: 'Giving submission instructions',
    lines: [
      'You’re welcome to discuss your plans with a classmate, but the written explanation should be entirely in your own words.',
      'Before you submit your work, check that the dates on your schedule match the ones you mention in your explanation.',
      'If you need an extension, please get in touch with me before the deadline so we can work out a plan.',
      'I’ll set aside the first few minutes of our next class to go over any questions that come up while you’re writing.',
      'On your way out, please leave me a short note about one part of today’s lecture you’d like to revisit.',
    ],
  },
  {
    title: 'Wrapping up and assigning work',
    lines: [
      'Before we finish, let’s go over the main point.',
      'Spreading your study time over several days can help you remember more.',
      'For next time, please read chapter three.',
      'Your assignment is due by noon on Friday.',
      'If you have any questions, feel free to stop by during office hours.',
    ],
  },
])

const paper = script('paper', 'Paper presentation session', [
  {
    title: 'Opening the session',
    role: 'Host',
    lines: [
      'Welcome to this afternoon’s session on teaching and learning.',
      'I’m Alex Chen, and I’ll be chairing this session.',
      'Each speaker has fifteen minutes to present, followed by five minutes for questions.',
      'Please hold your questions until the end of each talk.',
    ],
  },
  {
    role: 'Host',
    title: 'Housekeeping and timing',
    lines: [
      'Before we get started, could I ask everyone to silence their phones and leave the seats near the aisle free for late arrivals?',
      'If you’re joining us online, please put your questions in the chat and include the name of the speaker you’d like to address.',
      'For those of you standing at the back, there are a few empty seats near the front on my right.',
      'I’ll hold up a card when you have two minutes left and give you a second signal when your time is up.',
    ],
  },
  {
    role: 'Host',
    title: 'Introducing a speaker',
    lines: [
      'Our first paper looks at a question that many of us have probably asked ourselves while marking student assignments.',
      'How soon after students submit their work should we give them feedback if we want them to use it?',
      'Our first speaker is Professor Taylor, who will present a paper on classroom feedback.',
      'Many of you will know Professor Taylor’s work on how students respond to written comments on their first drafts.',
      'The paper we’re about to hear grew out of a collaboration between several departments at the same university.',
      'Please join me in welcoming Professor Taylor.',
      'Professor Taylor, as soon as you’re ready, I’ll hand the microphone over to you and start the timer.',
    ],
  },
  {
    title: 'Introducing the paper',
    role: 'Presenter',
    lines: [
      'Thank you for the kind introduction.',
      'It’s a pleasure to be here today.',
      'I’m presenting this work on behalf of my coauthors.',
      'Let me start with a question.',
      'When is the best time to give students feedback on their work?',
      'I’ll briefly describe our study and then walk you through the main findings.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Framing the research question',
    lines: [
      'The idea for this paper came from a conversation with a colleague who teaches the same introductory course that I do.',
      'We were spending hours writing detailed comments, yet we kept seeing the same mistakes in the next round of assignments.',
      'That led us to wonder whether students were getting our comments at a point when they could still act on them.',
      'In this talk, I’ll focus on what happens when we keep the comments the same and change when students receive them.',
    ],
  },
  {
    title: 'Describing the study',
    role: 'Presenter',
    lines: [
      'First, let me give you a little background.',
      'Most previous studies have focused on students in large lecture courses.',
      'We wanted to know whether the same pattern holds in small seminars.',
      'We randomly assigned students to one of two groups.',
      'One group received feedback right away, and the other received it a week later.',
      'We then compared their performance on a second assignment.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Explaining the research design',
    lines: [
      'To give you a sense of the setting, each seminar met once a week and had fewer than twenty students.',
      'The instructors wrote their comments before they knew which students would receive them immediately and which would have to wait.',
      'Both groups had access to the same materials, and everyone completed the second assignment on the same day.',
      'We asked two readers to score each paper independently, without telling them which group the student belonged to.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Presenting the findings',
    lines: [
      'Let’s turn to the results.',
      'There’s quite a bit of information on this slide, so let me take a moment to explain how to read it.',
      'Each pair of bars represents a different seminar, with the lighter bar showing the students who received feedback right away.',
      'The height of each bar tells you how much the average score changed between the first and second assignments.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Reading the first two bars',
    lines: [
      'If you look across the figure, you’ll notice that the size of the difference varies considerably from one seminar to another.',
      'I’d like to draw your attention to the two bars on the left.',
      'The group that received immediate feedback showed a larger improvement.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Interpreting the results',
    lines: [
      'What surprised us most was how much of the improvement came from students who had struggled with the first assignment.',
      'We saw a similar pattern when we repeated the analysis using only the papers on which both readers agreed.',
      'The difference was much smaller in the final seminar, where students had already received extensive feedback from their peers.',
      'One possible explanation is that students found it easier to connect our comments with decisions they still remembered making.',
      'We would need to observe students as they revise their work before we could say whether that explanation is correct.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Limitations and implications',
    lines: [
      'Before I draw any conclusions, there are two limitations of the study that I’d like to acknowledge.',
      'One limitation is that all the students came from the same university.',
      'The other is that we followed students for only a few weeks, so we don’t know how long the improvement lasted.',
      'In the next stage of the project, we plan to include larger courses where instructors have less time to respond.',
      'For anyone interested in trying this in their own classroom, I’ve included a sample assignment at the end of the paper.',
      'If you’d like to see the full set of results, you’ll find a separate table for each seminar in the appendix.',
      'The main takeaway is that the timing of feedback may matter even in small classes.',
      'Thank you for listening, and I’d be happy to take your questions.',
    ],
  },
  {
    title: 'Inviting questions',
    role: 'Host',
    lines: [
      'Thank you for a very interesting presentation.',
      'We have about five minutes for questions.',
      'Who would like to go first?',
      'Yes, the person in the second row.',
      'Could you wait for the microphone, please?',
      'Please introduce yourself before asking your question.',
    ],
  },
  {
    role: 'Host',
    title: 'Managing the discussion',
    lines: [
      'Let’s take a question from someone who hasn’t had a chance to speak yet, and then we’ll come back to you.',
      'We have a question from someone joining us online, and I’ll read it aloud so everyone in the room can hear.',
      'Could you move a little closer to the microphone so that our colleagues online can hear the end of your question?',
      'Those two questions are closely related, so perhaps you could address them together before we move on.',
      'While people are thinking about their questions, I’d like to ask how you chose the length of the delay.',
    ],
  },
  {
    title: 'Answering questions',
    role: 'Presenter',
    lines: [
      'Thank you for raising that point.',
      'If I understand you correctly, you’re asking how we measured improvement.',
      'Let me go back one slide.',
      'We used the same scoring criteria for both assignments.',
      'We haven’t looked at that yet, but it’s an interesting direction for future research.',
      'I’d be happy to discuss the details with you after the session.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Handling a challenging question',
    lines: [
      'You’re right to point out that students who received their comments earlier also had more time to think about them.',
      'We considered that possibility when we designed the study, but we couldn’t separate those two effects with the data we collected.',
      'Could I ask you to clarify whether you’re referring to the students in the first seminar or to the sample as a whole?',
      'I don’t have the exact figure in front of me, but I can check my notes and send it to you afterwards.',
      'Your suggestion gives us a way to test that explanation directly, and I’d be very interested in hearing how you’d set it up.',
    ],
  },
  {
    role: 'Host',
    title: 'Moving to the next paper',
    lines: [
      'I’m sorry to interrupt, but we need to move on if we’re going to give the next speaker their full time.',
      'While our next presenter brings up the slides, let’s take a moment to thank Professor Taylor for a thoughtful discussion.',
      'The next paper approaches the same question from the students’ perspective and draws on interviews conducted at three universities.',
      'If the slides aren’t showing up on the screen, try selecting the window with your presentation and sharing it again.',
      'We can see your slides now, and I’ll let you know when you have two minutes left to wrap up.',
    ],
  },
  {
    role: 'Host',
    title: 'Bringing the speakers together',
    lines: [
      'Now that we’ve heard all the papers, I’d like to invite the speakers back to the front for a brief discussion.',
      'Several speakers mentioned the challenge of giving useful feedback in large classes, so perhaps we could start with that.',
      'Would any of the other presenters like to comment on how these findings compare with what you saw in your own study?',
      'If your question is for a particular speaker, please mention their name before you begin so I can pass them the microphone.',
    ],
  },
  {
    title: 'Keeping time and closing',
    role: 'Host',
    lines: [
      'We have time for one last question.',
      'Could you keep your question brief so we can stay on schedule?',
      'I’m afraid we’ll have to leave it there.',
      'Let’s thank our speaker once again.',
      'That brings us to the end of our session.',
      'Thank you all for coming, and enjoy the rest of the conference.',
    ],
  },
])

export const library = [lecture, paper]
