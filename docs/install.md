# Set up Vox in Dynamics 365

[Download Vox_managed.zip](https://github.com/UseVox/vox/raw/refs/heads/main/Vox_managed.zip) and keep the file zipped.

## Before you start

- Choose a Dynamics 365 environment with the **Case** and **Opportunity** tables. Start in a sandbox if you want to try Vox before connecting live customer conversations.
- In the [Power Platform admin centre](https://admin.powerplatform.microsoft.com/), choose **Manage → Environments** and select your environment. Under **Settings → Product → Features**, find **Power Apps code apps** and turn on **Enable code apps**. [Microsoft’s illustrated instructions](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/overview#enable-code-apps-on-a-power-platform-environment) show where to find the switch.
- Have the [Foundry endpoint, deployment name and authentication method](foundry.md) ready. Vox is free. Your Microsoft licences, Dataverse storage and model usage may incur charges.

## 1. Import the solution

1. Sign in to [Power Apps](https://make.powerapps.com/) and select the environment that holds your Dynamics 365 records.
2. Select **Solutions → Import solution → Browse**. Choose `Vox_managed.zip`, then **Next → Import**.
3. When the import finishes, open **Apps**. You should see **Vox** and **Vox Admin**. Open **Vox** to use the dashboard and setup wizard.

If you’re updating Vox, back up the environment and import the newer ZIP over the installed solution. Keep the current solution installed to preserve its data.

## 2. Give people access

In the [Power Platform admin centre](https://admin.powerplatform.microsoft.com/), select the environment. Go to **Settings → Users + permissions → Users**, select your account and open **Manage security roles**. Assign **Vox Admin** and save.

For each colleague, assign the appropriate role below. In [Power Apps](https://make.powerapps.com/), select **Apps → Vox → Share** and add the user or group.

| Role | Who can see what |
| --- | --- |
| Vox Viewer | Conversations in their business unit and its child units |
| Vox Leader | Conversations across the organisation |
| Vox Admin | All Vox data and settings, including activity sources and the AI connection |

All three roles can see organisation-wide totals. Your existing Dynamics permissions control access to linked records. Users need permission to read opportunities and currencies for deal values, and to create or assign tasks for follow-ups.

## 3. Connect your data

In **Vox**, choose **Admin → Run setup**.

| Screen | What to choose |
| --- | --- |
| Your organisation | Select your industry and describe what you sell or support. |
| Data sources | Start with one source, such as Phone Call. Clear any others you don’t want analysed. Leave Task off to exclude internal follow-ups. |
| AI model | Choose Azure AI Foundry, enter the [connection details](foundry.md) and select **Test connection**. |
| Topics | Review the suggested categories or add at least three of your own. |
| History | Select **Don’t analyse history** to start with new conversations. You can add older records later. |
| Finish | Review the sources and select **Save and start**. |

Vox sends content from enabled activities to the selected model. It stores summaries, signals and supporting excerpts in Dataverse. Choose only sources you’re authorised to process.

## 4. See the first result

If you selected Phone Call, save a new phone call against a contact in Dynamics 365. Include the customer’s request and any promised next step in the description. For example, “My invoice shows two charges. Billing promised to call me back on Friday.”

Open **Vox → Conversations** and select the call. Check its summary and supporting words against the original activity. Open **Today** to see any follow-up Vox identified.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| Vox is missing from Apps | Check the selected environment, import status, code apps setting and app sharing. |
| Run setup is missing | Open **Vox**, select **Admin** and check your Vox Admin role. |
| Test connection fails | Check the [Foundry connection](foundry.md#connection-problems). |
| No conversations appear | Check **Admin** for queued, skipped or failed activities. Make sure the source is enabled and the activity has text. With history off, only new activity is analysed. |
| Deal values are missing | Check your access to opportunities and currencies. Vox includes deals linked to analysed conversations. |

## Optional features

- [Receive watchlist alerts in Teams or Outlook](watchlist.md)
- [Use AI Builder or Copilot Studio](copilot.md)
- To show a summary on an Account, Contact, Case or Opportunity form, add the **Vox · Customer intelligence** HTML web resource (`vox_/context.html`) in the form designer. Enable **Pass record object-type code and unique identifier as parameters**, then save and publish the form.
