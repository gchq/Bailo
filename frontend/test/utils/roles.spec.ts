// @vitest-environment node
import { Roles, type UserV3 } from 'types/types'
import { hasSystemRole } from 'utils/roles'
import { describe, expect, it } from 'vitest'

describe('hasSystemRole', () => {
  it('returns true when the user has the role', () => {
    expect(hasSystemRole({ systemRoles: [Roles.Admin] } as UserV3, Roles.Admin)).toBe(true)
  })

  it('returns false when the user does not have the role', () => {
    expect(hasSystemRole({ systemRoles: [Roles.Compliance] } as UserV3, Roles.Admin)).toBe(false)
  })

  it('returns false when the user has no system roles', () => {
    expect(hasSystemRole({} as UserV3, Roles.Admin)).toBe(false)
  })
})
