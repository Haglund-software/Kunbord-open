import { createBuilder } from "vite"

// CLI script: printing build progress is its output.
/* eslint-disable no-console */
try {
  const startTime = Date.now()
  console.log(`Starting build at ${new Date(startTime).toLocaleString()}`)
  const builder = await createBuilder({}, null)
  await builder.buildApp()
  const endTime = Date.now()
  console.log(`Build completed at ${new Date(endTime).toLocaleString()}`)
  console.log(`Total build time: ${(endTime - startTime) / 1000} seconds`)
  process.exit(0)
} catch (error) {
  console.error(error)
  process.exit(1)
}
