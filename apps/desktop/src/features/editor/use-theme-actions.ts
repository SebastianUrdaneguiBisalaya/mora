import { type QueryKey, useQueryClient } from "@tanstack/react-query";

import { projectsKey } from "#features/projects";
import type { ChartTheme } from "@mora/chart-themes";
import type { Id, ThemeReference, ThemeTokens } from "@mora/core";
import { NotFoundError } from "@mora/database";

import { type ThemeDraft, themeKey, themesKey, tokensOfDraft } from "./themes";
import type { Editor } from "./use-editor";

/** What the canvas draws with, which depends on the values of the theme. */
const identityKey = ["identity"] as const;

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
  /** Only changes what is in sight, without writing. */
  const show = (
    draft: ThemeDraft | null | undefined,
    affected: readonly QueryKey[],
  ) => step(() => Promise.resolve(), affected, draft);

  return {
    /** Gives a theme to the whole project, without the changes of the last one. */
    choose: (theme: ThemeReference) =>
      run(async (db) => {
        const project = await db.projects.get(projectId);
        if (!project) throw new NotFoundError("projects", projectId);
        const { draft } = getView();
        const isSame = themeKey(project.theme) === themeKey(theme);
        if (isSame && !tokensOfDraft(draft, theme))
          return { selection: getView().selection, command: null };
        const assign = (next: ThemeReference) => () =>
          db.projects.update(projectId, { theme: next });
        return perform(
          step(assign(theme), [projectsKey], null),
          step(assign(project.theme), [projectsKey], draft),
        );
      }, "themeApplied"),

    /** Changes the values that the canvas shows. They are saved later. */
    edit: (reference: ThemeReference, tokens: ThemeTokens) =>
      run(
        async (db) => {
          const nothing = { selection: getView().selection, command: null };
          const project = await db.projects.get(projectId);
          // The last edit can arrive when another theme was already chosen.
          if (!project || themeKey(project.theme) !== themeKey(reference))
            return nothing;
          const saved =
            reference.origin === "custom"
              ? await db.themes.get(reference.id)
              : null;
          const { draft } = getView();
          const isSaved =
            JSON.stringify(saved?.tokens) === JSON.stringify(tokens);
          if (isSaved && !draft) return nothing;
          return perform(
            show(isSaved ? null : { reference, tokens }, []),
            show(draft, []),
          );
        },
        null,
        "theme",
      ),

    /** Saves a new theme of the user and gives it to the project. */
    create: (name: string, { library, tokens }: ChartTheme) =>
      run(async (db) => {
        const project = await db.projects.get(projectId);
        if (!project) throw new NotFoundError("projects", projectId);
        const { draft } = getView();
        const { id } = await db.themes.create({ name, library, tokens });
        const affected = [themesKey, projectsKey];
        const assign = (theme: ThemeReference) =>
          db.projects.update(projectId, { theme });
        const use = step(
          () => assign({ origin: "custom", id }),
          affected,
          null,
        );
        return {
          selection: await use(),
          command: {
            undo: step(
              async () => {
                await assign(project.theme);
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
        const { draft } = getView();
        const write = (next: ThemeTokens) => () =>
          db.themes.update(id, { tokens: next });
        const affected = [themesKey, identityKey];
        return perform(
          step(write(tokens), affected, null),
          step(write(theme.tokens), affected, draft),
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
          selection: await show(undefined, [themesKey])(),
          command: {
            undo: step(() => db.themes.delete(id), [themesKey]),
            redo: step(() => db.themes.restore(id), [themesKey]),
          },
        };
      }, "themeDuplicated"),

    /** The projects that have it keep pointing to it, so undoing gives it back. */
    remove: (id: Id) =>
      run(async (db) => {
        const { draft } = getView();
        const isChanged =
          tokensOfDraft(draft, { origin: "custom", id }) !== undefined;
        const affected = [themesKey, identityKey];
        return perform(
          step(
            () => db.themes.delete(id),
            affected,
            isChanged ? null : undefined,
          ),
          step(
            () => db.themes.restore(id),
            affected,
            isChanged ? draft : undefined,
          ),
        );
      }, "themeDeleted"),
  };
};
/** What the panels can do with the themes. */
export type ThemeActions = ReturnType<typeof useThemeActions>;
