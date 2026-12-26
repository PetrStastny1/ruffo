// Lucide icons (ISC licence, lucide.dev) as lines, and the game's own filled pictures: shell, star, heart, bill, jump.
const LINES: Record<string, string> = {
  'shopping-bag': '<path d="M16 10a4 4 0 0 1-8 0" /> <path d="M3.103 6.034h17.794" /> <path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" />',
  'gift': '<path d="M12 7v14" /> <path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8" /> <path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5" /> <rect x="3" y="7" width="18" height="4" rx="1" />',
  'check': '<path d="M20 6 9 17l-5-5" />',
  'pause': '<rect x="14" y="3" width="5" height="18" rx="1" /> <rect x="5" y="3" width="5" height="18" rx="1" />',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /> <path d="M3 3v5h5" />',
  'settings': '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /> <circle cx="12" cy="12" r="3" />',
  'house': '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /> <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />',
  'volume-2': '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" /> <path d="M16 9a5 5 0 0 1 0 6" /> <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />',
  'volume-x': '<path d="M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z" /> <path d="m16.5 14.5 5-5" /> <path d="m16.5 9.5 5 5" />',
  'music': '<path d="M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19" /> <circle cx="18" cy="16" r="3" /> <circle cx="6" cy="19" r="3" />',
  'arrow-right': '<path d="M5 12h14" /> <path d="m12 5 7 7-7 7" />',
  'chevron-left': '<path d="m15 18-6-6 6-6" />',
  'x': '<path d="M18 6 6 18" /> <path d="m6 6 12 12" />',
  'lock': '<rect width="18" height="11" x="3" y="11" rx="2" ry="2" /> <path d="M7 11V7a5 5 0 0 1 10 0v4" />',
  'languages': '<path d="m5 8 6 6" /> <path d="m4 14 6-6 2-3" /> <path d="M2 5h12" /> <path d="M7 2h1" /> <path d="m22 22-5-10-5 10" /> <path d="M14 18h6" />',
  'map': '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z" /> <path d="M15 5.764v15" /> <path d="M9 3.236v15" />',
}

const PICTURES: Record<string, string> = {
  shell: '<path d="M16 28c-2.2 0-3.6-1-4.4-2.6C6.4 23.6 2.6 18.6 2.6 13.2 2.6 7 8.4 3 16 3s13.4 4 13.4 10.2c0 5.4-3.8 10.4-9 12.2C19.6 27 18.2 28 16 28Z" fill="#ffc23a" stroke="#8a4d06" stroke-width="2" stroke-linejoin="round"/><path d="M16 5v20M10.4 6.2l3 18.4M21.6 6.2l-3 18.4M5.8 9.6l5.8 14.2M26.2 9.6l-5.8 14.2" stroke="#c57d12" stroke-width="1.7" stroke-linecap="round" fill="none"/><path d="M7.5 8.6C9.7 6.2 12.6 5.2 15 5" stroke="#fff0b8" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  star: '<path d="M16 2.8l4 8.4 9.2 1.2-6.7 6.4 1.7 9.2L16 23.5 7.8 28l1.7-9.2L2.8 12.4 12 11.2Z" fill="currentColor" stroke="rgba(60,30,0,0.55)" stroke-width="1.8" stroke-linejoin="round"/>',
  heart: '<path d="M16 28C8 22 3 17.5 3 11.6 3 7.6 6 5 9.4 5c2.8 0 5.2 1.6 6.6 4.2C17.4 6.6 19.8 5 22.6 5 26 5 29 7.6 29 11.6 29 17.5 24 22 16 28Z" fill="currentColor" stroke="rgba(60,0,10,0.5)" stroke-width="1.8" stroke-linejoin="round"/>',
  // The film clapper on every button that shows a video first.
  video: '<path d="M3 13.5H29V25.5A3 3 0 0 1 26 28.5H6A3 3 0 0 1 3 25.5Z" fill="#20284a" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M2.6 11 26.6 3.6 28.2 8.6 4.2 14Z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M6.6 9.8 10.4 12.6M13 7.8 16.8 11.2M19.4 5.8 23.2 9.7" stroke="#20284a" stroke-width="3"/><path d="M13 17.4 20.4 21.2 13 25Z" fill="#ffc23a" stroke="#ffc23a" stroke-width="1.4" stroke-linejoin="round"/>',
  play: '<path d="M9 5.5 26 16 9 26.5Z" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
  peck: '<path d="M3 13Q14 5 29 14 17 25 3 20Z" fill="#ffd24a" stroke="#5a3200" stroke-width="2" stroke-linejoin="round"/><path d="M5 16.5Q17 15 27 14" stroke="#5a3200" stroke-width="1.7" fill="none"/>',
  jump: '<path d="M16 4 27 16H20.5V24H11.5V16H5Z" fill="currentColor"/><path d="M8 28.5H24" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  down: '<path d="M16 28 5 15H11.5V5H20.5V15H27Z" fill="currentColor" stroke="rgba(26,31,56,0.85)" stroke-width="2" stroke-linejoin="round"/>',
  back: '<path d="M22 5 9 16 22 27Z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
  forth: '<path d="M10 5 23 16 10 27Z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
}

export function icon(name: string, size = 24): string {
  if (PICTURES[name]) return `<svg class="ico" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">${PICTURES[name]}</svg>`
  return `<svg class="ico" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LINES[name] ?? ''}</svg>`
}
