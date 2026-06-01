# Setting up Google login

Without these steps PayFlow works normally and hides the Google button. You need a Google account. PayFlow asks Google only for the scopes `openid`, `email` and `profile`.

The names below are from the Google Cloud Console, which changes from time to time.

## 1. Create a project

Open the [Google Cloud Console](https://console.cloud.google.com), open the project list at the top and choose **New project**. Name it `PayFlow`.

## 2. Describe the app

Open **Google Auth Platform** and choose **Get started**.

- **App name:** PayFlow
- **User support email** and **contact email:** your own address
- **Audience:** External

Under **Data access**, add only `openid`, `userinfo.email` and `userinfo.profile`.

The app starts in **Testing**. Under **Audience**, add the Google accounts you want to try as test users. To let everybody log in, choose **Publish app** there. Google may ask you to verify your brand.

## 3. Create the credentials

Under **Clients**, choose **Create client**, then the type **Web application**. Add the return address under **Authorized redirect URIs**. It must match exactly:

| Where PayFlow runs | Redirect URI |
|---|---|
| Docker on your computer | `http://localhost:8081/auth/callback/google` |
| `npm run dev` | `http://localhost:5173/auth/callback/google` |
| Deployed | `https://your-address/auth/callback/google` |

You do not need any "Authorized JavaScript origins".

## 4. Give the credentials to PayFlow

Copy the client ID and the client secret into the file `.env` in the project folder:

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

**Never put the secret into Git, a chat or a screenshot.** Git ignores `.env`. If the secret ever leaks, create a new one under **Clients** and delete the old one.

`APP_URL` must be the address in your browser, because PayFlow builds the return address from it. The default is `http://localhost:8081`. For `npm run dev`, set it to `http://localhost:5173`.

Restart to apply the changes:

```bash
docker compose --profile app up -d
```

## If something goes wrong

| What you see | Reason |
|---|---|
| Google: `redirect_uri_mismatch` | The redirect URI in step 3 differs from `APP_URL` + `/auth/callback/google` |
| Google: access blocked, or the app is only for testers | Add the account as a test user, or publish the app |
| No Google button | One of the two values is missing, or PayFlow was not restarted |
| PayFlow does not start: "Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET" | Only one of them is set |
| "Google login did not work" | Often a wrong client secret. The backend log shows the reason |
