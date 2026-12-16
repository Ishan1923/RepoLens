cd /Users/ishanpathak/Desktop/dev/handshake/repo-mindmap

# 1. Vite relative base for GitHub Pages
cat << 'EOF' > vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
});
EOF

# 2. Fix favicon paths & remove unused @ts-expect-error
node -e '
const fs = require("fs");
if (fs.existsSync("index.html")) {
  fs.writeFileSync("index.html", fs.readFileSync("index.html", "utf8").replace(/href="\/favicon\.svg"/g, "href=\"./favicon.svg\""));
}
if (fs.existsSync("src/App.tsx")) {
  let app = fs.readFileSync("src/App.tsx", "utf8");
  app = app.replace(/src="\/favicon\.svg"/g, "src=\"./favicon.svg\"");
  app = app.replace(/^\s*\/\/\s*@ts-expect-error.*\n/gm, "");
  fs.writeFileSync("src/App.tsx", app);
}
'

# 3. Ignore build/dependency folders
cat << 'EOF' > .gitignore
node_modules
dist
.DS_Store
.env
.env.*
EOF

# 4. Create GitHub Actions workflow
mkdir -p .github/workflows
cat << 'EOF' > .github/workflows/deploy.yml
name: Deploy to GitHub Pages

on:
  push:
    branches: ['main']
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: 'pages'
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
EOF

# 5. Build and push
npm run build
git rm -r --cached --ignore-unmatch node_modules dist
git add .
git commit -m "Add GitHub Pages deploy workflow"
git branch -M main
git push -u origin main
