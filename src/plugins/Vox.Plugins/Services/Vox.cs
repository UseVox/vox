namespace Vox.Plugins.Services
{
    /// <summary>Logical names and choice values shared across services.</summary>
    internal static class Vox
    {
        public const string Insight = "vox_conversationinsight";
        public const string Issue = "vox_issue";
        public const string Topic = "vox_topic";
        public const string ConversationTopic = "vox_conversationtopic";
        public const string Signal = "vox_signal";
        public const string Configuration = "vox_configuration";
        public const string AiModel = "vox_aimodel";
        public const string Prompt = "vox_prompttemplate";
        public const string ChannelSource = "vox_channelsource";
        public const string Dimension = "vox_dimension";
        public const string Narrative = "vox_narrative";

        // vox_processingstatus
        public const int Pending = 586200000, Waiting = 586200001, Processing = 586200002, Analysed = 586200003, Skipped = 586200004, Error = 586200005;
        // vox_direction
        public const int Inbound = 586200000, Outbound = 586200001, Internal = 586200002, UnknownDirection = 586200003;
        // vox_grouping
        public const int GroupCase = 586200000, GroupThread = 586200001, GroupInferred = 586200002;
        // vox_topicstatus
        public const int TopicActive = 586200000;
        // vox_modelpurpose
        public const int PurposeFast = 586200000, PurposeReasoning = 586200001;

        /// <summary>Default capture set when no vox_channelsource rows are configured.</summary>
        public static readonly string[] DefaultSources = { "email", "phonecall", "adx_portalcomment", "msdyn_ocliveworkitem", "msdyn_ocvoicemail", "socialactivity", "letter", "fax" };
    }
}
