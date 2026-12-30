import { config } from '../../config.js';
import { createDrafts } from './drafts.js';
import { createLookup } from './lookup.js';
import { createPrompt } from './prompt.js';
import { COMMANDS, linkCommands, oneLine, plainCommands } from './text.js';
import { LOOKUP, TOOLS, keywordOf, readCall } from './tools.js';

const MAX_DRAFTS = 3;
const MAX_REPLY = 1900;
const MAX_LOOKUPS = 3;
const TYPING_MS = 8000;
const NOT_ADMIN = 'Chỉ người có quyền Manage Server mới tạo hoặc đổi được, kể cả qua AI.';
const FAILED = 'Linh thú đang bế quan, chưa trả lời được. Hãy thử lại sau ít phút.';

/** Trợ lý AI: trả lời khi được tag và soạn bản nháp cho quản trị xác nhận. */
export function createAssistant({ store, api, setup, predictions, events, runAi }) {
  const lookup = createLookup({ store });
  const { commandHelp, systemPrompt } = createPrompt({ store, lookup });
  const { plan, sendDraft, answer: answerDraft } = createDrafts({ store, api, setup, predictions, events, reply });
  const busy = new Set();
  /** Vài câu gần nhất của từng người ở từng kênh: { at, turns: [[hỏi, đáp]] }. */
  const memory = new Map();

  /** Gọi model, trả về { text, calls }. Luôn ghi lại lượng Neurons đã dùng. */
  async function think(question, history, now, { toolChoice = 'auto', found = null } = {}) {
    const { model, maxTokens, temperature, timeoutMs, neuronsPerToken, failedNeurons } = config.ai;
    const messages = [
      { role: 'system', content: systemPrompt(question, history, now, found) },
      ...history.flatMap(([asked, answered]) => [
        { role: 'user', content: asked },
        { role: 'assistant', content: answered },
      ]),
      { role: 'user', content: question.text },
    ];
    // Đã tra rồi, hoặc đang bắt soạn bản nháp, thì không cho tra nữa.
    const tools = [...(question.admin ? TOOLS : []), ...(found === null && toolChoice === 'auto' ? [LOOKUP] : [])];
    const controller = new AbortController();
    let timer;
    let neurons = failedNeurons;
    try {
      const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error('AI trả lời quá lâu'));
          controller.abort();
        }, timeoutMs);
      });
      const input = {
        messages,
        max_completion_tokens: maxTokens,
        temperature,
        // Để model suy nghĩ thì chậm gấp nhiều lần và tốn gấp đôi mà không trả lời tốt hơn.
        chat_template_kwargs: { enable_thinking: false },
        ...(tools.length && { tools, tool_choice: toolChoice }),
      };
      const result = await Promise.race([runAi(model, input, { signal: controller.signal }), timeout]);
      const { usage, choices } = result ?? {};
      if (usage) {
        neurons = usage.prompt_tokens * neuronsPerToken.input + usage.completion_tokens * neuronsPerToken.output;
      }
      const message = choices?.[0]?.message ?? {};
      return { text: (message.content ?? '').trim(), calls: message.tool_calls ?? [] };
    } finally {
      clearTimeout(timer);
      store.addNeurons(question.user.id, neurons, now);
    }
  }

  async function reply({ channelId, messageId, commandIds }, data) {
    await api.send(channelId, {
      ...data,
      content: linkCommands(data.content, commandIds),
      message_reference: { message_id: messageId, fail_if_not_exists: false },
      allowed_mentions: { parse: [], replied_user: true },
    });
  }

  /** Trả lời một câu hỏi, trả về nội dung để nhớ cho câu sau. */
  async function respond(question, history, now) {
    let { text, calls } = await think(question, history, now);
    const isLookup = (call) => call?.function?.name === LOOKUP.function.name;
    const lookups = calls.filter(isLookup);
    calls = calls.filter((call) => !isLookup(call));
    if (lookups.length && !calls.length) {
      const found = lookups.slice(0, MAX_LOOKUPS).map((call) => lookup.search(question.guildId, question.user.id, keywordOf(call)));
      ({ text, calls } = await think(question, history, now, { found: found.join('\n') }));
      calls = calls.filter((call) => !isLookup(call));
    }
    if (question.admin && !calls.length && /bản nháp/i.test(text)) {
      // Đôi khi model chỉ nói là đang soạn mà không gọi công cụ.
      ({ calls } = await think(question, history, now, { toolChoice: 'required' }));
      text = 'Mình chưa soạn được bản nháp, hãy nói cụ thể hơn nhé.';
    }
    if (!calls.length) {
      const content = text.slice(0, MAX_REPLY) || 'Mình chưa hiểu ý bạn, hãy nói rõ hơn nhé.';
      await reply(question, { content });
      return content;
    }
    if (!question.admin) {
      await reply(question, { content: NOT_ADMIN });
      return NOT_ADMIN;
    }
    const plans = calls.slice(0, MAX_DRAFTS).map((call) => {
      const draft = readCall(call);
      return draft ? plan(question, draft, now) : { error: 'Mình chưa rõ yêu cầu này, hãy nói cụ thể hơn.' };
    });
    const errors = plans.filter(({ error }) => error).map(({ error }) => `⚠️ ${error}`);
    if (errors.length) await reply(question, { content: errors.join('\n').slice(0, MAX_REPLY) });
    const drafts = plans.filter(({ error }) => !error);
    for (const item of drafts) await sendDraft(question, item, now);
    return [...errors, ...drafts.map((item) => `(Đã soạn bản nháp, chờ xác nhận) ${item.title}: ${item.text}`)].join('\n');
  }

  const memoryKey = ({ guildId, channelId, user }) => `${guildId}:${channelId}:${user.id}`;

  function remember(question, now, asked, answer) {
    const key = memoryKey(question);
    memory.set(key, { at: now, turns: [...recall(key, now), [asked, answer]].slice(-config.ai.memoryTurns) });
  }

  function recall(key, now) {
    for (const [other, { at }] of memory) if (at <= now - config.ai.memoryMs) memory.delete(other);
    return memory.get(key)?.turns ?? [];
  }

  return {
    /**
     * Một người tag bot: { guild, guildId, channelId, messageId, user: { id, name }, joinedAt, admin, text, quoted }.
     * `quoted` là tin của bot đang được trả lời, nếu có. `commandIds` là { tên lệnh: ID } để lệnh bấm được.
     * `mentioned` là [{ id, name }] những người khác được tag, hồ sơ của họ được đưa cho AI.
     * `canCommand(channelId)` cho biết người hỏi có quyền dùng lệnh ở kênh đó không.
     */
    async ask(question, now = Date.now()) {
      const { channelId, user } = question;
      if (!runAi || busy.has(user.id)) return;
      const asked = plainCommands(question.text).trim().slice(0, config.ai.maxQuestion);
      if (!asked) {
        await reply(question, {
          content: `Hãy tag mình kèm câu hỏi, ví dụ: đột phá Trúc Cơ cần gì?${question.admin ? '\nQuản trị có thể nói: tạo dự đoán T1 hay GenG thắng, x2 linh khí trong 2 giờ, đổi kênh chào mừng.' : ''}`,
        });
        return;
      }
      const typed = /^\/([a-z]+)$/.exec(asked)?.[1];
      if (COMMANDS.has(typed)) {
        const content = commandHelp(question, typed);
        await reply(question, { content });
        remember(question, now, asked, content);
        return;
      }
      const quota = store.takeQuestion(user.id, now);
      if (quota !== 'ok') {
        const reset = Math.ceil((Math.floor(now / 86_400_000) + 1) * 86_400);
        await reply(question, {
          content: `${quota === 'user' ? `Bạn đã hỏi đủ ${config.ai.questionsPerDay} câu hôm nay` : 'Hôm nay linh thú đã dùng hết linh lực miễn phí'}, hãy quay lại <t:${reset}:R> nhé.`,
        });
        return;
      }
      busy.add(user.id);
      const typing = () => void api.typing(channelId).catch(() => {});
      typing();
      const timer = setInterval(typing, TYPING_MS);
      try {
        const turns = recall(memoryKey(question), now);
        const quote = oneLine(plainCommands(question.quoted ?? ''), 500);
        // Tin đã có trong các câu gần nhất thì không nhắc lại.
        const known = turns.some((turn) => turn.some((said) => oneLine(said, Infinity).includes(quote)));
        const quoted = known ? '' : quote;
        const text = quoted ? `(Đang trả lời tin của bot: "${quoted}")\n${asked}` : asked;
        const answer = await respond({ ...question, text }, turns, now);
        remember(question, now, text, answer);
      } catch (error) {
        console.error('Trợ lý AI lỗi:', error);
        await reply(question, { content: FAILED });
      } finally {
        clearInterval(timer);
        busy.delete(user.id);
      }
    },

    /** Nút Xác nhận hoặc Hủy dưới bản nháp. Quyền quản trị đã được kiểm tra ở features/index.js. */
    answerDraft,
  };
}
