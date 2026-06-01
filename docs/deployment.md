# Deploying PayFlow

`render.yaml` describes the whole setup for [Render](https://render.com): a PostgreSQL database, the backend and the frontend. The file follows Render's published schema, and both images were tested locally with the same settings. **It has not been deployed to Render yet.**

## Steps

1. Push this repository to GitHub.
2. In Render, choose **New > Blueprint**, select the repository and confirm. Render creates the database, generates `JWT_SECRET` and starts both services.
3. Open the address of the `payflow` service and create an account.

The database tables are created by Flyway when the backend starts.

## Limits of the free plan

- **Services sleep after 15 minutes without traffic.** The first visit afterwards is slow, and the app may say that it is starting up. While the backend sleeps, the background jobs do not run. That delays them but loses nothing: unfinished payments and unsent events are in the database, and the jobs continue on the next start.
- **A free database expires after 30 days.** Upgrade it or create a new one.

For a demo that is always ready, use a paid plan for the backend and the database.

## Settings

| Variable | Service | Meaning |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | backend | Database connection |
| `JWT_SECRET` | backend | Signs login tokens. At least 32 characters. Changing it logs everyone out |
| `PORT` | both | The port to listen on. Default 8080 |
| `BACKEND_URL` | frontend | Where to forward API requests |
| `HOOKLINE_ENABLED`, `HOOKLINE_URL`, `HOOKLINE_API_KEY` | backend | Webhook events. Off by default |

## Turning on Hookline

1. Deploy a Hookline version that supports `tenantId`. An older version ignores it and would send every merchant's events to all endpoints.
2. In Hookline, create an API key, and one endpoint per merchant with `tenantId` set to the PayFlow merchant ID.
3. Set `HOOKLINE_URL` (including `/api/v1`), `HOOKLINE_API_KEY` and `HOOKLINE_ENABLED=true` on the backend. Events that were waiting are sent first.
