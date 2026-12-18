# Teacher Copilot

A stealth, floating AI teaching assistant for online classes on macOS and Windows.

## Local Run
```bash
npm install
npm start
```

## Going Online (No API Key Needed for Teachers)
1. Deploy the `proxy/` folder to **Vercel** (free tier).
2. Add your secret `GEMINI_API_KEY` (and optional `TEACHER_ACCESS_CODE`) in Vercel Environment Variables.
3. Paste your live Vercel URL (`https://your-app.vercel.app/api/ask`) into Teacher Copilot Settings—or set it as the default `proxyUrl` inside `main.js`.

## Auto-Updates via GitHub Releases
1. Replace `YOUR_GITHUB_USERNAME` in `package.json` with your GitHub username.
2. Push this folder to a GitHub repository.
3. Tag a release to automatically build Windows (`Setup.exe`) and Mac (`.dmg` + `.zip`) installers via GitHub Actions:
   ```bash
   git tag v1.1.0
   git push origin v1.1.0
   ```
4. Windows users auto-download and update silently inside the app. Mac users see an in-app download link pointing to the latest release.

## Shortcuts
- **Mac:** `Cmd + Shift + Space` (quick rescue), `Cmd + Shift + H` (hide/show).
- **Windows:** `Ctrl + Shift + Space` (quick rescue), `Ctrl + Shift + H` (hide/show).
