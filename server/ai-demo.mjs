import { skills, styles } from './prompts.mjs';

const examplesByScene = {
  coffee: {
    turns: ['我今天脑子有点转不动，刚好想借这个时间出去走走。', '上次从地铁站出来我闻到一股面包香，才发现街角新开了一家。', '也行。你要是有别的安排，我就先去转一圈。'],
    hint: '留意对方提到的咖啡、街角小店或想出去走走，从一个细节继续。',
    replies: ['我也想出去透透气。那家店你去过吗？', '午后的续航就靠这一杯了。你有想试的店吗？', '听起来刚好可以换换脑子。你想一起去，还是今天想自己走走？', '街角那家我好像也经过过。你更在意咖啡，还是想找个能坐一会儿的地方？'],
  },
  quiet: {
    turns: ['嗯，我还挺喜欢这里，没怎么认识其他人。', '我其实有看到窗边那几本摄影集，封面挺好看。', '我可能先去看看展品，等会儿聊。'],
    hint: '你可以从环境里的具体东西聊起，给对方一个简单的入口。',
    replies: ['我也是第一次来，这里比我想象中安静。', '我进门先找了个能安静待两分钟的角落，结果刚好找到这儿。', '如果你想自己待会儿也可以。我刚才在看窗边那几本摄影集。', '我看到窗边有几本摄影集。你比较喜欢这种照片，还是更喜欢插画？'],
  },
  decline: {
    turns: ['好吧，是最近比较忙吗？我还以为你周末会有空。', '我知道了，那我先去问问其他人。', '下次提前约吧，挑个我们都方便的时间。'],
    hint: '想一想这次愿不愿意见面、下次是否有意愿，再决定要不要留一个下一次。',
    replies: ['这周想留在家休息，我就不去了。你们玩得开心。', '我这周给自己排了一个沙发班，聚会这次先不去啦。', '谢谢你想到我。这周我想留点时间休息，祝你们玩得开心。', '这周末我先休息。你要是愿意，下周我们可以找个下午喝杯东西。'],
  },
};

const focusBySkill = {
  topic: '从对方提到的一处细节继续，让对方能接着分享。',
  listen: '选出对方话里的重点，回应或确认你是否理解对了。',
  emotion: '先回应可能的感受，留出空间让对方补充。',
  natural: '试试用你平时会说的词，把真正想表达的意思说清楚。',
  humor: '从你自己的体验或两人共同的处境出发，把语气放轻一点。',
  logic: '先说最重要的事，再补充支持它的一个具体细节。',
  boundary: '把自己能做到或愿意做的范围说清楚。',
  adapt: '用一句话确认变化，再提出一种当下做得到的安排。',
};

const adviceByStyle = [
  ['先用自己平时说话的方式回应。', '让对方容易接话。', '可能顺着你提到的细节说下去。', '一般闲聊或刚认识时。'],
  ['用自己的处境制造一点轻松感。', '缓和气氛，同时给对方留有选择。', '可能笑一下，也可能直接回到原来的事。', '关系熟悉、现场气氛放松时。'],
  ['同时表达你的感受和对对方的理解。', '让对方看见你的态度。', '可能补充感受，或直接说出自己的安排。', '需要顾及感受或彼此界限时。'],
  ['选择已经出现的细节继续聊。', '为下一轮互相分享创造一个入口。', '可能选一个方向展开。', '彼此愿意继续聊、时间允许时。'],
];

const fallbackReplies = [
  '嗯，我听到了。你想从哪件事说起？',
  '我反应有点慢，给我两秒消化一下。',
  '我想先听听你最在意的地方。你愿意说说吗？',
  '刚才说到的那件事，后来有进展吗？',
];

const drillSignals = {
  topic: /[？?]|哪些|哪家|后来|怎么|为什么|什么样/, 
  listen: /听起来|你是说|你的意思|你提到|我听到|我理解|就是说/,
  emotion: /累|辛苦|难受|委屈|失落|烦|焦虑|担心|开心|紧张|压力/,
  natural: /我想|我打算|我觉得|我希望|我可以|我没|谢谢|这次|今天/,
  humor: /哈哈|算是|仿佛|像|差点|专属|营业|电量|罢工|续航/,
  logic: /因为|先.+再|已经|所以|建议|预计|下午|上午|明天/,
  boundary: /不行|不会|不想|没空|不方便|不能|只可以|只能|这次不|我需要|我愿意/,
  adapt: /改成|重新|换|延后|那就|先.+再|可以先|等.+再|现在可以/,
};

function sampleReply(scene, turns, history, difficulty) {
  const last = history.at(-1) ?? '';
  if (/先走|再见|下次聊/.test(last)) return '好，下次聊。';
  if (turns) {
    if (difficulty === '高级' && history.length > 1 && !/[？?]/.test(last)) return turns.at(-1);
    if (scene.id === 'coffee' && /手冲|豆子|酸/.test(last)) return '我喜欢果香比较明显的手冲。有时候还会带几包豆子来公司。';
    return turns[(Math.max(0, history.length - 1)) % turns.length];
  }
  if (scene.skills?.includes('boundary')) {
    return history.length % 2 ? '我明白你的想法。那你现在方便做的是什么？' : '嗯，我先考虑一下。我们晚些再确认。';
  }
  return history.length % 2 ? '原来你是这样想的。我倒是没太想过这点。' : '嗯，有道理。你刚才说的那件事后来怎么样了？';
}

function reportFor(scene, userTurns) {
  const last = userTurns.at(-1);
  const observedQuestion = userTurns.find(turn => /[？?]/.test(turn));
  const focus = scene.skills?.[0] ?? 'topic';
  const evidence = last?.slice(0, 160);
  return {
    summary: `你在「${scene.title}」里尝试了 ${userTurns.length} 次回应。`,
    strengths: observedQuestion ? [`你用「${observedQuestion.slice(0, 60)}」主动邀请了对方回应。`] : [],
    issues: userTurns.length > 1 && focus === 'topic' && !observedQuestion
      ? [{ skill: 'topic', issue: '可以用更明确的细节把话题递回去', evidence, advice: focusBySkill.topic }]
      : [],
    examples: last ? [{ quote: evidence, comment: '把这句放回当时的情境，想一想对方最容易从哪个细节继续。', rewrite: last }] : [],
    missed: [],
    techniques: [focusBySkill[focus] ?? focusBySkill.topic],
    nextGoal: focusBySkill[focus] ?? focusBySkill.topic,
    dimensions: Object.keys(skills).map(skill => {
      if (skill === 'topic' && userTurns.length > 1 && observedQuestion) return { skill, rating: 2, note: '试用了主动提问。还可以换个场景观察。' };
      return { skill, rating: null, note: '本次对话中缺少足够的观察。' };
    }),
  };
}

export async function runDemo(kind, context) {
  const scene = context.scene ?? {};
  const dialog = context.messages ?? [];
  const userTurns = dialog.filter(turn => turn.role === 'user').map(turn => turn.content);
  const examples = examplesByScene[scene.id];
  const lastPeer = dialog.findLast(turn => turn.role === 'assistant')?.content ?? scene.opening;
  const focus = focusBySkill[scene.skills?.[0]] ?? focusBySkill.topic;
  const answer = context.answer?.trim() ?? '';

  switch (kind) {
    case 'role':
      return { reply: sampleReply(scene, examples?.turns, userTurns, context.difficulty) };
    case 'hints':
      return { title: '从对方刚说的话开始', items: [examples?.hint ?? focus, '想一想此刻是需要先回应感受，还是确认具体信息。', '如果你想分享自己的经历，可以挑一个和前文有关的细节。'] };
    case 'suggestions':
      return { items: styles.map((style, index) => {
        const [why, effect, possibleReply, suitable] = adviceByStyle[index];
        return { style, text: (examples?.replies ?? fallbackReplies)[index], why, effect, possibleReply, suitable };
      }) };
    case 'analysis':
      return { observations: [{ issue: userTurns.length ? '看看上一句是否留下了容易承接的细节' : '从开场里挑一个值得回应的细节', evidence: lastPeer ?? userTurns.at(-1), advice: focus }] };
    case 'report':
      return reportFor(scene, userTurns);
    case 'expression':
      return { feedback: `读一遍「${answer.slice(0, 100)}」，检查你的真实意图能不能在第一遍听懂。`, strength: '你已经写下了自己的说法，可以和参考表达比较它们各自的语气。', nextTry: '留下最想表达的那句，试着删去一个多余的解释。' };
    case 'coach':
      return { reply: `我们可以从你遇到的具体对话开始。${userTurns.length ? `你提到「${userTurns.at(-1).slice(0, 80)}」。` : ''}想一想当时你最希望对方理解什么，把它试着用一句话说清楚。` };
    case 'drill': {
      const exercise = context.exercise;
      const passed = drillSignals[exercise.skill]?.test(answer) ?? false;
      const skillName = skills[exercise.skill] ?? '目标技能';
      const hint = passed || context.hintLevel >= 2 ? '' : (exercise.hints ?? []).slice(context.hintLevel ?? 0).join(' ');
      const feedback = passed
        ? `你的「${answer.slice(0, 60)}」有尝试运用${skillName}。换个情境，再试一次。`
        : `试着让「${answer.slice(0, 60)}」更贴近这次练习的目标。${focusBySkill[exercise.skill] ?? ''}`;
      return { passed, feedback, hint };
    }
    default:
      throw new TypeError(`Unknown AI task: ${kind}`);
  }
}
