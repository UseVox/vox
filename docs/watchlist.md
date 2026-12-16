# Watch a topic, deal or phrase

In **Today**, select a priority and choose **Watch topic** or **Watch deal**. To follow a phrase, open **Today → Watchlist**, enter it, choose how many matching conversations should trigger the alert and select **Watch phrase**.

Vox counts matches in the last 30 days of conversations you can access. **Mark read** clears the unread count. **Remove** stops watching.

## Get a daily Teams or email alert

In-app alerts work immediately. To receive a daily message when there’s new evidence, select **Teams + app** or **Email + app** on the watch and create a personal flow in [Power Automate](https://make.powerautomate.com/).

1. In the same environment as Vox, create a scheduled cloud flow that runs daily. Use your own Dataverse connection so the flow checks your watchlist with your access rights.
2. Add **Microsoft Dataverse → Perform an unbound action**. Select `vox_WatchDigest` and name the step `Check_watches`.
3. Add a **Compose** step named `Digest`. Set its expression to `json(body('Check_watches')?['ResultJson'])`. This returns separate counts for email and Teams.
4. In **Vox → Today → Watchlist**, use **Share** to copy the link to your watchlist.
5. Add a condition for the delivery method below. In its **Yes** branch, address the message to yourself and include the watchlist link. Leave the **No** branch empty.

| Method | Condition expression | Action |
| --- | --- | --- |
| Email | `greater(outputs('Digest')?['email'],0)` | Office 365 Outlook → Send an email (V2) |
| Teams | `greater(outputs('Digest')?['teams'],0)` | Microsoft Teams → Post message in a chat or channel → Flow bot → Chat with Flow bot |

Check the recipient before enabling the flow. Keep customer names, quotes and account details in Vox. Each count represents watches that reached their threshold and received an unread match in the past 24 hours.
