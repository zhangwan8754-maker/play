/**
 * Objective Personality（OP）官方课程术语表。
 *
 * 两个用途：
 *  1. 作为 Whisper 的 `prompt`，让语音识别不要把 "Ni / Se / Demon Fe" 之类的
 *     行话听成别的词。
 *  2. 作为翻译的术语约束，保证同一个概念每次翻出来都一样。
 *
 * 用户可以在选项页里追加自己的条目（每行 "English = 中文"）。
 */

export const OP_GLOSSARY = [
  // 八个功能
  ['Ni', '内向直觉 Ni'],
  ['Ne', '外向直觉 Ne'],
  ['Si', '内向感觉 Si'],
  ['Se', '外向感觉 Se'],
  ['Ti', '内向思考 Ti'],
  ['Te', '外向思考 Te'],
  ['Fi', '内向情感 Fi'],
  ['Fe', '外向情感 Fe'],
  ['Intuition', '直觉'],
  ['Sensing', '感觉'],
  ['Thinking', '思考'],
  ['Feeling', '情感'],

  // 功能的分组
  ['Observer', '观察者功能（Observer）'],
  ['Observers', '观察者功能（Observers）'],
  ['Decider', '决策者功能（Decider）'],
  ['Deciders', '决策者功能（Deciders）'],
  ['Oi', '内向观察 Oi'],
  ['Oe', '外向观察 Oe'],
  ['Di', '内向决策 Di'],
  ['De', '外向决策 De'],
  ['Sensory', 'Sensory（感官功能）'],
  ['De/Sensory', 'De/Sensory'],

  // 双面结构
  ['Savior', 'Savior（救世主功能）'],
  ['Demon', 'Demon（恶魔功能）'],
  ['Saviors', 'Savior 功能'],
  ['Demons', 'Demon 功能'],
  ['Four Sides of the Mind', '心智的四个面（Four Sides of the Mind）'],
  ['Human Need', 'Human Need（人性需求面）'],
  ['Self', 'Self（自我面）'],
  ['Tribe', 'Tribe（部落面）'],
  ['Double Activated', 'Double Activated（双激活）'],
  ['Double Frozen', 'Double Frozen（双冻结）'],

  // 硬币 / 翻面
  ['coin', 'coin（硬币，即一组二选一的特质）'],
  ['coins', 'coins（硬币）'],
  ['flip', 'flip（翻面）'],
  ['flips', 'flips（翻面）'],
  ['Single Observer', '单观察者 Single Observer'],
  ['Single Decider', '单决策者 Single Decider'],
  ['Double Observer', '双观察者 Double Observer'],
  ['Double Decider', '双决策者 Double Decider'],
  ['Consume', 'Consume（消费）'],
  ['Blast', 'Blast（爆发）'],
  ['Sleep', 'Sleep（睡眠）'],
  ['Play', 'Play（玩耍）'],
  ['animal', 'animal（动物）'],
  ['animals', 'animals（动物）'],
  ['Energy', 'Energy（能量）'],
  ['Info', 'Info（信息）'],
  ['Info Animal', 'Info 动物'],
  ['Energy Animal', 'Energy 动物'],
  ['Introverted', '内向'],
  ['Extroverted', '外向'],
  ['Masculine', 'Masculine（阳性/M）'],
  ['Feminine', 'Feminine（阴性/F）'],
  ['MF', 'MF（阳性—阴性）'],
  ['FM', 'FM（阴性—阳性）'],
  ['Responsible', 'Responsible（负责型）'],
  ['Gather', 'Gather（收集）'],
  ['Organize', 'Organize（组织）'],
  ['Introverted Sensing', '内向感觉'],
  ['Extroverted Intuition', '外向直觉'],

  // 课程与社群常用词
  ['type', 'type（类型）'],
  ['typing', 'typing（定型）'],
  ['typed', '被定型'],
  ['mistype', 'mistype（定型错误）'],
  ['OPS', 'OPS（Objective Personality System）'],
  ['Objective Personality', 'Objective Personality'],
  ['Dave', 'Dave'],
  ['Shannon', 'Shannon'],
  ['Shan', 'Shan'],
  ['Jung', '荣格'],
  ['Jungian', '荣格式的'],
  ['cognitive function', '认知功能'],
  ['subconscious', '潜意识'],
  ['unconscious', '无意识'],
];

/** Whisper 的 prompt 只能放一小段文本，取术语英文侧即可。 */
export function asrPrompt(extraLines = '') {
  const terms = OP_GLOSSARY.map(([en]) => en);
  const extra = parseCustom(extraLines).map(([en]) => en);
  const all = [...new Set([...terms, ...extra])].join(', ');
  return (
    'Objective Personality lecture transcript. Jargon that appears: ' +
    all.slice(0, 850)
  );
}

/** 翻译用的术语表文本。 */
export function glossaryText(extraLines = '') {
  const merged = new Map();
  for (const [en, zh] of OP_GLOSSARY) merged.set(en, zh);
  for (const [en, zh] of parseCustom(extraLines)) merged.set(en, zh);
  return [...merged].map(([en, zh]) => `${en} = ${zh}`).join('\n');
}

export function parseCustom(text) {
  if (!text) return [];
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const i = line.indexOf('=');
      if (i < 0) return null;
      const en = line.slice(0, i).trim();
      const zh = line.slice(i + 1).trim();
      return en && zh ? [en, zh] : null;
    })
    .filter(Boolean);
}
