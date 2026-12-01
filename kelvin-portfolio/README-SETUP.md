# Kelvin's portfolio: setup guide

This is your **portfolio website**: the link you send to employers and clients.
It is a simple website with no database or settings needed.

## 1. Put it on GitHub
1. On github.com, click **New repository** and name it `kelvin-portfolio`. Click **Create repository**.
2. Click **uploading an existing file**.
3. Unzip `kelvin-portfolio.zip`, open the `kelvin-portfolio` folder, select **everything inside** (`public`, `wrangler.jsonc`, `README-SETUP.md`) and drag it in.
4. Click **Commit changes**. The top of your repository must show `public` and `wrangler.jsonc`.

## 2. Publish it on Cloudflare
1. On dash.cloudflare.com, go to **Workers & Pages**, click **Create application**, then **Import a repository**.
2. Pick `kelvin-portfolio`, leave the settings as they are, and click **Deploy**.
3. You get a link like `https://kelvin-portfolio.YOURNAME.workers.dev`. **This is the link you share.**

## 3. Connect it to your services website
Once your services website is live (see its own guide), copy its link. Then:
1. On GitHub, open `public/index.html` and click the **pencil** (Edit) button.
2. Near the top, find this line:
   ```
   window.KV_SERVICES_URL = "https://kelvin-services.pages.dev";
   ```
3. Replace the link inside the quotes with **your** services website link.
4. Click **Commit changes**. Cloudflare updates the portfolio automatically within a minute.

All the "Services site", "Visit my services website" and tool buttons now open your services website.
The portfolio's chat assistant also uses the AI on your services website automatically.
