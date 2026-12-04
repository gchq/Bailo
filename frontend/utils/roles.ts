import { type EntryRole, type RoleKeys, type UserV3 } from 'types/types'

export function getRoleDisplayName(roleShortName: string, entryRoles: EntryRole[]) {
  const role = entryRoles.find((role) => role.shortName === roleShortName)
  if (role) {
    return role.name
  }
  return roleShortName
}

export const isAuthorisedToCreateUntrustedModel = (currentUser: UserV3, requiredRole: RoleKeys): boolean => {
  return requiredRole && currentUser.systemRoles.includes(requiredRole)
}
