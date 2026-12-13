// Only the spoken lines go to the voice and pronunciation providers.
export type Section = { title: string; start: number; role?: 'Host' | 'Presenter' }
export type PracticeScript = {
  kind: 'sample' | 'lecture' | 'paper' | 'custom'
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

export const sample: PracticeScript = {
  kind: 'sample',
  title: 'A weekend walk',
  sections: [],
  lines: [
    'Let’s take the scenic route home.',
    'Do you have time for a short walk?',
    'There’s a little café just past the bridge.',
    'We could sit outside and enjoy the view.',
    'I haven’t been here in such a long time.',
    'Let’s come back again next weekend.',
  ],
}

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
    role: 'Host',
    title: 'Opening the session',
    lines: [
      'Welcome to this afternoon’s session on teaching and learning.',
      'I’m Alex Chen, and I’ll be chairing this session.',
      'Each speaker has fifteen minutes to present, followed by five minutes for questions.',
      'Please hold your questions until the end of each talk.',
      'Our first speaker is Professor Taylor, who will present a paper on classroom feedback.',
      'Please join me in welcoming Professor Taylor.',
    ],
  },
  {
    role: 'Presenter',
    title: 'Introducing the paper',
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
    title: 'Describing the study',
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
    title: 'Presenting the findings',
    lines: [
      'Let’s turn to the results.',
      'I’d like to draw your attention to the two bars on the left.',
      'The group that received immediate feedback showed a larger improvement.',
      'One limitation is that all the students came from the same university.',
      'The main takeaway is that the timing of feedback may matter even in small classes.',
      'Thank you for listening, and I’d be happy to take your questions.',
    ],
  },
  {
    role: 'Host',
    title: 'Inviting questions',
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
    role: 'Presenter',
    title: 'Answering questions',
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
    role: 'Host',
    title: 'Keeping time and closing',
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

export const library = [sample, lecture, paper]
