# Shift Board

## 1. Database (Google Sheet)
1. Create a new Google Sheet, then open Extensions > Apps Script.
2. Paste in `Code.gs`. In Project Settings, set your office time zone.
3. Select `setup` and click Run. Approve access.
4. Deploy > New deployment > Web app. Execute as: **Me**. Access: **Anyone**. Copy the `/exec` URL.

## 2. Team (30 members)
Setup creates EMP01 to EMP30, each with a different 6-digit PIN; EMP01 is the admin.
In the `Team` tab, replace the names and add each person's email (needed for reminders).
Send each person only their own ID and PIN. They can change the PIN under Requests.

## 3. Publish
1. Put the URL in `config.js`.
2. Upload these files to a GitHub repository (top level).
3. Settings > Pages > Deploy from a branch > main / root.

## 4. Install on phones
Android (Chrome): menu > Add to Home screen. iPhone (Safari): Share > Add to Home Screen.

After changing `Code.gs`: Deploy > Manage deployments > edit > New version.
Keep the Google Sheet private; it holds the PINs.
