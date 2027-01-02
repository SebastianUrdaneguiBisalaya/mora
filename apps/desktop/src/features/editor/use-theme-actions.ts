import { type QueryKey, useQueryClient } from "@tanstack/react-query";

import { projectQuery, projectsKey } from "#features/projects";
import { type ChartTheme, moraThemeKeys, moraThemes } from "@mora/chart-themes";
import {
  type Id,
  type Project,
  type ThemeDraft,
  type ThemeReference,
  type ThemeTokens,
  themeTokensSchema,
} from "@mora/core";
import { type Database, NotFoundError } from "@mora/database";
import { libraryThemes } from "@mora/visualization";

import { themeKey, themesKey, tokensOfDraft } from "./themes";
import type { Editor } from "./use-editor";

/** What the canvas draws with, which depends on the values of the theme. */
const identityKey = ["identity"] as const;

/** The values of a theme of Mora or of the library. */
const presetTokens = (
  reference: Exclude<ThemeReference, { origin: "custom" }>,
): ThemeTokens | undefined => {
  if (reference.origin === "library")
    return libraryThemes[reference.key]?.tokens;
  const key = moraThemeKeys.find((item) => item === reference.key);
  return key && moraThemes[key];
};

/** Parsed first, so the order of the keys does not matter. */
const sameTokens = (first: ThemeTokens, second: ThemeTokens) =>
  JSON.stringify(themeTokensSchema.parse(first)) ===
  JSON.stringify(themeTokensSchema.parse(second));

/** Does a change and keeps how to revert it. */
const perform = async (
  redo: () => Promise<string | null>,
  undo: () => Promise<string | null>,
) => ({ selection: await redo(), command: { redo, undo } });

/**
 * Changes to the theme of a project and to the themes of the user. They share
 * the history of the pieces, so undoing always reverts the last change.
 */
export const useThemeActions = (
  { run, getView, setView }: Editor,
  projectId: Id,
) => {
  const client = useQueryClient();

  /**
   * One direction of a change. The new values are read before the draft goes
   * away, so the canvas never shows the old ones in between. Without `draft`,
   * the one there is stays.
   */
  const step =
    (
      write: () => Promise<unknown>,
      affected: readonly QueryKey[],
      draft?: ThemeDraft | null,
    ) =>
    async () => {
      await write();
      await Promise.all(
        affected.map((queryKey) => client.invalidateQueries({ queryKey })),
      );
      if (draft !== undefined) setView({ draft });
      return getView().selection;
    };
  const readProject = async (db: Database) => {
    const project = await db.projects.get(projectId);
    if (!project) throw new NotFoundError("projects", projectId);
    return project;
  };
  const assign = async (
    db: Database,
    changes: Partial<Pick<Project, "theme" | "themeDraft">>,
  ) => {
    const project = await db.projects.update(projectId, changes);
    // The last edit can be saved after leaving, when nothing reads it again.
    client.setQueryData(projectQuery(projectId).queryKey, project);
  };

  return {
    /** Gives a theme to the whole project, without the changes of the last one. */
    choose: (theme: ThemeReference) =>
      run(async (db) => {
        const { theme: previous, themeDraft: draft } = await readProject(db);
        const isSame = themeKey(previous) === themeKey(theme);
        if (isSame && !tokensOfDraft(draft, theme))
          return { selection: getView().selection, command: null };
        return perform(
          step(
            () => assign(db, { theme, themeDraft: null }),
            [projectsKey],
            null,
          ),
          step(
            () => assign(db, { theme: previous, themeDraft: draft }),
            [projectsKey],
            draft,
          ),
        );
      }, "themeApplied"),

    /** Changes the values that the project shows, without changing its theme. */
    edit: (reference: ThemeReference, tokens: ThemeTokens) =>
      run(
        async (db) => {
          const nothing = { selection: getView().selection, command: null };
          const { theme, themeDraft: draft } = await readProject(db);
          // The last edit can arrive when another theme was already chosen.
          if (themeKey(theme) !== themeKey(reference)) return nothing;
          const original =
            reference.origin === "custom"
              ? (await db.themes.get(reference.id))?.tokens
              : presetTokens(reference);
          const isSaved = !!original && sameTokens(original, tokens);
          if (isSaved && !draft) return nothing;
          const show = (themeDraft: ThemeDraft | null) =>
            step(() => assign(db, { themeDraft }), [projectsKey], themeDraft);
          return perform(
            show(isSaved ? null : { reference, tokens }),
            show(draft),
          );
        },
        null,
        "theme",
      ),

    /** Saves a new theme of the user and gives it to the project. */
    create: (name: string, { library, tokens }: ChartTheme) =>
      run(async (db) => {
        const { theme, themeDraft: draft } = await readProject(db);
        const { id } = await db.themes.create({ name, library, tokens });
        const affected = [themesKey, projectsKey];
        const use = step(
          () =>
            assign(db, { theme: { origin: "custom", id }, themeDraft: null }),
          affected,
          null,
        );
        return {
          selection: await use(),
          command: {
            undo: step(
              async () => {
                await assign(db, { theme, themeDraft: draft });
                await db.themes.delete(id);
              },
              affected,
              draft,
            ),
            redo: async () => {
              await db.themes.restore(id);
              return use();
            },
          },
        };
      }, "themeCreated"),

    /** Saves the changes in a theme of the user, for every project that has it. */
    save: (id: Id, tokens: ThemeTokens) =>
      run(async (db) => {
        const theme = await db.themes.get(id);
        if (!theme) throw new NotFoundError("themes", id);
        const { themeDraft: draft } = await readProject(db);
        const write =
          (next: ThemeTokens, themeDraft: ThemeDraft | null) => async () => {
            await db.themes.update(id, { tokens: next });
            await assign(db, { themeDraft });
          };
        const affected = [themesKey, identityKey];
        return perform(
          step(write(tokens, null), affected, null),
          step(write(theme.tokens, draft), affected, draft),
        );
      }, "themeUpdated"),

    rename: (id: Id, name: string) =>
      run(async (db) => {
        const theme = await db.themes.get(id);
        if (!theme) throw new NotFoundError("themes", id);
        const write = (next: string) => () =>
          db.themes.update(id, { name: next });
        return perform(
          step(write(name), [themesKey]),
          step(write(theme.name), [themesKey]),
        );
      }, "themeRenamed"),

    duplicate: (name: string, { library, tokens }: ChartTheme) =>
      run(async (db) => {
        const { id } = await db.themes.create({ name, library, tokens });
        return {
          selection: await step(() => Promise.resolve(), [themesKey])(),
          command: {
            undo: step(() => db.themes.delete(id), [themesKey]),
            redo: step(() => db.themes.restore(id), [themesKey]),
          },
        };
      }, "themeDuplicated"),

    /**
     * The projects that have it keep pointing to it, so undoing gives it back.
     * So do the changes that were not saved, which are still worth keeping.
     */
    remove: (id: Id) =>
      run((db) => {
        const affected = [themesKey, identityKey];
        return perform(
          step(() => db.themes.delete(id), affected),
          step(() => db.themes.restore(id), affected),
        );
      }, "themeDeleted"),
  };
};
/** What the panels can do with the themes. */
export type ThemeActions = ReturnType<typeof useThemeActions>;
