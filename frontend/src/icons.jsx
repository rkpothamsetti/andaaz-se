// Line icons in the UI-kit style: 2px charcoal strokes, round caps.
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }

const paths = {
  spoon: <><ellipse cx="7.5" cy="16.5" rx="4" ry="5" transform="rotate(-45 7.5 16.5)" /><path d="M10.5 13.5 20 4" /></>,
  arrow: <path d="M4 12h15m-5-5 5 5-5 5" />,
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />,
  upload: <><path d="M12 15V4m-4.5 4.5L12 4l4.5 4.5" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" /></>,
  ear: <><path d="M7 9a5 5 0 1 1 10 0c0 3-3 4-3 7a3 3 0 0 1-5.5 1.5" /><path d="M10 9a2 2 0 1 1 4 0" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  scale: <><path d="M12 4v16M5 8h14" /><path d="M5 8 2.5 14a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  flame: <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.6-8.3.4 1.9 1.6 3 2.7 3.6.1-2.4 1-4.6 2.9-6.6.4 3.3 3.8 5.4 3.8 10 0 4.4-2.8 7.5-6.5 7.5z" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  chef: <><path d="M7 14.5V20h10v-5.5" /><path d="M7 14.5a4 4 0 1 1 1.5-7.7 4 4 0 0 1 7 0 4 4 0 1 1 1.5 7.7z" /><path d="M7 17h10" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  left: <path d="m14.5 6-6 6 6 6" />,
  right: <path d="m9.5 6 6 6-6 6" />,
  timer: <><circle cx="12" cy="13.5" r="7" /><path d="M12 10v3.5l2 1.5M10 3h4" /></>,
  bulb: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" /></>,
  swap: <><path d="M5 8h13l-3.5-3.5M19 16H6l3.5 3.5" /></>,
}

export default function Icon({ name, size = 20, className = '', ...rest }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`icon ${className}`} aria-hidden="true" {...base} {...rest}>
      {paths[name]}
    </svg>
  )
}
