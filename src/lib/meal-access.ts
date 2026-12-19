import { Permission, Role } from 'appwrite';

const publicRead = Permission.read(Role.users());
const anyoneRead = Permission.read(Role.any());

// First production deployment with the Private checkbox (90f778f).
const privacyIntroduced = Date.parse('2026-12-12T15:04:01Z');

type MealSharingRow = {
  $permissions?: readonly string[];
  $updatedAt?: string;
  circle: string;
};

export function mealAccess(meal?: MealSharingRow) {
  const permissions = meal?.$permissions ?? [];
  const groupIds = permissions.flatMap((permission) => {
    const match = permission.match(/^read\("team:([^"/]+)"\)$/);
    return match ? [match[1]] : [];
  });
  // Older saves always wrote the group name and team grant. Use the last
  // write, not creation, so a later Private selection takes precedence.
  const legacyGroup = !!meal?.circle && Date.parse(meal.$updatedAt ?? '') < privacyIntroduced;
  const publicGroupRecipe = groupIds.length > 0 && (meal?.circle === '' || legacyGroup);
  return {
    groupIds,
    isPrivate: !publicGroupRecipe && !permissions.includes(publicRead) && !permissions.includes(anyoneRead)
  };
}

export function mealReaders(groupIds: readonly string[], isPrivate: boolean) {
  return [
    ...groupIds.map((id) => Permission.read(Role.team(id))),
    ...(isPrivate ? [] : [publicRead])
  ];
}

export function mealPermissions(ownerId: string, groupIds: readonly string[] = [], isPrivate = true) {
  return [
    Permission.read(Role.user(ownerId)),
    Permission.update(Role.user(ownerId)),
    Permission.delete(Role.user(ownerId)),
    ...mealReaders(groupIds, isPrivate)
  ];
}
