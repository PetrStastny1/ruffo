import en from './en.json'
import cs from './cs.json'

export type Lang = 'en' | 'cs'
export type Key = keyof typeof en
const tables: Record<Lang, Record<Key, string>> = { en, cs }
let lang: Lang = 'en'

export function detectLang(): Lang {
  return navigator.language?.toLowerCase().startsWith('cs') ? 'cs' : 'en'
}

export function setLang(l: Lang): void {
  lang = l
  document.documentElement.lang = l
}

export function getLang(): Lang {
  return lang
}

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return tables[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''))
}
