import { Permission, Role } from 'appwrite';

const publicRead = Permission.read(Role.users());
const anyoneRead = Permission.read(Role.any());

export function mealAccess(permissions: readonly string[] = [], circle?: string) {
  const groupIds = permissions.flatMap((permission) => {
    const match = permission.match(/^read\("team:([^"/]+)"\)$/);
    return match ? [match[1]] : [];
  });
  // Grouped recipes saved with Private checked store the group name.
  // Require an explicit empty value so missing legacy data stays restricted.
  const publicGroupRecipe = groupIds.length > 0 && circle === '';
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
