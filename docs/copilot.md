# Add Vox to Copilot Studio

The [VoxCopilot add-on](https://github.com/UseVox/vox/raw/refs/heads/main/optional/VoxCopilot_managed.zip) lets you ask questions in Copilot Studio or use AI Builder to analyse conversations. If you use Foundry with the Vox dashboard, you can skip this add-on.

## Install the add-on

1. [Install Vox](install.md) first.
2. Download [VoxCopilot_managed.zip](https://github.com/UseVox/vox/raw/refs/heads/main/optional/VoxCopilot_managed.zip). Keep the ZIP intact.
3. In [Power Apps](https://make.powerapps.com/), select the same environment. Choose **Solutions → Import solution** and import the add-on. Select or create the Microsoft Dataverse connection when prompted.

## Ask questions in Copilot Studio

In [Copilot Studio](https://copilotstudio.microsoft.com/), open **Agents → Vox**. Ask a question such as “What are customers saying about delivery delays?” Open a cited conversation to check the answer.

The agent uses each person’s Dataverse connection. Assign a Vox security role to everyone who needs access. When ready, publish the agent and select the channels your organisation uses.

## Use AI Builder for analysis

Open **Vox → Admin → Run setup → AI model**, select **AI Builder / Copilot Studio** and choose **Test connection**. Review the remaining settings and select **Save and start**. AI Builder uses Copilot credits.
