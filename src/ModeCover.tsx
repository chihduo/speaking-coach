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

function ClassroomArt() {
  return (
    <>
      <rect width="560" height="190" fill="#ffe7ad" />
      <path fill="#fff3d1" d="M0 96Q49 11 172 17T386 9Q476-8 560 60V190H0Z" />
      <path fill="#f6c37d" d="M0 122Q89 87 184 131T395 117Q486 68 560 91V190H0Z" />
      <rect x="116" y="22" width="328" height="147" rx="11" fill="#ad633e" />
      <rect x="116" y="17" width="328" height="147" rx="11" fill="#ec9859" />
      <rect x="125" y="26" width="310" height="129" rx="6" fill="#174c49" />
      <path fill="#20645b" d="M130 32H430V151H130Z" />
      <path fill="#33776b" d="M133 32H254L170 151H132Z M270 32H309L225 151H186Z" />
      <g strokeWidth="3.5" strokeLinecap="round" fill="none">
        <path
          stroke="#fff2b6"
          d="M165 93q18 0 29-16t27 0q10 16 23 16t27-24q13-24 28 0t26 19q12-4 26-22t31-9l10 7m-3-12 4 13-15 2"
        />
        <path stroke="#aecfc3" strokeDasharray="3 9" strokeWidth="2" d="M165 110h226" />
        <path stroke="#91c7af" d="M181 119h28m10 0h19m80 0h34m10 0h17" />
      </g>
      <rect x="341" y="144" width="32" height="7" rx="3" fill="#fff4de" />
      <path fill="#ee9656" d="M0 164H560V190H0Z" />
      <path fill="#c16d44" d="M0 179H560V190H0Z" />
      <g transform="translate(50 122)">
        <rect x="4" y="19" width="115" height="24" rx="7" fill="#bb5047" />
        <path fill="#ffd9ac" d="M14 24H119v14H14a7 7 0 0 1 0-14Z" />
        <rect x="20" width="110" height="22" rx="6" fill="#18756d" />
        <path fill="#fff1c6" d="M20 5H119a6 6 0 0 1 0 12H20Z" />
        <path stroke="#efa863" strokeWidth="2" d="M73 10H114M20 33H70" />
      </g>
      <g strokeLinecap="round" strokeLinejoin="round">
        <path
          fill="#993d32"
          stroke="#993d32"
          strokeWidth="7"
          d="M175 167l10-22 95 7 93-10 13 25-96 4q-10 8-20 0Z"
        />
        <path fill="#ffdf99" d="M176 166l12-33 92 17 91-17 13 33q-56-10-104 5-49-15-104-5Z" />
        <path
          fill="#fff9dc"
          d="M181 159l16-38q39-9 83 18 44-27 83-18l16 38q-54-11-99 12-46-23-99-12Z"
        />
        <path fill="#ffe4a2" d="M280 139q44-27 83-18-36-3-70 21l-13 29Z" />
        <path
          fill="none"
          stroke="#e8ba7d"
          strokeWidth="3"
          d="M207 131q26-2 51 11m-54-1q25-3 53 10m47-9q22-12 49-11m-49 20q26-14 53-10"
        />
        <path fill="#e65b44" d="M316 148l14-4 10 30-9-3-6 8Z" />
      </g>
      <g transform="translate(470 112)">
        <g strokeWidth="9" strokeLinecap="round">
          <path stroke="#e56d4d" d="M-4 14l-19-61" />
          <path stroke="#137c79" d="M6 18l23-67" />
          <path stroke="#563b51" d="M0 12l3-73" />
        </g>
        <path fill="#176057" d="M-28-7H28L21 52H-21Z" />
        <path fill="#38a498" d="M-28-7H17L10 52H-21Z" />
        <path fill="none" stroke="#94dcc2" strokeWidth="4" d="M-22 2H12" />
      </g>
      <Sparkle x={73} y={54} r={13} />
      <Sparkle x={92} y={79} r={6} />
      <Sparkle x={522} y={49} r={10} />
      <Sparkle x={148} y={63} r={6} />
      <Sparkle x={398} y={95} r={7} />
    </>
  )
}

function PodcastArt() {
  return (
    <>
      <rect width="560" height="190" fill="#7673bc" />
      <circle cx="280" cy="142" r="176" fill="#9991d0" />
      <circle cx="280" cy="143" r="126" fill="#c1ace5" />
      <circle cx="280" cy="129" r="86" fill="#ffd9a4" />
      <path fill="#685f9f" d="M0 125 70 84l34 17 47-24 85 64 110-18 42-31 33 8 78-44 61 48v86H0Z" />
      {[false, true].map((right) => (
        <g key={String(right)} transform={right ? 'translate(560) scale(-1 1)' : ''}>
          <path
            fill="#444379"
            d="M0 190V89h37v21h16V63h13V53h9v10h10v52h19v-16h36v28h22v-13h23v76Z"
          />
          <path fill="#292e59" d="M0 190v-56h29v-15h26v38h24v-26h44v17h28v-12h27v40h41v14Z" />
          <g fill="#ffce8f">
            {[0, 1, 2, 3].map((i) => (
              <path
                key={i}
                transform={'translate(' + i * 10 + ')'}
                d="M84 138h5v6h-5ZM84 150h5v6h-5Z"
              />
            ))}
            <path d="M60 70h6v6h-6Zm0 12h6v6h-6Zm11 0h6v6h-6Zm0 12h6v6h-6Zm-34 33h8v6h-8Zm0 12h8v6h-8Zm120 6h6v6h-6Zm9 12h6v6h-6Z" />
          </g>
        </g>
      ))}
      <path fill="#353762" d="M128 190q62-42 155-29t160 29Z" />
      <g fill="none" strokeLinecap="round">
        <path stroke="#252749" strokeWidth="23" d="M199 111V104a81 81 0 0 1 162 0v7" />
        <path stroke="#f68f69" strokeWidth="13" d="M199 108V104a81 81 0 0 1 162 0v4" />
        <path stroke="#ffe4a7" strokeWidth="5" d="M203 69a84 84 0 0 1 147-13" />
        <path stroke="#242744" strokeWidth="4" d="M356 137c7 30 2 46-36 46h-30" />
        <path stroke="#f59572" strokeWidth="5" d="M351 139c5 27-1 38-31 38h-19" />
      </g>
      {[false, true].map((right) => (
        <g
          key={String(right)}
          transform={(right ? 'translate(560) scale(-1 1) ' : '') + 'rotate(-10 209 128)'}
        >
          <rect x="178" y="97" width="51" height="64" rx="22" fill="#272947" />
          <rect x="182" y="101" width="39" height="54" rx="18" fill="#eb745e" />
          <path
            d="M186 125q0-19 17-19"
            fill="none"
            stroke="#ffcf8e"
            strokeLinecap="round"
            strokeWidth="5"
          />
          <rect x="202" y="84" width="34" height="87" rx="15" fill="#262443" />
          <rect x="208" y="89" width="20" height="76" rx="9" fill="#4f4c7e" />
          <path d="M215 100v52" stroke="#7876ad" strokeWidth="5" strokeLinecap="round" />
        </g>
      ))}
      <g strokeLinecap="round" stroke="#a14c5b" strokeWidth="5">
        {[8, 22, 39, 19, 56, 34, 12, 27, 7].map((h, i) => (
          <path key={i} d={'M' + (248 + i * 8) + ' ' + (112 - h / 2) + 'v' + h} />
        ))}
      </g>
      <path fill="#fff0ba" d="M450 15a22 22 0 1 0 25 28 26 26 0 0 1-25-28Z" />
      <Sparkle x={103} y={28} r={11} />
      <Sparkle x={141} y={51} r={6} />
      <Sparkle x={406} y={65} r={9} />
      <Sparkle x={506} y={20} r={6} />
      <Sparkle x={254} y={69} r={6} />
    </>
  )
}

const covers = {
  studio: StudioArt,
  conversation: ConversationArt,
  classroom: ClassroomArt,
  podcast: PodcastArt,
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
  const Cover = covers[cover]
  return (
    <svg
      className="modeArt"
      viewBox="0 0 560 190"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <Cover />
    </svg>
  )
}
