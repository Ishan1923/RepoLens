# RepoLens

RepoLens helps you find where to start a code change. Load a public GitHub repository or a local folder, describe the problem, and get a Markdown report that connects the problem to files, symbols and dependencies.

## Try it without an API key

1. Open [RepoLens](https://ishan1923.github.io/RepoLens/) or run it locally.
2. Load `https://github.com/Ishan1923/RepoLens` and choose **No-API / Prompt Export**.
3. Select **Surface Mode** and ask “Where does RepoLens decide which files to include in a report? How would I change the limit?”
4. Generate the prompt and inspect it before copying it into your preferred chat tool.
5. Paste the Markdown response back into RepoLens and select **Render Report & Save Locally**.

Check the answer against [repoLoader.ts](src/services/repoLoader.ts) for file selection and [llmClient.ts](src/services/llmClient.ts) for ranking and prompt construction. The GitHub loader selects up to 150 candidate files. Surface Mode then ranks loaded files against your question and takes up to 12 for source excerpts.

## Choose an analysis mode

| Mode | Best for | How it works |
| --- | --- | --- |
| Surface Mode | A focused bug or feature | Ranks files by relevance and includes short excerpts alongside a symbol index. |
| Full Read Mode | Understanding changes across modules | Uses the loaded file set. Larger API requests are split into batches and summarized before the final report. |

Both modes can truncate files. Full Read can require multiple paid requests. Verify generated file paths and recommendations against the source.

## Run locally

Use Node.js 22 and npm. From a terminal, run

```bash
git clone https://github.com/Ishan1923/RepoLens.git
cd RepoLens
npm ci
npm run dev
```

Open the URL printed by Vite. To type-check, build and preview the production bundle, run

```bash
npm run build
npm run preview
```

The React and TypeScript app runs in the browser. [GitHub Actions](.github/workflows/deploy.yml) builds and deploys the site to GitHub Pages on pushes to `main`.

## Data and credentials

- **Prompt Export** lets you review the source excerpts before sharing them. Anything you paste into a chat service goes to that service.
- **Ollama** uses the configured endpoint, which defaults to `http://localhost:11434`. Use a trusted local instance and a local folder to keep analysis on your machine.
- **Hosted models** include Gemini, OpenAI, Claude, Groq and OpenRouter. The browser contacts the provider directly for model discovery and analysis. Analysis sends your question and repository context, which may include source code.
- **GitHub access** is optional for public repositories. If you need a token for higher request limits, use a short-lived token with minimal read access.
- **Local storage** includes saved reports in IndexedDB. Treat reports as sensitive. Clear site data after use on a shared device, including any previously saved credentials.

RepoLens skips some sensitive files and masks recognizable secret patterns. Review the input folder and exported prompts yourself. Remove credentials and confidential files before loading a project. Never commit tokens or embed them in a Vite build.
