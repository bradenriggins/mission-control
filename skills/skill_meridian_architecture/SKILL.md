---
name: skill_meridian_architecture
description: >
  Staging sidecar model, audit ledger, per-user services, env files, tunnel — the lay of the land.
---

# Meridian Staging Architecture Map

This Mission Control instance is the staging lab. Default paths, services, hostnames, and ports below are staging unless explicitly marked production/reference.

## Components
- **chcp-mission-control-staging.service** — this app, bound to `127.0.0.1:45230`.
- **chcp-team-agent-chat-staging@<user>.service** — per-user staging chat sidecars.
- **chcp-team-agent-chat-staging.service** — shared/root staging chat sidecar on `127.0.0.1:45200`.
- **chcp-team-agent-canvas-session-staging@<user>.service** — per-user staging Canvas browser session daemon.
- **chcp-team-agent-mindtap-session-staging@<user>.service** — per-user staging MindTap browser session daemon.
- **cloudflared production daemon** — shared tunnel process; ingress includes staging hostnames mapped to 452xx ports.

## Staging subdomains and ports
- `amy-staging` → `45201`
- `aleida-staging` → `45202`
- `dawn-staging` → `45203`
- `rachael-staging` → `45204`
- `gustavo-staging` → `45205`
- `braden-staging` → `45206`
- `kelly-staging` → `45207`
- `takara-staging` → `45220`
- `kevin-staging` → `45221`
- `staging`, `www-staging`, `monitor-staging` → shared root chat `45200`
- `mission-staging` → Mission Control `45230`

## Env files
- `/home/deploy/staging/staging.env` — staging MC/kit environment.
- `/home/deploy/staging/teammates/<user>.env` — per-user staging chat port mapping.
- `/home/deploy/staging/mc-etc/project-cwds.json` — staging project cwd map for MC spawns.
- `/etc/cloudflared/config.yml` — shared tunnel ingress; staging entries must map to 452xx ports.

## Auth
- Cloudflare Access gates every staging subdomain.
- Staging may reuse shared upstream auth/session material, but writes still happen through staging code and staging runtime paths unless Braden approves production promotion.

## State
- `/home/deploy/staging/chcp-team-agent-kit/state/` — staging kit state.
- `/home/deploy/staging/mc-var/` — staging MC data, docs, backups, projects, and runtime state.

## Production boundary
Production paths (`/opt/chcp-team-agent-kit`, `/opt/mission-control`, `/var/lib/mission-control`, `/etc/chcp-team-agent.env`) and live `*-vps` hostnames are not default write targets. Use them only for read-only comparison, explicit promotion, or an approved live hotfix.
