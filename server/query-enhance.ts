// Local bilingual query enhancer & prompt ensembler for SigLIP 2 semantic search.
// Translates Russian visual/fursuit/photography terms into natural English visual descriptions
// while keeping the original query in the prompt ensemble (zero external APIs).

interface PhraseRule {
  re: RegExp;
  en: string;
  isHumanContext?: boolean;
}

const PHRASE_RULES: PhraseRule[] = [
  { re: /человек\s+без\s+сьют[а-я]*/gi, en: 'a real human person without a costume mask', isHumanContext: true },
  { re: /без\s+сьют[а-я]*/gi, en: 'real human person without a costume mask', isHumanContext: true },
  { re: /без\s+маск[а-я]*/gi, en: 'real human face without a mask', isHumanContext: true },
  { re: /крупн[а-я]*\s+план[а-я]*/gi, en: 'extreme close-up macro headshot portrait filling the frame' },
  { re: /группов[а-я]*\s+(фото|снимок|кадр)[а-я]*/gi, en: 'wide group photo of many people and fursuiters posing together' },
  { re: /все\s+вместе/gi, en: 'large group photo of many people posing together' },
  { re: /красн[а-я]*\s+шапк[а-я]*/gi, en: 'wearing a bright red christmas santa hat' },
  { re: /новогодн[а-я]*\s+шапк[а-я]*/gi, en: 'wearing a red christmas santa claus hat' },
  { re: /разн[а-я]*\s+глаз[а-я]*/gi, en: 'heterochromia two different colored eyes blue and red' },
  { re: /со\s+спин[а-я]*/gi, en: 'seen from behind back view' },
  { re: /в\s+полн[а-я]*\s+рост/gi, en: 'full body standing shot' },
  { re: /ч[её]рно[\s-]+бел[а-я]*/gi, en: 'black and white' },
  { re: /бело[\s-]+розов[а-я]*/gi, en: 'white and pink' },
  { re: /ч[её]рно[\s-]+розов[а-я]*/gi, en: 'black and bright pink magenta' },
  { re: /ж[её]лто[\s-]+ч[её]рн[а-я]*/gi, en: 'yellow and black' },
  { re: /сине[\s-]+бел[а-я]*/gi, en: 'blue and white' },
  { re: /летуч[а-я]*\s+мыш[а-я]*/gi, en: 'bat' },
];

// Prefix-stem dictionary for Russian words (matched after lowercasing and ё -> е)
const STEM_MAP: Array<[string, string, 'color' | 'species' | 'scene' | 'prop' | 'human']> = [
  // Colors
  ['бел', 'white', 'color'],
  ['черн', 'black', 'color'],
  ['син', 'blue', 'color'],
  ['голуб', 'light blue cyan', 'color'],
  ['бирюз', 'teal turquoise', 'color'],
  ['мятн', 'mint teal', 'color'],
  ['желт', 'bright yellow', 'color'],
  ['золот', 'golden yellow', 'color'],
  ['рыж', 'orange ginger', 'color'],
  ['оранжев', 'orange', 'color'],
  ['красн', 'bright red', 'color'],
  ['бордов', 'maroon dark red', 'color'],
  ['розов', 'pink', 'color'],
  ['малин', 'magenta pink', 'color'],
  ['фиолет', 'purple violet', 'color'],
  ['сиренев', 'lavender purple', 'color'],
  ['зелен', 'green', 'color'],
  ['салатов', 'bright lime green', 'color'],
  ['коричн', 'brown', 'color'],
  ['бурый', 'brown', 'color'],
  ['кремов', 'cream beige', 'color'],
  ['бежев', 'beige tan', 'color'],
  ['сер', 'grey gray', 'color'],
  ['пятнист', 'spotted', 'color'],
  ['полосат', 'striped', 'color'],

  // Species & Fursuit types
  ['фурсьют', 'fursuit mascot costume', 'species'],
  ['сьют', 'fursuit mascot costume', 'species'],
  ['фурри', 'fursuit mascot', 'species'],
  ['пес', 'dog puppy', 'species'],
  ['пса', 'dog puppy', 'species'],
  ['псу', 'dog puppy', 'species'],
  ['собак', 'dog puppy', 'species'],
  ['щен', 'puppy dog', 'species'],
  ['песел', 'dog puppy', 'species'],
  ['волк', 'wolf', 'species'],
  ['волч', 'wolf', 'species'],
  ['лис', 'fox', 'species'],
  ['кот', 'cat feline', 'species'],
  ['кошк', 'cat feline', 'species'],
  ['котик', 'cat feline', 'species'],
  ['рыс', 'lynx', 'species'],
  ['хаск', 'husky dog', 'species'],
  ['маламут', 'husky malamute', 'species'],
  ['заяц', 'rabbit bunny', 'species'],
  ['зайк', 'rabbit bunny', 'species'],
  ['зайц', 'rabbit bunny', 'species'],
  ['крол', 'bunny rabbit', 'species'],
  ['дракон', 'dragon', 'species'],
  ['протоген', 'protogen fursuit with glowing black digital LED visor screen helmet', 'species'],
  ['прот', 'protogen glowing digital visor helmet', 'species'],
  ['панд', 'panda', 'species'],
  ['олен', 'deer with antlers', 'species'],
  ['череп', 'animal skull mask skulldog', 'species'],
  ['скал', 'animal skull mask skulldog', 'species'],
  ['енот', 'raccoon', 'species'],
  ['медве', 'bear', 'species'],
  ['мишк', 'bear', 'species'],
  ['сов', 'owl bird', 'species'],
  ['птиц', 'bird', 'species'],
  ['ворон', 'crow raven bird', 'species'],
  ['тигр', 'tiger', 'species'],
  ['лев', 'lion', 'species'],
  ['льв', 'lion', 'species'],
  ['акул', 'shark', 'species'],
  ['динозавр', 'dinosaur', 'species'],
  ['коз', 'goat', 'species'],
  ['мыш', 'mouse rat', 'species'],
  ['лошад', 'horse', 'species'],
  ['кон', 'horse', 'species'],
  ['единорог', 'unicorn', 'species'],
  ['пони', 'pony', 'species'],
  ['аниме', 'anime kigurumi mask', 'species'],
  ['кигурум', 'kigurumi anime mask', 'species'],

  // Props, accessories & body parts
  ['шапк', 'winter hat santa hat', 'prop'],
  ['колпак', 'santa claus hat', 'prop'],
  ['новогод', 'christmas santa', 'prop'],
  ['сант', 'santa claus hat', 'prop'],
  ['рог', 'big deer antlers branching horns', 'prop'],
  ['очк', 'eyeglasses glasses', 'prop'],
  ['шарф', 'scarf', 'prop'],
  ['куртк', 'winter jacket coat', 'prop'],
  ['пуховик', 'winter jacket coat', 'prop'],
  ['камер', 'holding a photo camera', 'prop'],
  ['фотоаппарат', 'holding a camera', 'prop'],
  ['телефон', 'holding a smartphone', 'prop'],
  ['лап', 'fluffy fursuit paws', 'prop'],
  ['хвост', 'fluffy tail', 'prop'],
  ['уш', 'animal ears', 'prop'],
  ['глаз', 'big expressive eyes', 'prop'],
  ['гетерохром', 'heterochromia different colored eyes', 'prop'],
  ['язык', 'sticking tongue out', 'prop'],
  ['бант', 'bow ribbon', 'prop'],
  ['палк', 'holding a long stick lightsaber', 'prop'],
  ['меч', 'holding a sword lightsaber stick', 'prop'],
  ['пакет', 'holding a plastic bag', 'prop'],
  ['рюкзак', 'backpack', 'prop'],
  ['ошейник', 'collar', 'prop'],
  ['визор', 'glowing LED digital visor screen mask', 'prop'],
  ['экран', 'glowing digital visor screen', 'prop'],
  ['светящ', 'glowing neon LED lights', 'prop'],

  // Poses, framing, scenes & weather
  ['обним', 'hugging each other closely, affectionate cuddle embrace', 'scene'],
  ['объят', 'hugging cuddle embrace', 'scene'],
  ['групп', 'wide group photo of many people and fursuiters posing together', 'scene'],
  ['толп', 'large crowd group photo of many people together', 'scene'],
  ['много', 'many people crowd group photo', 'scene'],
  ['снег', 'deep white snow on ground winter outdoors', 'scene'],
  ['снеж', 'snowy winter scene', 'scene'],
  ['зим', 'winter snow trees outdoors', 'scene'],
  ['сугроб', 'deep snowdrifts winter', 'scene'],
  ['парк', 'winter park trees outdoors', 'scene'],
  ['лес', 'forest trees winter outdoors', 'scene'],
  ['дерев', 'trees park background', 'scene'],
  ['мост', 'bridge railing embankment', 'scene'],
  ['рек', 'frozen river waterfront embankment', 'scene'],
  ['город', 'city buildings urban background', 'scene'],
  ['здан', 'buildings background', 'scene'],
  ['улиц', 'outdoors street', 'scene'],
  ['портрет', 'close-up portrait headshot', 'scene'],
  ['макро', 'extreme close-up macro portrait', 'scene'],
  ['близк', 'close-up portrait', 'scene'],
  ['селф', 'selfie close-up', 'scene'],
  ['сзад', 'seen from behind back view', 'scene'],
  ['спин', 'back view from behind', 'scene'],
  ['боком', 'side profile view', 'scene'],
  ['профил', 'side profile view', 'scene'],
  ['сид', 'sitting down', 'scene'],
  ['леж', 'lying down on snow', 'scene'],
  ['сто', 'standing outdoors', 'scene'],
  ['весел', 'happy playful joyful', 'scene'],
  ['улыб', 'smiling happy expression', 'scene'],
  ['ноч', 'night dark evening lighting', 'scene'],
  ['вечер', 'evening twilight lighting', 'scene'],
  ['солнц', 'bright sunlight sunny day', 'scene'],
  ['закат', 'golden sunset warm light', 'scene'],
  ['вдвоем', 'two characters posing together duo', 'scene'],
  ['двое', 'two characters posing together duo', 'scene'],
  ['пара', 'two characters posing together pair', 'scene'],
  ['друз', 'friends posing together', 'scene'],

  // Human context
  ['человек', 'real human person face without costume', 'human'],
  ['люд', 'real human people faces without masks', 'human'],
  ['фотограф', 'human photographer holding camera', 'human'],
  ['лиц', 'human face portrait', 'human'],
  ['парен', 'young man human face', 'human'],
  ['девушк', 'young woman human face', 'human'],
];

const RU_STOPWORDS = new Set([
  'и', 'в', 'на', 'с', 'со', 'по', 'из', 'у', 'о', 'об', 'к', 'от', 'до', 'для', 'за', 'над', 'под', 'при',
  'фото', 'фотка', 'фотки', 'фотография', 'фотографии', 'снимок', 'кадр', 'картинка', 'где', 'как', 'это', 'тут',
]);

function hasCyrillic(s: string): boolean {
  return /[а-яё]/i.test(s);
}

/**
 * Builds 1-4 concise, high-signal prompts for SigLIP 2 text embedding ensembling.
 * Keeps latency tiny (~40-80ms total) while dramatically improving Russian & fursuit query precision.
 */
export function buildSemanticPrompts(rawQuery: string): string[] {
  const clean = rawQuery.trim().replace(/\s+/g, ' ');
  if (!clean) return [];

  if (!hasCyrillic(clean)) {
    const low = clean.toLowerCase();
    return Array.from(new Set([`a photo of ${low}`, low]));
  }

  let working = clean.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
  const enParts: string[] = [];
  let hasColorOrSpecies = false;
  let hasExplicitFursuit = false;
  let isHumanQuery = false;

  for (const rule of PHRASE_RULES) {
    if (rule.re.test(working)) {
      enParts.push(rule.en);
      if (rule.isHumanContext) isHumanQuery = true;
      working = working.replace(rule.re, ' ');
    }
  }

  const tokens = working
    .replace(/[^a-zа-я0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0 && !RU_STOPWORDS.has(t));

  let translatedTokens = 0;
  for (const tok of tokens) {
    if (/^[a-z0-9-]+$/i.test(tok)) {
      enParts.push(tok);
      translatedTokens += 1;
      continue;
    }

    // Find longest matching Russian stem
    let bestMatch: (typeof STEM_MAP)[number] | null = null;
    for (const entry of STEM_MAP) {
      if (tok.startsWith(entry[0])) {
        if (!bestMatch || entry[0].length > bestMatch[0].length) {
          bestMatch = entry;
        }
      }
    }

    if (bestMatch) {
      enParts.push(bestMatch[1]);
      translatedTokens += 1;
      if (bestMatch[2] === 'color' || bestMatch[2] === 'species') hasColorOrSpecies = true;
      if (bestMatch[0] === 'фурсьют' || bestMatch[0] === 'сьют' || bestMatch[0] === 'протоген') {
        hasExplicitFursuit = true;
      }
      if (bestMatch[2] === 'human') isHumanQuery = true;
    }
  }

  const prompts: string[] = [];
  if (enParts.length > 0) {
    const enPhrase = enParts.join(' ');
    if (hasColorOrSpecies && !hasExplicitFursuit && !isHumanQuery) {
      prompts.push(`a photo of a ${enPhrase} fursuit`);
      prompts.push(`${enPhrase} mascot costume`);
    } else {
      prompts.push(`a photo of ${enPhrase}`);
      prompts.push(enPhrase);
    }
  }

  // Always include the native Russian phrasing too (SigLIP 2 is multilingual, so untranslated RU words still work!)
  const ruLow = clean.toLocaleLowerCase('ru-RU');
  prompts.push(`фотография: ${ruLow}`);
  if (translatedTokens === 0 && enParts.length === 0) {
    prompts.push(ruLow);
  }

  return Array.from(new Set(prompts)).slice(0, 4);
}
