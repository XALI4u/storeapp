import { esbuildPlugin } from "@trigger.dev/build/extensions"
import { defineConfig } from "@trigger.dev/sdk"

const project = process.env.TRIGGER_PROJECT_REF
if (!project || !/^proj_[A-Za-z0-9]+$/.test(project))
  throw new Error("INVALID_TRIGGER_PROJECT_REF")
const duration = process.env.COMMERCE_JOB_MAX_SECONDS ?? ""
const maxDuration = Number(duration)
if (!/^[1-9]\d*$/.test(duration) || !Number.isSafeInteger(maxDuration))
  throw new Error("INVALID_COMMERCE_JOB_MAX_SECONDS")

export default defineConfig({
  project,
  dirs: ["./trigger"],
  runtime: "node-22",
  maxDuration,
  retries: { enabledInDev: true },
  build: {
    extensions: [
      esbuildPlugin({
        name: "storeapp-server-only",
        setup(build) {
          // Match server-only's empty server export in this server-only bundle.
          build.onResolve({ filter: /^server-only$/ }, () => ({
            path: "server-only",
            namespace: "storeapp-server-only",
          }))
          build.onLoad(
            { filter: /.*/, namespace: "storeapp-server-only" },
            () => ({
              contents: "",
            })
          )
        },
      }),
    ],
  },
})
