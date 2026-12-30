import { commandData } from '../commands.js';

const MAX_MESSAGE = 2000; // giới hạn của Discord

export const same = (text) => text.normalize('NFC').trim().toLowerCase();
/** Chữ do thành viên đặt, đưa vào lời nhắc trên một dòng. */
export const oneLine = (text, size) => String(text).replaceAll(/\s+/g, ' ').trim().slice(0, size);

export const COMMANDS = new Set([...commandData.map(({ name }) => name), 'xidach', 'caidat']);
const SETTINGS_PAGES = ['setup', 'thiendao', 'linhthach', 'xem', 'kenh', 'role-moc', 'xoa-moc'];
const COMMAND_TEXT = new RegExp(
  ['`\\/([a-z]+)(?: ([a-z-]+))?`', `(?<![\\p{L}\\d_\`/<.:])\\/([a-z]+)(?: (${SETTINGS_PAGES.join('|')}))?(?![\\p{L}\\d_/-])`].join('|'),
  'gu',
);

/** Đổi tên lệnh trong câu trả lời thành lệnh bấm được. `ids` là { tên lệnh: ID }, thiếu ID thì giữ chữ thường. */
export function linkCommands(text, ids = {}) {
  const linked = text.replaceAll(COMMAND_TEXT, (whole, quoted, quotedPage, bare, barePage) => {
    const name = quoted ?? bare;
    const page = quotedPage ?? barePage;
    if (!Object.hasOwn(ids, name)) return whole;
    // Lệnh có lệnh con chỉ bấm được khi kèm lệnh con, các lệnh khác thì ngược lại.
    if (name === 'caidat') return SETTINGS_PAGES.includes(page) ? `</caidat ${page}:${ids.caidat}>` : whole;
    if (quotedPage) return whole;
    return `</${name}:${ids[name]}>${barePage ? ` ${barePage}` : ''}`;
  });
  return linked.length > MAX_MESSAGE ? text : linked;
}

/** Ngược lại với linkCommands, để AI đọc được tin cũ của bot. */
export const plainCommands = (text) => text.replaceAll(/<\/([^:>]+):\d+>/g, '/$1');
