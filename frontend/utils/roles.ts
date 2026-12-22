import { type EntryRole, type RoleKeys, Roles, type UserV3 } from 'types/types'

export const PageRequiredRoles = {
  admin: Roles.Admin,
  metrics: Roles.Compliance,
} as const satisfies Record<string, RoleKeys>

export function hasSystemRole(currentUser: UserV3, role: RoleKeys): boolean {
  return !!currentUser.systemRoles?.includes(role)
}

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
