import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";

import { ErrorScreen } from "./components/error-screen";
import { TopBar } from "./components/top-bar";
import { queryClient } from "./lib/query-client";
import { BrandsScreen } from "./screens/brands-screen";
import { ProjectsScreen } from "./screens/projects-screen";

const rootRoute = createRootRoute({
  component: Outlet,
  // An address that does not exist can only come from an older version.
  notFoundComponent: ProjectsScreen,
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
      <TopBar />
      <Outlet />
    </>
  ),
});

const projectsRoute = createRoute({
  getParentRoute: () => mainRoute,
  path: "/projects",
  component: ProjectsScreen,
});

const brandsRoute = createRoute({
  getParentRoute: () => mainRoute,
  path: "/brands",
  component: BrandsScreen,
});

/** The app's screens. */
export const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute,
    mainRoute.addChildren([projectsRoute, brandsRoute]),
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
