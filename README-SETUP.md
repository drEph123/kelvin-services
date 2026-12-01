# Kelvin's services website: setup guide (GitHub + Cloudflare)

This is your **services website** with the smart tools, M-Pesa payments and AI. It runs on its own, separate from your portfolio.

## What's in this folder

| File or folder | What it is |
|---|---|
| `public/index.html` | Your services website with all the smart tools |
| `src/` | The backend: M-Pesa payments, free-use limits, unlock codes, AI |
| `functions/` | The same backend in the form Cloudflare **Pages** expects |
| `wrangler.jsonc` | Tells Cloudflare how to run everything (this was missing before) |
| `package.json` | Tells Cloudflare which tool version to use |

**Never upload `Kelvin_unlock_codes_PRIVATE.txt` to GitHub.**

---

## Why it wasn't running before

The most common reasons are:

1. **Cloudflare created a "Worker" but the project had no `wrangler.jsonc` file.** The build fails with "Missing entry-point". This version includes the file, so this is fixed.
2. **The files sit inside a folder on GitHub** (for example `kelvin-services/index.html`) instead of at the top. Cloudflare then can't find them.
3. **The `.zip` file itself was uploaded** to GitHub instead of the files inside it.

---

## Step 1: Put the files on GitHub

1. Unzip `kelvin-services.zip` on your computer. Open the `kelvin-services` folder.
2. On github.com, create a repository named `kelvin-services` (or open the one you already made). If you uploaded the old combined project there before, delete those files: open each file, click the **⋯** menu, then **Delete file**, then **Commit changes**. (Or delete the repository and create a new one.)
3. Click **Add file**, then **Upload files**.
4. Select **everything inside** the `kelvin-services` folder (`public`, `src`, `functions`, `wrangler.jsonc`, `package.json`, `README-SETUP.md`, `.gitignore`) and drag it into the upload box.
   - Drag the **contents**, not the `kelvin-services` folder itself.
   - If `.gitignore` doesn't show up on your computer, that's fine. It isn't required.
5. Click **Commit changes**.

**Check:** the main page of your repository on GitHub must show `public`, `src`, `functions`, `wrangler.jsonc` and `package.json` at the **top level**.

---

## Step 2: Connect Cloudflare (recommended: as a Worker)

1. Sign in at dash.cloudflare.com and go to **Workers & Pages**.
2. **If you already made a project** that isn't working, open it, go to **Settings**, and delete it at the bottom of the page. You'll start fresh.
3. Click **Create application**, then **Get started** next to **Import a repository**.
4. Pick your GitHub repository.
5. On the setup screen:
   - **Project name:** `kelvin-services`
   - **Build command:** leave empty
   - **Deploy command:** `npx wrangler deploy` (the default)
   - **Root directory:** `/` (leave it as it is)
6. Click **Deploy**.

Cloudflare will:
- create your database (`kelvin-db`) automatically,
- connect the AI automatically,
- give you a link like `https://kelvin-services.YOURNAME.workers.dev`.

Your services website is at that link.

Every time you upload changes to GitHub, the site updates by itself.

---

## Step 3: Add your M-Pesa settings

In your project, go to **Settings**, then **Variables and Secrets**, then **Add**. Choose type **Secret** for the lines marked *secret*, and **Text** for the others.

| Name | Value |
|---|---|
| `MPESA_ENV` | `sandbox` for testing, then `production` when live |
| `MPESA_KEY` *(secret)* | Consumer Key from your Daraja app |
| `MPESA_SECRET` *(secret)* | Consumer Secret from your Daraja app |
| `MPESA_PASSKEY` *(secret)* | Lipa Na M-Pesa Online passkey |
| `MPESA_SHORTCODE` | **Paybill:** your Paybill number. **Till:** your Store / Head Office number |
| `MPESA_TYPE` | `paybill` or `till` |
| `MPESA_PARTYB` | **Till only:** your Till number |
| `CALLBACK_TOKEN` *(secret)* | Any long random password, e.g. `kv-8Hq2-p9Zt-44mW` |
| `PRICE_KES` | Price per unlock, e.g. `130` |
| `ACCOUNT_REF` | Name on the M-Pesa prompt, e.g. `KelVin` (max 12 characters) |

Click **Deploy** (or **Save and deploy**) after adding them.

---

## Step 4: Check it's working

1. Open your site link. Your services website should appear.
2. Open your link followed by `/api/health`. You should see something like:

```
{"ok":true,"price":130,"mpesa":true,"ai":true,"env":"sandbox"}
```

| You see | Meaning |
|---|---|
| `"ok":true` | The database works |
| `"mpesa":true` | Your M-Pesa settings are loaded |
| `"ai":true` | The AI writer and chat assistant are on |

---

## Step 5: Test M-Pesa (sandbox), then go live

1. On developer.safaricom.co.ke, create an app and copy its sandbox keys.
2. Use the sandbox test values: `MPESA_SHORTCODE` = `174379`, `MPESA_TYPE` = `paybill`, and the passkey from the **M-Pesa Express Simulate** page.
3. On your site, use up a free tool (for example, make 2 posters), then pay with your number. No real money moves in sandbox.
4. To go live, click **Go Live** on the Daraja portal for your Paybill or Till. Then put the production keys in Cloudflare and set `MPESA_ENV` to `production`.
5. Tip: set `PRICE_KES` to `1` for your first real test, then change it back.

---

## Step 6: Link back to your portfolio

1. On GitHub, open `public/index.html` and click the **pencil** (Edit) button.
2. Near the top, find this line:
   ```
   window.KV_PORTFOLIO_URL = "https://kelvin-portfolio.pages.dev";
   ```
3. Replace the link with **your portfolio link**, then click **Commit changes**.

The "About me" button and the footer link now open your portfolio.

---

## Alternative: if you prefer Cloudflare Pages

This project also works with Pages:
- **Build command:** empty
- **Build output directory:** `public`

Then add bindings in **Settings**, then **Bindings**:
- **D1 database:** variable name `DB`. Create a database called `kelvin-db` first, under **Storage & Databases**, then **D1**.
- **Workers AI:** variable name `AI`.

Add the same M-Pesa settings as in Step 3, then retry the deployment.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Build log says **"Missing entry-point"** | `wrangler.jsonc` is not at the top level of GitHub. Redo Step 1. |
| The site shows **404 / page not found** | The `public` folder is missing or inside another folder. Check the top level of your repository. |
| `/api/health` shows **"Database (DB) is not connected"** | For a Worker: deploy again (the database is created on deploy). For Pages: add the D1 binding named `DB`. |
| `"ai":false` | For a Worker: deploy again. For Pages: add the Workers AI binding named `AI`. |
| **M-Pesa prompt doesn't arrive** | Check `MPESA_ENV`, your keys, shortcode and passkey match the same environment (sandbox or production). |

If something still doesn't work, send a screenshot of the **build log** (in your project, under **Deployments**, open the latest one, then **View build log**). The error message there shows exactly what to fix.
