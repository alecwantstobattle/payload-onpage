import * as migration_20261216_112012_initial from './20261216_112012_initial'

export const migrations = [
  {
    up: migration_20261216_112012_initial.up,
    down: migration_20261216_112012_initial.down,
    name: '20261216_112012_initial',
  },
]
