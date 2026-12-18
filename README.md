# RepoLens

RepoLens helps you find where to start a code change. Load a public GitHub repository or a local folder, describe the problem, and get a Markdown report that connects the problem to files, symbols and dependencies.

## How RepoLens Works

RepoLens processes repositories directly in the browser, extracts relevant source code and symbols, and generates problem-specific architectural reports using an LLM.

```mermaid
flowchart TD
    A["Repository Input"] --> B["Public GitHub Repository"]
    A --> C["Local Folder"]

    B --> D["GitHub REST API<br/>Fetch metadata and recursive file tree"]
    D --> E["Fetch raw source files<br/>Up to 150 candidate files"]
    C --> F["Browser File API<br/>Read local source files"]

    E --> G["Source Processing"]
    F --> G

    G --> H["Filter unsupported files<br/>Exclude sensitive file types"]
    H --> I["Pattern-based Secret Redaction"]
    I --> J["Extract Classes, Functions and Symbols"]
    J --> K["Build Repository Context"]

    L["User Problem Statement"] --> M{"Analysis Mode"}
    K --> M

    M -->|Surface Mode| N["Rank files by relevance<br/>Select top 12 files"]
    M -->|Full Read Mode| O["Process all loaded files"]

    N --> P["Build Analysis Prompt"]
    O --> Q{"Large repository?"}

    Q -->|No| P
    Q -->|Yes, API analysis| R["Split into batches<br/>Approx. 90 KB per batch"]
    R --> S["Generate batch summaries"]
    S --> P
    Q -->|Prompt Export| P

    P --> T{"Execution Method"}

    T -->|Hosted API| U["Gemini · OpenAI · Claude<br/>Groq · OpenRouter"]
    T -->|Local Inference| V["Ollama"]
    T -->|No API Key| W["Export Prompt Bundle"]

    W --> X["External AI Chat"]
    X --> Y["Paste Markdown Response"]

    U --> Z["Markdown Report"]
    V --> Z
    Y --> Z

    Z --> AA["Render Markdown and Mermaid Diagrams"]
    AA --> AB["Save Report to IndexedDB"]
    AB --> AC["Report History"]

    classDef input fill:#172554,stroke:#60a5fa,color:#fff
    classDef processing fill:#164e63,stroke:#22d3ee,color:#fff
    classDef decision fill:#713f12,stroke:#facc15,color:#fff
    classDef model fill:#3b0764,stroke:#c084fc,color:#fff
    classDef output fill:#14532d,stroke:#4ade80,color:#fff

    class A,B,C,L input
    class D,E,F,G,H,I,J,K,N,O,P,R,S processing
    class M,Q,T decision
    class U,V,W,X,Y model
    class Z,AA,AB,AC output
```

## Architecture

| Component | Implementation | Responsibility |
|---|---|---|
| Frontend | React 19 + TypeScript | Application state and user interaction |
| Repository Loader | `repoLoader.ts` | GitHub integration, local file ingestion and secret redaction |
| Symbol Extractor | `symbolExtractor.ts` | Extract source-level symbols and build a symbol index |
| Analysis Engine | `llmClient.ts` | Relevance ranking, context construction, batching and inference |
| Model Discovery | `modelFetcher.ts` | Fetch available models from supported providers |
| Report Renderer | React Markdown + Mermaid | Render structured reports and architecture diagrams |
| Local Persistence | IndexedDB | Store and retrieve generated reports |
| Build System | Vite | Development server and production bundling |
| Deployment | GitHub Actions + GitHub Pages | Automated static deployment |

## Analysis Modes

| Parameter | Surface Mode | Full Read Mode |
|---|---|---|
| File selection | Top 12 relevant files | All loaded files |
| Selection strategy | Problem-based relevance ranking | Repository-wide analysis |
| Context size | Smaller | Larger |
| API consumption | Generally lower | Potentially higher |
| Batch processing | No | Automatic for large API analyses |
| Best suited for | Bug investigation and targeted changes | Architecture exploration and onboarding |

## Privacy and Security

- Repository processing and context construction happen in the browser.
- Sensitive file types are excluded during ingestion.
- Recognizable secret patterns are masked before analysis.
- Prompt Export enables manual inspection before sharing source code.
- Local inference is supported through Ollama.
- Generated reports are stored locally using IndexedDB.
- Hosted inference sends selected repository context to the chosen provider.

> [!IMPORTANT]
> Automated secret detection is best-effort. Always review repository
> contents before submitting proprietary or sensitive code to an external
> model provider.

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
