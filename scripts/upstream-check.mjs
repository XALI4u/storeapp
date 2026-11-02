import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const git = (cwd, args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  })

export async function auditUpstream({
  cwd = root,
  base,
  head = "HEAD",
  repository,
} = {}) {
  if (!base)
    throw new Error("Specify the previous release or PR base with --base <ref>")
  const policy = JSON.parse(
    await readFile(path.join(cwd, "upstream-policy.json"), "utf8")
  )
  if (
    policy.schemaVersion !== 1 ||
    !Array.isArray(policy.forkOwnedRoots) ||
    !Array.isArray(policy.generatedRoots)
  )
    throw new Error("Unsupported ownership policy")
  const revision = (ref) =>
    git(cwd, [
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${ref}^{commit}`,
    ]).trim()
  const changed = git(cwd, [
    "diff",
    "--name-only",
    "--no-renames",
    "-z",
    revision(base),
    revision(head),
    "--",
  ])
    .split("\0")
    .filter(Boolean)
  const tracked = git(cwd, ["ls-files", "-z"]).split("\0").filter(Boolean)
  const isUpstream =
    !repository ||
    repository.toLowerCase() === policy.upstreamRepository.toLowerCase()
  return {
    isUpstream,
    forbidden: isUpstream
      ? changed.filter((file) =>
          policy.forkOwnedRoots.some((prefix) => file.startsWith(prefix))
        )
      : [],
    trackedGenerated: tracked.filter((file) =>
      policy.generatedRoots.some((prefix) => file.startsWith(prefix))
    ),
    sharedChanges: changed.filter((file) => policy.sharedFiles.includes(file)),
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const options = {}
    const args = process.argv.slice(2)
    for (let i = 0; i < args.length; i += 2) {
      const key = {
        "--base": "base",
        "--head": "head",
        "--repository": "repository",
      }[args[i]]
      if (!key || !args[i + 1])
        throw new Error(
          "Usage: pnpm upstream:check --base <ref> [--head <ref>] [--repository owner/name]"
        )
      options[key] = args[i + 1]
    }
    const result = await auditUpstream(options)
    for (const file of result.forbidden)
      console.error(
        `Upstream must not modify fork-owned file: ${JSON.stringify(file)}`
      )
    for (const file of result.trackedGenerated)
      console.error(
        `Generated file must be removed from Git tracking: ${JSON.stringify(file)}`
      )
    for (const file of result.sharedChanges)
      console.log(
        `Review shared dependency/workspace change: ${JSON.stringify(file)}`
      )
    if (result.forbidden.length || result.trackedGenerated.length)
      process.exitCode = 1
    else
      console.log(
        result.isUpstream
          ? "Upstream ownership checks passed."
          : "Fork customization changes allowed; generated-file tracking check passed."
      )
  } catch {
    console.error(
      "Ownership check failed. Verify the policy, --base/--head commit refs and Git history availability."
    )
    process.exitCode = 1
  }
}
