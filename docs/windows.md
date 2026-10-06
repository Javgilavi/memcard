# Developing on Windows

memcard runs on Windows 10 and 11. The recommended way is **WSL2**: a real Linux that is part of
Windows. Commands are the same as on Mac and Linux, the app opens in your usual Windows browser,
and everything is fast. It takes about 30 minutes the first time.

Plain Windows (PowerShell, no WSL) also works; see [the end of this page](#without-wsl).

## 1. Install WSL and Ubuntu

Open **PowerShell as administrator** (Start → type "PowerShell" → right-click → *Run as
administrator*) and run:

```powershell
wsl --install
```

Restart when it asks. An **Ubuntu** window opens afterwards: choose a Linux user name and password
(they're only for this Linux, and the password is asked when you install things with `sudo`).
From now on, "the Ubuntu terminal" means that window; find it later in the Start menu as *Ubuntu*.

## 2. Install Docker Desktop

Docker runs the database. Install [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/),
open it, then go to **Settings → Resources → WSL integration** and turn on **Ubuntu**. Docker
Desktop has to be running whenever you work on memcard.

Check it in the Ubuntu terminal: `docker run --rm hello-world` should print "Hello from Docker!".

## 3. Install the tools (in the Ubuntu terminal)

```bash
sudo apt update && sudo apt install -y git curl unzip gh
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install 22
npm install -g pnpm@10

gh auth login                     # sign in to GitHub (choose HTTPS and "Login with a web browser")
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

## 4. Get the code and start it

Keep the project inside Linux (your home folder, `~`), **not** under `C:\` (`/mnt/c/...`): files
there are 5–10 times slower for Linux tools.

```bash
cd ~
gh repo clone Javgilavi/memcard
cd memcard
nvm use
pnpm install
cp .env.example .env
```

Open `.env` (`nano .env`, or in VS Code below) and replace `change-me` after
`BETTER_AUTH_SECRET=` with the output of `openssl rand -base64 32`. Then:

```bash
pnpm bootstrap      # database, tables and the 169 starter games
pnpm dev
```

Open **http://localhost:3000** in Edge or Chrome on Windows. Stop the app with `Ctrl + C`; next
time, `cd ~/memcard && pnpm dev` is all you need (with Docker Desktop running).

## 5. Editor

Install [VS Code](https://code.visualstudio.com/) on Windows and its **WSL** extension. Then, in
the Ubuntu terminal inside the project folder:

```bash
code .
```

VS Code opens on Windows but works directly on the Linux copy, with its terminal in Ubuntu.
Install the **Biome** extension for formatting on save.

[Claude Code](https://claude.com/claude-code) also runs in the Ubuntu terminal, or through the
Claude desktop app; it reads the repo's `CLAUDE.md` and `.claude/agents`.

## Testing locally

Your local database is separate from the live site's, so nothing you do here affects it.

| What | Command |
|---|---|
| Develop with instant reload | `pnpm dev` |
| Run it like the deployed site (production build) | `pnpm preview` |
| The checks GitHub runs on every PR | `pnpm lint && pnpm typecheck && pnpm test` |
| Browser tests (first time: `pnpm --filter @memcard/web exec playwright install --with-deps chromium`) | `pnpm build && pnpm e2e` |
| Every known game, locally (optional) | `pnpm catalogue:wikidata`, then `pnpm catalogue:covers --limit 5000` |
| Start the database again from scratch | `pnpm db:down`, `docker volume rm memcard_pgdata`, `pnpm bootstrap` (**deletes local data**) |

With the full catalogue locally, the speed-budget browser tests can fail when the whole suite runs
at once on a laptop; rerun them alone with `pnpm --filter @memcard/web exec playwright test e2e/performance.spec.ts`.

## If something goes wrong

| Problem | Fix |
|---|---|
| `wsl --install` says WSL is already installed | Run `wsl --install -d Ubuntu` to add Ubuntu. |
| `docker: command not found` in Ubuntu | Docker Desktop isn't running, or *WSL integration → Ubuntu* is off. |
| Database connection errors | Start Docker Desktop, then `pnpm db:up`. |
| Everything is very slow | The project is under `/mnt/c/...`. Clone it again inside `~`. |
| `node -v` shows an old version | `nvm use` in the project folder. |
| http://localhost:3000 doesn't open | Make sure `pnpm dev` is still running in the Ubuntu terminal and printed "Ready". |

## Without WSL

Plain Windows works with the same commands in PowerShell, but it's slower and needs care:

1. Install [Git for Windows](https://git-scm.com/download/win), [Docker Desktop](https://www.docker.com/products/docker-desktop/),
   Node 22 (with [fnm](https://github.com/Schniz/fnm) or [nvm-windows](https://github.com/coreybutler/nvm-windows))
   and pnpm (`npm install -g pnpm@10`).
2. Before cloning, run `git config --global core.autocrlf input`. The repo's `.gitattributes`
   already keeps line endings as LF, but this protects other projects too.
3. Use `copy .env.example .env` instead of `cp`, and generate the secret with any password
   generator (32+ characters) if `openssl` isn't available.

Everything else, from `pnpm install` on, is the same.
