import { defineConfig } from "@lingui/cli"
import { formatter } from "@lingui/format-po"

// English is written in the code; `npm run extract` collects it into
// src/locales/*.po, where the other languages are filled in. A message with
// no translation yet shows its English text.
export default defineConfig({
  sourceLocale: "en",
  locales: ["en", "de", "it"],
  catalogs: [
    {
      path: "<rootDir>/src/locales/{locale}",
      include: ["src"],
      exclude: ["src/mocks/**"],
    },
  ],
  // Without line numbers a catalog only changes when a message does.
  format: formatter({ lineNumbers: false }),
})
