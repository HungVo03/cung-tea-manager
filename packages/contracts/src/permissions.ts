export const permissionGroups = [
  'employees',
  'shifts',
  'attendance',
  'payroll',
  'work',
  'settings',
  'reports',
] as const
export const actionPermissions = [
  'employees.create',
  'employees.edit',
  'employees.lock',
  'shifts.edit',
  'shifts.assign',
  'attendance.approve',
  'payroll.edit',
  'payroll.confirm',
  'work.edit',
  'work.review',
  'ingredients.edit',
] as const
export const permissions = [...permissionGroups, ...actionPermissions] as const
export const permissionParent = {
  'employees.create': 'employees',
  'employees.edit': 'employees',
  'employees.lock': 'employees',
  'shifts.edit': 'shifts',
  'shifts.assign': 'shifts',
  'attendance.approve': 'attendance',
  'payroll.edit': 'payroll',
  'payroll.confirm': 'payroll',
  'work.edit': 'work',
  'work.review': 'work',
  'ingredients.edit': 'work',
} as const
