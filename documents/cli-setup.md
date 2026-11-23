# CLI setup for the Workforce Deployment Management System

Run the app with Node.js, pnpm, and native PostgreSQL. Use Bash for the commands below. The always-on LAN example uses a Linux host with systemd and Caddy. Office workstations open the app in a browser.

## Prepare the host

Install Node.js 24.15 or newer and PostgreSQL 17 with the `psql`, `pg_dump`, and `pg_restore` client tools and the `btree_gist` extension files. Install the pinned pnpm version if it is missing. [Node.js downloads](https://nodejs.org/en/download) · [PostgreSQL downloads](https://www.postgresql.org/download/)

```bash
npm install --global pnpm@10.33.2
node --version
pnpm --version
psql --version
pg_dump --version
pg_restore --version
```

Keep PostgreSQL listening on localhost. On a Debian-style Linux host, start the packaged PostgreSQL service and open a database administrator session. On other hosts, use your PostgreSQL installation’s service command and connect with `psql` as a database administrator.

```bash
sudo systemctl enable --now postgresql
sudo -u postgres psql -d postgres
```

In `psql`, create the database and its login once. The `\password` command prompts for the database password. A generated hex password works directly in the connection URL.

```sql
CREATE ROLE wdms_app LOGIN;
\password wdms_app
CREATE DATABASE wdms OWNER wdms_app;
\q
```

Run the remaining app commands from the repository root. If you are setting up the Linux LAN host, use a checkout at `/opt/wdms` to match the service example. Create a private `.env` file, or edit the existing one if you are switching from the development database.

```bash
(umask 077; touch .env)
chmod 600 .env
${EDITOR:-vi} .env
```

Set this line using your own database password and port. Percent-encode any URL-reserved characters in the password.

```dotenv
DATABASE_URL=postgresql://wdms_app:REPLACE_WITH_DATABASE_PASSWORD@127.0.0.1:5432/wdms
```

Keep `.env` out of version control and clear any `DATABASE_URL` previously exported for a different database before running the commands below. Shell environment variables take precedence over `.env`.

```bash
pnpm install --frozen-lockfile
pnpm build
```

## Apply migrations and seed the first administrator

Choose a unique admin password of 12 to 1024 characters. The prompt hides it and passes it to this invocation only. Save the password in your password manager.

```bash
IFS= read -r -s -p "Initial admin password: " initial_admin_password
printf '\n'
INITIAL_ADMIN_PASSWORD="$initial_admin_password" pnpm migrate
unset initial_admin_password
```

Sign in as `admin` after starting the app. For later upgrades, run `pnpm migrate` by itself. Rerunning the seed preserves the password for an existing active `admin` in the Administrator role. It returns a conflict if that username is inactive or belongs to another role.

### Built-in roles

Administrator and HR are the two built-in roles. On an existing database, inspect the granted permissions in **Administration** before assigning users. The table shows the defaults for a fresh database.

| Role | CLI name | Default access |
| --- | --- | --- |
| Administrator | `administrator` | All permissions, including account and role management |
| HR | `hr` | View, create, and edit employee records |

### Create the first staff accounts

Run this once per person. Replace `office-hr` with the individual’s username and `hr` with one of the CLI role names above. Choose a unique password of 12 to 1024 characters for each person.

```bash
IFS= read -r -s -p "New staff account password: " staff_password
printf '\n'
printf '%s' "$staff_password" | pnpm account office-hr hr
unset staff_password
```

Use a new username for each account. Provisioning an existing active administrator again preserves their password. Sign in as an administrator and open **Administration** to create custom roles, assign them to accounts, or deactivate accounts.

## Start on the host for a local check

```bash
pnpm dev
```

Open the Local URL Vite prints, usually `http://localhost:5173`, and sign in as `admin`. Check the roles and accounts in **Administration**, then sign in with a staff account to confirm its access. Stop the development servers with **Ctrl+C** before starting the services below.

## Run as an always-on LAN service

The example uses a checkout at `/opt/wdms` and the internal DNS name `wdms.office.example`. Substitute your actual internal name and point it to the host’s LAN IP. Install [Caddy with its systemd service](https://caddyserver.com/docs/running#linux-service). The example assumes one API process, which also runs the reminder scheduler.

Create a dedicated OS account for the API. Ensure it can read the checkout and its installed dependencies. Caddy needs read and directory traversal access to the built web files. Use the path from `command -v node` in the unit and make sure the API user can execute it. A system-wide Node installation is useful for this.

```bash
sudo useradd --system --user-group --home-dir /opt/wdms --shell /usr/sbin/nologin wdms
command -v node
sudoedit /etc/systemd/system/wdms-api.service
```

```ini
[Unit]
Description=Workforce Deployment Management System API
Wants=postgresql.service
After=postgresql.service

[Service]
User=wdms
Group=wdms
WorkingDirectory=/opt/wdms
EnvironmentFile=/opt/wdms/.env
Environment=NODE_ENV=production API_HOST=127.0.0.1 PORT=3001 COOKIE_SECURE=true
ExecStart=/usr/local/bin/node /opt/wdms/apps/api/src/server.ts
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

systemd reads the production `.env` and passes `DATABASE_URL` and any configured `BACKUP_DIR` to Node. The API’s plain `pnpm --filter @wdms/api start` command reads these settings from the process environment.

Use `sudoedit /etc/caddy/Caddyfile` to add this site block. Keep any other sites already in the file.

```caddyfile
wdms.office.example {
    tls internal

    handle /api/* {
        reverse_proxy 127.0.0.1:3001
    }

    handle {
        root * /opt/wdms/apps/web/dist
        try_files {path} /index.html
        file_server
    }
}
```

Caddy serves the frontend and API at the same HTTPS address. The fallback to `index.html` lets staff refresh or open a saved link to an app page. [Caddy configuration for single-page apps](https://caddyserver.com/docs/caddyfile/patterns#single-page-apps)

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl daemon-reload
sudo systemctl enable --now wdms-api caddy
sudo systemctl reload caddy
sudo systemctl status --no-pager wdms-api caddy
```

Allow inbound TCP 443 from the office subnet and TCP 80 from that subnet if you want HTTP-to-HTTPS redirects. Keep API port 3001 and PostgreSQL port 5432 local. With `tls internal`, install Caddy’s public CA certificate in the workstations’ trust stores. The packaged Linux service normally stores it at `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`. [Caddy local HTTPS](https://caddyserver.com/docs/running#local-https)

### Verify from another workstation

Open `https://wdms.office.example` using the name you configured. Sign in, open **Employees**, and refresh the page to check that deep links work. A signed-out request to `https://wdms.office.example/api/session` should return HTTP 401 with a JSON response. If a service fails to start, check its logs.

```bash
sudo journalctl -u wdms-api -u caddy -n 100 --no-pager
```

## Back up and restore the database

On the office host, create an archive directory owned by the API service account. Use a persistent volume outside the checkout and web root. Give each database its own directory, including local development and test databases. Confirm that the PostgreSQL 17 client tools are on the API service's `PATH`.

```bash
sudo install -d -m 0700 -o wdms -g wdms /var/lib/wdms/backups
sudoedit /opt/wdms/.env
```

Add this entry to `/opt/wdms/.env` alongside the existing local TCP `DATABASE_URL`. The backup command expects a username, password and database name in the URL, with percent-encoded reserved characters and no query parameters.

```dotenv
BACKUP_DIR=/var/lib/wdms/backups
```

```bash
sudo systemctl restart wdms-api
sudo journalctl -u wdms-api -n 50 --no-pager
```

Look for `Daily schedule started at 07:00 Asia/Manila` in the logs. After 7:00 AM Manila time, the API also catches up if today's daily archive is missing. It skips earlier missed dates. The daily archive has a fixed filename for each Manila date, and the job removes daily archives at least 30 days old after a successful backup. Operators manage retention for `wdms-manual-*.dump` archives.

To create an archive immediately from a local checkout, set `BACKUP_DIR` to an existing directory with mode `0700` owned by your user and run `pnpm backup` from the repository root. On the office host, run the same command entry point under the `wdms` service identity using the API's environment file. Use the same Node path as the API unit. [systemd-run reference](https://www.freedesktop.org/software/systemd/man/latest/systemd-run.html)

```bash
sudo systemd-run --pipe --wait --collect --uid=wdms --gid=wdms \
  --property=WorkingDirectory=/opt/wdms \
  --property=EnvironmentFile=/opt/wdms/.env \
  /usr/local/bin/node /opt/wdms/apps/api/src/backup-cli.ts
```

The command prints the archive path when it succeeds. If it reports another backup in progress, try again after that backup completes. Confirm scheduled runs in the API journal and inspect the private archive directory.

For a restore drill, substitute the actual archive filename below and create a new, empty database with a distinct name. Use a PostgreSQL 17 server with the `btree_gist` extension package installed and the `wdms_app` role provisioned. Enter the database password at the prompt.

```bash
backup_archive=/var/lib/wdms/backups/wdms-daily-YYYY-MM-DD.dump
sudo -u wdms pg_restore --list "$backup_archive"
sudo -u postgres createdb --owner=wdms_app wdms_restore_check
sudo -u wdms pg_restore --host=127.0.0.1 --username=wdms_app \
  --dbname=wdms_restore_check --single-transaction "$backup_archive"
```

Verify linked employee, partner and deployment records, accounts and roles, and Prisma migration history in `wdms_restore_check`. Clear the restored `Session` table before opening an actual recovered database to staff so they sign in again. Keep an isolated restore drill database separate from the API's configured source. [PostgreSQL pg_restore reference](https://www.postgresql.org/docs/17/app-pgrestore.html)
