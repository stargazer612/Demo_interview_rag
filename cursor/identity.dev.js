// Mirrors identity.dev.ts for bundlers that resolve the .js specifier literally.
/** @type {import('./identity.ts').DevViewer | null} */
export const DEV_VIEWER = {
  sub: "user:dev",
  email: "dev@example.com",
  name: "Dev Viewer",
  teamId: 1,
  teamRole: "admin",
};
