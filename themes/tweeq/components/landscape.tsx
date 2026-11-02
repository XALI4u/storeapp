import { useId } from "react"

/** Original decorative vector art, rendered on the server with no image requests. */
export function Landscape() {
  const id = useId()
  const sky = `${id}-sky`
  const stone = `${id}-stone`
  return (
    <svg
      viewBox="0 0 1000 1000"
      fill="none"
      className="tweeq-landscape"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient
          id={sky}
          x1="500"
          y1="0"
          x2="500"
          y2="1000"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--tweeq-sky)" />
          <stop offset="1" stopColor="var(--tweeq-haze)" />
        </linearGradient>
        <linearGradient
          id={stone}
          x1="750"
          y1="220"
          x2="360"
          y2="1000"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--tweeq-ridge-light)" />
          <stop offset="1" stopColor="var(--tweeq-ridge-dark)" />
        </linearGradient>
      </defs>
      <path d="M0 0H1000V1000H0Z" fill={`url(#${sky})`} />
      <circle cx="685" cy="265" r="128" fill="var(--tweeq-sun)" />
      <circle
        cx="685"
        cy="265"
        r="161"
        stroke="var(--tweeq-sun)"
        strokeOpacity=".22"
      />
      <path
        d="M0 674 160 552 278 588 432 447 567 477 713 368 1000 476V1000H0Z"
        fill="var(--tweeq-far-ridge)"
      />
      <path
        d="M0 1000V746L104 699 163 696 167 532 272 505 282 430 386 402 396 377 521 377 536 293 662 262 682 242 795 254 805 360 866 396 873 486 1000 568V1000Z"
        fill={`url(#${stone})`}
      />
      <path
        d="m167 532 117-27 102-103 10-25h125l15-84 126-31 20-20 113 12"
        stroke="var(--tweeq-ridge-edge)"
        strokeWidth="3"
      />
      <g stroke="var(--tweeq-strata)" strokeWidth="2">
        <path d="m170 570 114-30 108-92 133 7 133-83 147 28" />
        <path d="m164 609 123-31 111-77 124 4 136-73 152 21" />
        <path d="m165 654 124-25 110-76 128 9 132-70 154 27" />
        <path d="m169 701 120-23 114-70 127 10 133-62 163 28" />
        <path d="m106 742 189-17 116-64 125 14 126-58 203 37" />
        <path d="m0 814 291-36 129-54 124 13 130-52 207 42" />
        <path d="m0 873 306-38 122-46 126 15 126-43 202 30 118 52" />
      </g>
      <path
        d="M0 869c177-98 273-54 419-1s241 41 344-30 171-66 237-28v190H0Z"
        fill="var(--tweeq-foreground-ridge)"
      />
      <path
        d="M0 941c186-122 331-48 480-5 163 47 326-94 520-41"
        stroke="var(--tweeq-contour)"
        strokeWidth="2"
      />
      <path
        d="M0 970c186-122 331-48 480-5 163 47 326-94 520-41"
        stroke="var(--tweeq-contour)"
        strokeOpacity=".5"
        strokeWidth="2"
      />
    </svg>
  )
}
