# RateMyPlate

RateMyPlate is a Svelte 5 progressive web app for logging meals, sharing group ratings, and following recipe authors. It uses Appwrite Auth for real accounts, TablesDB for recipes and social data, and Storage for meal photos.

## Run locally

The repository has two Appwrite data spaces. Local development uses the `Food Tracker` project; the deployed app uses the isolated `Food Tracker Production` project.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Vite automatically loads `.env.development.local`, which is ignored by git and already points at the local project. To recreate it in a fresh checkout:

```bash
cp .env.development.example .env.development.local
```

Run `npm run check` for Svelte’s type and accessibility checks. Run `node --test tests/social.test.mjs` to exercise the authenticated social API with mock Appwrite data. Run `npm run build` to create a Cloudflare-compatible production build.

## Appwrite spaces

### Local development — `Food Tracker`

- Project: `6b07005b0011c2e9da5c`
- Database: `6b0700df0034fafdc2a1`
- Meals table: `6b0701120030ec9b4de0`
- Ratings table: `6b07032300033fdbec08`
- Circles table: `6b071910001827327fb4`
- Profiles table: `6b082ec500056d81bd12`
- Notifications table: `6b2599df0010492f9643`
- Photo bucket: `6b0703d00029ea7877a3`
- Web platform: `127.0.0.1`

### Production — `Food Tracker Production`

- Project: `6b07061f0034777d305d`
- Database: `6b07063d0036acb4f8fc`
- Meals table: `6b070649001b6534fcfc`
- Ratings table: `6b07077f001cdb2bff90`
- Circles table: `6b070eb8001c0f69789e`
- Profiles table: `6b081324001711e0c487`
- Notifications table: `6b0813c8000f8f3ce7fa`
- Photo bucket: `6b0708700022d260cfa5`
- Email/password authentication: enabled

The two spaces have separate users, meals, ratings, profiles, notifications, and photos because they belong to separate Appwrite projects.

Production database operations go through the same-origin `/api/private-data` Worker endpoint. It verifies the signed-in user's Appwrite JWT and checks the meal owner, group membership, group admin, or notification recipient before using the server-only `APPWRITE_API_KEY`. The key must be a Cloudflare **runtime secret**, never a `VITE_` or build variable. Use only these API key scopes: `rows.read`, `rows.write`, `teams.read`, `teams.write`, `files.read`, and `files.write`.

For the production Appwrite project, enable Row Security on `Meals`, `Ratings`, `Circles`, `Profiles`, and `Notifications`, then remove their table-level permissions. The Worker uses the API key for writes and the signed-in user's JWT for the general meal list. Profile queries use the server key to fetch the author's rows and filter them before returning them to the viewer. Each meal grants read access to its author, every selected group team, and all signed-in users only when the author makes it public. For older group recipes with a team read grant, an empty circle or a named circle last saved before the Private option shipped (2026-12-12 15:04:01 UTC) also counts as public. A later private save keeps the group name and restricts access. The Worker checks the parent meal before returning its ratings or serving a linked photo. Enable File Security on the photo bucket and remove bucket-wide access. Profile rows are owner-only, notifications are readable by their recipient and sender, and groups are readable by members and manageable by their admin.

## Cloudflare Workers

The `ratemyplate` Worker is linked to this repository and deploys the `prod` branch. Configure these build variables in the Cloudflare build settings using `.env.production.example`:

```text
VITE_APP_ENV=production
VITE_APPWRITE_ENDPOINT=https://fra.cloud.appwrite.io/v1
VITE_APPWRITE_PROJECT_ID=6b07061f0034777d305d
VITE_APPWRITE_DATABASE_ID=6b07063d0036acb4f8fc
VITE_APPWRITE_MEALS_TABLE_ID=6b070649001b6534fcfc
VITE_APPWRITE_RATINGS_TABLE_ID=6b07077f001cdb2bff90
VITE_APPWRITE_CIRCLES_TABLE_ID=6b070eb8001c0f69789e
VITE_APPWRITE_PROFILES_TABLE_ID=6b081324001711e0c487
VITE_APPWRITE_NOTIFICATIONS_TABLE_ID=6b0813c8000f8f3ce7fa
VITE_APPWRITE_STORAGE_BUCKET_ID=6b0708700022d260cfa5
```

In the Worker runtime settings, add `APPWRITE_API_KEY` as a **secret**, using a production Appwrite key with only the scopes listed above. Do not put it in build variables or `.env.production.example`. The project hostname `ratemyplate.kabunzki.workers.dev` must be registered as a Web platform in Appwrite.

Production and local builds should use their matching project variables from `.env.production.example` and `.env.development.local`. Keep the local Appwrite project separate from the production Worker.

### Scheduled Appwrite sign-in

The production Worker checks its schedule daily at 03:17 UTC. It signs in to Appwrite every five or six days and immediately closes that session. The order of the five- and six-day gaps varies. The job does not create accounts or modify recipe data.

Create a dedicated email/password user in the production Appwrite project, then add its credentials as Cloudflare Worker secrets:

- `APPWRITE_LOGIN_EMAIL`
- `APPWRITE_LOGIN_PASSWORD`

The Appwrite endpoint and project ID for this job are set in `wrangler.jsonc`. Do not reuse a personal account or put these credentials in build variables. After deployment, successful sign-ins and HTTP failure codes appear in the Worker logs.

### AI recipe import

Signed-in users can open **Add a recipe → AI recipe import** and choose **From text**, **From a link**, or **From image**. Link import reads structured recipe data or visible text on public recipe pages. For TikTok it uses public descriptions and any published caption tracks it can retrieve. The original link is saved as the recipe source. Instagram links are unsupported. Use a screenshot of the caption or paste its text. Image import reads recipe text from a photo or screenshot and keeps it separate from the cover photo. The import defaults to the app language, with English, German, and the original language available.

The app keeps the draft available while users browse. Users can request changes in plain language or choose **Veganize**, then review the result before filling the editor and saving. The **Veganize** button on a saved recipe opens a new draft for recipes with ingredients or steps.

The server tries the configured providers in this order:

1. **OpenRouter**, `google/gemma-4-26b-a4b-it:free`. Set the Worker secret `OPENROUTER_API_KEY`. The app requests JSON and caps prompt, completion, and request prices at zero. OpenRouter documents 50 free requests per day on an account without purchased credits.
2. **Cloudflare Workers AI**, `@cf/google/gemma-4-26b-a4b-it`. The `AI` binding is configured. Set `RECIPE_IMPORT_WORKERS_AI_FREE=true` only after confirming the deployed Worker is on **Workers Free**, where the 10,000-Neuron daily allocation is a hard stop. Leave the switch off on Workers Paid, where overage can be billed.
3. **OpenRouter**, `meta/muse-ember-1.1:free`, restricted to Meta's endpoint. It uses the same OpenRouter key, zero-price limits, and data-collection filter as Gemma. When OpenRouter reports an account-wide free-tier limit, the app goes to the next service instead of trying another OpenRouter model.
4. **Google AI Studio**, `gemma-4-26b-a4b-it` through the Gemini API. Set the Worker secret `GOOGLE_AI_STUDIO_API_KEY` from a free-tier project. Google lists this Gemma model's input and output as free with no paid tier. A temporary 503 can trigger one short retry. Google's free-service data handling terms may apply to imported recipe text.

Set API keys as Worker secrets or in an ignored local `.env.development.local` file for development. The parser advances to the next configured provider when a request fails, a provider exhausts its quota, or the result does not validate. If none can import the recipe, manual entry remains available.

Provider references: [OpenRouter Gemma](https://openrouter.ai/google/gemma-4-26b-a4b-it:free), [OpenRouter Meta](https://openrouter.ai/meta/muse-ember-1.1:free), [OpenRouter free limits](https://openrouter.ai/collections/free-models), [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Google AI Studio pricing](https://aistudio.google.com/docs/pricing#gemma-4).

## Appwrite schema

The development and production projects have the schema below. Add these attributes when provisioning another Appwrite project:

### `Meals`

| Column | Type | Required |
| --- | --- | --- |
| `name` | string | yes |
| `date` | string | yes |
| `recipe` | string | no |
| `note` | string | yes |
| `circle` | string | yes (legacy primary group name, may be empty) |
| `imageId` | string | no |
| `addedBy` | string | yes |
| `ownerId` | string | yes |
| `dietaryTags` | string array | no |

Recipe visibility and group assignments are stored in the meal's existing row permissions. No new columns are required.

### `Ratings`

| Column | Type | Required |
| --- | --- | --- |
| `mealId` | string | yes |
| `value` | integer, min 1, max 5 | yes |
| `valueHalf` | integer, min 1, max 10 | no (rating multiplied by 2) |
| `name` | string | yes |
| `initials` | string | yes |
| `color` | string | yes |
| `ownerId` | string | yes |

The optional `valueHalf` integer column is configured in both Ratings tables to persist half-star ratings. For a new project, add it with a minimum of 1 and maximum of 10.

Add an optional `review` string column to the development and production Ratings tables with a maximum length of 280 characters and no default. This lets group members read written reviews alongside the score. Scores saved before the column was available still appear. Review text kept only on a device can be shared by saving the rating again from that device once the column is available.

The optional `dietaryTags` string-array column is configured in both Meals tables. When deploying against an older schema without this column, the app keeps dietary tags on the current device and saves the rest of the meal to Appwrite.

### `Circles` (displayed as Groups in the app)

| Column | Type | Required |
| --- | --- | --- |
| `name` | string | yes |
| `color` | string | yes |
| `ownerId` | string | yes |

### `Profiles` and `Notifications`

Group invites and Community use the tables named by `VITE_APPWRITE_PROFILES_TABLE_ID` and `VITE_APPWRITE_NOTIFICATIONS_TABLE_ID`. They share the existing schema.

`Profiles` needs `userId` (string), `username` (string), `displayName` (string), and optional `changelogVersion` (string). The app uses each account's Appwrite user ID as both the row ID and `userId`. Add a unique index on `username` for exact lookup and prefix suggestions. The production Worker returns only the account ID, username and display name for discovery. Account preferences and profile photos stay private.

`Notifications` needs `recipientId` (string), `type` (string), `senderId` (string), `senderName` (string), `circleId` (string), `circleName` (string), `membershipId` (optional string), `mealId` (optional string), and `read` (boolean). Add an index for `recipientId` and `$createdAt` (descending).

Each active follow is one persistent `follow` notification with empty group fields and a deterministic row ID derived from the sender and recipient IDs. Marking it read leaves the relationship in place. Unfollowing removes the row. Exclude these rows from any notification cleanup. Follower and following lists are scoped to the signed-in user and include connections beyond the latest 50 notifications.

When a user adds a public recipe, the app creates a `new-recipe` notification for each active follower. These notifications carry the recipe's row ID in `mealId`; private recipes never create follower notifications. The overview shows the latest public recipes from followed users, ordered by when they were added.

Enable Row Security on both tables. In production, leave table-level permissions empty. Only the Worker writes follows, and both participants can read the row. The separate development project uses the browser SDK directly. Allow authenticated creates there. The development SDK cannot grant permissions to another user, so development follow events are readable by signed-in development accounts, deletable by the sender, and marked read locally. Keep test accounts separate from production.

Email/password Auth is enabled in both projects. The app opens on a real sign-in/create-account screen when the Appwrite variables are configured.

## Product surface

- Open **Community** to search by name or @username, follow people and browse recent public recipes from the people you follow. The overview also shows the latest recipes from followed users, and new public recipes create notifications. Open profiles from a recipe author, group member or follow notification. Select your own name or top avatar to see your recipes and connection lists.
- Other people's profiles show only recipes with the signed-in users read grant. Private recipes remain in the owner's archive and any explicitly selected groups, even when the viewer follows the author.
- Log a dish with its date, photo, optional structured recipe, group and note. Recipe data is stored in the existing `recipe` string as versioned JSON; older plain-text recipe links remain readable. Give the Appwrite string column enough capacity for a full recipe.
- Build recipes with servings, custom ingredient categories, measured ingredients and ordered steps. Link ingredients into steps so the detail view can scale both the ingredient list and linked amounts for a chosen number of servings, with metric or imperial units.
- Add dietary tags such as vegetarian, vegan, gluten-free, dairy-free, pescatarian, halal, kosher, keto and low-carb. Tags are user-entered labels, not allergen guarantees.
- Open any meal to see the average, distribution and individual ratings.
- Rate a dish from the detail drawer in half-star increments and update the average instantly.
- Browse the archive grouped by year and month, or use the Top rated view.
- Installable PWA shell with a manifest and offline cache for the app shell.
