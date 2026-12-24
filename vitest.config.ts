const { resolve } = require("node:path") as typeof import("node:path");
const { configDefaults, defineConfig } = require("vitest/config") as typeof import("vitest/config");

module.exports = defineConfig({
  resolve: {
    alias: {
      "@raycast/api": resolve(__dirname, "src/test/raycast-api-stub.ts"),
    },
  },
  test: {
    setupFiles: ["./src/test/setup.ts"],
    exclude: [...configDefaults.exclude, ".claude/**"],
  },
});
