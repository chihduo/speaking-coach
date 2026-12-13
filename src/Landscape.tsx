import { memo } from 'react'

// A fixed seed keeps the trees still as the audio playhead moves.
function pines(
  x: number,
  end: number,
  step: number,
  ground: (x: number) => number,
  scale: number,
  color: string,
  seed: number,
) {
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
  const trees = []
  for (let i = x; i <= end; i += step * (0.5 + random())) {
    const h = scale * (0.32 + random() * 0.8) * Math.max(0.2, Math.abs(i - 390) / 350)
    trees.push(
      <use
        key={i}
        href="#pine"
        transform={`translate(${i} ${ground(i) + 3}) scale(${h * 0.01})`}
      />,
    )
  }
  return <g fill={color}>{trees}</g>
}

export const Landscape = memo(function Landscape() {
  return (
    <svg aria-hidden="true" className="landscape" viewBox="0 0 780 242" preserveAspectRatio="none">
      <defs>
        <linearGradient id="lake" x2=".1" y2="1">
          <stop stopColor="#fbf4db" />
          <stop offset="1" stopColor="#92d0c0" />
        </linearGradient>

        <path
          id="pine"
          d="M-2 0L-2-9 -20-7 -13-15 -21-14 -11-24 -18-22 -9-35 -17-31 -7-46 -14-42 -6-59 -10-55 -4-72 -7-68 0-100 7-69 4-71 11-55 6-58 14-42 8-45 18-30 10-34 18-22 12-24 21-14 14-15 21-7 2-9 2 0Z"
        />
      </defs>

      <g fill="#fffdf0" opacity=".82">
        <path d="M0 58q19-8 40-2 7-11 21-10 21-17 47 6 13-2 29 5l35 4H0Z" />
        <path d="M590 87q17-5 42-4 17-11 37-7 32-22 61 1 25-6 50 4v6Z" />
        <path d="M79 141q13-4 30-3 23-10 42 0l49 3Z" />
      </g>
      <g stroke="#487b76" fill="none" strokeWidth="1.7" strokeLinecap="round">
        <path d="M615 51q6-1 10 5 3-8 10-9M649 61q4-1 8 3 2-6 7-7M673 40q4 0 6 3 2-4 6-5" />
      </g>
      <path
        fill="#d0dfc8"
        d="M0 161L100 184 184 150 216 157 230 155 312 180 356 170 386 178 445 156 467 161 485 158 543 170 573 161 605 163 711 119 733 129 762 119 780 125V242H0Z"
      />
      <path
        fill="#a9cfc0"
        d="M0 119L63 151 87 147 175 176 210 171 293 189 340 180 397 187 453 179 491 167 530 171 588 147 605 151 641 143 689 154 780 129V242H0Z"
      />
      <path
        fill="#80b8ad"
        d="M0 165L100 183 192 173 338 199 450 186 560 182 665 159 710 167 780 150V242H0Z"
      />
      <path fill="url(#lake)" d="M0 196H780V242H0Z" />
      <g stroke="#fff8d9" strokeWidth="1.7" opacity=".9" strokeLinecap="round">
        <path d="M282 202h27m98-2h50m-140 9h28m29 8h27m-51 15h34m94-26h37m-77 19h15" />
      </g>
      <path
        fill="#599f94"
        d="M0 144Q130 175 202 196T350 214L0 225ZM780 122Q666 167 587 184T423 207L780 228Z"
      />
      {pines(0, 261, 4, (x) => 149 + x * 0.23, 31, '#599f94', 16)}
      {pines(505, 790, 4, (x) => 203 - (x - 505) * 0.24, 35, '#599f94', 31)}
      <path
        fill="#337f76"
        d="M0 164Q83 179 148 206T317 231L0 256ZM780 149Q710 170 616 203T467 222L780 250Z"
      />
      {pines(0, 219, 7, (x) => 164 + x * 0.3, 52, '#337f76', 6)}
      {pines(548, 780, 6, (x) => 156 + (780 - x) * 0.302, 55, '#337f76', 51)}
      <path
        fill="#1c5c56"
        d="M0 191Q47 200 106 224T239 242H0ZM780 187Q706 205 670 220T541 242H780Z"
      />
      {pines(-8, 150, 11, (x) => 195 + x * 0.34, 74, '#1c5c56', 125)}
      {pines(617, 790, 10, (x) => 190 + (780 - x) * 0.37, 89, '#1c5c56', 514)}
      <path fill="#124b47" d="M0 212Q57 226 115 242H0ZM780 204Q729 228 667 242H780Z" />
      {pines(-5, 65, 14, (x) => 211 + x * 0.36, 92, '#124b47', 2)}
      {pines(708, 787, 14, (x) => 215 + (780 - x) * 0.38, 114, '#124b47', 19)}
    </svg>
  )
})
