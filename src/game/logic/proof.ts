import type { Input } from './run.ts'

// The bot's inputs as short text, so that tests can replay how a level was finished instead of searching for it again:
// a letter for what is held (w wait, r right, u up, j jump right, p peck right), then for how many ticks.

const LETTERS: Record<string, Input> = {
  w: { left: false, right: false, jump: false }, r: { left: false, right: true, jump: false }, u: { left: false, right: false, jump: true },
  j: { left: false, right: true, jump: true }, p: { left: false, right: true, jump: false, peck: true },
}

export function pack(inputs: Input[]): string {
  const letter = (i: Input) => (i.peck ? 'p' : i.right ? (i.jump ? 'j' : 'r') : i.jump ? 'u' : 'w')
  let out = ''
  for (let i = 0; i < inputs.length;) {
    let n = 1
    while (i + n < inputs.length && letter(inputs[i + n]) === letter(inputs[i])) n++
    out += letter(inputs[i]) + n
    i += n
  }
  return out
}

export const unpack = (text: string): Input[] => [...text.matchAll(/([a-z])(\d+)/g)].flatMap(([, k, n]) => Array.from({ length: Number(n) }, () => LETTERS[k]))
