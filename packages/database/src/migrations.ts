/**
 * Columns every model has. `data` is the versioned JSON of `packages/core`.
 *
 * Deleting sets `deleted_at` and keeps the row: it allows undo, and a future
 * sync needs to know what was deleted. Its data is erased the next time the
 * app opens.
 */
const recordColumns = `
  id TEXT PRIMARY KEY,
  data TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (data IS NOT NULL OR deleted_at IS NOT NULL)`;

/**
 * Every change to the schema since the first release, in order. To change it,
 * append one. Never edit or remove a released one: installed copies already ran it.
 */
export const migrations: readonly string[] = [
  `
  CREATE TABLE projects (${recordColumns}) STRICT;
  CREATE INDEX projects_by_update ON projects (updated_at) WHERE deleted_at IS NULL;

  CREATE TABLE pieces (
    project_id TEXT NOT NULL REFERENCES projects (id),
    ${recordColumns}
  ) STRICT;
  CREATE INDEX pieces_by_project ON pieces (project_id);

  CREATE TABLE datasets (${recordColumns}) STRICT;
  CREATE TABLE brands (${recordColumns}) STRICT;
  CREATE TABLE themes (${recordColumns}) STRICT;

  CREATE TABLE images (content TEXT, ${recordColumns}) STRICT;

  CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
  ) STRICT;
  `,
  `
  ALTER TABLE projects ADD COLUMN search_name TEXT;
  ALTER TABLE projects ADD COLUMN brand_id TEXT;
  ALTER TABLE projects ADD COLUMN thumbnail TEXT;
  UPDATE projects SET
    search_name = lower(json_extract(data, '$.data.name')),
    brand_id = json_extract(data, '$.data.brandId')
  WHERE data IS NOT NULL;
  `,
  `
  ALTER TABLE pieces ADD COLUMN export_format TEXT;
  ALTER TABLE profile ADD COLUMN export_folder TEXT;
  `,
  `
  CREATE TABLE agent_permissions (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
  ) STRICT;

  CREATE TABLE agent_activity (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    project TEXT,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX agent_activity_by_date ON agent_activity (created_at);
  `,
  `
  CREATE TABLE update_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
  ) STRICT;
  `,
  `
  CREATE TABLE maps (shapes TEXT, ${recordColumns}) STRICT;
  `,
  `
  CREATE TABLE typefaces (content TEXT, ${recordColumns}) STRICT;
  `,
];
