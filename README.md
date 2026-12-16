# Vox for Dynamics 365

Vox shows which customers are still waiting for an answer, which deals are affected and which product issues keep coming up. Open a finding to read the conversation behind it or assign a follow-up in Dynamics 365.

[Website](https://usevox.io/) · [Try the demo](https://demo.usevox.io/) · [User guide](https://usevox.io/guide/)

## Install Vox

For a standard installation, download **[Vox_managed.zip](https://github.com/UseVox/vox/releases/latest/download/Vox_managed.zip)**. [Compare the four packages](https://usevox.io/guide/packages/) if you want to customise Vox or use Copilot Studio.

Before you start, ask your administrator to [enable Power Apps code apps](docs/install.md#before-you-start) and have your [Foundry connection details](docs/foundry.md) ready.

1. **Import the ZIP.** Open [Power Apps](https://make.powerapps.com/), select your Dynamics 365 environment and go to **Solutions → Import solution**. Choose `Vox_managed.zip` without unzipping it.
2. **Give yourself access.** [Assign yourself the Vox Admin role](docs/install.md#2-give-people-access). In Power Apps, open **Apps → Vox**.
3. **Connect your conversations.** In Vox, select **Admin → Run setup**. Choose an activity source, connect Foundry, review your topics and select **Save and start**.

Open **Conversations** to see the first activity Vox analyses. **Today** shows what needs attention.

[Step-by-step setup and troubleshooting](docs/install.md) · [Using Vox](docs/operating-guide.md)
