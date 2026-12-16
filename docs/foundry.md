# Connect Microsoft Foundry

Vox uses a deployed model to analyse conversations and answer questions. You can use an existing deployment. No separate Foundry agent is required.

## Get the connection details

1. Open [Microsoft Foundry](https://ai.azure.com/) and select your project. Open **Models + endpoints** and select a deployment. If you need a new deployment, choose a model that supports structured JSON responses and both minimal and low reasoning effort, such as GPT-5 mini.
2. Copy the **deployment name**. This is the name your organisation assigned when deploying the model.
3. Copy the **resource endpoint** from the Azure resource’s **Keys and Endpoint** page. Use the root address only, for example `https://contoso.openai.azure.com`. Leave off any path after the host name.

## Connect in Vox

Open **Admin → Run setup → AI model**. Select **Azure AI Foundry** and enter the resource endpoint and deployment name.

| Authentication | What to do |
| --- | --- |
| Managed identity | Ask your administrator to [configure a Power Platform managed identity](https://learn.microsoft.com/en-us/power-platform/admin/set-up-managed-identity) for the Vox plug-in assembly and grant it inference access to the Foundry resource. Select **Managed identity** in Vox. |
| API key | If your organisation permits keys, copy one from **Keys and Endpoint** on the same resource and paste it into **API key** in Vox. The key is stored in a secured Dataverse column. |

Select **Test connection**. When it succeeds, choose **Next** to review topics and [finish setup](install.md#3-connect-your-data).

## Connection problems

- **Invalid endpoint** — Enter the HTTPS resource address. Remove any project name, deployment path or query string.
- **Access denied** — Check that the identity or key belongs to the selected resource and that the resource allows requests from Power Platform.
- **Deployment not found** — Copy the exact deployment name from Foundry, including any custom suffix.
- **Too many requests** — Wait for capacity to become available, then retry. Start with new activities before importing history.
