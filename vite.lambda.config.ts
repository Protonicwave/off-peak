import { defineConfig } from "vite";

/** Bundles the server for Lambda into one file, with nothing left to install. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: "src/server/lambda.ts",
    outDir: "build",
    rolldownOptions: { output: { entryFileNames: "lambda.mjs", codeSplitting: false } },
  },
});
