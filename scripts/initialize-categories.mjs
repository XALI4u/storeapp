import { readDatabaseConfig } from "../packages/database/src/config.ts"
import {
  connectDatabase,
  getDatabase,
} from "../packages/database/src/server.ts"
import { initializeCategories } from "../packages/commerce/src/catalog/categories/initialize.ts"
import {
  CAPABILITIES,
  ACCESS_GRANTS_COLLECTION,
  isIdentityBanned,
} from "../packages/auth/src/access.ts"
import {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "../packages/database/src/store-contract.ts"
import { storefrontLocales } from "../packages/themes/src/site.ts"
import { createRequire } from "node:module"
import { loadLocalEnvironment } from "./environment.mjs"
const { ObjectId } = createRequire(
  new URL("../packages/auth/package.json", import.meta.url)
)("mongodb")

let config
try {
  const flags = process.argv.slice(2)
  if (flags.some((flag) => flag !== "--grant-owner"))
    throw new Error("INVALID_ARGUMENT")
  loadLocalEnvironment("admin")
  config = readDatabaseConfig(process.env)
  const { client, db } = await connectDatabase(config)
  await initializeCategories(db, storefrontLocales)
  if (flags.includes("--grant-owner")) {
    await client.withSession((session) =>
      session.withTransaction(
        async () => {
          const installation = await db
            .collection(INSTALLATION_COLLECTION)
            .findOne({ key: INSTALLATION_KEY, status: "complete" }, { session })
          if (!installation?.ownerId) throw new Error("OWNER_NOT_FOUND")
          const user = await db.collection("user").findOne(
            {
              _id: ObjectId.isValid(installation.ownerId)
                ? new ObjectId(installation.ownerId)
                : installation.ownerId,
            },
            { session }
          )
          const grants = db.collection(ACCESS_GRANTS_COLLECTION)
          const grant = await grants.findOne(
            { userId: installation.ownerId, disabled: false },
            { session }
          )
          if (
            !user ||
            isIdentityBanned(user) ||
            !grant?.capabilities?.includes(CAPABILITIES.grantsWrite)
          )
            throw new Error("OWNER_GRANT_UNAVAILABLE")
          await grants.updateOne(
            { _id: grant._id, disabled: false },
            {
              $addToSet: {
                capabilities: {
                  $each: [
                    CAPABILITIES.categoriesRead,
                    CAPABILITIES.categoriesWrite,
                    CAPABILITIES.categoriesPublish,
                    CAPABILITIES.categoriesDelete,
                  ],
                },
              },
            },
            { session }
          )
        },
        { readPreference: "primary" }
      )
    )
    console.log(
      "Category capabilities explicitly granted to the installation owner."
    )
  }
  console.log("Category indexes are ready.")
} catch {
  console.error(
    "Category initialization failed. Check the environment, replica set, unique slugs and current owner grant."
  )
  process.exitCode = 1
} finally {
  if (config) await getDatabase(config).client.close()
}
