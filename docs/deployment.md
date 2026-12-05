# Deployment

Zheta is published as one container image:

```text
ghcr.io/asterki/zheta:latest
```

The image contains the built SPA, Express API, MCP endpoint, Python runtime, and
SymPy. LiteLLM and Piston are optional sidecars.

## 1. Publish the image

`.github/workflows/publish-image.yml` builds `docker/app.Dockerfile` on every
push to `main`, every `v*` tag, and manual dispatch. It pushes:

- `ghcr.io/asterki/zheta:latest`
- `ghcr.io/asterki/zheta:main`
- `ghcr.io/asterki/zheta:sha-<short-sha>`
- `ghcr.io/asterki/zheta:<git-tag>` for tags

The workflow uses the repository `GITHUB_TOKEN`; no extra registry secret is
needed.

After the first push, make the package pullable without authentication:

1. Open the repository on GitHub.
2. Go to **Packages** -> `zheta`.
3. **Package settings** -> **Change visibility** -> **Public**.

Alternatively, authenticate on the server:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u Asterki --password-stdin
```

where `GHCR_TOKEN` is a classic PAT with `read:packages`.

## 2. Prepare the server

Prerequisites: Linux, Docker Engine, Docker Compose v2, a public IP, and either
the host Nginx or the optional Caddy edge profile.

Clone the repository on the server:

```bash
git clone https://github.com/Asterki/zheta.git /opt/zheta
cd /opt/zheta
```

Create the production environment:

```bash
./deploy/init-env.sh
$EDITOR .env
```

Fill at least:

```env
OPENCODE_API_KEY=...
LITELLM_MASTER_KEY=...
PYTHON_RUNNER_MAX_CONCURRENCY=1
```

Use `1` on a 2 GB server and `2` on a 4 GB server.

Pull and start:

```bash
docker compose -f docker-compose.prod.yml --env-file .env pull app
docker compose -f docker-compose.prod.yml --env-file .env up -d
docker compose -f docker-compose.prod.yml --env-file .env ps
```

The app listens on `127.0.0.1:8080` by default. It is not exposed publicly.

## 3. Expose the domain

### Cloudflare Tunnel (recommended here)

Create a tunnel in the Cloudflare dashboard for `zheta.asterki.xyz` and add a
public hostname:

```text
Subdomain: zheta
Domain: asterki.xyz
Service: http://app:3000
```

Put the tunnel token in `.env`:

```env
CLOUDFLARE_TUNNEL_TOKEN=...
```

Start the app and the tunnel together:

```bash
docker compose -f docker-compose.prod.yml --env-file .env --profile tunnel up -d
```

Because `cloudflared` runs in the same Compose network, `http://app:3000` is
reachable directly. If the tunnel already runs on the host instead, point it at
`http://127.0.0.1:8080` and start only the `app` service.

Cloudflare handles TLS and the DNS record for the tunnel. No host ports 80/443
are required.

### Existing Nginx server

```bash
sudo cp deploy/nginx/zheta.asterki.xyz.conf /etc/nginx/sites-available/zheta.asterki.xyz
sudo ln -s /etc/nginx/sites-available/zheta.asterki.xyz /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d zheta.asterki.xyz
```

The Nginx config disables buffering and raises the read timeout so the MCP
Streamable HTTP endpoint can keep SSE responses open.

### Dedicated server with Caddy

If ports 80/443 are free:

```bash
docker compose -f docker-compose.prod.yml --env-file .env --profile edge up -d
```

Caddy obtains and renews TLS automatically. DNS must point at the server first.

## 5. Optional services

LiteLLM:

```bash
docker compose -f docker-compose.prod.yml --env-file .env --profile ai up -d
```

Piston:

```bash
docker compose -f docker-compose.prod.yml --env-file .env --profile sandbox up -d
```

Both are disabled by default because the current app calls Python directly and
does not call LiteLLM or Piston yet.

## 6. Automatic deploys

The publish workflow has an optional `deploy` job. Enable it with repository
variables and secrets:

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `DEPLOY_ENABLED` | `true` |
| Variable | `DEPLOY_PORT` | SSH port, usually `22` |
| Secret | `DEPLOY_HOST` | Server IP or hostname |
| Secret | `DEPLOY_USER` | SSH user, e.g. `root` |
| Secret | `DEPLOY_SSH_KEY` | Private key allowed to deploy |
| Secret | `DEPLOY_PATH` | Repository path on the server, e.g. `/opt/zheta` |

The deploy job pulls `main`, requires an existing `.env`, pulls the image, and
restarts the app container.

Run without automatic deploys:

```bash
cd /opt/zheta
git pull --ff-only
docker compose -f docker-compose.prod.yml --env-file .env pull app
docker compose -f docker-compose.prod.yml --env-file .env up -d
```

## 7. Verification

```bash
curl -fsS https://zheta.asterki.xyz/api/health
curl -fsS https://zheta.asterki.xyz/ | head
curl -fsS https://zheta.asterki.xyz/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1.0.0"}}}'
```

The expected health envelope is:

```json
{"status":"success","data":{"service":"zheta-backend","environment":"production","timestamp":"..."}}
```

## Troubleshooting

- **`denied` when pulling** - make the GHCR package public or run
  `docker login ghcr.io`.
- **502 from Nginx** - the app container is not listening on
  `127.0.0.1:8080`; check `docker compose -f docker-compose.prod.yml ps` and
  `docker compose -f docker-compose.prod.yml logs app`.
- **MCP disconnects** - keep `proxy_buffering off` and the long
  `proxy_read_timeout` in the Nginx config.
- **Python jobs time out on a small server** - lower
  `PYTHON_RUNNER_MAX_CONCURRENCY` and keep LiteLLM/Piston disabled.
