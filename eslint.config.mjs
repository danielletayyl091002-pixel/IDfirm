import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";

const rawSqlRule = {
  selector:
    "TaggedTemplateExpression[tag.name='sql'], TaggedTemplateExpression[tag.object.name='sql']",
  message:
    "Raw SQL via the `sql` tag is not allowed outside /drizzle/migrations and /scripts/migrate.ts. Use the Drizzle query builder.",
};

export default [
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "drizzle/migrations/**",
      "next-env.d.ts",
    ],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module" },
    },
    plugins: { "@typescript-eslint": tsPlugin },
    rules: {
      "no-restricted-syntax": ["error", rawSqlRule],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "postgres",
              message:
                "Import the shared postgres client from lib/db/client.ts, do not construct raw connections.",
            },
          ],
        },
      ],
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    // Scripts talk to the DB directly (migrate, seed, audit). Tests import
    // postgres to stage RLS scenarios. lib/db/client.ts and lib/db/schema.ts
    // are the SQL boundary — schema.ts uses Drizzle's `sql` tag only for
    // column defaults like `sql\`ARRAY[]::text[]\``, not for queries.
    files: [
      "scripts/**/*.ts",
      "lib/db/client.ts",
      "lib/db/schema.ts",
      "tests/**/*.ts",
    ],
    rules: {
      "no-restricted-imports": "off",
      "no-restricted-syntax": "off",
    },
  },
];
