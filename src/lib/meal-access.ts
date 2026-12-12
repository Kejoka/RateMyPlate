import { Permission, Role } from 'appwrite';

const publicRead = Permission.read(Role.users());

export function mealAccess(permissions: readonly string[] = []) {
  return {
    groupIds: permissions.flatMap((permission) => {
      const match = permission.match(/^read\("team:([^"/]+)"\)$/);
      return match ? [match[1]] : [];
    }),
    isPrivate: !permissions.includes(publicRead)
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
