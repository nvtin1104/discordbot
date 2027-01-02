import catalog from '../catalog/an-oan.json' with { type: 'json' };
import { TRAITS } from './personality.js';
import { REALMS } from './realms.js';
import { ITEMS } from './items.js';

export const FEUD = catalog.settings;
export const KIN = catalog.kin;
export const BEAST_GRUDGE = catalog.beasts;
export const OVERLORDS = catalog.overlords;

export const clampGrudge = (value) => Math.max(0, Math.min(FEUD.max, Math.round(value)));
/** Đại năng yêu thú cai quản cảnh giới này: { name, emoji }. */
export const overlordOf = (realm) => OVERLORDS[Math.min(OVERLORDS.length - 1, Math.floor((realm * OVERLORDS.length) / REALMS.length))];
/** NPC này có thích món đó không. */
export const likes = (npc, item) => (catalog.likes[Object.keys(TRAITS)[npc.tinh_cach - 1]] ?? []).includes(ITEMS[item]?.base ?? item);
