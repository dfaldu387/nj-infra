import { coreResources } from './resources-core'
import { opsResources } from './resources-ops'
import type { Field, Resource } from './fields'

export const resources: Resource[] = [...coreResources, ...opsResources].map((res) =>
  res.prefix ? { ...res, fields: [{ key: 'code', label: 'No.', type: 'code', col: true, readOnly: true } as Field, ...res.fields] } : res)

export const resourceMap: Record<string, Resource> = Object.fromEntries(resources.map((x) => [x.key, x]))
export const fieldOf = (res: Resource, key: string) => res.fields.find((f) => f.key === key)
export const storedFields = (res: Resource) => res.fields.filter((f) => !f.virtual)
export const statusField = (res: Resource) => res.fields.find((f) => f.type === 'status')
