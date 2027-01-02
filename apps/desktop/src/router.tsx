import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  redirect,
} from "@tanstack/react-router";

import { AgentServer } from "#features/agents";
import { BrandsScreen, brandsSearchSchema } from "#features/brands";
import { EditorScreen, editorSearchSchema } from "#features/editor";
import { ProfileAvatar } from "#features/profile";
import { ProjectsScreen, projectsSearchSchema } from "#features/projects";
import { SettingsDialog, settingsSearchSchema } from "#features/settings";
import { ShortcutsDialog, shortcutsSearchSchema } from "#features/shortcuts";
import { UpdateDialog } from "#features/updates";
import { queryClient } from "#lib/query-client";
import { ErrorScreen } from "#shared/components/error-screen";
import { TopBar } from "#shared/components/top-bar";

const rootRoute = createRootRoute({
  validateSearch: settingsSearchSchema.extend(shortcutsSearchSchema.shape),
  component: () => (
    <>
      <Outlet />
      <SettingsDialog />
      <ShortcutsDialog />
      <AgentServer />
      <UpdateDialog />
    </>
  ),
  // An address that does not exist can only come from an older version.
  notFoundComponent: () => <Navigate to="/projects" replace />,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/projects" });
  },
});

/** Screens with the top bar. The editor has its own. */
const mainRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "main",
  component: () => (
    <>
      <TopBar avatar={<ProfileAvatar />} />
      <Outlet />
    </>
  ),
});

const projectsRoute = createRoute({
  getParentRoute: () => mainRoute,
  path: "/projects",
  validateSearch: projectsSearchSchema,
  component: ProjectsScreen,
});

const brandsRoute = createRoute({
  getParentRoute: () => mainRoute,
  path: "/brands",
  validateSearch: brandsSearchSchema,
  component: BrandsScreen,
});

const editorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$projectId",
  validateSearch: editorSearchSchema,
  component: EditorScreen,
});

/** The app's screens. */
export const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute,
    mainRoute.addChildren([projectsRoute, brandsRoute]),
    editorRoute,
  ]),
  // The address survives a reload without needing a server.
  history: createHashHistory(),
  defaultErrorComponent: ({ error, reset }) => (
    <ErrorScreen
      error={error}
      onRetry={() => {
        // Forgets the failed reads, so they run again.
        void queryClient.resetQueries({
          predicate: (query) => query.state.status === "error",
        });
        reset();
      }}
    />
  ),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
