import { REALMS } from '../rules/realms.js';

/** Vì sao không thể dùng role này làm role mốc, hoặc null nếu dùng được. */
export function roleProblem(guild, role) {
  if (role.id === guild.id || role.managed) return 'Role này do Discord hoặc bot khác quản lý.';
  if (!guild.roles.everyone.permissions.has(role.permissions.bitfield, false)) {
    return 'Role này có quyền riêng, không nên phát tự động theo cảnh giới.';
  }
  if (!role.editable) return 'Bot cần quyền Manage Roles và role của bot phải nằm trên role này.';
  return null;
}

/** Gán các role mốc thành viên đã đạt nhưng chưa có. Lỗi chỉ được ghi log. */
export async function syncRealmRoles(store, guild, userId, realm) {
  const rows = store.getRealmRoles(guild.id).filter((item) => item.realm <= realm);
  if (!rows.length) return;
  try {
    const member = await guild.members.fetch(userId);
    for (const { realm: required, role_id: roleId } of rows) {
      if (member.roles.cache.has(roleId)) continue;
      const { name } = REALMS[required];
      const role = guild.roles.cache.get(roleId);
      const problem = role ? roleProblem(guild, role) : 'Role đã bị xóa.';
      if (problem) {
        console.warn(`[${guild.name}] Bỏ qua role mốc ${name}: ${problem}`);
        continue;
      }
      await member.roles
        .add(roleId, `Đạt cảnh giới ${name}`)
        .catch((error) => console.error(`[${guild.name}] Không gán được role mốc ${name}:`, error));
    }
  } catch (error) {
    console.error(`[${guild.name}] Không gán được role mốc:`, error);
  }
}
