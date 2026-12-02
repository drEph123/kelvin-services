# Kel Vin services website: setup guide (GitHub + Cloudflare)

## What's in this folder

| File / folder | What it is |
|---|---|
| `public/index.html` | The whole website (one file) |
| `src/worker.js`, `src/api.js` | The small backend for M-Pesa payments, saved credits and AI writing |
| `functions/api/[[path]].js` | Only used if you deploy with Cloudflare **Pages** instead of a Worker |
| `wrangler.jsonc` | Cloudflare settings. **Must be at the top of your GitHub repository.** |
| `package.json`, `package-lock.json` | Tell Cloudflare which tool version to use |

Never upload `Kelvin_unlock_codes_PRIVATE.txt` or any M-Pesa keys to GitHub.

---

## Phase 1: Get the website live (no database needed)

The site works fully without a database: all tools run in free/local mode, and the unlock codes work.

### Step 1: Put the files on GitHub (use a computer, not a phone)
1. Create a new repository named `kelvin-services`.
2. Click **uploading an existing file**.
3. Drag in **everything inside** this folder (not the folder itself).
4. Click **Commit changes**.
5. Check: the repository's main page must show `public`, `src`, `functions` and `wrangler.jsonc` straight away.

### Step 2: Connect Cloudflare as a Worker
1. dash.cloudflare.com, then **Workers & Pages**, then **Create application**.
2. Choose **Import a repository** and pick `kelvin-services`.
3. **Project name:** `kelvin-services` (exactly the same as `"name"` in `wrangler.jsonc`)
4. **Build command:** leave empty
5. **Deploy command:** `npx wrangler deploy`
6. Click **Deploy**.

Your site will be at `https://kelvin-services.<your-subdomain>.workers.dev`.

---

## Phase 2 (optional): Turn on M-Pesa payments and saved credits

Only do this after Phase 1 works.

1. In Cloudflare, go to **Storage & Databases**, then **D1 SQL Database**, then **Create**. Name it `kelvin-db`.
2. Copy its **Database ID**.
3. On GitHub, open `wrangler.jsonc` and click the pencil to edit it. Find this line:
   ```
   // "d1_databases": [{ "binding": "DB", "database_name": "kelvin-db", "database_id": "PASTE-YOUR-DATABASE-ID-HERE" }],
   ```
   - Delete the `//` at the start.
   - Replace `PASTE-YOUR-DATABASE-ID-HERE` with your Database ID.
   - Commit. Cloudflare redeploys by itself.
4. In Cloudflare, open your Worker, then **Settings**, then **Variables and Secrets**. Add these (type **Secret** for the keys):

| Name | Value |
|---|---|
| `MPESA_ENV` | `sandbox` to test, `production` when live |
| `MPESA_KEY` | Daraja consumer key (Secret) |
| `MPESA_SECRET` | Daraja consumer secret (Secret) |
| `MPESA_PASSKEY` | Daraja passkey (Secret) |
| `MPESA_SHORTCODE` | Your Paybill or Till number |
| `MPESA_TYPE` | `paybill` or `till` |
| `MPESA_PARTYB` | Only for Till: the store number from Safaricom |
| `CALLBACK_TOKEN` | Any long random text (Secret) |
| `PRICE_KES` | Price of one unlock, e.g. `130` |

5. Check it: open `https://<your-site>/api/health`. You should see `"ok":true`.

---

## Linking to your portfolio
In `public/index.html`, search for `KV_PORTFOLIO_URL` and replace the link with your portfolio's address.

---

## Troubleshooting (look at the red lines in the build log)
To find the log: open your Worker, go to **Deployments**, then **View build history**, then open the failed build.

| Error in the build log | Fix |
|---|---|
| **"The name in your Wrangler configuration file … must match the name of your Worker"** | Edit `"name"` in `wrangler.jsonc` to match your project name exactly, or re-create the project named `kelvin-services`. |
| **"Missing entry-point"** | `wrangler.jsonc` is not at the top of the repository (files are inside an extra folder). Re-upload what's *inside* the folder. |
| **"The directory specified by the assets.directory field … does not exist"** | The `public` folder didn't upload (common from a phone). Upload from a computer. |
| **"Missing script: build"** or **"npm ERR"** | Clear the **Build command** box in **Settings**, then **Build**, then retry. |
| **Authentication error** while creating a database | You uncommented the database line without a real Database ID. Do Phase 2 step 1–3 exactly. |
| Site shows **404** | For Pages projects, set **Build output directory** to `public`. |
| `/api/health` says **"Database (DB) is not connected"** | Normal until you do Phase 2. The site still works in free/local mode. |

## No-build backup option
If a build still fails, use the file **kelvin-services-upload.zip** instead (website only, no backend):
**Workers & Pages**, then **Create application**, then **Pages**, then **Drag and drop your files**. Name it `kelvin-services` and drop the zip in. It needs no build, so it can't fail to build.
