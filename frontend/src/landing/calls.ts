/*
 * The scripted calls the hero plays, one after another. Each is in a different language, because
 * 108 callers speak the language of their state and often mix it with English.
 *
 * NOTE: the Hindi and Hinglish lines follow the project's demo scripts. The Telugu, Tamil and Bengali
 * lines are short, everyday sentences written for this page; have a native speaker check them before a
 * public launch. The prototype's own demo calls (A–E) are in Hinglish.
 */

export type HeroCall = {
  id: string
  /** Language name in its own script, and its code. */
  language: string
  code: string
  lang: string
  /** What the caller says, in pieces that arrive one by one. `hot` marks a danger phrase. */
  said: { t: string; hot?: boolean }[]
  /** Plain-English meaning, shown small under the caller's words. */
  gloss: string
  fields: { k: string; v: string; urgent?: boolean }[]
  ask: { native: string; gloss: string }
  /** The landmark the caller names; it is drawn on the map. */
  landmark: string
  /** Where on the stage the call comes from (fractions), on wide and narrow screens. */
  at: { x: number; y: number }
  atNarrow: { x: number; y: number }
}

export const HERO_CALLS: HeroCall[] = [
  {
    id: 'hinglish-accident',
    language: 'Hinglish',
    code: 'hi-en',
    lang: 'hi-Latn',
    said: [
      { t: 'Bhaiya jaldi aao, ' },
      { t: 'accident', hot: true },
      { t: ' ho gaya hai… ' },
      { t: 'ek aadmi ' },
      { t: 'saans nahi le raha', hot: true },
      { t: '… Ghanta Ghar ' },
      { t: 'ke saamne' },
    ],
    gloss: 'Come quickly, there has been an accident… one man is not breathing… opposite Ghanta Ghar',
    fields: [
      { k: 'Category', v: 'Road traffic injury' },
      { k: 'Landmark', v: 'Opp. Ghanta Ghar, MG Road' },
      { k: 'Patients', v: '2 adults' },
      { k: 'Risk', v: 'Not breathing normally', urgent: true },
    ],
    ask: { native: 'Kya koi behosh hai?', gloss: 'Is anyone unconscious?' },
    landmark: 'Ghanta Ghar',
    at: { x: 0.53, y: 0.4 },
    atNarrow: { x: 0.4, y: 0.62 },
  },
  {
    id: 'telugu-chest-pain',
    language: 'తెలుగు',
    code: 'te',
    lang: 'te',
    said: [
      { t: 'త్వరగా రండి… ' },
      { t: 'మా నాన్నకు ' },
      { t: 'ఛాతీలో నొప్పి', hot: true },
      { t: '… ' },
      { t: 'చెమటలు పడుతున్నాయి… ' },
      { t: 'రైల్వే స్టేషన్ ' },
      { t: 'దగ్గర' },
    ],
    gloss: 'Come quickly… my father has chest pain… he is sweating… near the railway station',
    fields: [
      { k: 'Category', v: 'Cardiovascular' },
      { k: 'Landmark', v: 'Near railway station' },
      { k: 'Patients', v: '1 adult (father)' },
      { k: 'Risk', v: 'Chest pain, sweating', urgent: true },
    ],
    ask: { native: 'ఆయన స్పృహలో ఉన్నారా?', gloss: 'Is he conscious?' },
    landmark: 'Railway Station',
    at: { x: 0.6, y: 0.78 },
    atNarrow: { x: 0.62, y: 0.7 },
  },
  {
    id: 'tamil-labour',
    language: 'தமிழ்',
    code: 'ta',
    lang: 'ta',
    said: [
      { t: 'சீக்கிரம் வாங்க… ' },
      { t: 'என் மனைவிக்கு ' },
      { t: 'பிரசவ வலி', hot: true },
      { t: '… ' },
      { t: 'ரத்தப்போக்கு இருக்கு', hot: true },
      { t: '… பஸ் ஸ்டாண்ட் ' },
      { t: 'பக்கத்துல' },
    ],
    gloss: 'Come quickly… my wife is in labour… she is bleeding… next to the bus stand',
    fields: [
      { k: 'Category', v: 'Obstetric' },
      { k: 'Landmark', v: 'Next to bus stand' },
      { k: 'Patients', v: '1 · pregnant' },
      { k: 'Risk', v: 'Labour with bleeding', urgent: true },
    ],
    ask: { native: 'எத்தனை மாதம்?', gloss: 'How many months pregnant?' },
    landmark: 'Bus Stand',
    at: { x: 0.47, y: 0.66 },
    atNarrow: { x: 0.3, y: 0.66 },
  },
  {
    id: 'bengali-snake-bite',
    language: 'বাংলা',
    code: 'bn',
    lang: 'bn',
    said: [
      { t: 'তাড়াতাড়ি আসুন… ' },
      { t: 'বাচ্চাকে ' },
      { t: 'সাপে কেটেছে', hot: true },
      { t: '… ' },
      { t: 'পা ফুলে গেছে… ' },
      { t: 'স্কুলের ' },
      { t: 'পেছনে' },
    ],
    gloss: 'Come quickly… a snake has bitten the child… the leg is swollen… behind the school',
    fields: [
      { k: 'Category', v: 'Snake bite' },
      { k: 'Landmark', v: 'Behind the school' },
      { k: 'Patients', v: '1 child' },
      { k: 'Risk', v: 'Swelling, child', urgent: true },
    ],
    ask: { native: 'কতক্ষণ আগে কামড়েছে?', gloss: 'How long ago was the bite?' },
    landmark: 'Govt School',
    at: { x: 0.64, y: 0.52 },
    atNarrow: { x: 0.56, y: 0.6 },
  },
]

/**
 * One call's timeline, in seconds of real time. The call's own clock runs faster (see CALL_CLOCK),
 * so a 12-second loop reads as the 38 seconds the demo call takes to reach dispatch.
 */
export const BEATS = {
  speakFrom: 0.5,
  perPiece: 0.42,
  fieldsFrom: 3.7,
  perField: 0.42,
  askAt: 5.6,
  dispatchAt: 6.9,
  end: 12.4,
}
export const CALL_CLOCK = 38 / BEATS.dispatchAt
