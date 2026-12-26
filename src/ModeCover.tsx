import type { PracticeMode } from './practiceModes'

function Sparkle({ x, y, r = 8 }: { x: number; y: number; r?: number }) {
  return (
    <path
      transform={'translate(' + x + ' ' + y + ') scale(' + r / 10 + ')'}
      fill="#fffef3"
      d="M-10 0Q-1-1 0-10Q1-1 10 0Q1 1 0 10Q-1 1-10 0"
    />
  )
}

function StudioArt() {
  return (
    <>
      <rect width="560" height="190" fill="#ade1db" />
      <circle fill="#d9f1dd" cx="277" cy="136" r="128" />
      <circle fill="#fff5cf" cx="277" cy="136" r="94" />
      <path
        fill="#e1f5e9"
        d="M0 39q11-7 25-2 16-29 43-9 21-6 34 11Zm427 16q7-12 23-10 12-22 35-6 9-3 20 4 19 0 26 12Z"
      />
      <path
        fill="#83c8bc"
        d="m0 83 49-14 26 9 34-10 79 41 46-7 75 15 56-26 49 8 76-37 18 10 52-11v130H0Z"
      />
      <path fill="#4ba99f" d="M0 103q40-5 77 14 31-20 97-8t126 30Q457 77 560 93v98H0Z" />
      <path fill="#298e88" d="M0 97q90 7 161 39t134 22q42-26 111-36t154-18v86H0Z" />
      <path fill="#167875" d="M0 117q54 27 140 34t172 31q126-50 248-57v65H0Z" />
      <path
        fill="#0c565a"
        d="M0 140q44 20 108 24 47 4 95 26H0Zm560-3q-33 9-67 14-66 5-113 39h180Z"
      />
      <g strokeLinecap="round" fill="none">
        {[0, 1].map((side) => (
          <g key={side} transform={side ? 'translate(560) scale(-1 1)' : ''}>
            <path stroke="#d9fbef" opacity=".7" strokeWidth="2" d="M0 92h65m133 0h24" />
            {[4, 12, 6, 22, 38, 19, 9, 28, 64, 89, 50, 17, 30, 9, 53, 28, 10, 4].map((h, i) => (
              <path
                key={i}
                d={'M' + (63 + i * 8) + ' ' + (92 - h / 2) + 'v' + h}
                stroke={i > 7 && i < 11 ? '#fff9d7' : '#f5fff3'}
                strokeWidth="4.8"
              />
            ))}
          </g>
        ))}
        <path
          stroke="#125b5e"
          strokeWidth="2"
          d="M376 38q6-2 10 5 4-9 11-9m-37 19q5-2 8 4 2-6 8-7"
        />
      </g>
      <Sparkle x={197} y={39} r={12} />
      <Sparkle x={443} y={27} />
      <Sparkle x={119} y={139} r={6} />
      <g stroke="#103f49" strokeLinejoin="round" strokeWidth="3">
        <path d="M272 142h16v33h-16Z" fill="#207379" />
        <path d="M272 162h16v-18h-16Z" fill="#103f49" stroke="none" />
        <path d="M233 190q0-17 47-17t47 17Z" fill="#0a555b" />
        <path d="M236 185q12-14 45-12 25 0 34 7-37-4-79 5" fill="#62b4ad" stroke="none" />
        <rect x="245" y="19" width="70" height="115" rx="35" fill="#ffcd78" />
        <path
          d="M276 21q-29 4-29 33v45q1 24 29 33-12-12-12-32V54q0-23 12-33"
          fill="#ffedbe"
          stroke="none"
        />
        <path
          fill="#e68c48"
          stroke="none"
          d="M286 21q28 5 27 34v43q0 28-26 34 12-13 12-35V53q0-24-13-32"
        />
        <g fill="#19434c" stroke="none">
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <rect
                x={i === 0 ? 250 : 245}
                y={38 + i * 11}
                width={i === 0 ? 22 : 27}
                height="5"
                rx="2.5"
              />
              <rect x="288" y={38 + i * 11} width={i === 0 ? 22 : 27} height="5" rx="2.5" />
            </g>
          ))}
          <rect x="274" y="99" width="12" height="21" rx="6" />
          <circle cx="280" cy="105" r="3" fill="#ff8060" />
        </g>
        <path d="M226 84h12v15a42 42 0 0 0 84 0V84h12v15a54 54 0 0 1-108 0Z" fill="#298e88" />
        <path d="M230 103a51 51 0 0 0 46 46" fill="none" stroke="#8fdbbe" strokeLinecap="round" />
        <rect x="221" y="79" width="22" height="18" rx="6" fill="#fad283" />
        <rect x="317" y="79" width="22" height="18" rx="6" fill="#fad283" />
        <path d="M232 84v8m96-8v8" strokeLinecap="round" />
      </g>
      <g fill="#093f47">
        {[0, 1].map((side) => (
          <g key={side} transform={side ? 'translate(560) scale(-1 1)' : ''}>
            {[61, 44, 76, 52, 36, 43, 30, 17].map((h, i) => (
              <path
                key={i}
                transform={
                  'translate(' + (i * 16 + 3) + ' ' + (174 + i * 3) + ') scale(' + h / 60 + ')'
                }
                d="m0-60-10 22h5l-11 19h7l-12 21h42L9-19h7L5-38h5Z"
              />
            ))}
          </g>
        ))}
      </g>
    </>
  )
}

function ConversationArt() {
  return (
    <>
      <rect width="560" height="190" fill="#ffd6ab" />
      <circle cx="278" cy="152" r="144" fill="#ffe8bb" />
      <circle cx="278" cy="152" r="110" fill="#fff3d5" />
      <path
        fill="#fff1d3"
        d="M0 65q11-10 26-9 19-26 40-3 16-4 29 12Zm431-25q9-12 26-10 9-18 22-11 12 0 17 10 22 0 28 11Z"
      />
      <path fill="#f7ae85" d="M0 96q64-19 146 19l144 51 126-51q87-41 144-41v116H0Z" />
      <path fill="#ee8e6f" d="M0 122q65-38 195 26 97 34 237-28 63-30 128-13v83H0Z" />
      <path fill="#d97464" d="M0 138q77-13 167 30t224-6q114-32 169-33v61H0Z" />
      <g fill="#a74c51">
        {[0, 1].map((side) => (
          <g key={side} transform={side ? 'translate(560) scale(-1 1)' : ''}>
            <path d="M0 190v-75q20 12 31 37-6-48 9-50 10 4 8 33 14-22 22-15 5 5-6 22 30-15 32 0l-26 48Z" />
            <path
              fill="#773f51"
              d="M0 190v-37q13 3 26 16-6-27 5-27 6-1 18 26 18-25 32-10 10 10-6 32Z"
            />
          </g>
        ))}
      </g>
      <Sparkle x={79} y={80} />
      <Sparkle x={355} y={46} r={11} />
      <Sparkle x={474} y={65} r={12} />
      <Sparkle x={157} y={18} r={6} />
      <g fill="#332f42">
        <circle cx="124" cy="50" r="30" />
        <circle cx="110" cy="58" r="21" />
        <path d="M135 52q45-27 68 7 11 16 0 41l-41 39q-39 19-58-4-16-20 4-41-5-25 27-42" />
      </g>
      <path fill="#b9513d" d="M147 96h36v47l-40 11Z" />
      <path
        fill="#ef885d"
        d="M169 119q13 11 28 7 7-2 6-17 1-4 4-8l6-2q4-2 0-6l-9-11-2-15-25-13-25 28-5 35-1 16 20 5Z"
      />
      <path
        fill="#342c3d"
        d="M161 87q18-1 23-30 12 17 28 16-1-24-30-31-46-6-52 35t11 50q16 0 20-40Z"
      />
      <ellipse cx="159" cy="93" rx="9" ry="11" fill="#ef885d" />
      <circle cx="158" cy="107" r="7" fill="none" stroke="#ffcd65" strokeWidth="3" />
      <g fill="none" stroke="#342c3d" strokeWidth="2.8" strokeLinecap="round">
        <path d="M155 91q3-4 7 2m25-16q4-3 9-2m-3 10v3m8 21q-6 0-9-4" />
        <path d="M112 80q7-22 22-28" stroke="#ffc358" strokeWidth="4" />
      </g>
      <ellipse fill="#de5e48" cx="183" cy="96" rx="7" ry="4" />
      <path fill="#f05f40" d="M85 190q2-44 62-57l33 1q34 12 52 56Z" />
      <path fill="#ff9d59" d="M187 190q5-28-27-42 36-13 59 15l14 27Z" />
      <path fill="#c64335" d="M85 190q0-34 32-43l23 43Z" />
      <path fill="#fff1cc" d="M136 137l8-12 37 7 9 9-12 11-18-8-9 11Z" />
      <path fill="#f6a066" d="M387 122v28l42-10-4-57h-68l-1 6-10 10q-3 4 8 6l5 17q5 9 28 0Z" />
      <path fill="#c76043" d="M387 122q11-4 17-11-5 13-17 21Z" />
      <path
        fill="#163946"
        d="M350 78q-16-5-12-19 1-7 13-9-2-14 16-13 19-19 46 2 25-3 28 20 18 9 5 37l-13 27-14 1-12-37-10 8h-7q2-25-10-23-13 5-30 6"
      />
      <path
        d="M359 58q13-1 20-8m-28 19q21 0 31-8"
        fill="none"
        stroke="#27606a"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle fill="#f6a066" cx="406" cy="92" r="10" />
      <path
        fill="none"
        stroke="#342c3d"
        strokeWidth="2.8"
        strokeLinecap="round"
        d="M410 90q-5-3-7 3m-29-11q-5-3-9-1m3 9v2m-9 20q6 0 9-5"
      />
      <ellipse fill="#ec7d55" cx="378" cy="100" rx="7" ry="4" />
      <path fill="#126a70" d="M328 190q8-37 51-49l47-16q40 6 55 65Z" />
      <path fill="#1f9190" d="M396 190q3-27 16-37 21-19 42-8 23 21 28 45Z" />
      <path fill="#0e515f" d="M439 131q0 15-44 24l-15-15 31-15Z" />
      <path fill="#fff2cf" d="M381 148l-4-9 52-20 5 10Z" />
      <path fill="#fffdf3" d="M228 24h63a24 24 0 0 1 0 48h-47l-21 12 4-12a24 24 0 0 1 1-48Z" />
      <g stroke="#e76d47" strokeWidth="4" strokeLinecap="round">
        {[6, 13, 20, 10, 29, 17, 8, 14, 5].map((h, i) => (
          <path key={i} d={'M' + (231 + 7 * i) + ' ' + (48 - h / 2) + 'v' + h} />
        ))}
      </g>
      <path fill="#167b79" d="M275 83h34a19 19 0 0 1 0 38l5 11-19-11h-20a19 19 0 0 1 0-38Z" />
      {[280, 292, 304].map((x) => (
        <circle key={x} cx={x} cy="102" r="3.4" fill="#fffadf" />
      ))}
    </>
  )
}

export function ModeCover({ cover }: { cover: PracticeMode['cover'] }) {
  if (cover === 'favorites')
    return (
      <svg viewBox="0 0 100 88" className="favoriteArt" aria-hidden="true">
        <circle cx="49" cy="45" r="40" fill="#fff2ce" />
        <path
          d="m48 14 11 19 24 4-16 17 2 23-21-10-20 10 2-23-16-17 23-4Z"
          fill="#eda13e"
          stroke="#eda13e"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="m48 12 10 18 22 3-16 16 3 22-19-10-20 10 4-22-16-16 22-3Z"
          fill="#ffca53"
          stroke="#ffca53"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          fill="none"
          stroke="#fff5cd"
          strokeLinecap="round"
          strokeWidth="4"
          d="M32 38l10-2 5-9"
        />
        <path
          fill="#f4a13b"
          d="m77 6 2 8 8 3-8 2-2 8-3-8-7-2 7-3ZM13 50l2 5 6 2-6 2-2 6-2-6-6-2 6-2Z"
        />
      </svg>
    )
  return (
    <svg
      className="modeArt"
      viewBox="0 0 560 190"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      {cover === 'studio' ? <StudioArt /> : <ConversationArt />}
    </svg>
  )
}
