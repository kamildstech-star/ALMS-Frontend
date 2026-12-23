import messages from '~/locales/ur.json'

export type AlmsLanguage = 'en' | 'ur'
const dictionary: Record<string, string> = messages
const lowercaseDictionary = new Map(
  Object.entries(dictionary).map(([key, value]) => [key.toLowerCase(), value]),
)

// Only UI labels go through t(). Business names, references, notes and money remain unchanged.
export function useAlmsLocale() {
  const preference = useCookie<AlmsLanguage>('alms_language', {
    default: () => 'en',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365,
  })
  const language = useState<AlmsLanguage>('alms:language', () =>
    preference.value === 'ur' ? 'ur' : 'en',
  )
  const isUrdu = computed(() => language.value === 'ur')
  const direction = computed(() => (isUrdu.value ? 'rtl' : 'ltr'))
  function setLanguage(value: AlmsLanguage) {
    language.value = value
    preference.value = value
  }
  function t(value: string | null | undefined): string {
    const text = value ?? ''
    if (!isUrdu.value || !text) return text
    if (Object.prototype.hasOwnProperty.call(dictionary, text))
      return dictionary[text]!
    // Translate only recognized composite UI labels; keep identifiers and numbers intact.
    const prefix =
      /^(Draft #|Apply |Remove item |Remove |Role for |Discount |Item |Quantity |Unit price )(.+)$/.exec(
        text,
      )
    if (prefix)
      return (dictionary[prefix[1]!.trim()] ?? prefix[1]) + ' ' + prefix[2]
    const exported = /^Exported (\d+) filtered rows\.$/.exec(text)
    if (exported) return exported[1] + ' فلٹر شدہ قطاریں برآمد ہو گئیں۔'
    if (text.endsWith(' remains')) return text.slice(0, -8) + ' باقی'
    if (text.includes(' · ')) {
      const [first, ...rest] = text.split(' · ')
      if (dictionary[first!])
        return dictionary[first!] + ' · ' + rest.join(' · ')
    }
    // Server report headings can combine a fixed balance label with a total kind.
    const composite =
      /^(Receivable|Payable|Customer advance|Supplier advance|Cash \/ bank balance) (Opening|Debit|Credit|Closing)$/.exec(
        text,
      )
    if (composite) return t(composite[1]) + ' — ' + t(composite[2])
    const validation =
      /^The (.+?) field (is required|must be a valid email address|must be a number|must be an integer|must be a string|must be a valid date|confirmation does not match)\.$/.exec(
        text,
      )
    if (validation) {
      const field =
        lowercaseDictionary.get(
          validation[1]!.toLowerCase().replaceAll('_', ' '),
        ) ?? validation[1]!
      const rule: Record<string, string> = {
        'is required': 'لازمی ہے',
        'must be a valid email address': 'درست ای میل ہونا چاہیے',
        'must be a number': 'ایک عدد ہونا چاہیے',
        'must be an integer': 'صحیح عدد ہونا چاہیے',
        'must be a string': 'متن ہونا چاہیے',
        'must be a valid date': 'درست تاریخ ہونا چاہیے',
        'confirmation does not match': 'کی تصدیق مماثل نہیں',
      }
      return field + ' ' + rule[validation[2]!] + '۔'
    }
    const lower = text.toLowerCase()
    return lowercaseDictionary.get(lower) ?? text
  }
  const options = (values: string[]) =>
    values.map((value) => ({ label: t(value), value }))
  return { language, isUrdu, direction, setLanguage, t, options }
}
